-- Medición por item (2026-12-11): el rol al que le cuenta el atraso de un item o subitem.
-- Sin New Limit Date lo elige el PM; con una New Limit Date aprobada lo escribe la aprobación del Sponsor (con el rol de la solicitud).
-- null = sin elegir (cuenta al PM).
alter table public.elementos add column if not exists atraso_rol text;
alter table public.elementos drop constraint if exists elementos_atraso_rol_check;
alter table public.elementos add constraint elementos_atraso_rol_check check (atraso_rol is null or atraso_rol in ('pm', 'cku', 'sponsor'));
