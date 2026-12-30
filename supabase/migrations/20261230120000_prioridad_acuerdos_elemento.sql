-- Acuerdos de Prioridades como items del tablero del proyecto (2026-12-30, pedido del usuario): cada acuerdo guarda el item «Acuerdo»
-- que se le creó al final de la Fase 3 (Lanzamiento) del proyecto ligado a la prioridad, para cerrarlos juntos (Cumplido ↔ Done;
-- Desestimado → se archiva el item). Reglas en src/features/tableros/dominio/acuerdo-en-tablero.ts; escritura en
-- src/features/tableros/datos/acuerdos-tablero.ts.
--  · SIN llave foránea, a propósito: prioridad_acuerdos ya tiene una a elementos (estrategia_id) y con dos PostgREST ya no sabe cuál
--    usar en `elementos!inner(...)` (alertasAcuerdos, la campanita): esa consulta fallaría, también en producción. Si el item se borra,
--    el acuerdo solo deja de cerrarse junto con él (la app ignora un elemento_id que ya no existe o está archivado).
--  · null = el acuerdo no tiene item (se registró antes de esto, o la prioridad no tenía proyecto con Lanzamiento).

alter table public.prioridad_acuerdos add column elemento_id uuid;

create index prioridad_acuerdos_elemento_idx on public.prioridad_acuerdos (elemento_id) where elemento_id is not null;
