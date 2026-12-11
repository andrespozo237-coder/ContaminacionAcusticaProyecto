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
  texto_id smallint not null references textos(id),
  posicion smallint not null check (posicion in (1,2)),
  tiempo_lectura_ms int check (tiempo_lectura_ms is null or tiempo_lectura_ms between 0 and 1800000),
  cambios_pestana int not null default 0 constraint escenarios_cambios_pestana_check check (cambios_pestana between 0 and 10000),
  unique (sesion_id, posicion),
  unique (sesion_id, tipo)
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

-- Asigna orden y texto en ciclos de 4 o reanuda sesión abierta

drop function if exists crear_sesion(smallint, text);

create or replace function crear_sesion(p_audifono text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ses sesiones;
  v_n bigint;
  v_primero text;
  v_texto_ruido smallint;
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
  v_primero := case when v_n % 2 = 0 then 'ruido' else 'calma' end;
  v_texto_ruido := case when v_n % 4 < 2 then 1 else 2 end;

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

  insert into escenarios (sesion_id, tipo, texto_id, posicion) values
    (v_ses.id, 'ruido', v_texto_ruido,     case when v_primero = 'ruido' then 1 else 2 end),
    (v_ses.id, 'calma', 3 - v_texto_ruido, case when v_primero = 'calma' then 1 else 2 end);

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
  coalesce(agg_c.respuestas_rapidas, 0) as respuestas_rapidas_calma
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

En la actualidad, el mayor problema de Kervalen es la erosión de su costa este, que retrocede alrededor de dos metros por década. El consejo insular ha sembrado barreras de junco para frenar el avance del mar, con resultados todavía parciales. Sus mil novecientos habitantes discuten, además, si deben aceptar la construcción de un puente que la conecte con el continente, una obra que cambiaría para siempre el ritmo tranquilo de la isla.$t1$, 332),
(2, 'El valle de Tarmiza', $t2$El valle de Tarmiza se abre entre dos cordilleras altas, a tres días de camino del llano más cercano. Su nombre viene de una lengua antigua de montaña, en la que la palabra tarmi significaba viento y la terminación za quería decir casa. Los viajeros lo llamaban por eso la casa del viento, porque las corrientes bajan de los nevados durante toda la tarde y silban entre las calles de sus pueblos.

Los primeros registros de población datan del siglo XII, cuando familias de pastores construyeron corrales de piedra en las laderas soleadas. En 1787, una crecida del río Olba sepultó el mercado de Teyo, el poblado principal, y sus habitantes lo reconstruyeron en una terraza más alta, con muros de adobe reforzado que todavía se conservan y que dan su color pardo a todo el pueblo.

La economía de Tarmiza gira alrededor de la cría de la cabra ceniza, un animal pequeño que soporta bien las heladas. Su fibra se peina una sola vez al año, durante el invierno, y con ella se hila un tejido conocido como velo de tarmi. Ese tejido se vende a talleres del llano, porque conserva el calor y mantiene un color gris perla que no necesita teñirse.

La construcción más conocida del valle es el puente de Siete Arcos, de sesenta metros de largo, en cuyo centro cuelga una campana que se toca una vez al mediodía. Cada agosto, los habitantes celebran la fiesta de las Cometas Largas, en la que los vecinos suben a la ladera del monte Umón y vuelan cometas de tela teñida de colores vivos.

En la actualidad, el mayor problema de Tarmiza es el retroceso del glaciar Umón, que alimenta el río y reduce el agua disponible desde hace tres décadas. El consejo del valle ha construido estanques de piedra, llamados espejos, para guardar el agua de los deshielos, con resultados todavía parciales. Sus dos mil trescientos habitantes discuten, además, si deben aceptar la construcción de un túnel que acorte el viaje hacia el llano, una obra que cambiaría para siempre la vida apartada del valle.$t2$, 334)
on conflict (id) do nothing;

-- Preguntas (10 por texto)

insert into preguntas (texto_id, orden, enunciado, opciones) values
(1, 1, '¿Qué significaba la palabra kerva en la lengua de los primeros pobladores?',
 '["Tierra","Niebla","Viento","Mar"]'),
(1, 2, '¿De qué siglo datan los primeros registros de población de la isla?',
 '["Del siglo IX","Del siglo XI","Del siglo XIII","Del siglo XVII"]'),
(1, 3, '¿Qué ocurrió en el año 1612?',
 '["Una crecida sepultó el mercado principal","Un incendio destruyó el puerto de Brame","Un terremoto derrumbó el faro","Una tormenta hundió la flota pesquera"]'),
(1, 4, '¿Con qué material se reconstruyó el puerto de Brame?',
 '["Madera de los bosques del norte","Adobe reforzado","Piedra gris de los acantilados del sur","Ladrillo traído del continente"]'),
