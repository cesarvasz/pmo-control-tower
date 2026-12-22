-- Salida de Monday: se borra la copia de Monday en Supabase.
-- Desde b55757a la app ya no lee estas tablas, y la sincronización dejó de escribir
-- (la última corrida fue el 2026-12-22 15:37 UTC). Hay respaldo en JSON fuera del repo:
-- PMO CT/respaldos/copia-monday-2026-12-22.

drop function if exists public.mirror_guardar_board(jsonb, jsonb);
drop function if exists public.mirror_desactivar_boards(text, text[]);

drop table if exists public.monday_items;
drop table if exists public.monday_sync_runs;
drop table if exists public.tablero_sincronizaciones;
drop table if exists public.monday_boards;
