-- PMIS · Presupuesto y costo real por proyecto (tablero). Bloque 2 de convertir el tablero de Clase A en un PMIS.
-- Reglas (PMIS_ARCHITECTURE_PLAN.md, D13): las HORAS de las personas (internas o externas) salen de horas × costo por hora
-- (columna «Costo por horas» del tablero); en costos_reales solo va lo que NO son horas (licencias, infraestructura, servicios).
-- El proyecto es, por ahora, el tablero (tablero_id): cuando exista la entidad `proyectos` se liga desde ahí.

create table if not exists public.categorias_costo (
  clave    text primary key,
  etiqueta text not null,
  es_rh    boolean not null default false,   -- sale de horas × costo por hora; nunca se captura como costo directo
  orden    int not null default 0
);
insert into public.categorias_costo (clave, etiqueta, es_rh, orden) values
  ('rh_interno',      'RH interno',          true,  1),
  ('rh_externo',      'RH externo',          true,  2),
  ('software',        'Software y licencias', false, 3),
  ('infraestructura', 'Infraestructura',     false, 4),
  ('servicios',       'Servicios',           false, 5),
  ('otros',           'Otros',               false, 6)
on conflict (clave) do nothing;

create table if not exists public.presupuestos (
  id           uuid primary key default gen_random_uuid(),
  tablero_id   uuid not null references public.tableros(id) on delete cascade,
  version      int  not null,
  estado       text not null check (estado in ('borrador', 'aprobado', 'reemplazado')),
  monto_total  numeric(14, 2) not null default 0 check (monto_total >= 0),
  nota         text,
  creado_por   text,
  creado_at    timestamptz not null default now(),
  aprobado_por text,
  aprobado_at  timestamptz,
  unique (tablero_id, version)
);
-- Un solo presupuesto vigente (aprobado) y un solo borrador por proyecto.
create unique index if not exists presupuestos_aprobado_unico on public.presupuestos (tablero_id) where estado = 'aprobado';
create unique index if not exists presupuestos_borrador_unico on public.presupuestos (tablero_id) where estado = 'borrador';

create table if not exists public.presupuesto_partidas (
  id             uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.presupuestos(id) on delete cascade,
  categoria      text not null references public.categorias_costo(clave),
  fase           text check (fase is null or fase in ('V', 'A', 'L', 'O', 'R')),
  horas          numeric(12, 2) check (horas is null or horas >= 0),  -- solo RH (informativo)
  monto          numeric(14, 2) not null check (monto >= 0)
);
create index if not exists presupuesto_partidas_presupuesto_idx on public.presupuesto_partidas (presupuesto_id);

create table if not exists public.costos_reales (
  id            uuid primary key default gen_random_uuid(),
  tablero_id    uuid not null references public.tableros(id) on delete cascade,
  elemento_id   uuid references public.elementos(id) on delete set null,
  categoria     text not null references public.categorias_costo(clave),
  fecha         date not null,
  monto         numeric(14, 2) not null check (monto > 0),
  proveedor     text,
  documento     text,                          -- factura u orden de compra
  nota          text,
  estado        text not null default 'registrado' check (estado in ('registrado', 'validado', 'rechazado')),
  registrado_por text,
  validado_por  text,
  validado_at   timestamptz,
  creado_at     timestamptz not null default now()
);
create index if not exists costos_reales_tablero_idx on public.costos_reales (tablero_id);

-- Solo el servidor (service_role) lee y escribe, como el resto de Tableros.
alter table public.categorias_costo      enable row level security;
alter table public.presupuestos          enable row level security;
alter table public.presupuesto_partidas  enable row level security;
alter table public.costos_reales         enable row level security;
revoke all on public.categorias_costo, public.presupuestos, public.presupuesto_partidas, public.costos_reales from anon, authenticated;

-- Guarda el borrador del presupuesto (lo crea si no hay) y reemplaza sus partidas, todo en una transacción.
-- p_partidas: [{ categoria, fase?, horas?, monto }]. Devuelve el id del borrador.
create or replace function public.pmis_guardar_presupuesto(p_tablero uuid, p_partidas jsonb, p_nota text, p_autor text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from presupuestos where tablero_id = p_tablero and estado = 'borrador';
  if v_id is null then
    insert into presupuestos (tablero_id, version, estado, nota, creado_por)
    values (p_tablero, coalesce((select max(version) from presupuestos where tablero_id = p_tablero), 0) + 1, 'borrador', p_nota, p_autor)
    returning id into v_id;
  else
    update presupuestos set nota = p_nota, creado_por = p_autor, creado_at = now() where id = v_id;
  end if;
  delete from presupuesto_partidas where presupuesto_id = v_id;
  insert into presupuesto_partidas (presupuesto_id, categoria, fase, horas, monto)
  select v_id, x->>'categoria', nullif(x->>'fase', ''), nullif(x->>'horas', '')::numeric, (x->>'monto')::numeric
  from jsonb_array_elements(coalesce(p_partidas, '[]'::jsonb)) x;
  update presupuestos set monto_total = coalesce((select sum(monto) from presupuesto_partidas where presupuesto_id = v_id), 0) where id = v_id;
  return v_id;
end $$;

-- Aprueba un borrador: pasa a «aprobado» y el vigente anterior a «reemplazado» (atómico).
create or replace function public.pmis_aprobar_presupuesto(p_id uuid, p_autor text)
returns void language plpgsql security invoker set search_path = public as $$
declare
  v_tablero uuid;
begin
  select tablero_id into v_tablero from presupuestos where id = p_id and estado = 'borrador';
  if v_tablero is null then raise exception 'presupuesto-no-es-borrador'; end if;
  update presupuestos set estado = 'reemplazado' where tablero_id = v_tablero and estado = 'aprobado';
  update presupuestos set estado = 'aprobado', aprobado_por = p_autor, aprobado_at = now() where id = p_id;
end $$;

revoke all on function public.pmis_guardar_presupuesto(uuid, jsonb, text, text) from public, anon, authenticated;
revoke all on function public.pmis_aprobar_presupuesto(uuid, text) from public, anon, authenticated;
