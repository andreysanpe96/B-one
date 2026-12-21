import { Link } from "react-router-dom";
import { Empty, Failed, Loading, Picture, ProductCard } from "../components/ui";
import { must, supabase } from "../lib/supabase";
import type { Brand, CatalogItem, Category } from "../lib/types";
import { useAsync, useTitle } from "../lib/util";

async function load() {
  const [brands, categories] = await Promise.all([
    must(supabase.from("brands").select("*").eq("active", true).order("position").order("name")) as Promise<Brand[]>,
    must(supabase.from("categories").select("*").eq("active", true).order("position")) as Promise<Category[]>,
  ]);
  const products = await Promise.all(brands.map((b) => must(
    supabase.from("catalog").select("*").eq("brand_id", b.id).eq("active", true)
      .order("featured", { ascending: false }).order("created_at", { ascending: false }).limit(4)) as Promise<CatalogItem[]>));
  return { categories, sections: brands.map((brand, i) => ({ brand, products: products[i] })) };
}

export function Home() {
  useTitle();
  const { data, error, reload } = useAsync(load, []);
  return (
    <>
      <section className="hero">
        <h1 aria-label="B'ONE">B<i />ONE</h1>
        <div><p>Las marcas que te gustan, en un solo lugar. Haz tu pedido y te confirmamos por correo.</p><Link className="btn" to="/catalogo">Ver el catálogo</Link></div>
      </section>
      {error ? <Failed error={error} retry={reload} /> : !data ? <Loading /> : (
        <>
          <nav className="chips" aria-label="Categorías">
            {data.categories.map((c) => <Link key={c.id} to={`/catalogo?categoria=${c.slug}`}>{c.name}</Link>)}
          </nav>
          {data.sections.length === 0 && <Empty title="Estamos preparando la tienda"><p>Muy pronto verás aquí nuestras marcas.</p></Empty>}
          {data.sections.map(({ brand, products }) => (
            <section className="brand" key={brand.id} aria-labelledby={`m-${brand.slug}`}>
              <div className="tag">
                {brand.logo_path && <Picture path={brand.logo_path} alt={`Logo de ${brand.name}`} className="brandlogo" />}
                <h2 id={`m-${brand.slug}`}>{brand.name}</h2>
                {brand.description && <p>{brand.description}</p>}
                <Link to={`/marca/${brand.slug}`}>Ver todo {brand.name}</Link>
              </div>
              <div className="grid">{products.length ? products.map((p) => <ProductCard key={p.id} p={p} />) : <p className="muted">Pronto tendremos productos de esta marca.</p>}</div>
            </section>
          ))}
        </>
      )}
    </>
  );
}
