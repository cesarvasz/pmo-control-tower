-- Última copia buena de fuentes externas lentas (Apps Script de Google: calendario de reuniones, Confirmación vía ROI), para
-- servirla al instante y renovarla en segundo plano (src/lib/cacheServidor.ts). En Vercel cada función arranca sin memoria:
-- sin esta copia, la primera carga después de un rato sin uso esperaba de 4 a 25 s al Apps Script.
-- Solo datos chicos. Se puede vaciar cuando sea sin perder nada: la app vuelve a pedirlos a la fuente.
create table public.cache_externo (
  clave text primary key,
  datos jsonb not null,
  guardado_at timestamptz not null default now()
);

comment on table public.cache_externo is
  'Última copia buena de fuentes externas lentas (Apps Script). Desechable: la app la vuelve a pedir a la fuente.';

alter table public.cache_externo enable row level security;
revoke all on table public.cache_externo from anon, authenticated;
grant select, insert, update, delete on table public.cache_externo to service_role;
