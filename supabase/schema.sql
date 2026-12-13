-- Esquema completo para Supabase (PostgreSQL)
-- Desactivar "Confirm email" en Auth -> Email para registro inmediato.

-- Tablas

create table if not exists perfiles (
  id uuid primary key references auth.users on delete cascade,
  nombre text not null
    constraint perfiles_nombre_higiene_check check (
      char_length(nombre) between 3 and 60
      and nombre = btrim(nombre)
      and nombre !~ chr(65533)
      and nombre !~ '[<>]'
      and nombre !~ '^[=+\-@]'
      and nombre !~ '\s{2,}'
    ),
  carrera text
    constraint perfiles_carrera_check check (
      carrera is null
      or carrera in (
        'Departamento de Ciencias de la Computación',
        'Departamento de Ciencias Económicas, Administrativas y del Comercio',
        'Departamento de Ciencias de la Energía y Mecánica',
        'Departamento de Ciencias de la Tierra y la Construcción',
        'Departamento de Ciencias de la Vida y de la Agricultura',
        'Departamento de Ciencias Humanas y Sociales',
        'Departamento de Eléctrica, Electrónica y Telecomunicaciones',
        'Departamento de Ciencias Médicas',
        'Departamento de Seguridad y Defensa'
      )
    ),
  semestre smallint constraint perfiles_semestre_check check (semestre is null or (semestre between 1 and 10)),
  rol text not null default 'estudiante' check (rol in ('estudiante','admin')),
  creado_en timestamptz not null default now(),
  constraint perfiles_nombre_formato_check check (
    rol = 'admin'
    or (carrera is null and semestre is null)
    or (
      char_length(nombre) between 5 and 60
      and nombre ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+([ ''-][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)+$'
      and nombre ~ ' '
      and nombre !~* '([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])\1\1'
    )
  )
);

alter table perfiles
  add column if not exists rol text not null default 'estudiante'
  check (rol in ('estudiante','admin'));

create table if not exists textos (
  id smallint primary key,
  titulo text not null,
  contenido text not null,
  num_palabras int
);

create table if not exists preguntas (
  id serial primary key,
  texto_id smallint not null references textos(id),
  orden smallint not null,
  enunciado text not null,
  opciones jsonb not null,
  unique (texto_id, orden)
);

-- Claves correctas separadas del cliente
create table if not exists respuestas_correctas (
  pregunta_id int primary key references preguntas(id),
  correcta smallint not null check (correcta between 0 and 3)
);

-- completada se calcula automáticamente desde etapa
create table if not exists sesiones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references perfiles(id) on delete cascade,
  tipo_audifono text not null check (tipo_audifono in ('diadema','boton')),
  etapa text not null default 'verificacion'
    check (etapa in ('verificacion','escenario1','pausa','escenario2','completada')),
  completada boolean generated always as (etapa = 'completada') stored,
  creada_en timestamptz not null default now()
);

-- Evita múltiples sesiones abiertas por usuario
create unique index if not exists una_sesion_abierta
  on sesiones (usuario_id) where etapa <> 'completada';
create index if not exists sesiones_usuario_id_idx on sesiones (usuario_id);

create table if not exists escenarios (
  id uuid primary key default gen_random_uuid(),
  sesion_id uuid not null references sesiones(id) on delete cascade,
  tipo text not null check (tipo in ('ruido','calma')),
  pista_audio text not null default 'ruido',
  texto_id smallint not null references textos(id),
  posicion smallint not null check (posicion in (1,2)),
  tiempo_lectura_ms int check (tiempo_lectura_ms is null or tiempo_lectura_ms between 0 and 1800000),
  cambios_pestana int not null default 0 constraint escenarios_cambios_pestana_check check (cambios_pestana between 0 and 10000),
  unique (sesion_id, posicion),
  unique (sesion_id, tipo),
  constraint escenarios_pista_audio_check check (
    (tipo = 'ruido' and pista_audio in ('ruido', 'ruido2'))
    or (tipo = 'calma' and pista_audio in ('calma', 'calma2'))
  )
);
create index if not exists escenarios_texto_id_idx on escenarios (texto_id);

create table if not exists respuestas (
  id serial primary key,
  escenario_id uuid not null references escenarios(id) on delete cascade,
  orden smallint not null check (orden between 1 and 10),
  opcion_elegida smallint not null check (opcion_elegida between 0 and 3),
  es_correcta boolean,
  tiempo_ms int not null check (tiempo_ms between 0 and 1800000),
  creada_en timestamptz not null default now(),
  unique (escenario_id, orden)
);

-- Secuencia para contrabalanceo
create sequence if not exists contrabalanceo_seq minvalue 0 start 0;

-- Califica la respuesta en servidor antes de insertar

create or replace function marcar_correcta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_texto smallint;
  v_posicion smallint;
  v_etapa text;
begin
  select e.texto_id, e.posicion, s.etapa into v_texto, v_posicion, v_etapa
  from escenarios e join sesiones s on s.id = e.sesion_id
  where e.id = new.escenario_id;

  -- Solo admite respuestas del escenario activo
  if v_etapa is distinct from 'escenario' || v_posicion then
    raise exception 'Este escenario no está activo';
  end if;

  -- Obtiene la clave comparando texto del escenario y orden (1..10)
  select (rc.correcta = new.opcion_elegida) into new.es_correcta
  from preguntas p
  join respuestas_correctas rc on rc.pregunta_id = p.id
  where p.texto_id = v_texto and p.orden = new.orden;

  if new.es_correcta is null then
    raise exception 'La pregunta % no existe en este escenario', new.orden;
  end if;
  return new;
