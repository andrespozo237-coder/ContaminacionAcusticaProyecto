-- Sprint 4 (ACT-18): sincronización de correo en perfiles para consulta del administrador (protegida por RLS)

alter table public.perfiles
  add column if not exists email text;

update public.perfiles p
set email = u.email
from auth.users u
where u.id = p.id
  and (p.email is null or p.email is distinct from u.email);

create or replace function public.crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nombre text;
  v_carrera text;
  v_semestre_txt text;
  v_semestre smallint;
  v_rol text;
begin
  v_nombre := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Estudiante'
  );
  v_nombre := btrim(regexp_replace(v_nombre, '\s+', ' ', 'g'));
  -- Si Google/SSO institucional envía U+FFFD () o caracteres inválidos, usar alias seguro para obligar corrección en /perfil
  if v_nombre = ''
    or v_nombre ~ chr(65533)
    or v_nombre ~ '[<>]'
    or v_nombre ~ '^[=+\-@]'
  then
    v_nombre := coalesce(
      nullif(regexp_replace(split_part(coalesce(new.email, ''), '@', 1), '[^A-Za-z0-9._-]', '', 'g'), ''),
      'Estudiante'
    );
  end if;
  if char_length(v_nombre) < 3 then
    v_nombre := rpad(v_nombre, 3, '_');
  elsif char_length(v_nombre) > 60 then
    v_nombre := left(v_nombre, 60);
  end if;

  v_carrera := nullif(trim(new.raw_user_meta_data ->> 'carrera'), '');
  if v_carrera is not null and v_carrera not in (
    'Departamento de Ciencias de la Computación',
    'Departamento de Ciencias Económicas, Administrativas y del Comercio',
    'Departamento de Ciencias de la Energía y Mecánica',
    'Departamento de Ciencias de la Tierra y la Construcción',
    'Departamento de Ciencias de la Vida y de la Agricultura',
    'Departamento de Ciencias Humanas y Sociales',
    'Departamento de Eléctrica, Electrónica y Telecomunicaciones',
    'Departamento de Ciencias Médicas',
    'Departamento de Seguridad y Defensa'
  ) then
    v_carrera := null;
  end if;

  v_semestre_txt := nullif(trim(new.raw_user_meta_data ->> 'semestre'), '');
  if v_semestre_txt ~ '^\d+$' and v_semestre_txt::int between 1 and 10 then
    v_semestre := v_semestre_txt::smallint;
  else
    v_semestre := null;
  end if;

  v_rol := case
    when (new.raw_app_meta_data ->> 'rol') = 'admin'
      or lower(coalesce(new.email, '')) in ('andrespozo237@gmail.com', 'xaviercamaton@gmail.com')
    then 'admin'
    else 'estudiante'
  end;

  insert into public.perfiles (id, nombre, email, carrera, semestre, rol)
  values (new.id, v_nombre, new.email, v_carrera, v_semestre, v_rol)
  on conflict (id) do update
    set nombre   = excluded.nombre,
        email    = coalesce(excluded.email, public.perfiles.email),
        carrera  = coalesce(excluded.carrera, public.perfiles.carrera),
        semestre = coalesce(excluded.semestre, public.perfiles.semestre),
        rol      = excluded.rol;
  return new;
end $$;
