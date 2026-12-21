import { Component, type ReactNode } from "react";

/** Evita la pantalla en blanco si algo falla al dibujar. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="empty"><h1>Algo falló en esta página</h1><p>Tu carrito sigue guardado.</p><button className="btn" onClick={() => window.location.reload()}>Recargar</button></main>;
  }
}
