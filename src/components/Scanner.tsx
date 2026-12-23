import { useEffect, useRef, useState } from "react";

const REPEAT_MS = 2000;

/** Lee códigos de barras con la cámara. El mismo código solo cuenta otra vez después de sacarlo de la imagen. */
export default function Scanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const send = useRef(onCode);
  send.current = onCode;
  const [state, setState] = useState<"abriendo" | "lista" | string>("abriendo");
  useEffect(() => {
    let live = true, stop = () => {}, last = "", seen = 0;
    (async () => {
      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat: F, DecodeHintType: H }] = await Promise.all([import("@zxing/browser"), import("@zxing/library")]);
        if (!live) return;
        const reader = new BrowserMultiFormatReader(new Map<number, unknown>([
          [H.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF]], [H.TRY_HARDER, true]]), { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 120 });
        const controls = await reader.decodeFromConstraints(
          { audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } }, video.current!, (result) => {
            if (!live || !result) return;
            const code = result.getText(), now = Date.now();
            if (code !== last || now - seen > REPEAT_MS) { navigator.vibrate?.(60); send.current(code); }
            last = code; seen = now;
          });
        stop = () => controls.stop();
        if (live) setState("lista"); else stop();
      } catch (err) {
        if (!live) return;
        const name = (err as Error).name;
        setState(name === "NotAllowedError" ? "No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para esta página."
          : name === "NotFoundError" || name === "OverconstrainedError" ? "No encontramos una cámara en este equipo." : "No pudimos abrir la cámara. Cierra otras apps que la usen e inténtalo de nuevo.");
      }
    })();
    return () => { live = false; stop(); };
  }, []);
  const failed = state !== "abriendo" && state !== "lista";
  return (
    <div className="scanner">
      {failed ? <p className="warn" role="alert">{state}</p> : <><video ref={video} muted playsInline aria-label="Imagen de la cámara" /><p role="status">{state === "abriendo" ? "Abriendo la cámara…" : "Apunta al código. Para contar otra unidad igual, aparta la cámara y vuelve a apuntar."}</p></>}
      <button type="button" className="btn small ghost" onClick={onClose}>Cerrar cámara</button>
    </div>
  );
}
