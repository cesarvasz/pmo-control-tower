-- El PM de un proyecto edita SU tablero (2026-12-21): recibe «Editar valores» en los proyectos donde es el PM, aunque la regla de su rol
-- para la categoría Proyecto sea «Ver» (así agrega entregables). El PM del proyecto es el PM de la iniciativa de la que nació
-- (tableros.desde_iniciativa = el Ini ID); en el tablero de Iniciativas la columna PM es la de rol «responsable», así que su persona
-- está en elementos.responsables (lo mantiene tablero_recalcular_responsables).
--
-- Una sola vuelta a la base: la persona ligada al usuario y los tableros de proyecto donde es el PM. Reemplaza la consulta de la
-- persona que ya hacía usuarioTableros en cada pedido de Tableros.

create function public.tableros_usuario(p_usuario uuid)
returns table (persona_id uuid, pm_de uuid[])
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id,
         coalesce((
           select array_agg(distinct t.id)
             from public.tableros ti
             join public.tablero_columnas c
               on c.tablero_id = ti.id and c.nivel = 'item' and c.tipo = 'autonumero' and c.archivada_at is null
             join public.elementos e
               on e.tablero_id = ti.id and e.parent_id is null and e.archivado_at is null and e.responsables @> array[p.id]
             join public.tableros t
               on t.categoria = 'proyecto' and t.archivado_at is null and t.desde_iniciativa is not null
              and upper(btrim(t.desde_iniciativa)) = upper(btrim(e.valores ->> (c.id::text)))
            where ti.categoria = 'iniciativas' and ti.archivado_at is null
         ), '{}') as pm_de
    from public.personas p
   where p.app_user_id = p_usuario
   limit 1;
$$;

revoke execute on function public.tableros_usuario(uuid) from public, anon, authenticated;
grant  execute on function public.tableros_usuario(uuid) to service_role;
