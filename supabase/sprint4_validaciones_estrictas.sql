-- Sprint 4: Validaciones estrictas en servidor (PostgreSQL / Supabase)
-- Protege perfiles y escenarios frente a peticiones directas a la API saltándose el frontend.

-- 1. Restricciones en public.perfiles
alter table public.perfiles
  drop constraint if exists perfiles_nombre_check,
  drop constraint if exists perfiles_nombre_higiene_check,
  drop constraint if exists perfiles_nombre_formato_check,
  drop constraint if exists perfiles_carrera_check,
  drop constraint if exists perfiles_semestre_check;

-- Higiene básica aplicable a toda fila (incluyendo creación inicial desde Google OAuth)
alter table public.perfiles
  add constraint perfiles_nombre_higiene_check check (
    char_length(nombre) between 3 and 60
    and nombre = btrim(nombre)
    and nombre !~ chr(65533)
    and nombre !~ '[<>]'
    and nombre !~ '^[=+\-@]'
    and nombre !~ '\s{2,}'
  ) not valid;

-- Formato alfabético estricto (nombre + apellido reales) al completar perfil académico
alter table public.perfiles
  add constraint perfiles_nombre_formato_check check (
    rol = 'admin'
    or (carrera is null and semestre is null)
    or (
      char_length(nombre) between 5 and 60
      and nombre ~ '^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+([ ''-][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)+$'
      and nombre ~ ' '
      and nombre !~* '([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])\1\1'
    )
  ) not valid;

-- Catálogo oficial cerrado de los 9 departamentos ESPE
alter table public.perfiles
  add constraint perfiles_carrera_check check (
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
  );

-- Semestre unificado estrictamente en 1..10
alter table public.perfiles
  add constraint perfiles_semestre_check check (
    semestre is null or (semestre between 1 and 10)
  );

-- 2. Restricciones en public.escenarios
alter table public.escenarios
  drop constraint if exists escenarios_cambios_pestana_check,
  drop constraint if exists escenarios_distracciones_en_pico_lte_total_check;

alter table public.escenarios
  add constraint escenarios_cambios_pestana_check check (
    cambios_pestana between 0 and 10000
  );

alter table public.escenarios
  add constraint escenarios_distracciones_en_pico_lte_total_check check (
    distracciones_en_pico <= total_distracciones
  );