end $$;

drop trigger if exists trg_marcar_correcta on respuestas;
create trigger trg_marcar_correcta
before insert on respuestas
for each row execute function marcar_correcta();

-- Valida avance secuencial de etapas y exige completar todas las preguntas

create or replace function validar_etapa()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_orden constant text[] := array['verificacion','escenario1','pausa','escenario2','completada'];
  v_pos smallint;
begin
  if new.etapa = old.etapa then return new; end if;

  if array_position(v_orden, new.etapa) <> array_position(v_orden, old.etapa) + 1 then
    raise exception 'Cambio de etapa no permitido: % -> %', old.etapa, new.etapa;
  end if;

  if old.etapa in ('escenario1','escenario2') then
    v_pos := case old.etapa when 'escenario1' then 1 else 2 end;
    if (select count(*) from respuestas r
          join escenarios e on e.id = r.escenario_id
         where e.sesion_id = new.id and e.posicion = v_pos)
       < (select count(*) from preguntas p
           join escenarios e on e.texto_id = p.texto_id
          where e.sesion_id = new.id and e.posicion = v_pos) then
      raise exception 'Faltan preguntas por responder en el escenario %', v_pos;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_validar_etapa on sesiones;
create trigger trg_validar_etapa
before update of etapa on sesiones
for each row execute function validar_etapa();

-- Asigna orden, pista de audio y texto en ciclos ortogonales de 16 (4 bloques de 4) o reanuda sesión abierta

drop function if exists crear_sesion(smallint, text);

create or replace function crear_sesion(p_audifono text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ses         sesiones;
  v_n           bigint;
  v_slot        int;
  v_primero     text;
  v_pista_ruido text;
  v_pista_calma text;
  v_texto_ruido smallint;
  v_texto_calma smallint;
begin
  if auth.uid() is null then
    raise exception 'Se requiere iniciar sesión';
  end if;
  if p_audifono is null or p_audifono not in ('diadema','boton') then
    raise exception 'Tipo de audífono no válido';
  end if;

  select * into v_ses from sesiones
  where usuario_id = auth.uid() and not completada limit 1;
  if found then
    return jsonb_build_object('sesion', to_jsonb(v_ses), 'reanudada', true);
  end if;

  v_n := nextval('contrabalanceo_seq');
  v_slot := (v_n % 16)::int;

  select m.primero, m.pista_ruido, m.pista_calma, m.texto_ruido, m.texto_calma
  into v_primero, v_pista_ruido, v_pista_calma, v_texto_ruido, v_texto_calma
  from (
    values
      ( 0, 'ruido', 'ruido',  'calma',  1::smallint, 2::smallint),
      ( 1, 'calma', 'ruido2', 'calma',  1::smallint, 2::smallint),
      ( 2, 'ruido', 'ruido2', 'calma2', 3::smallint, 4::smallint),
      ( 3, 'calma', 'ruido',  'calma2', 3::smallint, 4::smallint),
      ( 4, 'ruido', 'ruido',  'calma2', 2::smallint, 3::smallint),
      ( 5, 'calma', 'ruido',  'calma',  2::smallint, 3::smallint),
      ( 6, 'ruido', 'ruido2', 'calma',  4::smallint, 1::smallint),
      ( 7, 'calma', 'ruido2', 'calma2', 4::smallint, 1::smallint),
      ( 8, 'ruido', 'ruido',  'calma',  3::smallint, 4::smallint),
      ( 9, 'calma', 'ruido2', 'calma',  3::smallint, 4::smallint),
      (10, 'ruido', 'ruido2', 'calma2', 1::smallint, 2::smallint),
      (11, 'calma', 'ruido',  'calma2', 1::smallint, 2::smallint),
      (12, 'ruido', 'ruido',  'calma2', 4::smallint, 1::smallint),
      (13, 'calma', 'ruido',  'calma',  4::smallint, 1::smallint),
      (14, 'ruido', 'ruido2', 'calma',  2::smallint, 3::smallint),
      (15, 'calma', 'ruido2', 'calma2', 2::smallint, 3::smallint)
  ) as m(slot, primero, pista_ruido, pista_calma, texto_ruido, texto_calma)
  where m.slot = v_slot;

  begin
    insert into sesiones (usuario_id, tipo_audifono)
    values (auth.uid(), p_audifono)
    returning * into v_ses;
  exception when unique_violation then
    -- Si hubo doble clic simultáneo, devuelve la sesión existente
    select * into v_ses from sesiones
    where usuario_id = auth.uid() and not completada limit 1;
    return jsonb_build_object('sesion', to_jsonb(v_ses), 'reanudada', true);
  end;

  insert into escenarios (sesion_id, tipo, pista_audio, texto_id, posicion) values
    (v_ses.id, 'ruido', v_pista_ruido, v_texto_ruido, case when v_primero = 'ruido' then 1 else 2 end),
    (v_ses.id, 'calma', v_pista_calma, v_texto_calma, case when v_primero = 'calma' then 1 else 2 end);

  return jsonb_build_object('sesion', to_jsonb(v_ses), 'reanudada', false);
end $$;

revoke all on function crear_sesion(text) from public, anon;
grant execute on function crear_sesion(text) to authenticated;

-- Enlace Auth -> perfiles y verificación de rol admin

create or replace function crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_rol text;
begin
  v_nombre := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Estudiante'
  );
  if char_length(v_nombre) < 3 then
    v_nombre := rpad(v_nombre, 3, '_');
  elsif char_length(v_nombre) > 60 then
    v_nombre := left(v_nombre, 60);
  end if;

  v_rol := case
    when (new.raw_app_meta_data ->> 'rol') = 'admin' then 'admin'
    else 'estudiante'
  end;

  insert into public.perfiles (id, nombre, rol)
  values (new.id, v_nombre, v_rol)
  on conflict (id) do update
    set nombre = excluded.nombre,
        rol    = excluded.rol;
  return new;
