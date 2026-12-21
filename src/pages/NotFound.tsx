import { Link } from "react-router-dom";
import { Empty } from "../components/ui";
import { useTitle } from "../lib/util";

export function NotFound() {
  useTitle("No encontrado");
  return <Empty title="No encontramos esta página"><Link className="btn" to="/catalogo">Ver el catálogo</Link></Empty>;
}
