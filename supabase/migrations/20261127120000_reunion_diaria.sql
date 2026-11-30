-- Reunión Diaria PMO (/reunion-diaria). Dos tablas:
--  · reunion_diaria: una fila por día — quién informa, las buenas noticias y, al «Cerrar reunión»,
--    la foto congelada del informe completo (snapshot) para volver a verlo o reimprimirlo.
--  · reunion_items: lo que sigue vivo de un día al otro — Prioridades, Atascos agregados a mano y
--    «Necesito ayuda». `datos` lleva los campos de cada tipo (los valida lib/reunionDiaria.ts);
--    `cerrado_at` = quitada / resuelto / cerrada (deja de aparecer después de ese día).

create table public.reunion_diaria (
  fecha            date primary key,
  informa          text,
  buenas_noticias  text not null default '',
  snapshot         jsonb,            -- informe congelado al cerrar la reunión; null = no se ha cerrado
  cerrada_at       timestamptz,
  cerrada_por      text,
  updated_by       text,
  updated_at       timestamptz not null default now()
);

create table public.reunion_items (
  id          uuid primary key default gen_random_uuid(),
  tipo        text not null check (tipo in ('prioridad', 'atasco', 'ayuda')),
  datos       jsonb not null default '{}'::jsonb,
  orden       integer not null default 0,
  cerrado_at  timestamptz,
  creado_por  text,
  creado_at   timestamptz not null default now(),
  updated_by  text,
  updated_at  timestamptz not null default now()
);

create index reunion_items_tipo_orden on public.reunion_items (tipo, orden, creado_at);

alter table public.reunion_diaria enable row level security;
alter table public.reunion_items enable row level security;
revoke all on table public.reunion_diaria from anon, authenticated;
revoke all on table public.reunion_items from anon, authenticated;
grant select, insert, update, delete on table public.reunion_diaria to service_role;
grant select, insert, update, delete on table public.reunion_items to service_role;
