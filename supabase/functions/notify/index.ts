// Envía los avisos pendientes por correo (Resend) y WhatsApp (Meta Cloud API).
// Solo la llama la base de datos, con firma HMAC. No acepta datos del exterior.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false },
});

const cop = (n: number) => "$" + Number(n).toLocaleString("es-CO");
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const line = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, 200);

const TEXT: Record<string, { subject: string; body: string }> = {
  pendiente: { subject: "Recibimos tu pedido", body: "Estamos revisando tu pedido. Te escribiremos cuando sea aprobado." },
  aprobado: { subject: "Tu pedido fue aprobado", body: "Confirmamos tu pedido y vamos a prepararlo." },
  preparando: { subject: "Estamos preparando tu pedido", body: "Ya estamos alistando tus productos." },
  enviado: { subject: "Tu pedido va en camino", body: "Entregamos tu pedido a la transportadora." },
  entregado: { subject: "Tu pedido fue entregado", body: "Esperamos que lo disfrutes. Gracias por comprar en B'ONE." },
  rechazado: { subject: "No pudimos aprobar tu pedido", body: "Lo sentimos: esta vez no pudimos aprobar tu pedido." },
  cancelado: { subject: "Tu pedido fue cancelado", body: "Tu pedido quedó cancelado." },
};

// deno-lint-ignore no-explicit-any
type Job = any;
type Result = ["enviado" | "omitido" | "error", string?];

function html(job: Job, title: string, intro: string, link: string) {
  const o = job.order;
  const rows = (job.items ?? []).map((i: Job) =>
    `<tr><td style="padding:8px 0;border-bottom:1px solid #e3e5e9">${esc(i.quantity)} × ${esc(i.product_name)}<br>
     <small style="color:#5b5f6a">${esc([i.brand_name, i.size !== "Única" && `Talla ${i.size}`, i.color !== "Único" && i.color].filter(Boolean).join(" · "))}</small></td>
     <td align="right" style="padding:8px 0;border-bottom:1px solid #e3e5e9">${cop(i.unit_price_cop * i.quantity)}</td></tr>`).join("");
  const customer = job.audience === "dueno"
    ? `<p><b>${esc(o.customer_name)}</b><br>${esc(o.customer_phone)}<br>${esc(o.address)}, ${esc(o.city)}, ${esc(o.department)}${o.notes ? `<br>Nota: ${esc(o.notes)}` : ""}</p>`
    : "";
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#15161a">
    <p style="background:#ffd21f;padding:16px;font-weight:900;font-size:22px;margin:0">B'ONE</p>
    <h1 style="font-size:22px">${esc(title)}</h1><p>${esc(intro)}</p>
    ${job.note ? `<p style="border-left:4px solid #1f3bff;padding-left:12px">${esc(job.note)}</p>` : ""}
    ${customer}<table width="100%" cellspacing="0">${rows}
    <tr><td style="padding-top:12px">Envío</td><td align="right" style="padding-top:12px">${o.shipping_cop == null ? "Por confirmar" : cop(o.shipping_cop)}</td></tr>
    <tr><td><b>Total</b></td><td align="right"><b>${cop(o.total_cop)}</b></td></tr></table>
    <p><a href="${esc(link)}" style="display:inline-block;background:#15161a;color:#fff;padding:12px 20px;text-decoration:none">Ver pedido #${esc(o.number)}</a></p></div>`;
}

async function sendEmail(job: Job): Promise<Result> {
  const owner = job.audience === "dueno";
  const to = owner ? job.owner_email : job.order.customer_email;
  if (!env("RESEND_API_KEY") || !env("EMAIL_FROM") || !env("SITE_URL")) return ["omitido", "Correo sin configurar"];
  if (!to) return ["omitido", "Sin destinatario"];
  const n = job.order.number;
  // Un aviso "pendiente" con nota es una edición del pedido, no uno nuevo.
  const t = job.status === "pendiente" && job.note ? { subject: "Actualizamos tu pedido", body: "Estos son los datos actuales de tu pedido." } : TEXT[job.status];
  const title = owner ? (job.status === "pendiente" ? `Nuevo pedido #${n}` : `El cliente canceló el pedido #${n}`) : `${t.subject} #${n}`;
  const intro = owner ? (job.status === "pendiente" ? "Revísalo y apruébalo desde el panel." : "El stock ya fue repuesto.") : t.body;
  // La dirección del panel es la de src/lib/paths.ts.
  const link = `${env("SITE_URL")}${owner ? "/panel-administracion-b/pedidos/" : "/pedido/"}${job.order.id}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `bone-aviso-${job.id}`,
    },
    body: JSON.stringify({ from: env("EMAIL_FROM"), to: [to], subject: `${title} · B'ONE`, html: html(job, title, intro, link) }),
  });
  await res.body?.cancel();
  return res.ok ? ["enviado"] : ["error", `Resend ${res.status}`];
}

// Plantilla aprobada en Meta con 4 variables: estado, número, cliente, total.
async function sendWhatsApp(job: Job): Promise<Result> {
  if (!env("WHATSAPP_TOKEN") || !env("WHATSAPP_PHONE_ID") || !env("WHATSAPP_TEMPLATE")) return ["omitido", "WhatsApp sin configurar"];
  if (!job.owner_whatsapp) return ["omitido", "Sin destinatario"];
  const o = job.order;
  const params = [job.status === "pendiente" ? "Nuevo pedido" : "Pedido cancelado", o.number, o.customer_name, cop(o.total_cop)];
  const res = await fetch(`https://graph.facebook.com/${env("WHATSAPP_API_VERSION") || "v23.0"}/${env("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: job.owner_whatsapp, type: "template",
      template: {
        name: env("WHATSAPP_TEMPLATE"), language: { code: env("WHATSAPP_LANG") || "es_CO" },
        components: [{ type: "body", parameters: params.map((p) => ({ type: "text", text: line(p) })) }],
      },
    }),
  });
  await res.body?.cancel();
  return res.ok ? ["enviado"] : ["error", `WhatsApp ${res.status}`];
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const { data: valid } = await db.rpc("verify_webhook", {
    p_timestamp: req.headers.get("x-bone-timestamp") ?? "",
    p_nonce: req.headers.get("x-bone-nonce") ?? "",
    p_signature: req.headers.get("x-bone-signature") ?? "",
  });
  if (valid !== true) return new Response(null, { status: 401 });

  const { data: jobs, error } = await db.rpc("claim_notifications", { p_limit: 20 });
  if (error) return new Response(null, { status: 500 });
  for (const job of jobs as Job[]) {
    let r: Result;
    try {
      r = job.channel === "email" ? await sendEmail(job) : await sendWhatsApp(job);
    } catch {
      r = ["error", "Sin respuesta del proveedor"];
    }
    await db.rpc("finish_notification", { p_id: job.id, p_result: r[0], p_error: r[1] ?? null });
    if (r[0] === "error") console.error("aviso", job.id, r[1]); // sin datos personales
  }
  return Response.json({ procesados: jobs.length });
});
