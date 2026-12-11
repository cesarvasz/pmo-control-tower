-- «Beneficio confirmado mes 1 (real vs BC)» y «Reporte de beneficio a GG / Sponsor» dejan de ser subitems de cada entregable de desarrollo:
-- pasan a ser ITEMS del grupo «Cierre» de la plantilla «Clase A: Estratégico». La app (op entregable.pasos) crea, por cada entregable de
-- desarrollo, un subitem con el nombre del entregable bajo cada uno de esos dos items.
--
-- En la plantilla: se quitan los dos subitems de «Entregable 1» y se agregan los dos items al grupo «Cierre», antes de «Cierre OP del proyecto»
-- (el de Reporte con responsable por rol PM). Es solo la definición: los tableros ya creados la reciben con «Actualizar a la plantilla».
-- Para deshacer: editar la plantilla y volver a poner los dos subitems en «Entregable 1» (o restaurar la versión anterior desde un respaldo).

update public.plantillas p
set definicion = jsonb_set(
      p.definicion, '{elementos}',
      (
        select coalesce(jsonb_agg(t.e order by t.ord), '[]'::jsonb)
        from jsonb_array_elements(p.definicion->'elementos') with ordinality as t(e, ord)
        where not (t.e->>'padre' is not null
                   and t.e->>'nombre' in ('Beneficio confirmado mes 1 (real vs BC)', 'Reporte de beneficio a GG / Sponsor'))
          and t.e->>'nombre' <> 'Cierre OP del proyecto'
      )
      || jsonb_build_array(
        jsonb_build_object('clave', gen_random_uuid()::text, 'grupo', g.clave, 'padre', null,
                           'nombre', 'Beneficio confirmado mes 1 (real vs BC)', 'valores', '{}'::jsonb),
        jsonb_build_object('clave', gen_random_uuid()::text, 'grupo', g.clave, 'padre', null,
                           'nombre', 'Reporte de beneficio a GG / Sponsor', 'valores', '{}'::jsonb, 'responsableRol', 'pm')
      )
      || coalesce((select jsonb_agg(e) from jsonb_array_elements(p.definicion->'elementos') e where e->>'nombre' = 'Cierre OP del proyecto'), '[]'::jsonb)
    ),
    version = p.version + 1,
    actualizado_at = now()
from (
  select pl.id as plantilla_id, gg->>'clave' as clave
  from public.plantillas pl, jsonb_array_elements(pl.definicion->'grupos') gg
  where pl.nombre = 'Clase A: Estratégico' and gg->>'titulo' = 'Cierre'
) g
where p.id = g.plantilla_id
  and not exists (
    select 1 from jsonb_array_elements(p.definicion->'elementos') x
    where x->>'padre' is null and x->>'nombre' = 'Reporte de beneficio a GG / Sponsor'
  );
