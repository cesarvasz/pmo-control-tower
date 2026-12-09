-- Plantillas con Clase (2026-12-09): una plantilla puede llevar su Clase A / B / C. Al aprobar una iniciativa, el Admin
-- elige una plantilla en Calidad y Cumplimiento → Aprobadas y la iniciativa toma la Clase de esa plantilla.
-- Sin Clase (null) = la plantilla no sirve para clasificar. Columna opcional: lo que ya existe no cambia.
alter table public.plantillas
  add column if not exists clase text
  check (clase is null or clase in ('A', 'B', 'C'));
