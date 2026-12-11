-- Se RESTAURA la columna «Fase» (lista L/O/R) de los subitems que quitó 20261211230000_quitar_columna_fase.sql: el usuario aclaró que el
-- dropdown que quería quitar era el «Fase L ▾» del encabezado de cada grupo, no esta columna.
--
-- Tableros: se desarchivan las columnas que esa migración archivó (sus valores nunca se borraron).
-- Plantillas: se vuelve a agregar la columna al final de la definición (misma clave y opciones) y, en «Clase A: Estratégico», los valores de fase de
-- los subitems de «Entregable 1» (Operación para Capacitación, HyperCare, Traslado y Lecciones; Resultado para el Cierre OP). En la plantilla de prueba solo la columna.

update public.tablero_columnas
set archivada_at = null
where rol is null and lower(trim(titulo)) = 'fase' and nivel = 'sub' and archivada_at::date = date '2026-12-11';

update public.plantillas p
set definicion = jsonb_set(
      p.definicion, '{columnas}',
      (p.definicion->'columnas') || jsonb_build_array(jsonb_build_object(
        'clave', case when p.nombre = 'Clase A: Estratégico' then 'fase-entregable' else '606fd4ae-3bcd-4d5f-8fa7-d870b4a011e3' end,
        'nivel', 'sub', 'titulo', 'Fase', 'tipo', 'dropdown', 'rol', null,
        'config', jsonb_build_object('multiple', false, 'opciones', jsonb_build_array(
          jsonb_build_object('id', 'L', 'texto', 'L | Launch'),
          jsonb_build_object('id', 'O', 'texto', 'O | Operación (Implementación)'),
          jsonb_build_object('id', 'R', 'texto', 'R | Resultado | Beneficio'))),
        'oculta', false, 'ancho', null))
    ),
    version = p.version + 1,
    actualizado_at = now()
where p.nombre in ('Clase A: Estratégico', 'Test Plantilla Clase A')
  and not exists (
    select 1 from jsonb_array_elements(p.definicion->'columnas') c
    where c->>'rol' is null and lower(trim(c->>'titulo')) = 'fase' and c->>'nivel' = 'sub'
  );

update public.plantillas p
set definicion = jsonb_set(
      p.definicion, '{elementos}',
      (select jsonb_agg(
                case when e.el->>'padre' is not null and e.el->>'nombre' in
                       ('Capacitación a Mesa de Ayuda / RtB (Plan de Capacitación)', 'HyperCare / Estabilización',
                        'HITO Traslado del soporte a Mesa de Ayuda / RtB', 'Lecciones aprendidas con el equipo')
                     then jsonb_set(e.el, '{valores}', coalesce(e.el->'valores', '{}'::jsonb) || '{"fase-entregable":["O"]}'::jsonb)
                     when e.el->>'padre' is not null and e.el->>'nombre' = 'HITO: Cierre OP del proyecto'
                     then jsonb_set(e.el, '{valores}', coalesce(e.el->'valores', '{}'::jsonb) || '{"fase-entregable":["R"]}'::jsonb)
                     else e.el end
                order by e.ord)
       from jsonb_array_elements(p.definicion->'elementos') with ordinality as e(el, ord))
    )
where p.nombre = 'Clase A: Estratégico';
