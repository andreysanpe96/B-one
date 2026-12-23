import { useEffect, useRef, type ReactNode } from "react";

/** Ventana de resultado. Se cierra con Escape o con los botones que reciba. */
export function Modal({ kind, title, children, actions, onClose }: { kind: "ok" | "error"; title: string; children?: ReactNode; actions: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current!.open) ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className={`modal ${kind}`} aria-labelledby="modal-titulo" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={kind === "ok" ? "M5 12.5l4.5 4.5L19 7.5" : "M7 7l10 10M17 7L7 17"} fill="none" stroke="currentColor" strokeWidth="2.5" /></svg>
      <h2 id="modal-titulo">{title}</h2>
      {children}
      <div className="actions">{actions}</div>
    </dialog>
  );
}
