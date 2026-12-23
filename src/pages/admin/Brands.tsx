import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Empty, Failed, Field, Loading, Message, Picture } from "../../components/ui";
import { SECTIONS } from "../../lib/menu";
import { errorText, must, supabase } from "../../lib/supabase";
import type { Brand, Category } from "../../lib/types";
import { removeImage, uploadImage } from "../../lib/upload";
import { slugify, useAsync } from "../../lib/util";
import { PANEL } from "../../lib/paths";

export function AdminBrands() {
  const [edit, setEdit] = useState<Partial<Brand> | null>(null);
  const [msg, setMsg] = useState("");
  const { data, error, reload } = useAsync(async () => (await must(supabase.from("brands").select("*").order("position").order("name"))) as Brand[], []);
  const remove = async (b: Brand) => {
    if (!window.confirm(`¿Borrar la marca ${b.name}? No se puede deshacer.`)) return;
    const { error } = await supabase.from("brands").delete().eq("id", b.id);
    if (error) setMsg(errorText(error)); else { if (b.logo_path) await removeImage(b.logo_path); setMsg(""); reload(); }
  };
  return (
    <div className="page">
      <div className="pagehead"><h1>Marcas</h1><button className="btn small" onClick={() => setEdit({ active: true, position: data?.length ?? 0 })}>Nueva marca</button></div>
      <Message>{msg}</Message>
      {edit && <BrandForm key={edit.id ?? "nueva"} brand={edit} close={(saved) => { setEdit(null); if (saved) reload(); }} />}
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : data.length === 0 ? <Empty title="Aún no hay marcas"><p>Crea la primera: cada marca tendrá su propia sección en la tienda.</p></Empty> :
        <ul className="lines">{data.map((b) => (
          <li key={b.id}><Picture path={b.logo_path} alt={`Logo de ${b.name}`} className="contain" />
            <div><strong>{b.name}</strong>{!b.active && <small className="warn">Oculta</small>}<Link to={`${PANEL}/productos?marca=${b.id}`}>Ver productos</Link></div>
            <span className="actions"><button className="btn small ghost" onClick={() => setEdit(b)}>Editar</button><button className="link" onClick={() => remove(b)}>Borrar</button></span></li>))}</ul>}
    </div>
  );
}

function BrandForm({ brand, close }: { brand: Partial<Brand>; close: (saved?: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const name = String(f.get("name")).trim();
    const file = f.get("logo") as File;
    setBusy(true); setError("");
    let uploaded: string | null = null;
    try {
      if (file?.size) uploaded = await uploadImage(file, "marcas", 800);
      const row = { name, slug: brand.slug ?? slugify(name), description: String(f.get("description")).trim(), position: Number(f.get("position")) || 0, active: f.get("active") === "on", ...(uploaded ? { logo_path: uploaded } : {}) };
      await must(brand.id ? supabase.from("brands").update(row).eq("id", brand.id).select("id").single() : supabase.from("brands").insert(row).select("id").single());
      if (uploaded && brand.logo_path) await removeImage(brand.logo_path);
      close(true);
    } catch (err) {
      if (uploaded) await removeImage(uploaded);
      setError(errorText(err)); setBusy(false);
    }
  };
  return (
    <form className="form panel" onSubmit={submit}>
      <h2>{brand.id ? `Editar ${brand.name}` : "Nueva marca"}</h2>
      <Message>{error}</Message>
      <Field label="Nombre"><input name="name" required maxLength={60} defaultValue={brand.name} /></Field>
      <Field label="Descripción"><textarea name="description" maxLength={500} rows={2} defaultValue={brand.description} /></Field>
      {brand.logo_path && <Picture path={brand.logo_path} alt="Logo actual" className="brandlogo" />}
      <Field label={brand.logo_path ? "Cambiar logo" : "Logo"} hint="JPG, PNG o WebP. Mejor oscuro, con fondo transparente o blanco y sin márgenes. En la portada sale en gris."><input name="logo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" /></Field>
      <Field label="Orden en la página" hint="Los números menores aparecen primero."><input name="position" type="number" min={0} max={999} defaultValue={brand.position} /></Field>
      <label className="check"><input name="active" type="checkbox" defaultChecked={brand.active} /><span>Visible en la tienda</span></label>
      <div className="actions"><button className="btn" disabled={busy}>{busy ? "Guardando…" : "Guardar marca"}</button><button type="button" className="btn ghost" onClick={() => close()}>Cancelar</button></div>
    </form>
  );
}

export function AdminCategories() {
  const [msg, setMsg] = useState("");
  const { data, error, reload } = useAsync(async () => (await must(supabase.from("categories").select("*").order("position").order("name"))) as Category[], []);
  const run = async (q: PromiseLike<{ error: unknown }>) => { const { error } = await q; setMsg(error ? errorText(error) : ""); reload(); return !error; };
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const name = String(new FormData(form).get("name")).trim();
    if (await run(supabase.from("categories").insert({ name, slug: slugify(name), position: (data?.at(-1)?.position ?? 0) + 1 }))) form.reset();
  };
  return (
    <div className="page narrow">
      <h1>Categorías</h1>
      <p className="muted">El grupo define en qué parte del menú superior aparece cada una.</p>
      <Message>{msg}</Message>
      <form className="inline" onSubmit={add}><Field label="Nueva categoría"><input name="name" required maxLength={60} /></Field><button className="btn">Agregar</button></form>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> :
        <ul className="rows plain">{data.map((c) => (
          <li key={c.id}><b>{c.name}</b>
            <label className="check"><input type="checkbox" checked={c.active} onChange={(e) => run(supabase.from("categories").update({ active: e.target.checked }).eq("id", c.id))} /><span>Visible</span></label>
            <select aria-label={`Grupo de ${c.name} en el menú`} value={c.section ?? ""} onChange={(e) => run(supabase.from("categories").update({ section: e.target.value || null }).eq("id", c.id))}><option value="">Sin grupo</option>{Object.entries(SECTIONS).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
            <button className="link" onClick={() => window.confirm(`¿Borrar ${c.name}?`) && run(supabase.from("categories").delete().eq("id", c.id))}>Borrar</button></li>))}</ul>}
    </div>
  );
}
