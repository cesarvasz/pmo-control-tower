-- Reunión Diaria: una fila de reunion_items «Completada» (cerrado_at) desaparece de la lista ese mismo día,
-- pero queda guardada como historial: desde cuándo estuvo (creado_at), cuándo se completó y quién lo hizo.
-- «Eliminar» sí borra la fila (para lo que se agregó por error).

alter table public.reunion_items add column cerrado_por text;
