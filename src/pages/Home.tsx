import { Link } from "react-router-dom";
import { Carousel } from "../components/Carousel";
import { Mark } from "../components/Logo";
import { Strip, Tiles } from "../components/Strip";
import { Empty, Failed, Loading, Picture, ProductCard } from "../components/ui";
import { useStore } from "../lib/store";
import { CARD, imageUrl, must, supabase } from "../lib/supabase";
import type { Brand, CatalogItem, Category } from "../lib/types";
import { cop, useAsync, useTitle, waLink } from "../lib/util";

const catalog = () => supabase.from("catalog").select(CARD).eq("active", true);

async function load() {
  const [brands, categories, latest, offers, photos] = await Promise.all([
    must(supabase.from("brands").select("*").eq("active", true).order("position").order("name")) as Promise<Brand[]>,
    must(supabase.from("categories").select("*").eq("active", true).order("position")) as Promise<Category[]>,
    must(catalog().order("created_at", { ascending: false }).limit(5)) as Promise<CatalogItem[]>,
    must(catalog().gt("discount_percent", 0).order("discount_percent", { ascending: false }).limit(12)) as Promise<CatalogItem[]>,
    must(supabase.from("catalog").select("category_slug,image_path").eq("active", true).not("image_path", "is", null)
      .order("created_at", { ascending: false })) as Promise<{ category_slug: string; image_path: string }[]>,
  ]);
  const products = await Promise.all(brands.map((b) => must(
    catalog().eq("brand_id", b.id)
      .order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(12)) as Promise<CatalogItem[]>));
  return { brands, categories, latest, offers, photos, sections: brands.map((brand, i) => ({ brand, products: products[i] })) };
}

export function Home() {
  useTitle();
  const { data, error, reload } = useAsync(load, []);
  const stocked = data?.sections.filter((s) => s.products.length > 0) ?? [];
  const upcoming = data?.sections.filter((s) => s.products.length === 0) ?? [];
  // Portada: una foto por marca con productos.
  const faces = stocked.flatMap(({ brand, products }) => {
    const path = products.find((p) => p.image_path)?.image_path;
    return path ? [{ id: brand.id, name: brand.name, to: `/marca/${brand.slug}`, path }] : [];
  });
  // Categorías con productos; si se puede, con una foto que no esté ya en la portada.
  const shown = new Set(faces.map((f) => f.path));
  const categories = data?.categories.flatMap((c) => {
    const own = data.photos.filter((p) => p.category_slug === c.slug);
    const path = (own.find((p) => !shown.has(p.image_path)) ?? own[0])?.image_path;
    return path ? [{ id: c.id, name: c.name, to: `/catalogo?categoria=${c.slug}`, path }] : [];
  }) ?? [];
  return (
    <>
      {!error && data?.brands.length !== 0 && (
        <nav className="logos" aria-label="Marcas">
          {data?.brands.map((b) => (
            <Link key={b.id} to={`/marca/${b.slug}`}>
              {b.logo_path ? <img src={imageUrl(b.logo_path)} alt={b.name} decoding="async" /> : b.name}
            </Link>
          ))}
        </nav>
      )}
      <section className={faces.length > 0 ? "hero stripes cuts" : "hero stripes"}>
        <div className="intro">
          <h1 aria-label="B'ONE"><Mark /><i />ONE</h1>
          <p>Ropa, calzado y accesorios de varias marcas, con envío a toda Colombia.</p>
          <Link className="btn" to="/catalogo">Ver el catálogo</Link>
        </div>
        {faces.length > 0 && <Strip faces={faces} />}
      </section>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : (
        <>
          {categories.length > 0 && (
            <section className="band cats" aria-labelledby="h-categorias">
              <h2 id="h-categorias">Compra por categoría</h2>
              <Tiles faces={categories} />
            </section>
          )}
          {data.brands.length === 0 && <Empty title="Estamos preparando la tienda"><p>Muy pronto verás aquí nuestras marcas.</p></Empty>}
          {data.latest.length > 0 && (
            <section className="band" aria-labelledby="h-nuevo">
              <div className="bandhead"><h2 id="h-nuevo">Lo más nuevo</h2><Link to="/catalogo">Ver todos los productos</Link></div>
              <div className={data.latest.length === 5 ? "grid lead" : "grid"}>{data.latest.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            </section>
          )}
          {data.offers.length > 0 && (
            <section className="band fog" aria-labelledby="h-ofertas">
              <div className="bandhead"><h2 id="h-ofertas">Con descuento</h2></div>
              <Carousel items={data.offers} label="Productos con descuento" />
            </section>
          )}
          {stocked.map(({ brand, products }) => (
            <section className="band brand" key={brand.id} aria-labelledby={`m-${brand.slug}`}>
              <div className="brandhead">
                {brand.logo_path && <Picture path={brand.logo_path} alt="" className="brandlogo" />}
                <h2 id={`m-${brand.slug}`}>{brand.name}</h2>
                {brand.description && <p>{brand.description}</p>}
                <Link to={`/marca/${brand.slug}`}>Ver todo {brand.name}</Link>
              </div>
              <Carousel items={products} label={`Productos de ${brand.name}`} />
            </section>
          ))}
          {upcoming.length > 0 && (
            <section className="band soon" aria-labelledby="h-pronto">
              <h2 id="h-pronto">Marcas que llegan pronto</h2>
              <ul>{upcoming.map(({ brand }) => <li key={brand.id}><b>{brand.name}</b>{brand.description && <span>{brand.description}</span>}</li>)}</ul>
            </section>
          )}
        </>
      )}
      <HowItWorks />
      <Questions />
    </>
  );
}