end $$;

drop trigger if exists trg_crear_perfil_usuario on auth.users;
create trigger trg_crear_perfil_usuario
after insert on auth.users
for each row execute function crear_perfil_usuario();

create or replace function sincronizar_rol_auth()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update auth.users
  set raw_app_meta_data = jsonb_set(
    coalesce(raw_app_meta_data, '{}'::jsonb),
    '{rol}',
    to_jsonb(new.rol),
    true
  )
  where id = new.id
    and coalesce(raw_app_meta_data ->> 'rol', '') is distinct from new.rol;
  return new;
end $$;

drop trigger if exists trg_sincronizar_rol_auth on perfiles;
create trigger trg_sincronizar_rol_auth
after insert or update of rol on perfiles
for each row execute function sincronizar_rol_auth();

create or replace function es_admin()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(((select auth.jwt()) -> 'app_metadata' ->> 'rol') = 'admin', false);
$$;

revoke all on function es_admin() from public, anon;
grant execute on function es_admin() to authenticated;

-- Permisos por columna (sin borrado ni edición directa de respuestas)

revoke all on function
  crear_perfil_usuario(),
  sincronizar_rol_auth(),
  marcar_correcta(),
  validar_etapa()
from public, anon, authenticated;

revoke all on perfiles, textos, preguntas, respuestas_correctas, sesiones, escenarios, respuestas
  from anon, authenticated;

grant select on textos, preguntas to authenticated;
grant select, insert (id, nombre, carrera, semestre),
      update (id, nombre, carrera, semestre) on perfiles to authenticated;
grant select, update (etapa) on sesiones to authenticated;
grant select, update (tiempo_lectura_ms, cambios_pestana) on escenarios to authenticated;
grant select, insert (escenario_id, orden, opcion_elegida, tiempo_ms)
  on respuestas to authenticated;
grant usage on sequence respuestas_id_seq to authenticated;
-- respuestas_correctas sin acceso desde el navegador

-- Políticas RLS (estudiante: filas propias; admin: lectura global)

alter table perfiles             enable row level security;
alter table textos               enable row level security;
alter table preguntas            enable row level security;
alter table respuestas_correctas enable row level security;
alter table sesiones             enable row level security;
alter table escenarios           enable row level security;
alter table respuestas           enable row level security;

drop policy if exists "perfil propio" on perfiles;
drop policy if exists "perfiles_select" on perfiles;
drop policy if exists "perfiles_insert" on perfiles;
drop policy if exists "perfiles_update" on perfiles;

create policy "perfiles_select" on perfiles
  for select to authenticated
  using ((select auth.uid()) = id or (select es_admin()));

create policy "perfiles_insert" on perfiles
  for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "perfiles_update" on perfiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "textos legibles" on textos;
create policy "textos legibles" on textos
  for select to authenticated using (true);

drop policy if exists "preguntas legibles" on preguntas;
create policy "preguntas legibles" on preguntas
  for select to authenticated using (true);

drop policy if exists "respuestas_correctas_bloqueadas" on respuestas_correctas;
create policy "respuestas_correctas_bloqueadas" on respuestas_correctas
  for select to authenticated using (false);

drop policy if exists "sesiones propias" on sesiones;
drop policy if exists "sesiones_select" on sesiones;
drop policy if exists "sesiones_update" on sesiones;

create policy "sesiones_select" on sesiones
  for select to authenticated
  using ((select auth.uid()) = usuario_id or (select es_admin()));

create policy "sesiones_update" on sesiones
  for update to authenticated
  using ((select auth.uid()) = usuario_id)
  with check ((select auth.uid()) = usuario_id);

drop policy if exists "escenarios propios" on escenarios;
drop policy if exists "escenarios_select" on escenarios;
drop policy if exists "escenarios_update" on escenarios;

create policy "escenarios_select" on escenarios
  for select to authenticated
  using (
    (select es_admin())
    or exists (
      select 1 from sesiones s
      where s.id = sesion_id and s.usuario_id = (select auth.uid())
    )
  );

create policy "escenarios_update" on escenarios
  for update to authenticated
  using (
    exists (
      select 1 from sesiones s
      where s.id = sesion_id and s.usuario_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from sesiones s
      where s.id = sesion_id and s.usuario_id = (select auth.uid())
    )
  );

drop policy if exists "respuestas propias" on respuestas;
drop policy if exists "respuestas_select" on respuestas;
drop policy if exists "respuestas_insert" on respuestas;

