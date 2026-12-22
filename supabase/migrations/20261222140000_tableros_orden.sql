-- Orden de los proyectos en el dashboard (Control Tower, listas por proyecto). Hasta hoy salía de la copia de Monday
-- (monday_boards.orden, el orden de la carpeta de proyectos); se copia aquí para poder borrar esa copia. Un tablero sin
-- orden (p. ej. un proyecto creado en la app) va al final, por nombre, como hasta ahora.
alter table public.tableros add column if not exists orden integer;

update public.tableros t
   set orden = mb.orden
  from public.monday_boards mb
 where mb.tipo = 'proj'
   and mb.id = t.monday_board_id
   and t.orden is null;
