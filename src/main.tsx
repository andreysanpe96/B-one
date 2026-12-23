import "@fontsource-variable/archivo/wdth.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { StoreProvider } from "./lib/store";
import "./styles.css";

// Si se publicó una versión nueva con la tienda abierta, los archivos viejos ya no existen: recarga una sola vez.
window.addEventListener("vite:preloadError", (e) => {
  const key = "bone-recarga", last = Number(sessionStorage.getItem(key) ?? 0);
  if (Date.now() - last < 60_000) return;
  e.preventDefault();
  sessionStorage.setItem(key, String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode><ErrorBoundary><BrowserRouter><StoreProvider><App /></StoreProvider></BrowserRouter></ErrorBoundary></StrictMode>,
);
