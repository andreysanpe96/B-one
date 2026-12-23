import { useStore } from "../lib/store";
import { LEGAL_VERSION, useTitle } from "../lib/util";

function Seller() {
  const { settings: s } = useStore();
  return <p><b>{s?.legal_name || "B'ONE"}</b>{s?.tax_id && <>, NIT o documento {s.tax_id}</>}{s?.address && <>, {s.address}</>}.
    {s?.contact_email && <> Correo: <a href={`mailto:${s.contact_email}`}>{s.contact_email}</a>.</>}{s?.whatsapp_number && <> WhatsApp: +{s.whatsapp_number}.</>}</p>;
}

export function Privacy() {
  useTitle("Política de privacidad");
  return (
    <article className="page legal">
      <h1>Política de privacidad</h1><p className="muted">Versión {LEGAL_VERSION}</p>
      <h2>Responsable</h2><Seller />
      <h2>Qué datos usamos y para qué</h2>
      <p>Nombre, tipo y número de documento, correo, teléfono, direcciones de entrega e historial de pedidos. Los usamos para crear tu cuenta si la quieres, gestionar, facturar y entregar tus pedidos, avisarte de su estado, atender reclamos y cumplir obligaciones legales. Si entras con una cuenta externa, como la de Google, recibimos de ese servicio tu nombre, correo y foto de perfil; no vemos tu contraseña. No usamos tus datos para publicidad sin una autorización aparte.</p>
      <h2>Con quién los compartimos</h2>
      <p>Con la transportadora que entrega tu pedido y con los proveedores que alojan la tienda y envían los avisos (Supabase, Cloudflare, Resend, Google y WhatsApp). Algunos guardan o procesan datos fuera de Colombia. No vendemos tus datos.</p>
      <h2>Tus derechos</h2>
      <p>Según la Ley 1581 de 2012 puedes conocer, actualizar, corregir y pedir que eliminemos tus datos, solicitar prueba de tu autorización y revocarla. Escríbenos a los contactos de arriba. Respondemos consultas en máximo 10 días hábiles y reclamos en máximo 15 días hábiles. También puedes acudir a la Superintendencia de Industria y Comercio.</p>
      <h2>Cuánto tiempo los conservamos</h2>
      <p>Mientras tengas cuenta y, para los pedidos con o sin cuenta, durante el tiempo que exijan las normas contables, tributarias y de consumo. Si pides sin cuenta, guardamos cerca de un día un código derivado de tu dirección IP para evitar abusos.</p>
      <h2>Almacenamiento en tu navegador</h2>
      <p>Guardamos tu sesión y tu carrito para que la tienda funcione. Si compras sin cuenta y marcas la casilla, también guardamos en tu dispositivo tus datos de contacto y entrega, sin el documento; se borran si haces otro pedido sin marcarla. No usamos cookies de publicidad ni de seguimiento.</p>
    </article>
  );
}

export function Terms() {
  useTitle("Términos y cambios");
  return (
    <article className="page legal">
      <h1>Términos y cambios</h1><p className="muted">Versión {LEGAL_VERSION}</p>
      <h2>Quién vende</h2><Seller />
      <h2>Cómo funciona un pedido</h2>
      <p>Al hacer un pedido reservamos los productos y lo revisamos. La compra queda en firme cuando lo aprobamos y te avisamos. En la tienda no se cobra en línea: acordamos contigo el pago y la entrega. Puedes cancelar sin costo mientras el pedido esté por aprobar. No necesitas cuenta: si pides sin ella, consultas y cancelas tu pedido con su enlace privado.</p>
      <h2>Precios y envíos</h2>
      <p>Los precios están en pesos colombianos. El costo de envío aparece antes de confirmar o, si dice “por confirmar”, te lo informamos y debes aceptarlo antes de pagar. Enviamos a toda Colombia.</p>
      <h2>Derecho de retracto</h2>
      <p>En compras a distancia puedes retractarte dentro de los 5 días hábiles siguientes a la entrega, según el artículo 47 de la Ley 1480 de 2011, salvo las excepciones de esa norma. Devuelves el producto en las condiciones en que lo recibiste, asumes el transporte de la devolución y te reintegramos el dinero en el plazo legal.</p>
      <h2>Garantía</h2>
      <p>Todos los productos tienen la garantía legal de la Ley 1480 de 2011. Si algo llega defectuoso, escríbenos con tu número de pedido y fotos.</p>
      <h2>Reclamos</h2>
      <p>Escríbenos a los contactos de arriba. También puedes acudir a la <a href="https://www.sic.gov.co" target="_blank" rel="noopener noreferrer">Superintendencia de Industria y Comercio</a>.</p>
    </article>
  );
}
