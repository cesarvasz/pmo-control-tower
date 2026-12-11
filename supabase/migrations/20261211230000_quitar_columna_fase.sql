-- Se quita la columna «Fase» (lista L/O/R) de los subitems: la forma de manejar las fases cambió y ya no hace falta (pedido del usuario, 2026-12-11).
--
-- En los tableros se ARCHIVA (nada se borra: sus valores quedan guardados y se puede recuperar); en las plantillas se saca de la definición
-- junto con su valor en cada elemento, y sube su versión. Solo toca la lista sin rol llamada «Fase» (las fases de los GRUPOS no cambian).

update public.tablero_columnas
set archivada_at = now()
where rol is null and lower(trim(titulo)) = 'fase' and archivada_at is null;

update public.plantillas p
set definicion = jsonb_set(
      jsonb_set(
        p.definicion, '{columnas}',
        (select coalesce(jsonb_agg(c.col order by c.ord), '[]'::jsonb)
         from jsonb_array_elements(p.definicion->'columnas') with ordinality as c(col, ord)
         where not (c.col->>'rol' is null and lower(trim(c.col->>'titulo')) = 'fase'))
      ),
      '{elementos}',
      (select coalesce(jsonb_agg(
                case when e.el ? 'valores'
                     then jsonb_set(e.el, '{valores}', e.el->'valores' - (
                       select coalesce(array_agg(c2->>'clave'), '{}'::text[])
                       from jsonb_array_elements(p.definicion->'columnas') c2
                       where c2->>'rol' is null and lower(trim(c2->>'titulo')) = 'fase'))
                     else e.el end
                order by e.ord), '[]'::jsonb)
       from jsonb_array_elements(p.definicion->'elementos') with ordinality as e(el, ord))
    ),
    version = p.version + 1,
    actualizado_at = now()
where exists (
  select 1 from jsonb_array_elements(p.definicion->'columnas') c
  where c->>'rol' is null and lower(trim(c->>'titulo')) = 'fase'
);