create policy "respuestas_select" on respuestas
  for select to authenticated
  using (
    (select es_admin())
    or exists (
      select 1 from escenarios e
      join sesiones s on s.id = e.sesion_id
      where e.id = escenario_id and s.usuario_id = (select auth.uid())
    )
  );

create policy "respuestas_insert" on respuestas
  for insert to authenticated
  with check (
    exists (
      select 1 from escenarios e
      join sesiones s on s.id = e.sesion_id
      where e.id = escenario_id and s.usuario_id = (select auth.uid())
    )
  );

-- Vista consolidada de sesiones completadas (respeta RLS por usuario o admin)

create or replace view resultados with (security_invoker = true) as
with agg as (
  select
    escenario_id,
    count(*) filter (where es_correcta) as aciertos,
    round(avg(tiempo_ms)) as respuesta_media_ms,
    count(*) filter (where tiempo_ms < 1000) as respuestas_rapidas
  from respuestas
  group by escenario_id
)
select
  s.id                as sesion_id,
  p.nombre,
  p.carrera,
  p.semestre,
  s.tipo_audifono,
  s.creada_en,
  case when r.posicion = 1 then 'ruido_primero' else 'calma_primero' end as orden,
  r.texto_id          as texto_ruido,
  c.texto_id          as texto_calma,
  coalesce(agg_r.aciertos, 0) as aciertos_ruido,
  coalesce(agg_c.aciertos, 0) as aciertos_calma,
  r.tiempo_lectura_ms as lectura_ruido_ms,
  c.tiempo_lectura_ms as lectura_calma_ms,
  agg_r.respuesta_media_ms as respuesta_media_ruido_ms,
  agg_c.respuesta_media_ms as respuesta_media_calma_ms,
  r.cambios_pestana   as cambios_pestana_ruido,
  c.cambios_pestana   as cambios_pestana_calma,
  coalesce(agg_r.respuestas_rapidas, 0) as respuestas_rapidas_ruido,
  coalesce(agg_c.respuestas_rapidas, 0) as respuestas_rapidas_calma,
  r.pista_audio       as pista_ruido,
  c.pista_audio       as pista_calma
from sesiones s
join perfiles   p on p.id = s.usuario_id
join escenarios r on r.sesion_id = s.id and r.tipo = 'ruido'
join escenarios c on c.sesion_id = s.id and c.tipo = 'calma'
left join agg agg_r on agg_r.escenario_id = r.id
left join agg agg_c on agg_c.escenario_id = c.id
where s.completada;

revoke all on resultados from anon, authenticated;
grant select on resultados to authenticated;

-- Textos de lectura

