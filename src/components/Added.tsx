import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStore } from "../lib/store";
import { cop } from "../lib/util";
import { CHECK, CLOSE, Icon } from "./Icon";
import { Picture } from "./ui";

/** Aviso bajo la bolsa al agregar un producto. Se va solo, salvo que tenga encima el puntero o el foco. */
export function Added() {
  const { notice, announce, count } = useStore();
  const { pathname } = useLocation();
  const [held, setHeld] = useState(false);
  useEffect(() => { announce(null); }, [pathname]);
  useEffect(() => {
    if (!notice) return setHeld(false);
    if (held) return;
    const t = setTimeout(() => announce(null), 5000);
    return () => clearTimeout(t);
  }, [notice, held]);
  return (
    <div className="addedbox" role="status">
      {notice && (
        <div key={notice.at} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <p><Icon d={CHECK} />Agregado al carrito</p>
          <Picture path={notice.path} alt="" />
          <span><strong>{notice.name}</strong>{notice.detail && <small>{notice.detail}</small>}<b>{notice.quantity > 1 && `${notice.quantity} × `}{cop(notice.price)}</b></span>
          <footer><small>{count === 1 ? "1 producto" : `${count} productos`} en total</small><Link className="btn small" to="/carrito">Ver carrito</Link></footer>
          <button type="button" className="shut" aria-label="Cerrar aviso" onClick={() => announce(null)}><Icon d={CLOSE} /></button>
        </div>)}
    </div>
  );
}
