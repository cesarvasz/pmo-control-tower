-- 2026-12-21: dos cosas pedidas juntas.
--
-- 1) BACKUP DE PM. Un PM elige a otro PM como su backup (por PM, no por iniciativa) y el backup VE Y EDITA todas las iniciativas del
--    PM como si fuera él (lo cubre en vacaciones o ausencias). No cambia quién es el PM ni a quién se le miden. Tabla pm_backups
--    (personas del directorio); tableros_usuario devuelve además cubre_a: los PM a quienes la persona cubre. El motor de permisos
--    (dominio/permisos.ts) cuenta sus iniciativas como propias en «solo lo mío» (solo en el tablero de Iniciativas).
--
-- 2) ARCHIVAR UN TABLERO DE LA LISTA. tableros.oculto_at: un Admin lo saca de la lista de /tableros para dejar solo los que se trabajan
--    hoy. NO es archivado_at (ese lo saca también del dashboard y de las métricas): este solo lo oculta de la lista; sigue contando en
--    todo. Se ve con el filtro «Archivados» y se desarchiva.

create table public.pm_backups (
  pm_persona_id     uuid not null references public.personas(id) on delete cascade,
  backup_persona_id uuid not null references public.personas(id) on delete cascade,
  creado_por        text,
  creado_at         timestamptz not null default now(),
  primary key (pm_persona_id, backup_persona_id),
  constraint pm_backups_no_a_si_mismo check (pm_persona_id <> backup_persona_id)
);
create index pm_backups_backup_idx on public.pm_backups (backup_persona_id);

alter table public.pm_backups enable row level security;
revoke all on table public.pm_backups from anon, authenticated;
grant select, insert, update, delete on table public.pm_backups to service_role;

alter table public.tableros add column oculto_at timestamptz;
comment on column public.tableros.oculto_at is
  'Archivado de la lista de /tableros (un Admin): no aparece en la lista pero sigue en el dashboard y las métricas. No es archivado_at.';

drop function if exists public.tableros_usuario(uuid);

create function public.tableros_usuario(p_usuario uuid)
returns table (persona_id uuid, pm_de uuid[], pm_filas uuid[], cubre_a uuid[])
language sql
stable
security invoker
set search_path = ''
as $$
  with yo as (
    select p.id from public.personas p where p.app_user_id = p_usuario limit 1
  ),
  ini as (
    -- Las iniciativas donde soy el PM (columna de rol «responsable» → elementos.responsables), con su Ini ID y su Project ID.
    select upper(btrim(e.valores ->> (cid.id::text))) as ini_id,
           upper(btrim(e.valores ->> (cpr.id::text))) as project_id
      from public.tableros ti
      join public.elementos e on e.tablero_id = ti.id and e.parent_id is null and e.archivado_at is null
      join yo on e.responsables @> array[yo.id]
      left join public.tablero_columnas cid
        on cid.tablero_id = ti.id and cid.nivel = 'item' and cid.tipo = 'autonumero' and cid.archivada_at is null
      left join public.tablero_columnas cpr
        on cpr.tablero_id = ti.id and cpr.nivel = 'item' and cpr.tipo = 'texto' and cpr.archivada_at is null
       and lower(btrim(cpr.titulo)) = 'project id'
     where ti.categoria = 'iniciativas' and ti.archivado_at is null
  ),
  proyectos as (
    select t.id, t.codigo, t.desde_iniciativa, t.monday_board_id is not null as de_monday from public.tableros t
     where t.categoria = 'proyecto' and t.archivado_at is null and not t.sincroniza_monday
  ),
  primer_item as (
    -- El primer item de cada proyecto (orden del grupo y luego del elemento) y la primera de sus columnas Resp / PM / Responsible
    -- que tenga a alguien.
    select distinct on (pr.id) pr.id as tablero_id, e.valores -> (c.id::text) as personas
      from proyectos pr
      join lateral (
        select e.* from public.elementos e
          left join public.tablero_grupos g on g.id = e.grupo_id
         where e.tablero_id = pr.id and e.parent_id is null and e.archivado_at is null
         order by g.orden nulls last, e.orden
         limit 1
      ) e on true
      join public.tablero_columnas c
        on c.tablero_id = pr.id and c.nivel = 'item' and c.tipo = 'persona' and c.archivada_at is null
       and lower(btrim(c.titulo)) in ('resp', 'pm', 'responsible')
     where pr.de_monday
       and jsonb_typeof(e.valores -> (c.id::text)) = 'array' and jsonb_array_length(e.valores -> (c.id::text)) > 0
     order by pr.id, case lower(btrim(c.titulo)) when 'resp' then 1 when 'pm' then 2 else 3 end
  )
  select yo.id,
         coalesce((
           select array_agg(distinct pr.id)
             from proyectos pr
            where exists (select 1 from ini where pr.desde_iniciativa is not null and ini.ini_id = upper(btrim(pr.desde_iniciativa)))
               or exists (select 1 from ini where pr.codigo is not null and ini.project_id = upper(btrim(pr.codigo)))
               or exists (select 1 from primer_item pi where pi.tablero_id = pr.id and pi.personas ? (yo.id::text))
         ), '{}') as pm_de,
         coalesce((
           select array_agg(distinct e.id)
             from public.tableros t
             join public.tablero_columnas c
               on c.tablero_id = t.id and c.nivel = 'item' and c.tipo = 'persona' and c.archivada_at is null
              and lower(btrim(c.titulo)) = 'pm'
             join public.elementos e
               on e.tablero_id = t.id and e.parent_id is null and e.archivado_at is null
            where t.categoria = 'pml' and t.archivado_at is null and not t.sincroniza_monday
              and jsonb_typeof(e.valores -> (c.id::text)) = 'array'
              and (e.valores -> (c.id::text)) ? (yo.id::text)
         ), '{}') as pm_filas,
         coalesce((
           select array_agg(b.pm_persona_id) from public.pm_backups b where b.backup_persona_id = yo.id
         ), '{}') as cubre_a
    from yo;
$$;

revoke execute on function public.tableros_usuario(uuid) from public, anon, authenticated;
grant  execute on function public.tableros_usuario(uuid) to service_role;
