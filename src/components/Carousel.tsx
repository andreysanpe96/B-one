import { useEffect, useRef, useState } from "react";
import type { CatalogItem } from "../lib/types";
import { ProductCard } from "./ui";

const EVERY = 4000;

/**
 * Fila de productos deslizable. Las flechas y el avance automático solo aplican si hay más productos de los que caben.
 * Se pausa con el cursor o el foco encima y se detiene del todo cuando la persona la mueve.
 */
export function Carousel({ items, label }: { items: CatalogItem[]; label: string }) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });
  useEffect(() => {
    const el = track.current!;
    const update = () => setEdge({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const size = new ResizeObserver(update);
    size.observe(el);
    return () => { el.removeEventListener("scroll", update); size.disconnect(); };
  }, [items]);
  const overflows = !(edge.start && edge.end);
  const [manual, setManual] = useState(false);
  useEffect(() => {
    if (manual || !overflows || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = track.current!, box = el.parentElement!;
    let visible = false;
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.5 });
    seen.observe(el);
    const timer = setInterval(() => {
      if (!visible || document.hidden || box.matches(":hover, :focus-within")) return;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 2) el.scrollTo({ left: 0 });
      else el.scrollBy({ left: stepOf(el) });
    }, EVERY);
    return () => { clearInterval(timer); seen.disconnect(); };
  }, [manual, overflows, items]);
  const move = (dir: 1 | -1) => {
    setManual(true);
    const el = track.current!, step = stepOf(el);
    el.scrollBy({ left: dir * step * Math.max(1, Math.floor(el.clientWidth / step + 0.05)) });
  };
  return (
    <div className="carousel" role="group" aria-label={label}>
      <ul ref={track} onTouchStart={() => setManual(true)} onWheel={(e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setManual(true); }}>{items.map((p) => <li key={p.id}><ProductCard p={p} /></li>)}</ul>
      {overflows && <>
        <button type="button" className="prev" aria-label="Productos anteriores" aria-disabled={edge.start} onClick={() => move(-1)}><Chevron /></button>
        <button type="button" className="next" aria-label="Productos siguientes" aria-disabled={edge.end} onClick={() => move(1)}><Chevron /></button>
      </>}
    </div>
  );
}

/** Distancia entre un producto y el siguiente. */
function stepOf(el: HTMLElement) {
  const [a, b] = el.children as unknown as HTMLElement[];
  return b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
}

const Chevron = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>;
