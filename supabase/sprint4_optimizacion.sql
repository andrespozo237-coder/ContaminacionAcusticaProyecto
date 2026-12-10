-- Sprint 4: Optimización de consultas, vista resultados, índices y RPC obtener_escenario_activo

-- 1. Índices puntuales para búsquedas frecuentes en /preparacion, /escenario, /cierre y /admin
create index if not exists sesiones_usuario_comp_fecha_idx
  on public.sesiones (usuario_id, completada, creada_en desc);

create index if not exists sesiones_creada_en_desc_idx
  on public.sesiones (creada_en desc);

create index if not exists perfiles_creado_en_desc_idx
  on public.perfiles (creado_en desc);

-- 2. Vista resultados reescrita con pre-agregación (reemplaza 4 subconsultas correlacionadas por fila)
create or replace view public.resultados with (security_invoker = true) as
with agg as (
  select
    escenario_id,
    count(*) filter (where es_correcta) as aciertos,
    round(avg(tiempo_ms)) as respuesta_media_ms
  from public.respuestas
  group by escenario_id
)
select
  s.id                          as sesion_id,
  p.nombre,
  p.carrera,
  p.semestre,
  s.tipo_audifono,
  s.creada_en,
  case when r.posicion = 1 then 'ruido_primero' else 'calma_primero' end as orden,
  r.texto_id                    as texto_ruido,
  c.texto_id                    as texto_calma,
  coalesce(agg_r.aciertos, 0)   as aciertos_ruido,
  coalesce(agg_c.aciertos, 0)   as aciertos_calma,
  r.tiempo_lectura_ms           as lectura_ruido_ms,
  c.tiempo_lectura_ms           as lectura_calma_ms,
  agg_r.respuesta_media_ms      as respuesta_media_ruido_ms,
  agg_c.respuesta_media_ms      as respuesta_media_calma_ms,
  r.cambios_pestana             as cambios_pestana_ruido,
  c.cambios_pestana             as cambios_pestana_calma,
  r.porcentaje_atencion         as porcentaje_atencion_ruido,
  c.porcentaje_atencion         as porcentaje_atencion_calma,
  r.total_distracciones         as distracciones_ruido,
  c.total_distracciones         as distracciones_calma,
  r.picos_ruido                 as picos_ruido,
  c.picos_ruido                 as picos_calma,
  r.distracciones_en_pico       as distracciones_en_pico_ruido,
  c.distracciones_en_pico       as distracciones_en_pico_calma,
  r.camara_activa               as camara_activa_ruido,
  c.camara_activa               as camara_activa_calma
from public.sesiones s
join public.perfiles   p on p.id = s.usuario_id
join public.escenarios r on r.sesion_id = s.id and r.tipo = 'ruido'
join public.escenarios c on c.sesion_id = s.id and c.tipo = 'calma'
left join agg agg_r on agg_r.escenario_id = r.id
left join agg agg_c on agg_c.escenario_id = c.id
where s.completada;

revoke all on public.resultados from anon, authenticated;
grant select on public.resultados to authenticated;

-- 3. RPC obtener_escenario_activo: consolida 3 viajes secuenciales a Supabase en 1 solo viaje (respeta RLS)
create or replace function public.obtener_escenario_activo(p_posicion smallint)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_ses   record;
  v_esc   record;
  v_txt   record;
  v_pregs jsonb;
  v_resps jsonb;
begin
  if auth.uid() is null then
    raise exception 'Se requiere iniciar sesión';
  end if;
  if p_posicion not in (1, 2) then
    raise exception 'Posición de escenario no válida';
  end if;

  select id, etapa, completada, tipo_audifono
  into v_ses
  from public.sesiones
  where usuario_id = auth.uid() and not completada
  order by creada_en desc
  limit 1;

  if not found then
    return jsonb_build_object('estado', 'sin_sesion');
  end if;

  if v_ses.etapa is distinct from ('escenario' || p_posicion) then
    return jsonb_build_object(
      'estado', 'otra_etapa',
      'etapa', v_ses.etapa,
      'sesion', to_jsonb(v_ses)
    );
  end if;

  select id, tipo, texto_id, posicion, tiempo_lectura_ms, cambios_pestana
  into v_esc
  from public.escenarios
  where sesion_id = v_ses.id and posicion = p_posicion
  limit 1;

  if not found then
    return jsonb_build_object('estado', 'sin_escenario');
  end if;

  select id, titulo, contenido, num_palabras
  into v_txt
  from public.textos
  where id = v_esc.texto_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'orden', orden,
        'enunciado', enunciado,
        'opciones', opciones
      )
      order by orden asc
    ),
    '[]'::jsonb
  )
  into v_pregs
  from public.preguntas
  where texto_id = v_esc.texto_id;

  select coalesce(
    jsonb_agg(jsonb_build_object('orden', orden) order by orden asc),
    '[]'::jsonb
  )
  into v_resps
  from public.respuestas
  where escenario_id = v_esc.id;

  return jsonb_build_object(
    'estado', 'ok',
    'sesion', to_jsonb(v_ses),
    'escenario', to_jsonb(v_esc),
    'texto', to_jsonb(v_txt),
    'preguntas', v_pregs,
    'respuestas', v_resps
  );
end $$;

revoke all on function public.obtener_escenario_activo(smallint) from public, anon;
grant execute on function public.obtener_escenario_activo(smallint) to authenticated;
