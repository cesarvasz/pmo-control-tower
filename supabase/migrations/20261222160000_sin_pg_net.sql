-- Salida de Monday: pg_net solo lo usaba el job de pg_cron `tableros-sync` (llamaba cada minuto a la sincronización
-- con Monday; ver 20261112170000_tableros_sync_pg_cron.sql), que ya se borró. Revisado el 2026-12-22: ninguna función,
-- trigger, job ni webhook de la base lo usa; la última llamada fue a las 16:02 UTC. pg_cron se queda (limpiar-historial-cron).

drop extension if exists pg_net;
