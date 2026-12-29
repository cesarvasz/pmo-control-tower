-- Riesgos del proyecto (2026-12-29): pestaña «Riesgos» en cada tablero de proyecto, junto a Tabla, Gantt y Minutas. Reglas en
-- src/features/tableros/dominio/riesgos.ts.
--  · Correlativo por proyecto (numero 1 → R-001), único en el tablero.
--  · Probabilidad e impacto de 1 a 3; la criticidad (1 a 9) es una columna calculada: probabilidad × impacto.
--  · Responsable: UNA persona del directorio.
--  · No son elementos del tablero: no entran a las métricas ni a la carga de responsables.

create table public.riesgos (
  id                     uuid primary key default gen_random_uuid(),
  tablero_id             uuid not null references public.tableros (id) on delete cascade,
  numero                 integer not null check (numero > 0),
  nombre                 text not null check (length(nombre) between 1 and 120),
  descripcion            text not null default '',
  probabilidad           smallint not null check (probabilidad between 1 and 3),
  impacto                smallint not null check (impacto between 1 and 3),
  criticidad             smallint generated always as (probabilidad * impacto) stored,
  estrategia             text check (estrategia in ('Evitar', 'Mitigar', 'Transferir', 'Aceptar', 'Escalar')),
  plan                   text not null default '',
  responsable_persona_id uuid references public.personas (id) on delete set null,
  fecha_plan             date,
  fecha_real             date,
  estado                 text not null default 'Identificado'
                           check (estado in ('Identificado', 'En mitigación', 'Mitigado', 'Materializado', 'Cerrado')),
  creado_por             uuid,
  creado_nombre          text not null default '',
  creado_at              timestamptz not null default now(),
  editado_nombre         text,
  editado_at             timestamptz,
  unique (tablero_id, numero)
);
create index riesgos_responsable_idx on public.riesgos (responsable_persona_id);

alter table public.riesgos enable row level security;
revoke all on table public.riesgos from anon, authenticated;
grant select, insert, update, delete on table public.riesgos to service_role;

-- Avisos en vivo, con las mismas reglas que 20261222170000_avisos_en_vivo.sql (el aviso dice de qué tablero es).
-- La lista también está en src/lib/enVivoTablas.ts (una prueba compara ambas).
do $$
declare
  t record;
  arg text;
begin
  for t in
    select * from (values
      ('riesgos', 'tablero_id')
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