insert into textos (id, titulo, contenido, num_palabras) values
(1, 'La isla de Kervalen', $t1$La isla de Kervalen se encuentra en el Atlántico norte, a unas seis horas de navegación del puerto continental más cercano. Su nombre proviene de la lengua de sus primeros pobladores, en la que la palabra kerva significaba niebla y la terminación len quería decir tierra. Los marinos la llamaban por eso la tierra de la niebla, ya que durante buena parte del año una bruma espesa cubre sus acantilados y solo se despeja unas horas al mediodía.

Los primeros registros de población datan del siglo XI, cuando familias de pescadores levantaron las primeras casas junto a la única bahía protegida del viento. En 1612, un incendio destruyó por completo el puerto de Brame, el asentamiento principal, y sus habitantes lo reconstruyeron con piedra gris extraída de los acantilados del sur, un material que desde entonces distingue a todas las construcciones de la isla.

La economía de Kervalen depende del cultivo de un alga llamada morelia, que crece en las aguas frías de la costa oeste. Se cosecha una sola vez al año, durante la primavera, y se seca al aire en unas torres de madera conocidas como saltos. Una vez seca, la morelia se exporta a talleres de tintorería, porque de ella se obtiene un tinte azul muy apreciado por su resistencia a la luz.

El edificio más conocido de la isla es el faro de Dos Hermanas, de cuarenta metros de altura, cuya luz gira y se enciende cada nueve segundos. Cada noviembre, los isleños celebran la fiesta del Primer Hielo, en la que las familias cuelgan lámparas de papel en sus botes y recorren la bahía al anochecer.

En la actualidad, el mayor problema de Kervalen es la erosión de su costa este, que retrocede alrededor de dos metros por década. El consejo insular ha sembrado barreras de junco para frenar el avance del mar, con resultados todavía parciales. Sus mil novecientos habitantes discuten, además, si deben aceptar la construcción de un puente que la conecte con el continente, una obra que cambiaría para siempre el ritmo tranquilo de la isla.$t1$, 344),
(2, 'El valle de Tarmiza', $t2$El valle de Tarmiza se abre entre dos cordilleras altas, a tres días de camino del llano más cercano. Su nombre viene de una lengua antigua de montaña, en la que la palabra tarmi significaba viento y la terminación za quería decir casa. Los viajeros lo llamaban por eso la casa del viento, porque las corrientes bajan de los nevados durante toda la tarde y silban entre las calles de sus pueblos.

Los primeros registros de población datan del siglo XII, cuando familias de pastores construyeron corrales de piedra en las laderas soleadas. En 1787, una crecida del río Olba sepultó el mercado de Teyo, el poblado principal, y sus habitantes lo reconstruyeron en una terraza más alta, con muros de adobe reforzado que todavía se conservan y que dan su color pardo a todo el pueblo.

La economía de Tarmiza gira alrededor de la cría de la cabra ceniza, un animal pequeño que soporta bien las heladas. Su fibra se peina una sola vez al año, durante el invierno, y con ella se hila un tejido conocido como velo de tarmi. Ese tejido se vende a talleres del llano, porque conserva el calor y mantiene un color gris perla que no necesita teñirse.

La construcción más conocida del valle es el puente de Siete Arcos, de sesenta metros de largo, en cuyo centro cuelga una campana que se toca una vez al mediodía. Cada agosto, los habitantes celebran la fiesta de las Cometas Largas, en la que los vecinos suben a la ladera del monte Umón y vuelan cometas de tela teñida de colores vivos.

En la actualidad, el mayor problema de Tarmiza es el retroceso del glaciar Umón, que alimenta el río y reduce el agua disponible desde hace tres décadas. El consejo del valle ha construido estanques de piedra, llamados espejos, para guardar el agua de los deshielos, con resultados todavía parciales. Sus dos mil trescientos habitantes discuten, además, si deben aceptar la construcción de un túnel que acorte el viaje hacia el llano, una obra que cambiaría para siempre la vida apartada del valle.$t2$, 348),
(3, 'La meseta de Veldara', $t3$La meseta de Veldara se extiende a más de mil ochocientos metros de altura, rodeada por barrancos de arenisca pálida y lomas secas. Durante el día el aire resulta seco y ardiente, pero al caer la noche el frío desciende con rapidez hasta dejar escarcha en el suelo. Para evitar que el sol evapore el agua que baja de las cumbres vecinas, sus pobladores conducen los manantiales por canales bajo tierra conocidos como acequias ciegas, conectados a la superficie mediante pequeños pozos de ventilación.

El reparto del agua se organiza desde hace generaciones mediante un sistema fijo de turnos. Un vecino elegido cada dos años, llamado el abridor, recorre al amanecer las compuertas de piedra y libera el caudal hacia cada parcela según el orden de un cuaderno de cuero. Ninguna familia puede desviar el flujo fuera de su horario, y quien desperdicie parte del riego pierde el siguiente turno en favor de los huertos comunales.

Aunque las huertas sostienen la mesa diaria, la fama de Veldara nace de sus talleres de vidrio verdoso. Los artesanos mezclan arena fina del norte con ceniza de arbustos secos y la funden en hornos de barro orientados hacia el viento, que aviva las brasas sin usar fuelle. Cada otoño, pequeñas recuas bajan por los desfiladeros para cambiar frascos, lentes y vasijas por sal, telas gruesas y útiles de hierro.

En el centro del pueblo está la Casa de los Pliegos, una sala fresca tallada en la roca donde se guardan mapas de rutas, notas de lluvia y diarios de viajeros. Cuando el cielo invernal queda despejado, las familias suben a las azoteas planas en la semana de las Luces Frías para reconocer estrellas y enseñar a los niños a guiarse de noche.

En los últimos quince años, las lluvias escasas y la partida de jóvenes hacia la costa han puesto en riesgo el cuidado de las acequias ciegas. Frente a ese desgaste, una escuela del lugar reúne a maestros mayores y aprendices para registrar el oficio subterráneo y probar hornos que gasten menos leña.$t3$, 341),
(4, 'Los humedales de Corvín', $t4$Los humedales de Corvín forman un laberinto de lagunas tranquilas, islas de totora y canales estrechos donde confluyen dos ríos lentos antes de llegar al mar. Durante los meses de lluvia el agua sube más de un metro y obliga a levantar las casas sobre pilotes de roble. En cambio, durante la estación seca reaparecen largos senderos de tierra firme que enlazan a pie las aldeas más cercanas.

Para cruzar los canales, los habitantes del lugar construyen barcas de fondo plano llamadas chatas. En lugar de remos, las mueven apoyando varas largas contra el lecho de fango, porque las palas comunes suelen trabarse con las raíces sumergidas. Los carpinteros arman cada casco sin clavos de metal, encajando tablas de madera que luego sellan con resina tibia de pino para frenar el paso del agua.

Gran parte de los alimentos diarios nace en balsas tejidas con tallos trenzados y cubiertas con limo fértil sacado del fondo. Sobre esas huertas flotantes, que suben y bajan al ritmo de la marea, las familias cultivan hierbas aromáticas, verduras de hoja y raíces amargas muy usadas en caldos. Además, los pescadores suspenden por completo el uso de redes durante seis semanas cada primavera, con el fin de que las aves de paso puedan anidar sin sustos.

El territorio se rige desde 1894 por el Acuerdo de las Tres Orillas, firmado luego de que una compañía foránea intentara drenar las marismas del sur para abrir pastizales de ganado. El pacto fijó que los canales principales son bienes comunes que nadie puede cercar ni vender, una norma que todavía consultan las asambleas vecinales ante cada obra nueva.

Hoy el reto más urgente de Corvín es el avance de un helecho flotante invasor, llegado por accidente en el casco de barcas de carga hace menos de diez años. Al cubrir la superficie como una capa espesa, quita la luz del sol y baja el oxígeno del agua, por lo que grupos de vecinos lo sacan a mano cada mes para cuidar a los peces del lugar.$t4$, 338)
on conflict (id) do update set
  titulo       = excluded.titulo,
  contenido    = excluded.contenido,
  num_palabras = excluded.num_palabras;

