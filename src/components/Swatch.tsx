/** Muestra de color: el cuadro completo va relleno. Sin tono definido (Multicolor) usa cuatro. */
export function Swatch({ hex, name }: { hex: string | null; name: string }) {
  return (
    <svg className="swatch" viewBox="0 0 10 10" preserveAspectRatio="none" aria-hidden="true">
      {hex || name !== "Multicolor" ? <rect width="10" height="10" fill={hex ?? "#fff"} />
        : ["#c62828", "#f5c518", "#2e7d4f", "#1f5fbf"].map((c, i) => <rect key={c} x={(i % 2) * 5} y={i > 1 ? 5 : 0} width="5" height="5" fill={c} />)}
    </svg>
  );
}
