-- Minutas de llamadas (2026-12-24): en cada tablero se sube la transcripción de una llamada (el Word que genera Meet, un PDF,
-- un texto o subtítulos) o su audio, y Gemini arma la minuta: resumen, temas tratados, acuerdos, plan de acción con
-- responsables, pendientes y riesgos, y participantes. Reglas en src/features/tableros/dominio/minutas.ts.
--  · Nace «procesando»; al terminar queda «borrador» (o «error») y alguien la publica («publicada»). Solo las publicadas las
--    ven todos los que ven el tablero; el borrador, quien puede editarla.
--  · El archivo vive en Storage (bucket privado «tableros», carpeta {tablero}/minutas/{minuta}/). El AUDIO se borra al terminar
--    (archivo_ruta queda null; se conserva su nombre) y queda su transcripción. El documento se guarda como adjunto.
--  · Las acciones NO son elementos del tablero (no entran a las métricas ni a la carga de responsables): viven en
--    minuta_acciones, Pendiente / Hecha, con su responsable del directorio (o un nombre de fuera) y su fecha compromiso.

create table public.minutas (
  id               uuid primary key default gen_random_uuid(),
  tablero_id       uuid not null references public.tableros (id) on delete cascade,
  titulo           text not null,
  fecha_reunion    date not null,
  estado           text not null default 'procesando' check (estado in ('procesando', 'borrador', 'publicada', 'error')),
  origen           text not null check (origen in ('documento', 'audio', 'texto')),
  archivo_ruta     text unique,          -- dentro del bucket «tableros»; null = no hay (texto pegado) o ya se borró (audio)
  archivo_nombre   text,
  archivo_tipo     text,
  archivo_tamano   bigint,
  participantes    jsonb not null default '[]'::jsonb,   -- [{ personaId, nombre }]
  transcripcion    text,                 -- la del Word, subtítulos o texto pegado; o la que Gemini sacó del audio (PDF: null)
  contenido        jsonb,                -- { resumen, temas: [{ tema, detalle }], acuerdos: [], pendientes: [] }
  modelo           text,                 -- el modelo de Gemini que la armó
  error            text,
  procesando_desde timestamptz,
  creado_por       uuid,                 -- usuario de la app
  creado_email     text,
  creado_nombre    text not null default '',
  creado_at        timestamptz not null default now(),
  editado_nombre   text,
  editado_at       timestamptz,
  publicado_nombre text,
  publicado_at     timestamptz
);
create index minutas_tablero_idx on public.minutas (tablero_id, fecha_reunion desc, creado_at desc);
create index minutas_creado_por_idx on public.minutas (creado_por, creado_at desc);

create table public.minuta_acciones (
  id                     uuid primary key default gen_random_uuid(),
  minuta_id              uuid not null references public.minutas (id) on delete cascade,
  tablero_id             uuid not null references public.tableros (id) on delete cascade,
  orden                  integer not null default 0,
  accion                 text not null,
  responsable_persona_id uuid references public.personas (id) on delete set null,
  responsable_texto      text,           -- alguien fuera del directorio (o el nombre que dijo la IA y no se encontró)
  fecha_compromiso       date,
  estado                 text not null default 'pendiente' check (estado in ('pendiente', 'hecha')),
  hecha_at               timestamptz,
  hecha_por              uuid
);
create index minuta_acciones_minuta_idx on public.minuta_acciones (minuta_id, orden);
create index minuta_acciones_tablero_idx on public.minuta_acciones (tablero_id);
create index minuta_acciones_responsable_idx on public.minuta_acciones (responsable_persona_id) where estado = 'pendiente';

alter table public.minutas         enable row level security;
alter table public.minuta_acciones enable row level security;
revoke all on table public.minutas         from anon, authenticated;
revoke all on table public.minuta_acciones from anon, authenticated;
grant select, insert, update, delete on table public.minutas         to service_role;
grant select, insert, update, delete on table public.minuta_acciones to service_role;

-- Reemplaza el plan de acción de una minuta en UNA transacción (al guardar el borrador y con el resultado de la IA).
-- p_acciones: [{ id (vacío = nueva), accion, responsablePersonaId, responsableTexto, fechaCompromiso, estado, hechaAt, hechaPor }], en orden.
create or replace function public.minuta_reemplazar_acciones(p_minuta uuid, p_acciones jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tablero uuid;
begin
  select m.tablero_id into v_tablero from public.minutas m where m.id = p_minuta;
  if v_tablero is null then
    raise exception 'minuta-no-encontrada';
  end if;
  delete from public.minuta_acciones where minuta_id = p_minuta;
  insert into public.minuta_acciones
    (id, minuta_id, tablero_id, orden, accion, responsable_persona_id, responsable_texto, fecha_compromiso, estado, hecha_at, hecha_por)
  select coalesce(nullif(a ->> 'id', '')::uuid, gen_random_uuid()), p_minuta, v_tablero, (t.n - 1)::integer, a ->> 'accion',
         nullif(a ->> 'responsablePersonaId', '')::uuid, nullif(a ->> 'responsableTexto', ''), nullif(a ->> 'fechaCompromiso', '')::date,
         coalesce(nullif(a ->> 'estado', ''), 'pendiente'), nullif(a ->> 'hechaAt', '')::timestamptz, nullif(a ->> 'hechaPor', '')::uuid
    from jsonb_array_elements(coalesce(p_acciones, '[]'::jsonb)) with ordinality as t(a, n);
end;
$$;
revoke all on function public.minuta_reemplazar_acciones(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.minuta_reemplazar_acciones(uuid, jsonb) to service_role;

-- Avisos en vivo, con las mismas reglas que 20261222170000_avisos_en_vivo.sql (el aviso dice de qué tablero es).
-- La lista también está en src/lib/enVivoTablas.ts (una prueba compara ambas).
do $$
declare
  t record;
  arg text;
begin
  for t in
    select * from (values
      ('minutas', 'tablero_id'),
      ('minuta_acciones', 'tablero_id')
    ) as v(tabla, columna)
  loop
    arg := coalesce(quote_literal(t.columna), '');
    execute format('drop trigger if exists avisar_cambio_alta_baja on public.%I', t.tabla);
    execute format('drop trigger if exists avisar_cambio_edicion on public.%I', t.tabla);
    execute format(
      'create trigger avisar_cambio_alta_baja after insert or delete on public.%I '
      'for each row execute function privado.avisar_cambio(%s)', t.tabla, arg);
    execute format(
      'create trigger avisar_cambio_edicion after update on public.%I '
      'for each row when (old.* is distinct from new.*) execute function privado.avisar_cambio(%s)', t.tabla, arg);
  end loop;
end $$;