-- Preguntas (10 por texto, 40 en total)

insert into preguntas (texto_id, orden, enunciado, opciones) values
(1, 1, '¿Qué son los «saltos» mencionados en la lectura?',
 '["Los acantilados más altos de la costa oeste","Las barreras vegetales que frenan el avance del mar","Torres de madera donde se seca al aire el alga morelia","Los botes que salen a pescar cerca de la bahía"]'),
(1, 2, '¿En qué momento del día suele despejarse la bruma que cubre los acantilados de Kervalen?',
 '["Durante unas horas al mediodía","Al amanecer, antes de salir los barcos","Solo al anochecer, cuando baja la marea","Durante toda la tarde, cuando cambia el viento"]'),
(1, 3, '¿A qué ritmo retrocede actualmente la costa este de la isla debido a la erosión?',
 '["Alrededor de medio metro por década","Alrededor de dos metros por década","Alrededor de cinco metros por década","Alrededor de diez metros por década"]'),
(1, 4, '¿Por qué los primeros pescadores levantaron sus casas junto a esa bahía en particular?',
 '["Porque allí crecía en abundancia el alga morelia","Porque era el punto más cercano al continente","Porque el agua era más cálida durante el invierno","Porque era la única bahía protegida del viento"]'),
(1, 5, '¿Qué altura tiene el faro de Dos Hermanas?',
 '["Veinte metros","Cuarenta metros","Sesenta metros","Ochenta metros"]'),
(1, 6, '¿Por qué los talleres de tintorería aprecian especialmente el tinte azul de la morelia?',
 '["Porque se seca más rápido que otros pigmentos marinos","Porque puede cosecharse durante todo el año","Porque es muy resistente a la luz","Porque no requiere mezclarse con agua dulce"]'),
(1, 7, '¿Por qué genera discusión entre los habitantes la posible construcción de un puente hacia el continente?',
 '["Porque impediría el paso de los botes hacia el faro","Porque obligaría a talar las barreras de junco de la costa este","Porque encarecería el envío de las cosechas por barco","Porque cambiaría para siempre el ritmo tranquilo de la isla"]'),
(1, 8, '¿Qué huella dejó la reconstrucción del puerto de Brame tras el incendio de 1612?',
 '["La piedra gris del sur pasó a distinguir a todas las construcciones de la isla","El poblado principal se trasladó definitivamente a la costa oeste","Se prohibió construir torres de madera cerca del mar","Se levantó el faro de Dos Hermanas para vigilar el puerto"]'),
(1, 9, '¿En qué mes y momento del día recorren la bahía los botes durante la fiesta del Primer Hielo?',
 '["En octubre, al amanecer","En noviembre, al anochecer","En noviembre, al mediodía","En diciembre, al atardecer"]'),
(1, 10, '¿A qué distancia aproximada se encuentra Kervalen del puerto continental más cercano?',
 '["A unas dos horas de navegación","A un día completo de travesía","A unas seis horas de navegación","A tres días de navegación"]'),
(2, 1, '¿Qué provocó en 1787 la destrucción del mercado de Teyo?',
 '["Una crecida del río Olba","Un alud desprendido desde los nevados cercanos","Una helada prolongada durante el invierno","Un viento fuerte que derribó los corrales"]'),
(2, 2, '¿Qué ocurre cada día en el centro del puente de Siete Arcos?',
 '["Se instalan puestos para vender tejidos del valle","Se revisa el nivel del agua que baja del glaciar","Se cuelgan cometas de tela para anunciar el verano","Se toca una vez al mediodía una campana que cuelga allí"]'),
(2, 3, 'En la lengua antigua de montaña, ¿qué significaba la terminación «za» del nombre Tarmiza?',
 '["Viento","Casa","Nevado","Valle"]'),
(2, 4, '¿Desde hace cuánto tiempo reduce el retroceso del glaciar Umón el agua disponible en el valle?',
 '["Desde hace una década","Desde hace dos décadas","Desde hace tres décadas","Desde finales del siglo XVIII"]'),
(2, 5, '¿En qué época del año se peina la fibra de la cabra ceniza?',
 '["Durante el invierno","Durante la primavera","Durante el otoño","Dos veces al año, en verano e invierno"]'),
(2, 6, 'Además de usar muros de adobe reforzado, ¿qué cambio aplicaron los habitantes al reconstruir el poblado principal?',
 '["Lo dividieron en corrales junto al puente","Lo levantaron en una terraza más alta","Desviaron el cauce del río hacia unos estanques","Lo acercaron al camino que lleva al llano"]'),
(2, 7, '¿Cuántos habitantes tiene aproximadamente el valle de Tarmiza?',
 '["Mil doscientos","Mil ochocientos","Dos mil cien","Dos mil trescientos"]'),
(2, 8, '¿Qué cualidad explica que el tejido «velo de tarmi» se venda sin teñir en los talleres del llano?',
 '["Que su fibra rechaza cualquier pigmento natural","Que los compradores prefieren teñirlo después de comprarlo","Que mantiene por sí mismo un color gris perla","Que el frío de las heladas blanquea la fibra al secarse"]'),
