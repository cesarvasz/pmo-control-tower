-- Se borra la columna tableros.sincroniza_monday.
-- Ningún tablero se sincroniza ya con Monday (todos estaban en false) y, desde
-- c7c4c9c, ni el código ni tableros_usuario la leen.
alter table public.tableros drop column if exists sincroniza_monday;
