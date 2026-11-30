-- Sprint 3 (ACT-11 y ACT-15): columnas numéricas de atención visual (MediaPipe + ML), picos FFT y consultas de verificación del Hito 3

alter table public.escenarios
  add column if not exists porcentaje_atencion numeric(5,2)
    check (porcentaje_atencion is null or porcentaje_atencion between 0 and 100),
  add column if not exists total_distracciones integer not null default 0
    check (total_distracciones >= 0),
  add column if not exists picos_ruido integer not null default 0
    check (picos_ruido >= 0),
  add column if not exists distracciones_en_pico integer not null default 0
    check (distracciones_en_pico >= 0),
  add column if not exists camara_activa boolean not null default false;

-- Permite al estudiante guardar sus métricas resumidas por escenario (RLS controla la fila)
grant update (
  tiempo_lectura_ms,
  cambios_pestana,
  porcentaje_atencion,
  total_distracciones,
  picos_ruido,
  distracciones_en_pico,
  camara_activa
) on public.escenarios to authenticated;

-- Vista consolidada actualizada con métricas de atención y picos (respeta RLS)
create or replace view public.resultados with (security_invoker = true) as
select
  s.id                      as sesion_id,
  p.nombre,
  p.carrera,
  p.semestre,
  s.tipo_audifono,
  s.creada_en,
  case when r.posicion = 1 then 'ruido_primero' else 'calma_primero' end as orden,
  r.texto_id                as texto_ruido,
  c.texto_id                as texto_calma,
  (select count(*) filter (where x.es_correcta) from public.respuestas x where x.escenario_id = r.id) as aciertos_ruido,
  (select count(*) filter (where x.es_correcta) from public.respuestas x where x.escenario_id = c.id) as aciertos_calma,
  r.tiempo_lectura_ms       as lectura_ruido_ms,
  c.tiempo_lectura_ms       as lectura_calma_ms,
  (select round(avg(x.tiempo_ms)) from public.respuestas x where x.escenario_id = r.id) as respuesta_media_ruido_ms,
  (select round(avg(x.tiempo_ms)) from public.respuestas x where x.escenario_id = c.id) as respuesta_media_calma_ms,
  r.cambios_pestana         as cambios_pestana_ruido,
  c.cambios_pestana         as cambios_pestana_calma,
  r.porcentaje_atencion     as porcentaje_atencion_ruido,
  c.porcentaje_atencion     as porcentaje_atencion_calma,
  r.total_distracciones     as distracciones_ruido,
  c.total_distracciones     as distracciones_calma,
  r.picos_ruido             as picos_ruido,
  c.picos_ruido             as picos_calma,
  r.distracciones_en_pico   as distracciones_en_pico_ruido,
  c.distracciones_en_pico   as distracciones_en_pico_calma,
  r.camara_activa           as camara_activa_ruido,
  c.camara_activa           as camara_activa_calma
from public.sesiones s
join public.perfiles   p on p.id = s.usuario_id
join public.escenarios r on r.sesion_id = s.id and r.tipo = 'ruido'
join public.escenarios c on c.sesion_id = s.id and c.tipo = 'calma'
where s.completada;

revoke all on public.resultados from anon, authenticated;
grant select on public.resultados to authenticated;

-- Consultas de verificación para el Hito 3 (ACT-15) en el SQL Editor de Supabase:
--
-- 1) Comprobar la sesión, los dos escenarios, los tiempos de lectura y las métricas de atención IA y picos FFT:
--    select p.nombre, s.etapa, s.completada, e.posicion, e.tipo as escenario, e.texto_id,
--           e.tiempo_lectura_ms, e.porcentaje_atencion, e.total_distracciones,
--           e.picos_ruido, e.distracciones_en_pico, e.camara_activa
--    from public.sesiones s
--    join public.perfiles p on p.id = s.usuario_id
--    join public.escenarios e on e.sesion_id = s.id
--    order by s.creada_en desc, e.posicion asc;
--
-- 2) Comprobar las 20 respuestas calificadas en el servidor y sus tiempos individuales en milisegundos:
--    select p.nombre, e.posicion, e.tipo as escenario, r.orden as pregunta,
--           r.opcion_elegida, r.es_correcta, r.tiempo_ms
--    from public.respuestas r
--    join public.escenarios e on e.id = r.escenario_id
--    join public.sesiones s on s.id = e.sesion_id
--    join public.perfiles p on p.id = s.usuario_id
--    order by s.creada_en desc, e.posicion asc, r.orden asc;
--
-- 3) Consultar la vista consolidada de resultados con métricas de rendimiento y atención:
--    select * from public.resultados order by creada_en desc;
