/** Igual que private.clean_barcode en la base de datos: sin espacios, y un UPC leído como EAN de 13 (con un 0 delante) queda en 12. */
export const cleanCode = (raw: string) => raw.replace(/\s/g, "").replace(/^0(\d{12})$/, "$1");
export const validCode = (code: string) => /^[0-9A-Za-z._/+-]{4,48}$/.test(code);
