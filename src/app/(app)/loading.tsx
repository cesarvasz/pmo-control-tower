// Lo que se ve en el área de contenido mientras se abre otra página del menú (el menú y la barra superior siguen a la vista).
// En producción las páginas suelen estar precargadas y esto ni se alcanza a ver; sirve cuando la página tarda en llegar.
import { Loader } from "@/components/ui";

export default function Cargando() {
  return <Loader texto="Abriendo…" />;
}
