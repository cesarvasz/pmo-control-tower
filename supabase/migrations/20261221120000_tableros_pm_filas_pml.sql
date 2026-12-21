-- PML cortado de Monday (2026-12-21): cada PM edita SUS filas. El tablero PML es uno solo con una fila por PML y su PM en la columna
-- «PM» (persona, nivel item). Además de los proyectos donde es el PM (pm_de), la función devuelve las filas (elementos) de los tableros
-- PML que ya NO se sincronizan donde la persona está en esa columna (pm_filas). El motor de permisos le da «Editar valores» solo en esas
-- filas; el resto del tablero lo sigue viendo con la regla de su rol.
-- Cambian las columnas que devuelve: hay que borrarla y crearla de nuevo (create or replace no puede cambiar el tipo de retorno).

drop function if exists public.tableros_usuario(uuid);

create function public.tableros_usuario(p_usuario uuid)
returns table (persona_id uuid, pm_de uuid[], pm_filas uuid[])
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
         ), '{}') as pm_filas
    from yo;
$$;

revoke execute on function public.tableros_usuario(uuid) from public, anon, authenticated;
grant  execute on function public.tableros_usuario(uuid) to service_role;
