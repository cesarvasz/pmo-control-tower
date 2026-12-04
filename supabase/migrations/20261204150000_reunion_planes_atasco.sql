-- Reunión Diaria PMO (/reunion-diaria) · Plan de Acción de los Atascos AUTOMÁTICOS (los del Radar de Atascos).
-- Esos atascos no viven en reunion_items (salen solos de los datos), así que su Plan de Acción escrito a mano se
-- guarda aparte, uno por proyecto (el board del atasco). Vacío = la acción que sugiere la app.
-- Sigue de un día al otro mientras el proyecto siga en Atascos; la foto de cada reunión cerrada guarda el texto de ese día.

create table public.reunion_planes_atasco (
  board_id    text primary key,           -- id del proyecto (board) del atasco automático: la fila «auto:<board_id>»
  plan        text not null default '',
  updated_by  text,
  updated_at  timestamptz not null default now()
);

alter table public.reunion_planes_atasco enable row level security;
revoke all on table public.reunion_planes_atasco from anon, authenticated;
grant select, insert, update, delete on table public.reunion_planes_atasco to service_role;