(2, 9, '¿Dónde se reúnen los vecinos cada agosto para volar cometas de tela teñida?',
 '["En la ladera del monte Umón","Sobre el puente de Siete Arcos","En la plaza central del mercado de Teyo","Junto a los estanques de piedra del consejo"]'),
(2, 10, '¿Por qué los viajeros llamaban al valle «la casa del viento»?',
 '["Porque allí se fabrican cometas que vuelan todo el año","Porque el camino hacia el llano cruza una llanura abierta","Porque sus casas de adobe tienen techos muy altos","Porque las corrientes bajan de los nevados toda la tarde y silban por las calles"]'),
(3, 1, '¿Qué documentos se conservan dentro de la Casa de los Pliegos?',
 '["Escrituras de tierras, títulos de riego y censos de artesanos","Recetas de vidrio, tratados de astronomía y cartas costeras","Contratos de trueque, planos de hornos y leyes de la meseta","Mapas de rutas, notas de lluvia y diarios de viajeros"]'),
(3, 2, '¿Para qué conducen los pobladores el agua de los manantiales por «acequias ciegas»?',
 '["Para evitar que el sol evapore el agua que baja de las cumbres","Para impedir que la arena del norte enturbie el caudal","Para calentar el agua antes de que llegue a los huertos","Para ocultar los manantiales de los viajeros que cruzan la meseta"]'),
(3, 3, '¿Cómo logran avivar las brasas los hornos de barro de Veldara sin usar fuelle?',
 '["Quemando madera resinosa traída de la costa","Instalándolos dentro de cuevas talladas en arenisca","Orientándolos hacia el viento","Añadiendo sal gruesa a la arena caliente"]'),
(3, 4, '¿Qué sanción recibe la familia que desperdicia parte de su riego?',
 '["Debe limpiar los pozos de ventilación del canal","Pierde su siguiente turno en favor de los huertos comunales","Paga una multa con piezas de vidrio al pueblo","Queda fuera del reparto durante todo un año"]'),
(3, 5, '¿Qué dos factores han puesto en riesgo el cuidado de las acequias ciegas en los últimos quince años?',
 '["Los derrumbes de los barrancos y el paso de recuas","El aumento del frío nocturno y el cierre de los talleres de vidrio","El desgaste de las compuertas y el exceso de visitantes","Las lluvias escasas y la partida de jóvenes hacia la costa"]'),
(3, 6, '¿Qué obtienen las recuas de Veldara cuando bajan en otoño a intercambiar sus piezas de vidrio?',
 '["Barro fino, ceniza de arbustos y cuadernos de cuero","Sal, telas gruesas y útiles de hierro","Arena blanca, leña seca y semillas de invierno","Piedra tallada, aceite para lámparas y trigo"]'),
(3, 7, '¿Qué ocurre con el ambiente de la meseta al caer la noche?',
 '["Se levanta una neblina tibia sobre los barrancos","Sube el viento húmedo desde los desfiladeros","El frío desciende con rapidez hasta dejar escarcha en el suelo","Se mantienen las mismas temperaturas suaves del mediodía"]'),
(3, 8, 'Además de registrar el oficio subterráneo de reparación, ¿qué busca probar la escuela local?',
 '["Hornos que gasten menos leña","Compuertas automáticas de hierro","Pozos profundos para extraer agua del subsuelo","Nuevos colores para los frascos de exportación"]'),
(3, 9, '¿Con qué fin suben las familias a las azoteas planas durante la semana de las Luces Frías?',
 '["Para esperar la llegada de las recuas desde la costa","Para encender señales luminosas hacia las aldeas vecinas","Para reconocer estrellas y enseñar a los niños a guiarse de noche","Para vigilar que las compuertas de piedra permanezcan cerradas"]'),
(3, 10, '¿Cada cuánto tiempo se elige al vecino encargado de abrir las compuertas principales?',
 '["Cada dos años","Cada año, al cambiar la estación","Cada cuatro años, tras las lluvias","Cada cinco años, por sorteo entre las parcelas"]'),
(4, 1, '¿De qué manera perjudica a los peces del lugar el helecho flotante invasor?',
 '["Libera una sustancia amarga que contamina los sedimentos del fondo","Se enreda en las redes de pesca y rompe las crías en primavera","Desplaza las balsas de cultivo hacia la desembocadura del mar","Cubre la superficie, quita la luz del sol y baja el oxígeno del agua"]'),
(4, 2, '¿Por qué los pescadores dejan de usar redes durante seis semanas cada primavera?',
 '["Para permitir que los peces nativos crezcan sin presión","Para que las aves de paso puedan anidar sin sustos","Para limpiar los canales antes de la crecida anual","Para esperar a que baje la fuerza de la corriente"]'),
(4, 3, '¿Qué sucede en los humedales de Corvín durante la estación seca?',
 '["Reaparecen senderos de tierra firme que enlazan a pie las aldeas cercanas","Las familias bajan sus viviendas de los pilotes para acercarse al agua","Los dos ríos dejan de llegar al mar y se secan las islas de totora","Se suspende el tránsito de barcas hasta que regresa la lluvia"]'),
