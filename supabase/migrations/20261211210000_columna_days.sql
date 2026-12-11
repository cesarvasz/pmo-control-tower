-- La columna «Días para completar» pasa a llamarse «Days» (2026-12-11, pedido del usuario).
-- Es solo el NOMBRE: la lógica lee el rol `dias_plan`, no el título. Solo se renombran las columnas que todavía se llaman EXACTAMENTE
-- «Días para completar» (una que alguien haya renombrado a mano no se toca). Para deshacerlo, el mismo update al revés.
--   · tablero_columnas — las columnas ya creadas en los tableros.
--   · plantillas       — las columnas de la estructura guardada, como si se editara la plantilla en la app (version + 1).

update public.tablero_columnas
   set titulo = 'Days'
 where rol = 'dias_plan'
   and titulo = 'Días para completar';

update public.plantillas p
   set definicion = jsonb_set(
         p.definicion, '{columnas}',
         (select jsonb_agg(
                   case when c.col ->> 'rol' = 'dias_plan' and c.col ->> 'titulo' = 'Días para completar'
                        then jsonb_set(c.col, '{titulo}', '"Days"'::jsonb)
                        else c.col end
                   order by c.ord)
            from jsonb_array_elements(p.definicion -> 'columnas') with ordinality as c(col, ord))),
       version = p.version + 1,
       actualizado_at = now()
 where exists (
   select 1 from jsonb_array_elements(p.definicion -> 'columnas') as c(col)
    where c.col ->> 'rol' = 'dias_plan' and c.col ->> 'titulo' = 'Días para completar');
