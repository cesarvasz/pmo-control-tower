-- Minutas · grabar en la app (2026-12-28): reuniones presenciales grabadas desde el teléfono (o la computadora), POR PARTES.
-- Reglas en src/features/tableros/dominio/minutas-grabacion.ts.
--  · Al empezar a grabar nace la minuta «grabando» (origen «grabacion»). Cada ~10 minutos el navegador cierra una parte, la
--    sube a Storage ({tablero}/minutas/{minuta}/parte-NN.webm) y la avisa: el servidor la transcribe en ese momento, mientras
--    la reunión sigue. Así ninguna llamada a Gemini pasa del límite de 5 minutos de Vercel, la minuta sale al poco de terminar
--    y, si el teléfono se apaga, lo ya subido no se pierde.
--  · Al terminar, la minuta pasa a «procesando» con partes_total = las partes subidas; cuando todas están transcritas, la ÚLTIMA
--    en terminar une los textos (minutas.transcripcion, con la hora corrida) y pide la minuta. Queda «borrador» como las demás.
--  · El audio de cada parte se borra en cuanto queda su transcripción (decisión del usuario: el audio no se guarda).

alter table public.minutas drop constraint minutas_estado_check;
alter table public.minutas add constraint minutas_estado_check
  check (estado in ('grabando', 'procesando', 'borrador', 'publicada', 'error'));
alter table public.minutas drop constraint minutas_origen_check;
alter table public.minutas add constraint minutas_origen_check
  check (origen in ('documento', 'audio', 'texto', 'grabacion'));
-- Solo grabaciones: cuántas partes se subieron (se fija al terminar de grabar). null = aún grabando, o no es grabación.
alter table public.minutas add column partes_total integer check (partes_total is null or partes_total between 1 and 60);

create table public.minuta_partes (
  id               uuid primary key default gen_random_uuid(),
  minuta_id        uuid not null references public.minutas (id) on delete cascade,
  tablero_id       uuid not null references public.tableros (id) on delete cascade,
  numero           integer not null check (numero between 1 and 60),
  ruta             text unique,          -- dentro del bucket «tableros»; null = ya se transcribió y su audio se borró
  tipo             text not null,        -- el formato que grabó el navegador (audio/webm;codecs=opus, audio/mp4…)
  tamano           bigint,
  inicio_seg       integer not null default 0 check (inicio_seg >= 0),   -- en qué segundo de la grabación empieza (sin pausas)
  duracion_seg     integer not null default 0 check (duracion_seg >= 0),
  estado           text not null default 'subida' check (estado in ('subida', 'transcribiendo', 'lista', 'error')),
  transcripcion    text,
  error            text,
  modelo           text,
  intentos         integer not null default 0,
  procesando_desde timestamptz,
  creado_at        timestamptz not null default now(),
  unique (minuta_id, numero)
);
create index minuta_partes_tablero_idx on public.minuta_partes (tablero_id);

alter table public.minuta_partes enable row level security;
revoke all on table public.minuta_partes from anon, authenticated;
grant select, insert, update, delete on table public.minuta_partes to service_role;

-- Toma una parte para transcribirla: solo si tiene audio y está por hacer, falló, o lleva más de p_vencido_min minutos
-- «transcribiendo» (el proceso que la tenía se cortó). Dos procesos a la vez: solo uno la toma (true).
create or replace function public.minuta_reclamar_parte(p_parte uuid, p_vencido_min integer default 7)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.minuta_partes
     set estado = 'transcribiendo', procesando_desde = now(), intentos = intentos + 1, error = null
   where id = p_parte
     and ruta is not null
     and (estado in ('subida', 'error')
          or (estado = 'transcribiendo'
              and (procesando_desde is null or procesando_desde < now() - make_interval(mins => p_vencido_min))));
  return found;
end;
$$;
revoke all on function public.minuta_reclamar_parte(uuid, integer) from public, anon, authenticated;
grant execute on function public.minuta_reclamar_parte(uuid, integer) to service_role;

-- Avisos en vivo, con las mismas reglas que 20261222170000_avisos_en_vivo.sql (el aviso dice de qué tablero es).
-- La lista también está en src/lib/enVivoTablas.ts (una prueba compara ambas).
do $$
declare
  t record;
  arg text;
begin
  for t in
    select * from (values
      ('minuta_partes', 'tablero_id')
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
