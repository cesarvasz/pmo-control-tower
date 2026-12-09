-- Proyectos que nacen de una Iniciativa aprobada (2026-12-09): al elegir una plantilla en Calidad y Cumplimiento → Aprobadas, la app crea el
-- tablero del proyecto (categoría «proyecto») fuera de Monday. `desde_iniciativa` guarda el Ini ID (IN-161) de la iniciativa de la que nació:
--   · enlaza el tablero con su iniciativa (y evita crear dos proyectos para la misma);
--   · es la marca que deja a ESE tablero entrar a las métricas (Control Tower, Players, Portafolio…) aunque no venga de Monday: los demás
--     tableros nacidos en la app siguen siendo de prueba y no cuentan hasta el corte.
alter table public.tableros add column if not exists desde_iniciativa text;
create unique index if not exists tableros_desde_iniciativa_unico on public.tableros (desde_iniciativa) where desde_iniciativa is not null;
