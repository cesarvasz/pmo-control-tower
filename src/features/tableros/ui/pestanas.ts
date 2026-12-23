// REGISTRO de pestañas de la página /tableros. Cada funcionalidad nueva de Tableros entra como
// una pestaña: crea su componente en esta carpeta y agrégalo aquí. Para quitarla, sácala de la lista.
// `accion`: la acción de Tableros que hace falta para ver la pestaña (ver dominio/acciones.ts).

import type { ComponentType } from "react";
import TablerosTab from "./tablero/TablerosTab";
import PlantillasTab from "./PlantillasTab";
import PermisosTab from "./PermisosTab";
import CatalogoTab from "./CatalogoTab";
import IniciativasTab from "./iniciativas/IniciativasTab";
import AprobadasPestana from "./AprobadasPestana";
import DisponibilidadTab from "./DisponibilidadTab";

export interface Pestana {
  clave: string;
  etiqueta: string;
  accion: string;
  Componente: ComponentType;
}

export const PESTANAS: Pestana[] = [
  { clave: "tableros", etiqueta: "Tableros", accion: "tableros_ver", Componente: TablerosTab },
  // Antes la página /gestion-iniciativas (redirige aquí con ?pestana=iniciativas).
  { clave: "iniciativas", etiqueta: "Iniciativas", accion: "tableros_ver", Componente: IniciativasTab },
  // Antes en Calidad & Cumplimiento. La página le agrega cuántas esperan su Clase.
  { clave: "aprobadas", etiqueta: "Aprobadas", accion: "tableros_ver", Componente: AprobadasPestana },
  // Cuántas tareas tiene cada persona por periodo y semana, para ver quién está disponible (2026-12-23, dominio/carga.ts).
  { clave: "disponibilidad", etiqueta: "Disponibilidad", accion: "tableros_ver", Componente: DisponibilidadTab },
  { clave: "plantillas", etiqueta: "Plantillas", accion: "tableros_ver", Componente: PlantillasTab },
  { clave: "permisos", etiqueta: "Permisos", accion: "tableros_ver", Componente: PermisosTab },
  { clave: "catalogo", etiqueta: "Catálogo", accion: "tableros_ver", Componente: CatalogoTab },
];
