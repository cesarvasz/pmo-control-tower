-- New Limit Date con aprobación del Sponsor (2026-12-11). En un proyecto que vive en la app (no sincronizado con Monday), la
-- «New Limit Date» ya no se escribe directo: el PM la SOLICITA con una razón y el responsable del atraso, y solo entra en vigor
-- (se escribe en la celda) cuando el Sponsor del proyecto la aprueba (por Google Chat o en la app). Un Admin puede resolver en su
-- lugar; sin Sponsor, la solicitud va a los Admins. Ver docs/tableros/diseno.md («New Limit Date con aprobación del Sponsor»).
--
-- tablero_solicitudes_fecha   una solicitud por celda (elemento + columna). Solo una PENDIENTE por celda a la vez (pedir otra
--                             cancela la anterior). Nada se borra: las resueltas quedan como historial.
-- google_chat_contactos       con quién puede hablar el bot: el id de Google Chat (users/…) y el espacio del mensaje directo de
--                             cada correo que le ha escrito (o al que se lo instaló el admin). La Chat API, como app, no acepta el
--                             correo para buscar el mensaje directo: hace falta este id.

create table public.tablero_solicitudes_fecha (
  id                    uuid primary key default gen_random_uuid(),
  tablero_id            uuid not null references public.tableros (id) on delete cascade,
  elemento_id           uuid not null references public.elementos (id) on delete cascade,
  columna_id            uuid not null references public.tablero_columnas (id) on delete cascade,
  fecha                 date not null,                         -- la New Limit Date pedida
  fecha_anterior        date,                                  -- la que tenía la celda al pedirla (solo para mostrar)
  razon                 text not null,
  responsable_id        uuid references public.personas (id) on delete set null, -- quién causó el atraso (Directorio)
  responsable_nombre    text not null,
  solicitado_por        uuid,                                  -- usuario de la app (null = sin cuenta)
  solicitado_por_email  text not null check (solicitado_por_email = lower(solicitado_por_email)),
  solicitado_por_nombre text not null,
  -- Quiénes pueden aprobar (los Sponsors del proyecto al pedirla; sin Sponsor, los Admins): [{ "email", "nombre" }].
  aprobadores           jsonb not null default '[]'::jsonb,
  sin_sponsor           boolean not null default false,
  estado                text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada', 'cancelada')),
  motivo_rechazo        text,
  resuelto_por_email    text,
  resuelto_por_nombre   text,
  resuelto_via          text check (resuelto_via in ('chat', 'app')),
  resuelto_at           timestamptz,
  -- Los mensajes de Google Chat que se mandaron por esta solicitud (para cambiarlos al resolverla): [{ "email", "mensaje" }].
  mensajes_chat         jsonb not null default '[]'::jsonb,
  ultimo_aviso_at       timestamptz,                           -- último envío o recordatorio por Chat
  creado_at             timestamptz not null default now()
);
create unique index tablero_solicitudes_fecha_pendiente_uidx
  on public.tablero_solicitudes_fecha (elemento_id, columna_id) where estado = 'pendiente';
create index tablero_solicitudes_fecha_tablero_idx on public.tablero_solicitudes_fecha (tablero_id, creado_at desc);
create index tablero_solicitudes_fecha_estado_idx on public.tablero_solicitudes_fecha (estado) where estado = 'pendiente';
create index tablero_solicitudes_fecha_elemento_idx on public.tablero_solicitudes_fecha (elemento_id);
create index tablero_solicitudes_fecha_columna_idx on public.tablero_solicitudes_fecha (columna_id);
create index tablero_solicitudes_fecha_responsable_idx on public.tablero_solicitudes_fecha (responsable_id);

alter table public.tablero_solicitudes_fecha enable row level security;
revoke all on table public.tablero_solicitudes_fecha from anon, authenticated;
grant select, insert, update, delete on table public.tablero_solicitudes_fecha to service_role;

create table public.google_chat_contactos (
  email          text primary key check (email = lower(email)),
  usuario        text,          -- users/123… (el id de Google Chat)
  espacio_dm     text,          -- spaces/… (el mensaje directo con el bot)
  actualizado_at timestamptz not null default now()
);

alter table public.google_chat_contactos enable row level security;
revoke all on table public.google_chat_contactos from anon, authenticated;
grant select, insert, update, delete on table public.google_chat_contactos to service_role;
