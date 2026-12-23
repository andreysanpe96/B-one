import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Mark } from "../../components/Logo";
import { Tiles } from "../../components/Strip";
import { Failed, Loading, Message, Picture } from "../../components/ui";
import { backdrop, DEFAULT_HOME, facesOf, PARTS, PHOTO_HINTS, readHome, textOn, type Backdrop, type HomeStyle, type Part, type Shot } from "../../lib/home";
import { useStore } from "../../lib/store";
import { errorText, imageUrl, must, supabase } from "../../lib/supabase";
import type { Brand, Category } from "../../lib/types";
import { removeImage, uploadImage } from "../../lib/upload";
import { useAsync } from "../../lib/util";

const KINDS: [Backdrop["kind"], string][] = [["rayas", "Rayas"], ["liso", "Color liso"], ["foto", "Foto"]];
type Data = { home: HomeStyle; categories: Category[]; brands: Brand[]; shots: Shot[]; stamp: string };

/** Cómo se ve la portada de la tienda. */
export function AdminFront() {
  const { data, error, reload } = useAsync(async (): Promise<Data> => {
    const [settings, categories, brands, shots] = await Promise.all([
      must(supabase.from("store_settings").select("home").single()) as Promise<{ home: unknown }>,
      must(supabase.from("categories").select("*").eq("active", true).order("position")) as Promise<Category[]>,
      must(supabase.from("brands").select("*").eq("active", true).order("position").order("name")) as Promise<Brand[]>,
      must(supabase.from("catalog").select("brand_id,category_slug,image_path,featured").eq("active", true).order("created_at", { ascending: false })) as Promise<Shot[]>,
    ]);
    return { home: readHome(settings.home), categories, brands, shots, stamp: crypto.randomUUID() };
  }, []);
  const [saved, setSaved] = useState(false);
  if (error) return <Failed error={error} retry={reload} />;
  if (!data) return <Loading />;
  return <Front key={data.stamp} data={data} saved={saved} onEdit={() => setSaved(false)} onSaved={() => { setSaved(true); reload(); }} />;
}

/** Bloque de la pantalla: encabezado que dice qué cambia y, debajo, sus controles. */
function Block({ title, about, note, children }: { title: string; about: string; note?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="block" aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2>{note && <b>{note}</b>}<p>{about}</p></header>
      <div>{children}</div>
    </section>
  );
}

