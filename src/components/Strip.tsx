import { useEffect, useRef, type CSSProperties } from "react";
import { Chevron } from "./Chevron";
import { Link } from "react-router-dom";
import type { Face } from "../lib/home";
import { imageUrl } from "../lib/supabase";

const SECONDS = 5;

const Photo = ({ name, to, path, logo }: Face) => (
  <li><Link to={to}><img src={imageUrl(path)} alt="" decoding="async" /><span>{logo && <i><img src={imageUrl(logo)} alt="" decoding="async" /></i>}<b>{name}</b></span></Link></li>
);

/**
 * Fotos de la portada, una por marca, en movimiento continuo. La que sale por la izquierda vuelve a entrar por la derecha;
 * siempre se ve al menos una menos de las que hay, así ninguna marca aparece dos veces.
 * Se pausa con el cursor o el foco encima. Si la persona pidió menos movimiento, queda como fila deslizable.
 */
export function Strip({ faces }: { faces: Face[] }) {
  const list = useRef<HTMLUListElement>(null);
  const n = faces.length;
  const runs = useRef<Animation[]>([]);
  const moving = n > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!moving) return;
    const ul = list.current!, duration = n * SECONDS * 1000;
    const all = [...ul.children].map((li, i) => li.animate(
      [n - 1 - i, -1 - i].map((k) => ({ transform: `translateX(calc(var(--step) * ${k}))` })),
      { duration, iterations: Infinity, delay: -duration * (n - 1 - i) / n }));
    runs.current = all;
    const pause = () => all.forEach((r) => r.pause());
    const play = () => { if (!ul.matches(":hover, :focus-within")) all.forEach((r) => r.play()); };
    // Con el teclado, la foto enfocada pasa al primer lugar para que se vea.
    const focus = (e: FocusEvent) => {
      pause();
      const i = [...ul.children].findIndex((li) => li.contains(e.target as Node));
      if ((e.target as Element).matches(":focus-visible")) all.forEach((r) => { r.currentTime = duration * i / n; });
    };
    ul.addEventListener("mouseenter", pause);
    ul.addEventListener("mouseleave", play);
    ul.addEventListener("focusin", focus);
    ul.addEventListener("focusout", play);
    return () => {
      all.forEach((r) => r.cancel());
      ul.removeEventListener("mouseenter", pause);
      ul.removeEventListener("mouseleave", play);
      ul.removeEventListener("focusin", focus);
      ul.removeEventListener("focusout", play);
    };
  }, [moving, n]);
  /** Avanza o retrocede una foto, con un desplazamiento corto. */
  const move = (dir: 1 | -1) => {
    if (!moving) { list.current!.scrollBy({ left: dir * list.current!.clientWidth / 2 }); return; }
    const step = SECONDS * 1000, loop = n * step, began = performance.now();
    // Una vuelta completa se ve igual y evita tiempos negativos al retroceder.
    if (Number(runs.current[0]?.currentTime ?? 0) < step) runs.current.forEach((r) => { r.currentTime = Number(r.currentTime ?? 0) + loop; });
    let done = 0;
    const tick = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - began) / 350)), at = step * k * (2 - k);
      runs.current.forEach((r) => { r.currentTime = Number(r.currentTime ?? 0) + dir * (at - done); });
      done = at;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  return (
    <div className={`strip n${Math.max(1, Math.min(3, moving ? n - 1 : n))}${moving ? " moving" : ""}`} role="group" aria-label="Nuestras marcas">
      <ul ref={list}>{faces.map((f) => <Photo key={f.id} {...f} />)}</ul>
      {n > 1 && <>
        <button type="button" className="arrow prev" aria-label="Marca anterior" onClick={() => move(-1)}><Chevron /></button>
        <button type="button" className="arrow next" aria-label="Marca siguiente" onClick={() => move(1)}><Chevron /></button>
      </>}
    </div>
  );
}

/** Fotos fijas cortadas en diagonal, en filas que siempre llenan el ancho. En computador, hasta ocho en una sola fila. */
export function Tiles({ faces }: { faces: Face[] }) {
  const n = faces.length;
  const cols = [n === 4 ? 2 : Math.min(3, n), [3, 5, 6, 9].includes(n) ? 3 : Math.min(4, n), n <= 8 ? n : Math.ceil(n / 2)];
  return <div className="tiles" style={{ "--s": cols[0], "--m": cols[1], "--l": cols[2] } as CSSProperties}><ul>{faces.map((f) => <Photo key={f.id} {...f} />)}</ul></div>;
}
