-- Avisos push (fase 5 de la app móvil): una fila por navegador/teléfono que activó «Avisos» en el menú ⋯.
-- `endpoint` lo da el servicio de push del navegador (único por suscripción); p256dh y auth son las llaves con que se cifra
-- cada aviso para ese navegador. `email` = la cuenta que la activó: los avisos se mandan por correo (Sponsor, solicitante,
-- quien informa en la Reunión Diaria). Una suscripción que el servicio de push da por vencida (404/410) se borra sola al
-- intentar mandarle algo (src/lib/push.ts). Solo el servidor la toca (secret key).
create table public.push_suscripciones (
  endpoint text primary key,
  email text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  creado_at timestamptz not null default now(),
  ultimo_envio_at timestamptz
);

create index push_suscripciones_email_idx on public.push_suscripciones (email);

comment on table public.push_suscripciones is
  'Navegadores/teléfonos con avisos push activados (por correo de la cuenta). Se borran solas cuando el servicio de push las da por vencidas.';

alter table public.push_suscripciones enable row level security;
revoke all on table public.push_suscripciones from anon, authenticated;
grant select, insert, update, delete on table public.push_suscripciones to service_role;
