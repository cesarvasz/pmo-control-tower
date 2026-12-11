-- El responsable del atraso de una New Limit Date pasa de ser una PERSONA del Directorio a un ROL (PM, CKU o Sponsor) que elige el PM (2026-12-11).
-- La solicitud guarda el rol y, en `responsable_nombre`, quién lo tenía en el proyecto cuando se pidió. Las solicitudes de antes quedan con
-- `responsable_rol` en null (siguen mostrando la persona que se eligió).

alter table public.tablero_solicitudes_fecha
  add column if not exists responsable_rol text;

alter table public.tablero_solicitudes_fecha
  drop constraint if exists tablero_solicitudes_fecha_responsable_rol_check;
alter table public.tablero_solicitudes_fecha
  add constraint tablero_solicitudes_fecha_responsable_rol_check
  check (responsable_rol is null or responsable_rol in ('pm', 'cku', 'sponsor'));
