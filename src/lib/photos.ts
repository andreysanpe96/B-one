type Shot = { path: string; color: string | null; position: number };
type Tinted = { color: string; stock: number; active: boolean };

/** Fotos de un color: las suyas y después las generales. Si no hay ninguna, todas las del producto. */
export function photosFor<T extends Shot>(images: T[], color?: string): T[] {
  const all = [...images].sort((a, b) => a.position - b.position);
  const fit = [...all.filter((i) => i.color !== null && i.color === color), ...all.filter((i) => i.color === null)];
  return fit.length ? fit : all;
}

/** Color con el que se abre un producto: el de la foto principal si tiene stock; si no, el primero disponible. */
export function firstColor(images: Shot[], variants: Tinted[]): string {
  const on = variants.filter((v) => v.active), stocked = on.filter((v) => v.stock > 0);
  const main = [...images].sort((a, b) => a.position - b.position)[0]?.color;
  return (stocked.find((v) => v.color === main) ?? stocked[0] ?? on[0])?.color ?? "";
}
