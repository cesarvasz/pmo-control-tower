-- Acuerdos de Prioridades GG (2026-12-29): en la reunión de los lunes con Gerencia General se registran los acuerdos de cada
-- prioridad (bloque «Acuerdos» de /prioridades), con el diseño y las reglas del HTML de la PMO. Reglas en
-- src/features/tableros/dominio/acuerdos.ts.
--  · Cada acuerdo es de UNA prioridad: un elemento sin padre del tablero Estrategia (estrategia_id).
--  · Responsable: una persona del directorio (responsable_persona_id) o «Gerencia General» (sin persona). Su nombre se guarda
--    también (responsable_nombre) para no perderlo si la persona sale del directorio.
--  · Estado guardado: «en curso» al crearse; «cumplido» o «desestimado» los marca alguien y ya no se revierte. «En riesgo»
--    (faltan 2 días o menos) y «vencido» (pasó la fecha) se CALCULAN con la fecha, no se guardan.
--  · Registrarlos y cerrarlos: la acción edit_acuerdos_gg (src/lib/registry.ts). Verlos: quien tiene la página.

create table public.prioridad_acuerdos (
  id                     uuid primary key default gen_random_uuid(),
  estrategia_id          uuid not null references public.elementos (id) on delete cascade,
  acuerdo                text not null check (length(acuerdo) between 1 and 500),
  responsable_persona_id uuid references public.personas (id) on delete set null,
  responsable_nombre     text not null check (length(responsable_nombre) between 1 and 120),
  fecha                  date not null,
  estado                 text not null default 'en curso' check (estado in ('en curso', 'cumplido', 'desestimado')),
  creado_por             uuid,
  creado_nombre          text not null default '',
  creado_at              timestamptz not null default now(),
  cerrado_nombre         text,
  cerrado_at             timestamptz
);
create index prioridad_acuerdos_estrategia_idx on public.prioridad_acuerdos (estrategia_id, fecha);
create index prioridad_acuerdos_responsable_idx on public.prioridad_acuerdos (responsable_persona_id);

alter table public.prioridad_acuerdos enable row level security;
revoke all on table public.prioridad_acuerdos from anon, authenticated;
grant select, insert, update, delete on table public.prioridad_acuerdos to service_role;

-- Avisos en vivo, con las mismas reglas que 20261222170000_avisos_en_vivo.sql (no es una tabla de tablero).
-- La lista también está en src/lib/enVivoTablas.ts (una prueba compara ambas).
do $$
declare
  t record;
  arg text;
begin
  for t in
    select * from (values
      ('prioridad_acuerdos', null)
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
