-- PMIS · Costos de SOFTWARE de un proyecto (tablero), pedido 2026-12-10. Se suman al Plan Cost del tablero (la suma del costo plan
-- de sus elementos) en el resumen de arriba. Reemplaza, en la vista del tablero, al botón «Presupuesto».
-- Nada se borra: quitar una línea la archiva (archivado_at). Cada cambio queda además en tablero_historial (campo «costos_software»).

create table if not exists public.costos_software (
  id              uuid primary key default gen_random_uuid(),
  tablero_id      uuid not null references public.tableros(id) on delete cascade,
  descripcion     text not null check (char_length(btrim(descripcion)) between 1 and 200),
  monto           numeric(14, 2) not null check (monto >= 0),
  orden           int not null default 0,
  creado_por      text,
  creado_at       timestamptz not null default now(),
  actualizado_por text,
  actualizado_at  timestamptz,
  archivado_at    timestamptz
);
create index if not exists costos_software_tablero_idx on public.costos_software (tablero_id) where archivado_at is null;

-- Solo el servidor (service_role) lee y escribe, como el resto de Tableros.
alter table public.costos_software enable row level security;
revoke all on public.costos_software from anon, authenticated;