(4, 4, '¿Por qué los habitantes impulsan sus «chatas» con varas largas en lugar de usar remos?',
 '["Porque los canales son demasiado estrechos para abrir dos remos","Porque la madera del roble resulta muy pesada para tallar remos","Porque las palas comunes suelen trabarse con las raíces sumergidas","Porque las varas permiten avanzar más rápido cuando sube la marea"]'),
(4, 5, '¿Qué hecho motivó en 1894 la firma del Acuerdo de las Tres Orillas?',
 '["Una disputa entre aldeas por el cobro de paso en los canales","El intento de una compañía foránea de drenar las marismas del sur para pastizales","Una crecida histórica que cubrió los campos del norte","La tala masiva de los bosques de roble cercanos a la costa"]'),
(4, 6, '¿Con qué materiales se construyen las huertas flotantes de Corvín?',
 '["Con troncos de roble atados y arena de la costa","Con tablas de madera selladas y tierra traída de los senderos","Con tallos trenzados y limo fértil sacado del fondo","Con cañas secas recubiertas con hojas de helecho"]'),
(4, 7, '¿Por qué las viviendas del humedal se construyen sobre pilotes de roble?',
 '["Porque el suelo de totora no resiste el peso de los muros de piedra","Porque así las familias pueden amarrar sus balsas debajo de la casa","Porque la altura protege los hogares de las aves y animales del fango","Porque durante los meses de lluvia el agua sube más de un metro"]'),
(4, 8, '¿Qué establece el pacto de 1894 sobre los canales principales del territorio?',
 '["Que son bienes comunes que nadie puede cercar ni vender","Que solo las familias nativas pueden navegar por ellos","Que cada aldea debe administrar de forma privada su propio tramo","Que las asambleas deben renovar sus permisos cada diez años"]'),
(4, 9, '¿Cómo llegó el helecho invasor a Corvín y cómo intentan contenerlo actualmente?',
 '["Lo sembraron por error para frenar la crecida y hoy lo cortan con barcas mecánicas","Llegó por accidente en barcas de carga y grupos de vecinos lo retiran a mano cada mes","Lo arrastró la marea desde el mar y las autoridades lo combaten drenando lagunas","Lo trajeron las aves de paso y se controla cerrando los canales en verano"]'),
(4, 10, '¿Cómo sellan los carpinteros las tablas encajadas de las chatas para frenar el paso del agua?',
 '["Con clavos de cobre remachados a mano","Con barro mezclado con tallos de totora","Con capas de corteza prensada de roble","Con resina tibia de pino"]')
on conflict (texto_id, orden) do update set
  enunciado = excluded.enunciado,
  opciones  = excluded.opciones;

-- Respuestas correctas (índice 0-3, balance global 10 A, 10 B, 10 C, 10 D)

insert into respuestas_correctas (pregunta_id, correcta)
select p.id,
  case
    when p.texto_id = 1 and p.orden = 1  then 2
    when p.texto_id = 1 and p.orden = 2  then 0
    when p.texto_id = 1 and p.orden = 3  then 1
    when p.texto_id = 1 and p.orden = 4  then 3
    when p.texto_id = 1 and p.orden = 5  then 1
    when p.texto_id = 1 and p.orden = 6  then 2
    when p.texto_id = 1 and p.orden = 7  then 3
    when p.texto_id = 1 and p.orden = 8  then 0
    when p.texto_id = 1 and p.orden = 9  then 1
    when p.texto_id = 1 and p.orden = 10 then 2
    when p.texto_id = 2 and p.orden = 1  then 0
    when p.texto_id = 2 and p.orden = 2  then 3
    when p.texto_id = 2 and p.orden = 3  then 1
    when p.texto_id = 2 and p.orden = 4  then 2
    when p.texto_id = 2 and p.orden = 5  then 0
    when p.texto_id = 2 and p.orden = 6  then 1
    when p.texto_id = 2 and p.orden = 7  then 3
    when p.texto_id = 2 and p.orden = 8  then 2
    when p.texto_id = 2 and p.orden = 9  then 0
    when p.texto_id = 2 and p.orden = 10 then 3
    when p.texto_id = 3 and p.orden = 1  then 3
    when p.texto_id = 3 and p.orden = 2  then 0
    when p.texto_id = 3 and p.orden = 3  then 2
    when p.texto_id = 3 and p.orden = 4  then 1
    when p.texto_id = 3 and p.orden = 5  then 3
    when p.texto_id = 3 and p.orden = 6  then 1
    when p.texto_id = 3 and p.orden = 7  then 2
    when p.texto_id = 3 and p.orden = 8  then 0
    when p.texto_id = 3 and p.orden = 9  then 2
    when p.texto_id = 3 and p.orden = 10 then 0
    when p.texto_id = 4 and p.orden = 1  then 3
    when p.texto_id = 4 and p.orden = 2  then 1
    when p.texto_id = 4 and p.orden = 3  then 0
    when p.texto_id = 4 and p.orden = 4  then 2
    when p.texto_id = 4 and p.orden = 5  then 1
    when p.texto_id = 4 and p.orden = 6  then 2
    when p.texto_id = 4 and p.orden = 7  then 3
    when p.texto_id = 4 and p.orden = 8  then 0
    when p.texto_id = 4 and p.orden = 9  then 1
    when p.texto_id = 4 and p.orden = 10 then 3
  end
from preguntas p
on conflict (pregunta_id) do update set
  correcta = excluded.correcta;