/** Los pasos y las respuestas resumen lo que dicen los Términos: si cambian allá, cambian aquí. */
function HowItWorks() {
  return (
    <section className="band how stripes" aria-labelledby="h-pasos">
      <h2 id="h-pasos">Pides aquí y pagas cuando aprobamos tu pedido</h2>
      <ol>
        <li><h3>Haces tu pedido</h3><p>Eliges talla y color, y nos dejas la dirección. Reservamos los productos.</p></li>
        <li><h3>Lo revisamos</h3><p>Te avisamos cuando esté aprobado. Hasta entonces puedes cancelarlo sin costo.</p></li>
        <li><h3>Acordamos el pago</h3><p>Te escribimos para coordinar el pago y la entrega. En la tienda no se cobra en línea.</p></li>
        <li><h3>Lo enviamos</h3><p>Ves el estado de tu pedido en tu cuenta hasta que lo recibes.</p></li>
      </ol>
    </section>
  );
}

function Questions() {
  const { settings: s } = useStore();
  const fee = s?.shipping_fee_cop, free = s?.free_shipping_from_cop;
  return (
    <section className="band faq" aria-labelledby="h-dudas">
      <div>
        <h2 id="h-dudas">Envíos, cambios y garantía</h2>
        {(s?.whatsapp_number || s?.contact_email) && <p>¿Tienes otra duda? {s.whatsapp_number
          ? <a href={waLink(s.whatsapp_number, "Hola, tengo una pregunta sobre la tienda.")} target="_blank" rel="noopener noreferrer">Escríbenos por WhatsApp</a>
          : <a href={`mailto:${s.contact_email}`}>Escríbenos por correo</a>}</p>}
      </div>
      <div>
        <details><summary>¿Cuánto cuesta el envío?</summary>
          <p>{fee == null ? "Te confirmamos el costo antes de que pagues." : fee === 0 ? "El envío es gratis." : `El envío cuesta ${cop(fee)}.`}{free != null && fee !== 0 && ` Es gratis en compras desde ${cop(free)}.`} Enviamos a toda Colombia.</p></details>
        <details><summary>¿Puedo devolver un producto?</summary>
          <p>Sí. Tienes 5 días hábiles desde la entrega para retractarte, salvo las excepciones de la ley. Lo devuelves como lo recibiste y pagas el transporte de la devolución.</p></details>
        <details><summary>¿Qué pasa si llega defectuoso?</summary>
          <p>Todos los productos tienen garantía legal. Escríbenos con tu número de pedido y fotos.</p></details>
        <p><Link to="/terminos">Leer los términos completos</Link></p>
      </div>
    </section>
  );
}
