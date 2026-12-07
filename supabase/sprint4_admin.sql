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
  if char_length(v_nombre) < 3 then
    v_nombre := rpad(v_nombre, 3, '_');
  elsif char_length(v_nombre) > 60 then
    v_nombre := left(v_nombre, 60);
  end if;

  v_carrera := nullif(trim(new.raw_user_meta_data ->> 'carrera'), '');
  if v_carrera is not null then
    if char_length(v_carrera) < 3 then
      v_carrera := null;
    elsif char_length(v_carrera) > 100 then
      v_carrera := left(v_carrera, 100);
    end if;
  end if;

  v_semestre_txt := nullif(trim(new.raw_user_meta_data ->> 'semestre'), '');
  if v_semestre_txt ~ '^\d+$' and v_semestre_txt::int between 1 and 12 then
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
