-- Correo de la bitácora (como el «email del item» de Monday): cada iniciativa tiene su dirección (la cuenta del PMO con
-- «+», p. ej. pmo+in-120.k7f3q2@c807.com) y lo que se manda ahí aparece en su bitácora. Un Apps Script en esa cuenta de
-- Gmail revisa cada minuto los correos nuevos y se los pasa a la app (POST /api/bitacora-correo).
--
-- bitacora_correos   un correo ya pasado a la bitácora de un elemento: evita duplicarlo si el script lo vuelve a mandar
--                    (mismo Message-ID + mismo elemento) y deja constancia de quién lo mandó.

create table public.bitacora_correos (
  id             uuid primary key default gen_random_uuid(),
  mensaje_id     text not null,                                   -- Message-ID del correo (o el id de Gmail)
  elemento_id    uuid not null references public.elementos (id) on delete cascade,
  comentario_id  uuid references public.elemento_comentarios (id) on delete set null,
  remitente      text not null,
  asunto         text,
  creado_at      timestamptz not null default now(),
  unique (mensaje_id, elemento_id)
);
create index bitacora_correos_elemento_idx   on public.bitacora_correos (elemento_id);
create index bitacora_correos_comentario_idx on public.bitacora_correos (comentario_id);

alter table public.bitacora_correos enable row level security;
revoke all on table public.bitacora_correos from anon, authenticated;
grant select, insert, update, delete on table public.bitacora_correos to service_role;
