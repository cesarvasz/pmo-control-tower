"use client";

// Abre la ventana del Status Card cuando la dirección trae ?statusCard=<id de board>, en cualquier página de la app (lo monta el
// layout). Así un enlace (el del bot de Google Chat, el código de un proyecto en Portafolio o Prioridades, el botón de Players)
// abre el Status Card encima de la página donde está, sin una página propia. Cerrar quita el parámetro.

import { useCallback, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import StatusCardVentana from "@/components/StatusCardVentana";

export const PARAM_STATUS_CARD = "statusCard";

/** Dirección de la página actual, con sus mismos parámetros, que abre el Status Card de ese proyecto. */
function conStatusCard(pathname: string, search: string, boardId: string): string {
  const q = new URLSearchParams(search);
  q.set(PARAM_STATUS_CARD, boardId);
  return `${pathname}?${q.toString()}`;
}

/** Enlace que abre el Status Card de un proyecto encima de la página actual. Lee los parámetros al hacer clic (no pide
 *  useSearchParams, así no obliga a envolver la página en Suspense). */
export function EnlaceStatusCard({ boardId, className, style, title, children }: {
  boardId: string; className?: string; style?: CSSProperties; title?: string; children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <a
      href={conStatusCard(pathname, "", boardId)}
      className={className} style={style} title={title ?? "Ver el Status Card de este proyecto"}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // nueva pestaña: como un enlace normal
        e.preventDefault();
        router.push(conStatusCard(pathname, window.location.search, boardId), { scroll: false });
      }}
    >
      {children}
    </a>
  );
}

export default function StatusCardDesdeUrl() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const boardId = sp.get(PARAM_STATUS_CARD);
  const cerrar = useCallback(() => {
    const q = new URLSearchParams(sp.toString());
    q.delete(PARAM_STATUS_CARD);
    const resto = q.toString();
    router.replace(resto ? `${pathname}?${resto}` : pathname, { scroll: false });
  }, [sp, router, pathname]);
  return boardId ? <StatusCardVentana key={boardId} boardId={boardId} onClose={cerrar} /> : null;
}