(1, 5, '¿Qué es la morelia?',
 '["Un pez de aguas frías","Un alga que crece en la costa oeste","Una flor de los acantilados","Un molusco de la bahía"]'),
(1, 6, '¿Cuándo se cosecha la morelia?',
 '["Dos veces al año, en verano","Una vez al año, en primavera","Cada mes, durante todo el año","Una vez al año, en otoño"]'),
(1, 7, '¿Para qué se usa principalmente la morelia una vez seca?',
 '["Para obtener un tinte azul","Como alimento para el ganado","Para fabricar cuerdas","Como abono de los cultivos"]'),
(1, 8, '¿Cada cuánto tiempo se enciende la luz del faro de Dos Hermanas?',
 '["Cada cuatro segundos","Cada nueve segundos","Cada doce segundos","Cada veinte segundos"]'),
(1, 9, '¿Qué hacen las familias durante la fiesta del Primer Hielo?',
 '["Encienden fogatas en los acantilados","Cuelgan lámparas de papel en sus botes","Vuelan cometas de tela teñida","Tocan campanas al mediodía"]'),
(1, 10, '¿Qué medida tomó el consejo insular contra la erosión de la costa este?',
 '["Construyó muros de hormigón","Sembró barreras de junco","Trasladó las casas al interior","Levantó un dique de piedra gris"]'),
(2, 1, '¿Qué significaba la palabra tarmi en la lengua antigua de montaña?',
 '["Casa","Niebla","Viento","Monte"]'),
(2, 2, '¿De qué siglo datan los primeros registros de población del valle?',
 '["Del siglo X","Del siglo XII","Del siglo XV","Del siglo XVIII"]'),
(2, 3, '¿Qué ocurrió en el año 1787?',
 '["Un incendio destruyó el puente","Una crecida del río sepultó el mercado de Teyo","Un alud cerró el camino al llano","Una helada acabó con los rebaños"]'),
(2, 4, '¿Con qué material se reconstruyó el poblado principal?',
 '["Piedra gris de los acantilados","Madera de los bosques altos","Adobe reforzado","Ladrillo cocido"]'),
(2, 5, '¿Qué es la cabra ceniza?',
 '["Una cabra pequeña que soporta bien las heladas","Una oveja de lana oscura","Una cabra traída del llano","Un animal salvaje de los nevados"]'),
(2, 6, '¿Cuándo se peina la fibra de la cabra ceniza?',
 '["Una vez al año, en invierno","Dos veces al año, en verano","Cada mes, durante todo el año","Una vez al año, en primavera"]'),
(2, 7, '¿Por qué se aprecia el tejido llamado velo de tarmi?',
 '["Porque se tiñe con facilidad","Porque conserva el calor y no necesita teñirse","Porque es el tejido más barato del llano","Porque resiste la lluvia"]'),
(2, 8, '¿Cuánto mide el puente de Siete Arcos?',
 '["Cuarenta metros","Cincuenta metros","Sesenta metros","Setenta metros"]'),
(2, 9, '¿Qué hacen los vecinos durante la fiesta de las Cometas Largas?',
 '["Cuelgan lámparas en los botes","Vuelan cometas de tela teñida en la ladera","Tocan la campana toda la noche","Bajan en procesión al llano"]'),
(2, 10, '¿Para qué construyó el consejo del valle los estanques llamados espejos?',
 '["Para criar peces","Para guardar el agua de los deshielos","Para regar los corrales","Para atraer visitantes"]')
on conflict (texto_id, orden) do nothing;

-- Respuestas correctas (índice 0-3)

insert into respuestas_correctas (pregunta_id, correcta)
select p.id,
  case
    when p.texto_id = 1 and p.orden = 1  then 1
    when p.texto_id = 1 and p.orden = 2  then 1
    when p.texto_id = 1 and p.orden = 3  then 1
    when p.texto_id = 1 and p.orden = 4  then 2
    when p.texto_id = 1 and p.orden = 5  then 1
    when p.texto_id = 1 and p.orden = 6  then 1
    when p.texto_id = 1 and p.orden = 7  then 0
    when p.texto_id = 1 and p.orden = 8  then 1
    when p.texto_id = 1 and p.orden = 9  then 1
    when p.texto_id = 1 and p.orden = 10 then 1
    when p.texto_id = 2 and p.orden = 1  then 2
    when p.texto_id = 2 and p.orden = 2  then 1
    when p.texto_id = 2 and p.orden = 3  then 1
    when p.texto_id = 2 and p.orden = 4  then 2
    when p.texto_id = 2 and p.orden = 5  then 0
    when p.texto_id = 2 and p.orden = 6  then 0
    when p.texto_id = 2 and p.orden = 7  then 1
    when p.texto_id = 2 and p.orden = 8  then 2
    when p.texto_id = 2 and p.orden = 9  then 1
    when p.texto_id = 2 and p.orden = 10 then 1
  end
from preguntas p
on conflict (pregunta_id) do nothing;
