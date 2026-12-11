-- CPM automático (2026-12-11): el proyecto tiene una FECHA DE INICIO y su CPM se calcula solo con los «Días para completar» de cada elemento
-- (ver src/features/tableros/dominio/cronograma-auto.ts).
--   · tableros.fecha_inicio  — null = el tablero sigue con CPM manual.
--   · tablero_fijar_valores  — guarda de una vez los CPM calculados: cambia SOLO esa llave del jsonb de cada elemento (no pisa lo que otra persona
--                              edite en otras celdas) y no deja historial (son cálculos, no ediciones de nadie).
--   · «Días para completar» deja de ser un tipo calculado (`dias_plan`) y pasa a ser un número que se captura (tipo `numero`, rol `dias_plan`).

alter table public.tableros add column if not exists fecha_inicio date;

create or replace function public.tablero_fijar_valores(p_cambios jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_n integer := 0;
  c   jsonb;
begin
  for c in select * from jsonb_array_elements(coalesce(p_cambios, '[]'::jsonb)) loop
    update public.elementos e
       set valores = case
             when c -> 'valor' is null or jsonb_typeof(c -> 'valor') = 'null' then coalesce(e.valores, '{}'::jsonb) - (c ->> 'columna')
             else jsonb_set(coalesce(e.valores, '{}'::jsonb), array[c ->> 'columna'], c -> 'valor', true)
           end,
           actualizado_at = now()
     where e.id = (c ->> 'elemento')::uuid;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.tablero_fijar_valores(jsonb) from public, anon, authenticated;
grant  execute on function public.tablero_fijar_valores(jsonb) to service_role;

-- Las columnas «Días para completar» ya creadas (tipo calculado `dias_plan`) pasan a número editable.
update public.tablero_columnas
   set tipo = 'numero', config = '{"decimales": 0, "unidad": "", "unidadAntes": false}'::jsonb
 where tipo = 'dias_plan';

update public.plantillas
   set definicion = replace(definicion::text, '"tipo": "dias_plan"', '"tipo": "numero"')::jsonb
 where definicion::text like '%"tipo": "dias_plan"%';
