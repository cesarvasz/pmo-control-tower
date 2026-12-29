-- «Prioridad GG» puesta a mano en el tablero de un proyecto (pedido 2026-12-29). Un proyecto llega a una prioridad de Gerencia General
-- (elemento del tablero Estrategia con «Año») por su iniciativa; el que no nació de una (o cuya iniciativa no lleva a ninguna) se liga aquí.
-- Solo lo lee /prioridades (dominio/prioridades.ts); no cambia la Estrategia que el resto de la app le da al proyecto.
-- Si se borra el elemento de Estrategia, el proyecto queda sin prioridad a mano.

alter table public.tableros
  add column if not exists estrategia_id uuid references public.elementos (id) on delete set null;

create index if not exists tableros_estrategia_id on public.tableros (estrategia_id) where estrategia_id is not null;
