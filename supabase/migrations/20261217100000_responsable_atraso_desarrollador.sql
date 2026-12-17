-- Responsable del atraso «Desarrollador» (pedido 2026-12-17): otro desarrollo afectó a este. Al elegirlo se pide un texto con QUÉ desarrollo lo
-- afectó (obligatorio). Decisiones del usuario: el atraso cargado a Desarrollador no le cuenta a nadie (igual que Sponsor) y la opción aparece
-- al solicitar la New Limit Date y en el detalle de la fila (el ojito).
--   · tablero_solicitudes_fecha.responsable_detalle: el texto que escribió el PM al pedir la fecha.
--   · elementos.atraso_detalle: el mismo texto, escrito por la aprobación del Sponsor o elegido en el ojito.
-- null fuera de «desarrollador».

alter table public.tablero_solicitudes_fecha
  add column if not exists responsable_detalle text;
alter table public.tablero_solicitudes_fecha
  drop constraint if exists tablero_solicitudes_fecha_responsable_rol_check;
alter table public.tablero_solicitudes_fecha
  add constraint tablero_solicitudes_fecha_responsable_rol_check
  check (responsable_rol is null or responsable_rol in ('pm', 'cku', 'sponsor', 'desarrollador'));

alter table public.elementos add column if not exists atraso_detalle text;
alter table public.elementos drop constraint if exists elementos_atraso_rol_check;
alter table public.elementos add constraint elementos_atraso_rol_check
  check (atraso_rol is null or atraso_rol in ('pm', 'cku', 'sponsor', 'desarrollador'));
