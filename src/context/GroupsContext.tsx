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
import type { Group } from "@/lib/permissions";

/** Lo mismo que /api/groups, sin el caché del servidor (?fresco=1) y sin avisar de la carga: la recarga en vivo. */
async function leerGruposFresco(): Promise<Group[]> {
  const res = await authedFetch("/api/groups?fresco=1", { actividad: "silenciosa" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Group[];
}

interface GroupsContextValue {
  groups: Group[];
  loading: boolean;
  error: string | null;
  refreshGroups: () => Promise<void>;
}

const GroupsContext = createContext<GroupsContextValue | undefined>(undefined);

export function GroupsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fetchedFor = useRef<string | null>(null);

  const refreshGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch("/api/groups");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setGroups((await res.json()) as Group[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cargar grupos");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && fetchedFor.current !== user.uid) {
      fetchedFor.current = user.uid;
      refreshGroups();
    }
    if (!user) {
      fetchedFor.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- limpieza al cerrar sesión
      setGroups([]);
    }
  }, [user, refreshGroups]);

  // En vivo: los grupos del menú que cambie un Admin (también desde esta pestaña) se ven solos. Sin cambios, ni re-render.
  useRecargaEnVivo<Group[]>({
    url: user ? "/api/groups" : null,
    cargar: leerGruposFresco,
    aplicar: (nuevos) => setGroups((antes) => (JSON.stringify(antes) === JSON.stringify(nuevos) ? antes : nuevos)),
    propios: true,
  });

  return (
    <GroupsContext.Provider value={{ groups, loading, error, refreshGroups }}>
      {children}
    </GroupsContext.Provider>
  );
}

export function useGroups(): GroupsContextValue {
  const ctx = useContext(GroupsContext);
  if (!ctx) throw new Error("useGroups debe usarse dentro de <GroupsProvider>");
  return ctx;
}
