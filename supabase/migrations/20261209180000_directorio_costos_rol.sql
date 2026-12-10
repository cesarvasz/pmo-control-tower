-- Directorio · costo por hora por ROL (pedido del usuario 2026-12-09).
-- Primer paso del costo calculado: cada rol del directorio (personas.rol) tiene un costo por hora.
-- Más adelante, con las horas trabajadas, se calcula el costo de cada persona / proyecto.
-- La clave es el texto del rol tal como está en el directorio; sin fila = sin costo asignado.

create table if not exists public.directorio_costos_rol (
  rol            text primary key,
  costo_hora     numeric(12, 2) not null check (costo_hora >= 0),
  actualizado_at timestamptz not null default now(),
  actualizado_por text
);

comment on table public.directorio_costos_rol is 'Costo por hora de cada rol del directorio (base del costo calculado por horas trabajadas).';

-- Igual que el resto de Tableros: solo el servidor (service_role) la lee y escribe.
alter table public.directorio_costos_rol enable row level security;
revoke all on public.directorio_costos_rol from anon, authenticated;