function Front({ data, saved, onEdit: edited, onSaved }: { data: Data; saved: boolean; onEdit: () => void; onSaved: () => void }) {
  const { setHome } = useStore();
  const [draft, setDraft] = useState(data.home);
  const [files, setFiles] = useState<Partial<Record<Part, { file: File; url: string }>>>({});
  const [on, setOn] = useState(() => new Set(data.categories.filter((c) => c.on_home).map((c) => c.id)));
  const [rows, setRows] = useState(() => new Set(data.categories.filter((c) => c.home_products).map((c) => c.id)));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const onEdit = () => { setMsg(""); edited(); };
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const { categoryFaces } = facesOf(data.brands, data.categories, data.shots);
  const shown = categoryFaces.filter((f) => on.has(f.id));
  const flip = (set: typeof setOn, id: string) => { set((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }); onEdit(); };
  const marked = (set: Set<string>) => `${set.size} de ${data.categories.length} marcadas`;
  const productsOf = (c: Category) => data.shots.filter((s) => s.category_slug === c.slug);
  const edit = (p: Part, x: Partial<Backdrop>) => { setDraft((d) => ({ ...d, [p]: { ...d[p], ...x } })); onEdit(); };
  const photo = (p: Part) => files[p]?.url ?? (draft[p].image ? imageUrl(draft[p].image) : undefined);
  const choose = (p: Part, file?: File) => {
    if (!file) return;
    const url = URL.createObjectURL(file); urls.current.push(url);
    setFiles((f) => ({ ...f, [p]: { file, url } })); edit(p, { kind: "foto" });
  };
  const save = async () => {
    const parts = Object.keys(PARTS) as Part[];
    const empty = parts.find((p) => draft[p].kind === "foto" && !photo(p));
    if (empty) return setMsg(`Elige la foto para: ${PARTS[empty]}.`);
    setBusy(true); setMsg("");
    const uploaded: string[] = [];
    try {
      const home = structuredClone(draft);
      for (const p of parts) {
        if (home[p].kind !== "foto") home[p].image = null;
        else if (files[p]) { home[p].image = await uploadImage(files[p].file, "portada", 2000); uploaded.push(home[p].image!); }
      }
      await must(supabase.from("store_settings").update({ home }).eq("id", true).select("id").single());
      // Desde aquí las fotos nuevas ya están en uso.
      uploaded.length = 0;
      setHome(home);
      for (const [field, chosen] of [["on_home", on], ["home_products", rows]] as const) for (const v of [true, false]) {
        const ids = data.categories.filter((c) => c[field] !== v && chosen.has(c.id) === v).map((c) => c.id);
        if (ids.length) await must(supabase.from("categories").update({ [field]: v }).in("id", ids).select("id"));
      }
      const kept = parts.map((p) => home[p].image);
      for (const p of parts) { const old = data.home[p].image; if (old && !kept.includes(old)) await removeImage(old); }
      onSaved();
    } catch (err) {
      for (const path of uploaded) await removeImage(path);
      setMsg(errorText(err)); setBusy(false);
    }
  };

  return (
    <div className="page front">
      <h1>Portada de la tienda</h1>
      {saved && <Message kind="ok">Portada guardada. <Link to="/">Ver la tienda</Link></Message>}

      <Block title="Fondos" about="El color o la foto que va detrás del texto en tres partes de la tienda.">
        <div className="backs">{(Object.keys(PARTS) as Part[]).map((p) => {
          const bg = draft[p], look = backdrop(bg, photo(p));
          return (
            <fieldset key={p}>
              <legend>{PARTS[p]}</legend>
              <div {...look} className={`sample ${look.className}`} aria-hidden="true"><Mark /><span>Así se lee el texto</span></div>
              <div className="chips" role="group" aria-label="Tipo de fondo">{KINDS.map(([k, t]) => <button key={k} type="button" aria-pressed={bg.kind === k} onClick={() => edit(p, { kind: k })}>{t}</button>)}</div>
              {bg.kind === "foto"
                ? <><label className="upload"><span>{photo(p) ? "Cambiar foto" : "Elegir foto"}</span><small>{PHOTO_HINTS[p].size}</small>
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(e) => { choose(p, e.target.files?.[0]); e.target.value = ""; }} /></label>
                  <small><b>Medidas: {PHOTO_HINTS[p].size}</b> (ancho × alto), en JPG, PNG o WebP de hasta 20 MB. {PHOTO_HINTS[p].tip}</small></>
                : <div className="inks">
                    <label><input type="color" value={bg.a} onChange={(e) => edit(p, { a: e.target.value })} /><span>{bg.kind === "rayas" ? "Raya 1" : "Color"}</span></label>
                    {bg.kind === "rayas" && <label><input type="color" value={bg.b} onChange={(e) => edit(p, { b: e.target.value })} /><span>Raya 2</span></label>}
                  </div>}
              {textOn(bg).ratio < 4.5 && <p className="warn">El texto se leería mal. Usa dos colores más parecidos entre sí.</p>}
              <button type="button" className="link" onClick={() => edit(p, DEFAULT_HOME[p])}>Volver al original</button>
            </fieldset>);
        })}</div>
      </Block>

      <Block title="Compra por categoría" note={marked(on)} about="Las fotos que van debajo de B'ONE. Cada una lleva a su categoría en el catálogo.">
        <ul className="picks">{data.categories.map((c) => {
          const face = categoryFaces.find((f) => f.id === c.id);
          return (
            <li key={c.id}><label className="check"><input type="checkbox" checked={on.has(c.id)} onChange={() => flip(setOn, c.id)} />
              <Picture path={face?.path} alt="" /><span>{c.name}{!face && <small>Saldrá cuando tenga un producto con foto</small>}</span></label></li>);
        })}</ul>
        <div className="preview"><h3>Vista previa</h3>
        {shown.length > 0 ? <div inert><Tiles faces={shown} /></div> : <p className="muted">Sin categorías, esta sección no aparece en la portada.</p>}</div>
      </Block>

      <Block title="Filas de productos" note={marked(rows)} about="Los productos que van después de “Lo más nuevo”, con una fila por cada categoría que marques.">
        <ul className="picks">{data.categories.map((c) => {
          const n = productsOf(c).length;
          return (
            <li key={c.id}><label className="check"><input type="checkbox" checked={rows.has(c.id)} onChange={() => flip(setRows, c.id)} />
              <span>{c.name}<small>{n === 0 ? "Saldrá cuando tenga productos" : n === 1 ? "1 producto" : `${n} productos`}</small></span></label></li>);
        })}</ul>
        <p className="muted">En cada fila salen hasta 12 productos: primero los que tienen marcado “Primero en su marca” y luego los más recientes.</p>
        <div className="preview"><h3>Vista previa</h3>
        {data.categories.some((c) => rows.has(c.id) && productsOf(c).length > 0)
          ? <ul className="rowsample">{data.categories.filter((c) => rows.has(c.id) && productsOf(c).length > 0).map((c) => (
              <li key={c.id}><b>{c.name}</b><div>{[...productsOf(c)].sort((a, b) => Number(b.featured) - Number(a.featured)).slice(0, 12).map((s, i) => <Picture key={i} path={s.image_path} alt="" />)}</div></li>))}</ul>
          : <p className="muted">Marca una categoría para ver cómo quedaría.</p>}</div>
      </Block>

      <div className="savebar">{msg && <p className="warn" role="alert">{msg}</p>}<button type="button" className="btn" disabled={busy} onClick={save}>{busy ? "Guardando…" : "Guardar portada"}</button></div>
    </div>
  );
}
