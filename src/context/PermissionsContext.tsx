"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { authedFetch } from "@/lib/api";
import { useRecargaEnVivo } from "@/components/EnVivo";
import type { AppUser } from "@/lib/permissions";

/** Lo mismo que /api/me, sin el caché de roles del servidor (?fresco=1) y sin avisar de la carga: la recarga en vivo. */
async function leerMeFresco(): Promise<AppUser> {
  const res = await authedFetch("/api/me?fresco=1", { actividad: "silenciosa" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as AppUser;
}

interface PermissionsContextValue {
  me: AppUser | null;
  loading: boolean;
  error: string | null;
  refreshMe: () => Promise<void>;
}

const PermissionsContext = createContext<PermissionsContextValue | undefined>(undefined);

export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [me, setMe] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchedFor = useRef<string | null>(null);

  const refreshMe = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch("/api/me");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setMe((await res.json()) as AppUser);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar permisos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && fetchedFor.current !== user.uid) {
      fetchedFor.current = user.uid;
      refreshMe();
    }
    if (!user) {
      fetchedFor.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpieza al cerrar sesión
      setMe(null);
    }
  }, [user, refreshMe]);

  // En vivo: si un Admin cambia el rol de este usuario, los permisos de su rol o los grupos del menú, el menú y lo que puede
  // hacer se ponen al día solos (también si el cambio lo hizo él mismo, en /roles o /usuarios). Sin cambios, ni re-render.
  useRecargaEnVivo<AppUser>({
    url: me ? "/api/me" : null,
    cargar: leerMeFresco,
    aplicar: (nuevo) => setMe((antes) => (antes && JSON.stringify(antes) === JSON.stringify(nuevo) ? antes : nuevo)),
    propios: true,
  });

  return (
    <PermissionsContext.Provider value={{ me, loading, error, refreshMe }}>
      {children}
    </PermissionsContext.Provider>
  );
}

export function useMe(): PermissionsContextValue {
  const ctx = useContext(PermissionsContext);
  if (!ctx) throw new Error("useMe debe usarse dentro de <PermissionsProvider>");
  return ctx;
}
