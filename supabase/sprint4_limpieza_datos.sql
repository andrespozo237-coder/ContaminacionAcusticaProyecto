-- Sprint 4: Reglas de calidad y limpieza de datos en vista consolidada `public.resultados`
-- Agrega el conteo de respuestas impulsivas (< 1000 ms) por escenario sin consultas adicionales.
-- Las sesiones incompletas siguen excluyéndose automáticamente mediante `where s.completada`.

create or replace view public.resultados with (security_invoker = true) as
with agg as (
  select
    escenario_id,
    count(*) filter (where es_correcta) as aciertos,
    round(avg(tiempo_ms)) as respuesta_media_ms,
    count(*) filter (where tiempo_ms < 1000) as respuestas_rapidas
  from public.respuestas
  group by escenario_id
)
select
  s.id                                 as sesion_id,
  p.nombre,
  p.carrera,
  p.semestre,
  s.tipo_audifono,
  s.creada_en,
  case when r.posicion = 1 then 'ruido_primero' else 'calma_primero' end as orden,
  r.texto_id                           as texto_ruido,
  c.texto_id                           as texto_calma,
  coalesce(agg_r.aciertos, 0)          as aciertos_ruido,
  coalesce(agg_c.aciertos, 0)          as aciertos_calma,
  r.tiempo_lectura_ms                  as lectura_ruido_ms,
  c.tiempo_lectura_ms                  as lectura_calma_ms,
  agg_r.respuesta_media_ms             as respuesta_media_ruido_ms,
  agg_c.respuesta_media_ms             as respuesta_media_calma_ms,
  r.cambios_pestana                    as cambios_pestana_ruido,
  c.cambios_pestana                    as cambios_pestana_calma,
  r.porcentaje_atencion                as porcentaje_atencion_ruido,
  c.porcentaje_atencion                as porcentaje_atencion_calma,
  r.total_distracciones                as distracciones_ruido,
  c.total_distracciones                as distracciones_calma,
  r.picos_ruido                        as picos_ruido,
  c.picos_ruido                        as picos_calma,
  r.distracciones_en_pico              as distracciones_en_pico_ruido,
  c.distracciones_en_pico              as distracciones_en_pico_calma,
  r.camara_activa                      as camara_activa_ruido,
  c.camara_activa                      as camara_activa_calma,
  coalesce(agg_r.respuestas_rapidas, 0) as respuestas_rapidas_ruido,
  coalesce(agg_c.respuestas_rapidas, 0) as respuestas_rapidas_calma
from public.sesiones s
join public.perfiles   p on p.id = s.usuario_id
join public.escenarios r on r.sesion_id = s.id and r.tipo = 'ruido'
join public.escenarios c on c.sesion_id = s.id and c.tipo = 'calma'
left join agg agg_r on agg_r.escenario_id = r.id
left join agg agg_c on agg_c.escenario_id = c.id
where s.completada;

revoke all on public.resultados from anon, authenticated;
grant select on public.resultados to authenticated;
