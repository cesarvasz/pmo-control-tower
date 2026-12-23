-- Avisos en vivo (2026-12-22): cuando alguien cambia algo que otra pantalla está mostrando (aprueba una fecha, edita una
-- celda, quita un On Hold, cierra la reunión…), la base avisa por Supabase Realtime («Broadcast» desde la base) y cada
-- navegador vuelve a pedir SUS datos por /api, que sigue revisando permisos. El aviso NO lleva datos:
--   { tabla, tablero, origen }  — qué tabla cambió, de qué tablero (si la tabla es de un tablero) y qué pestaña lo hizo
--   (la cabecera x-pmo-origen que la app le pasa a PostgREST; esa pestaña ya ve su cambio y no se recarga de gusto).
--
-- · Tema (canal) PRIVADO «pmo-cambios»: solo lo escucha un usuario de la app con rol (no las cuentas en espera ni nadie
--   con solo la publishable key). Nadie puede publicar en él desde el navegador: no hay política de insert.
-- · Un aviso por tabla y tablero en cada transacción: una operación que toca 300 filas manda uno solo.
-- · Un UPDATE que no cambia nada (mismos valores) no avisa: una lectura que reescribe lo mismo no arma un ciclo.
-- · Si mandar el aviso falla, el cambio se guarda igual (realtime.send solo deja un warning).
-- · Tablas SIN aviso, a propósito: cache_externo (las copias se guardan al LEER: sería un ciclo), req_baselines y
--   proj_item_baselines (las guarda /api/dashboard al leer), tablero_historial (siempre va junto con el cambio de su
--   elemento), bitacora_correos (el mensaje llega como comentario), push_suscripciones y las de Google (internas).
-- · Tabla nueva que se vea en pantalla → agrégala abajo y a src/lib/enVivoTablas.ts.

create schema if not exists privado;
revoke all on schema privado from public;
-- La política de realtime.messages se evalúa con el rol authenticated: necesita entrar al esquema para llamar la función.
grant usage on schema privado to authenticated;

-- ¿Quien se conecta es un usuario de la app con rol? (lo mismo que exige requireSession).
create or replace function privado.puede_oir_cambios()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_users u
    where u.id = (select auth.uid()) and u.role_id is not null
  );
$$;
revoke all on function privado.puede_oir_cambios() from public;
grant execute on function privado.puede_oir_cambios() to authenticated;

drop policy if exists "pmo: avisos en vivo para usuarios con rol" on realtime.messages;
create policy "pmo: avisos en vivo para usuarios con rol"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'pmo-cambios'
    and (select privado.puede_oir_cambios())
  );

-- El trigger. TG_ARGV[0] = la columna con el id del tablero (sin argumento: la tabla no es de un tablero).
create or replace function privado.avisar_cambio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tablero text;
  v_clave   text;
  v_hechos  text;
  v_origen  text;
begin
  if tg_nargs > 0 then
    v_tablero := to_jsonb(case when tg_op = 'DELETE' then old else new end) ->> tg_argv[0];
  end if;

  -- Uno por tabla y tablero en cada transacción (la marca dura lo que dura la transacción).
  v_clave  := '|' || tg_table_name || ':' || coalesce(v_tablero, '') || '|';
  v_hechos := coalesce(current_setting('pmo.avisos_enviados', true), '');
  if strpos(v_hechos, v_clave) > 0 then
    return null;
  end if;
  perform set_config('pmo.avisos_enviados', v_hechos || v_clave, true);

  -- Qué pestaña lo hizo. Sin la cabecera (cron, bot de Google Chat, SQL directo) o si no se puede leer: ninguna.
  begin
    v_origen := (nullif(current_setting('request.headers', true), '')::jsonb) ->> 'x-pmo-origen';
  exception when others then
    v_origen := null;
  end;
  if v_origen !~ '^[A-Za-z0-9-]{8,64}$' then
    v_origen := null;
  end if;

  perform realtime.send(
    jsonb_build_object('tabla', tg_table_name, 'tablero', v_tablero, 'origen', v_origen),
    'cambio',
    'pmo-cambios',
    true
  );
  return null;
end;
$$;
revoke all on function privado.avisar_cambio() from public;

-- Dos triggers por tabla: altas y bajas siempre avisan; una edición, solo si cambió algún valor.
do $$
declare
  t record;
  arg text;
begin
  for t in
    select * from (values
      -- Tableros: el aviso dice de qué tablero es.
      ('tableros', 'id'),
      ('tablero_grupos', 'tablero_id'),
      ('tablero_columnas', 'tablero_id'),
      ('elementos', 'tablero_id'),
      ('elemento_archivos', 'tablero_id'),
      ('elemento_comentarios', 'tablero_id'),
      ('tablero_solicitudes_fecha', 'tablero_id'),
      ('tablero_permisos', 'tablero_id'),
      ('costos_software', 'tablero_id'),
      ('costos_reales', 'tablero_id'),
      ('presupuestos', 'tablero_id'),
      -- El resto: sin tablero.
      ('presupuesto_partidas', null),
      ('categorias_costo', null),
      ('plantillas', null),
      ('personas', null),
      ('directorio_campos', null),
      ('directorio_costos_rol', null),
      ('pm_backups', null),
      ('app_users', null),
      ('roles', null),
      ('menu_groups', null),
      ('responsible_attributions', null),
      ('metodologia_califs', null),
      ('atraso_detalles', null),
      ('board_alcance', null),
      ('on_hold', null),
      ('clasificacion', null),
      ('surveys', null),
      ('survey_responses', null),
      ('cku_surveys', null),
      ('cku_survey_responses', null),
      ('reuniones', null),
      ('reunion_diaria', null),
      ('reunion_items', null),
      ('reunion_planes_atasco', null),
      ('buenas_noticias_suplentes', null),
      ('vpa_califs', null),
      ('implementacion_metas_cliente', null),
      ('implementacion_objetivos', null),
      ('preprod_restore_dates', null),
      ('weekly_snapshots', null)
    ) as v(tabla, columna)
  loop
    arg := coalesce(quote_literal(t.columna), '');
    execute format('drop trigger if exists avisar_cambio_alta_baja on public.%I', t.tabla);
    execute format('drop trigger if exists avisar_cambio_edicion on public.%I', t.tabla);
    execute format(
      'create trigger avisar_cambio_alta_baja after insert or delete on public.%I '
      'for each row execute function privado.avisar_cambio(%s)', t.tabla, arg);
    execute format(
      'create trigger avisar_cambio_edicion after update on public.%I '
      'for each row when (old.* is distinct from new.*) execute function privado.avisar_cambio(%s)', t.tabla, arg);
  end loop;
end $$;
