import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../lib/supabase";

export type Face = { id: string; name: string; to: string; path: string };

const SECONDS = 5;

const Photo = ({ name, to, path }: Face) => (
  <li><Link to={to}><img src={imageUrl(path)} alt="" decoding="async" /><span>{name}</span></Link></li>
);

/**
 * Fotos de la portada, una por marca, en movimiento continuo. La que sale por la izquierda vuelve a entrar por la derecha;
 * siempre se ve al menos una menos de las que hay, así ninguna marca aparece dos veces.
 * Se pausa con el cursor o el foco encima. Si la persona pidió menos movimiento, queda como fila deslizable.
 */
export function Strip({ faces }: { faces: Face[] }) {
  const list = useRef<HTMLUListElement>(null);
  const n = faces.length;
  const moving = n > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!moving) return;
    const ul = list.current!, duration = n * SECONDS * 1000;
    const runs = [...ul.children].map((li, i) => li.animate(
      [n - 1 - i, -1 - i].map((k) => ({ transform: `translateX(calc(var(--step) * ${k}))` })),
      { duration, iterations: Infinity, delay: -duration * (n - 1 - i) / n }));
    const pause = () => runs.forEach((r) => r.pause());
    const play = () => { if (!ul.matches(":hover, :focus-within")) runs.forEach((r) => r.play()); };
    // Con el teclado, la foto enfocada pasa al primer lugar para que se vea.
    const focus = (e: FocusEvent) => {
      pause();
      const i = [...ul.children].findIndex((li) => li.contains(e.target as Node));
      if ((e.target as Element).matches(":focus-visible")) runs.forEach((r) => { r.currentTime = duration * i / n; });
    };
    ul.addEventListener("mouseenter", pause);
    ul.addEventListener("mouseleave", play);
    ul.addEventListener("focusin", focus);
    ul.addEventListener("focusout", play);
    return () => {
      runs.forEach((r) => r.cancel());
      ul.removeEventListener("mouseenter", pause);
      ul.removeEventListener("mouseleave", play);
      ul.removeEventListener("focusin", focus);
      ul.removeEventListener("focusout", play);
    };
  }, [moving, n]);
  return (
    <div className={`strip n${Math.max(1, Math.min(3, moving ? n - 1 : n))}${moving ? " moving" : ""}`} role="group" aria-label="Nuestras marcas">
      <ul ref={list}>{faces.map((f) => <Photo key={f.id} {...f} />)}</ul>
    </div>
  );
}

/** Fotos fijas cortadas en diagonal, en filas que siempre llenan el ancho. */
export function Tiles({ faces }: { faces: Face[] }) {
  const cols = [3, 5, 6, 9].includes(faces.length) ? 3 : Math.min(4, faces.length);
  return <div className={`tiles c${cols}`}><ul>{faces.map((f) => <Photo key={f.id} {...f} />)}</ul></div>;
}
