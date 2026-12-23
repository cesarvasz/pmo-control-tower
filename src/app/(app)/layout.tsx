"use client";

import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { useMe } from "@/context/PermissionsContext";
import { useData } from "@/context/DataContext";
import { canSeePage, pageByHref, pageByKey } from "@/lib/registry";
import { esCuentaEnEspera } from "@/lib/permissions";
import { CambioObligatorio, EnEspera } from "@/components/CuentaPantallas";
import Sidebar from "@/components/Sidebar";
import Topbar from "@/components/Topbar";
import ErrorBoundary from "@/components/ErrorBoundary";
import { AvisoAlSalir, BarraProgreso } from "@/components/Actividad";
import { ConexionEnVivo } from "@/components/EnVivo";
import InstalarApp from "@/components/InstalarApp";
import StatusCardDesdeUrl from "@/components/StatusCardDesdeUrl";
import { Loader } from "@/components/ui";

function FullScreen({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-4 text-[var(--text-muted)]">
      {children}
    </div>
  );
}

/** Aviso para quien ve una versión recortada de los datos (rol Sponsor): de quién es el alcance,
 *  o por qué no hay nada que mostrar si su correo no está en el Directorio RH. */
function AlcanceBanner() {
  const { alcance } = useData();
  if (!alcance) return null;
  return (
    <div
      className="mb-4 rounded-lg border px-4 py-2.5 text-[0.82rem] print:hidden"
      style={{ background: "var(--bg-accent-soft)", borderColor: "var(--border)", color: "var(--text-secondary)" }}
      role="note"
    >
      {alcance.nombre
        ? <>Estás viendo solo lo ligado a tu nombre como {alcance.rol}: <strong className="text-[var(--text-primary)]">{alcance.nombre}</strong>.</>
        : <>Tu usuario tiene el rol {alcance.rol}, pero tu correo no está asociado a nadie en el Directorio, así que no hay información para mostrarte. Pide a un Admin que lo revise.</>}
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const { me, loading: meLoading, error: meError } = useMe();
  // Actualizando los datos del dashboard con datos ya en pantalla: se atenúa lo que se ve (sigue visible y se puede usar) y
  // la barra de arriba avisa. Antes una pantalla completa tapaba la app hasta terminar.
  const { loading: datosCargando, data } = useData();
  const refrescando = datosCargando && !!data;
  const router = useRouter();
  const pathname = usePathname();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const landedRef = useRef(false);

  // Protege todas las rutas del grupo (app): sin sesión → /login.
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  // Página principal por usuario: la primera vez que esta sesión de la app
  // llega a "/" (recién logueado, o tras recargar), si el usuario tiene una
  // página principal configurada (Usuarios → Página principal) lo manda ahí
  // en vez de Control Tower. Solo una vez por carga — no vuelve a interceptar
  // si el usuario navega a "/" después por su cuenta (p.ej. desde el sidebar).
  useEffect(() => {
    if (landedRef.current || !me || pathname !== "/") return;
    landedRef.current = true;
    if (!me.defaultPage) return;
    const target = pageByKey(me.defaultPage);
    if (target && target.key !== "overview" && canSeePage(me.permissions, target)) {
      router.replace(target.href);
    }
  }, [me, pathname, router]);

  if (loading || !user || (meLoading && !me)) {
    return (
      <FullScreen>
        <Loader texto="Entrando…" />
      </FullScreen>
    );
  }

  // Error cargando permisos (p.ej. Supabase sin configurar).
  if (meError && !me) {
    return (
      <FullScreen>
        <div
          className="max-w-md rounded-lg border px-6 py-5 text-center"
          style={{ background: "var(--pill-atrasado-bg)", borderColor: "var(--pill-atrasado-br)", color: "var(--pill-atrasado-fg)" }}
        >
          <strong>No se pudieron cargar tus permisos</strong>
          <br />
          {meError}
        </div>
      </FullScreen>
    );
  }

  // Cuenta recién registrada que ningún Admin ha aprobado (sin rol): no ve nada más.
  if (esCuentaEnEspera(me)) return <EnEspera />;
  // Entró con una contraseña temporal (la puso un Admin): primero la cambia.
  if (me?.mustChangePassword) return <CambioObligatorio />;

  // Gating por permiso de página (o acción para páginas de administración).
  const allowed = (() => {
    if (!me) return false;
    const page = pageByHref(pathname);
    if (!page) return true; // rutas no registradas → permitidas
    return canSeePage(me.permissions, page);
  })();

  return (
    <div className="flex">
      <BarraProgreso />
      <AvisoAlSalir />
      {/* Avisos en vivo: lo que otros usuarios cambien aparece solo en las pantallas abiertas (components/EnVivo.tsx). */}
      {me && <ConexionEnVivo />}
      <div className="print:hidden">
        <Sidebar
          mobileOpen={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
        />
      </div>
      <div className="flex h-screen min-w-0 flex-1 flex-col overflow-y-auto print:h-auto print:overflow-visible">
        <div className="print:hidden">
          <Topbar onMenuClick={() => setMobileSidebarOpen(true)} />
        </div>
        <main
          className={`px-4 py-4 md:px-8 md:py-7 print:p-0 ${refrescando ? "actualizando" : ""}`}
          aria-busy={refrescando || undefined}
        >
          <InstalarApp />
          {allowed && <AlcanceBanner />}
          {allowed ? (
            <ErrorBoundary key={pathname}>
              {children}
              {/* ?statusCard=<id>: la ventana del Status Card encima de la página (enlaces de Players, Portafolio, Prioridades y del bot). */}
              <Suspense fallback={null}><StatusCardDesdeUrl /></Suspense>
            </ErrorBoundary>
          ) : (
            <div className="flex flex-col items-center gap-3 py-24 text-center">
              <div className="text-4xl opacity-30">🔒</div>
              <div className="text-lg font-semibold text-[var(--text-primary)]">Sin acceso</div>
              <div className="max-w-sm text-sm text-[var(--text-muted)]">
                No tienes permiso para ver esta sección. Pídele a un administrador que te lo habilite.
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
