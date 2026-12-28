-- New Limit Date (pedido 2026-12-28): el Sponsor puede dejar un comentario OPCIONAL al aprobar (desde la tarjeta de Google Chat).
-- Al rechazar sigue siendo el motivo (motivo_rechazo, obligatorio). El PM lo recibe con la respuesta y se ve en el historial de la celda.
alter table public.tablero_solicitudes_fecha add column if not exists comentario text;
