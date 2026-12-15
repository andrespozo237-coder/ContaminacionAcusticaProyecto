# Evaluación de la contaminación acústica y su efecto sobre la atención y el rendimiento académico durante las evaluaciones en ambientes universitarios

**Universidad de las Fuerzas Armadas ESPE**  
**Autores:** Fernando Camatón-Realpes · Andrés Pozo-García  
**Stack principal:** React 18 · Vite 5 · PostgreSQL (Supabase) · MediaPipe Face Landmarker · Web Audio API · SheetJS (`xlsx`)

## Gestión Ágil del Proyecto (Scrum)

- **Tablero Scrum (GitHub Project):** [Planificación Scrum — Contaminación Acústica](https://github.com/users/andrespozo237-coder/projects/3)
- **Hitos de Revisión (Milestones):** [Ver los 4 Hitos de Revisión](https://github.com/andrespozo237-coder/ContaminacionAcusticaProyecto/milestones)
- **Product & Sprint Backlog (Issues):** [Ver las 20 Actividades (ACT-01 a ACT-20)](https://github.com/andrespozo237-coder/ContaminacionAcusticaProyecto/issues)

## Artículo Académico (Overleaf)

- **Escrito del proyecto (plantilla Springer LNCS · solo lectura):** [Ver manuscrito en Overleaf](https://www.overleaf.com/project/6ad58e7079ca4b8f3123db1a/share#0c1892c2d375be5c95c421e63b7806ac1903930e4628a944)

## Arquitectura del Proyecto

- **Diagrama de arquitectura:** [`docs/arquitectura.png`](docs/arquitectura.png) · versión vectorial [`docs/arquitectura.svg`](docs/arquitectura.svg)

![Arquitectura del proyecto](docs/arquitectura.png)

---

## Avance · Sprint 1 (Hito 1: Base de datos)

- **Diagrama entidad-relación:** [`docs/Modelo_Fisico.png`](docs/Modelo_Fisico.png)
- **Diccionario de datos:** [`docs/diccionario-datos-sprint1.csv`](docs/diccionario-datos-sprint1.csv)
- **Script SQL (PostgreSQL / Supabase):** [`supabase/sprint1_base_datos.sql`](supabase/sprint1_base_datos.sql)

![Modelo entidad-relación de la base de datos](docs/Modelo_Fisico.png)

### Estructura de la base de datos (7 tablas)

- `perfiles`: datos académicos del participante (`nombre`, `email`, `carrera`, `semestre`, `rol`), vinculados 1:1 con `auth.users`.
- `sesiones`: registro de cada intento de evaluación (`tipo_audifono`, `etapa`, columna generada `completada`), limitado a una sesión abierta por estudiante.
- `escenarios`: los dos escenarios sonoros por sesión (`ruido` y `calma`), posición, texto asignado, tiempo de lectura en ms, cambios de pestaña, atención visual ML y picos FFT.
- `respuestas`: opción elegida (`0`–`3`), indicador `es_correcta` y tiempo de respuesta en ms por pregunta (`orden` `1`–`10`).
- `textos`: dos textos equivalentes (*La isla de Kervalen* con 332 palabras y *El valle de Tarmiza* con 334 palabras).
- `preguntas`: 10 preguntas de opción múltiple por texto (20 en total, opciones en `jsonb`).
- `respuestas_correctas`: índice de la opción correcta (`0`–`3`) protegido en servidor (inaccesible desde el navegador).

---

## Avance · Sprint 2 (Hito 2: Backend en Supabase y audio)

- **Autenticación, seguridad RLS, rol administrador y contrabalanceo (`ACT-05`, `ACT-06`, `ACT-08`):** [`supabase/sprint2_backend.sql`](supabase/sprint2_backend.sql)
  - Enlace automático de `auth.users` con `public.perfiles` y sincronización de `rol` en `app_metadata` del JWT.
  - Políticas **RLS** activas en las 7 tablas (`estudiante`: acceso exclusivo a datos propios; `admin`: solo lectura sobre todos los resultados; `respuestas_correctas`: bloqueada al cliente).
  - Secuencia `contrabalanceo_seq`, función RPC `crear_sesion(p_audifono)` en ciclos balanceados de 4 combinaciones y trigger `validar_etapa()`.
- **Calificación automática en servidor (`ACT-09`):** [`supabase/sprint2_act09_calificacion.sql`](supabase/sprint2_act09_calificacion.sql)
- **Pistas de audio normalizadas (`ACT-07`, `ACT-09`):** [`docs/fuentes-audio-sprint2.md`](docs/fuentes-audio-sprint2.md), [`public/audio/ruido.mp3`](public/audio/ruido.mp3) (`-14.0 LUFS`) y [`public/audio/calma.mp3`](public/audio/calma.mp3) (`-49.0 LUFS`, `35 dB` de diferencia fija).

---

## Avance · Sprint 3 (Hito 3: Frontend React, Visión IA local y Audio FFT)

- **Esquema ampliado de métricas y verificación (`ACT-11`, `ACT-15`):** [`supabase/sprint3_metricas_ia.sql`](supabase/sprint3_metricas_ia.sql)
- **Entrenamiento del clasificador ML de atención (`ACT-12`):** [`ml/entrenar_modelo.py`](ml/entrenar_modelo.py), [`ml/entrenamiento_modelo_atencion.ipynb`](ml/entrenamiento_modelo_atencion.ipynb) y [`ml/metricas_modelo.json`](ml/metricas_modelo.json)
  - Dataset público: *Students Attention Detection Dataset V3* (Mendeley Data, `doi:10.17632/smzggbnkd2.3`, `6,244` registros; división estratificada 80/20 + validación cruzada de 5 pliegues).
  - Comparativa sobre `1,249` registros de prueba:
    - `LogisticRegression`: Exactitud `85.67 %` · Precisión `91.03 %` · F1 `83.92 %`
    - `MLPClassifier (32, 16)`: Exactitud `87.67 %` · Precisión `88.99 %` · F1 `86.86 %`
    - **`RandomForestClassifier` (25 árboles, seleccionado)**: Exactitud **`87.11 %`** · Precisión **`90.88 %`** · F1 **`85.84 %`**
  - Exportado a [`public/models/modelo_atencion.json`](public/models/modelo_atencion.json) y ejecutado 100 % en el navegador con [`src/lib/mlClassifier.js`](src/lib/mlClassifier.js) y **MediaPipe Face Landmarker** ([`src/lib/visionEngine.js`](src/lib/visionEngine.js)) sin grabar ni subir video.
- **Motor de audio y picos espectrales (`ACT-14`):** [`src/lib/audioEngine.js`](src/lib/audioEngine.js) reproduce las pistas en bucle fijo con `Web Audio API`, detecta picos mediante `AnalyserNode` (FFT en banda media-alta + RMS dBFS) y cruza las distracciones dentro de la ventana post-pico de `3 s`.

---

## Avance · Sprint 4 (Hito 4: Interfaz definitiva, Validaciones, Panel Admin, Wilcoxon y Excel)

- **Sincronización administrativa (`ACT-18`):** [`supabase/sprint4_admin.sql`](supabase/sprint4_admin.sql)
- **Interfaz final y resultados del estudiante (`ACT-16`):**
  - Acceso directo con **Google OAuth**, política de privacidad en `/privacidad` y registro académico único (departamento y semestre) al primer ingreso ([`src/pages/LoginPage.jsx`](src/pages/LoginPage.jsx), [`src/pages/PerfilPage.jsx`](src/pages/PerfilPage.jsx), [`src/pages/PrivacidadPage.jsx`](src/pages/PrivacidadPage.jsx)).
  - Resumen comparativo *Calma vs. Ruido Urbano* con matriz individual pregunta por pregunta (`P1` a `P10`) en [`src/pages/CierrePage.jsx`](src/pages/CierrePage.jsx).
- **Controles experimentales y validaciones (`ACT-17`):**
  - Verificación auditiva por canal estéreo (`Oído izquierdo` y `Oído derecho`) mediante `Web Audio API` ([`src/lib/tonoAudifonos.js`](src/lib/tonoAudifonos.js)) y **calibración de volumen por umbral psicofísico (Zhao et al., 2022)** con el estímulo original [`public/audio/calibracion_zhao_v3.wav`](public/audio/calibracion_zhao_v3.wav) (`80–8000 Hz`, `RMS = 0.000399`, `-67.98 dBFS`, WAV 24-bit generado con [`scripts/generar_calibracion_zhao.py`](scripts/generar_calibracion_zhao.py)) y ganancia calibrada en interior (`-3.5 dB` / `gain ≈ 0.67` en ruido para `~75 dB(A)` y `0.0 dB` / `gain = 1.0` en calma para `~40–43 dB(A)`, contraste fijo de `31.5 dB` en [`src/lib/audioEngine.js`](src/lib/audioEngine.js)) desde [`src/pages/PreparacionPage.jsx`](src/pages/PreparacionPage.jsx).
  - Verificación de cámara local con modo de respaldo seguro ante ausencia de hardware, bloqueo de copiado/menú contextual, conteo automático de cambios de pestaña (`visibilitychange` / `blur`) y reanudación persistente en [`src/pages/EscenarioPage.jsx`](src/pages/EscenarioPage.jsx) y [`src/pages/PausaPage.jsx`](src/pages/PausaPage.jsx).
- **Panel de Administrador, Limpieza de Datos, Estadística Inferencial y Excel (`ACT-18`):**
  - Script SQL de limpieza en [`supabase/sprint4_limpieza_datos.sql`](supabase/sprint4_limpieza_datos.sql) y motor de criterios en [`src/lib/limpiezaDatos.js`](src/lib/limpiezaDatos.js): excluye sesiones incompletas (`where s.completada`), lectura irreal (`< 15 s`), patrón impulsivo (`>= 2` respuestas `< 1 s`) y exceso de cambios de pestaña (`> 2` por escenario, *Mok et al., 2024*), con alternancia en vivo entre muestra limpia y datos brutos sin eliminar registros de BD.
  - Acceso exclusivo para investigadores desde `/login` (con redirección automática por rol hacia `/admin`) y panel de 3 módulos ([`src/pages/AdminPage.jsx`](src/pages/AdminPage.jsx)): *Análisis estadístico*, *Registro de sesiones* y *Gestión de usuarios*.
  - Cálculo en vivo en JavaScript ([`src/lib/estadistica.js`](src/lib/estadistica.js)) de la **prueba de rangos con signo de Wilcoxon pareada** (distribución exacta para $n \le 20$ y aproximación normal corregida por empates para $n > 20$) y **t-test pareado de Student**, junto con gráficas comparativas SVG.
  - Exportación directa a **Excel (`.xlsx` de 4 hojas pseudonimizado con `Codigo_Participante`)** con SheetJS ([`src/lib/exportarExcel.js`](src/lib/exportarExcel.js)): `Resumen_Estadistico` (incluye auditoría de limpieza), `Sesiones_Participantes`, `Escenarios_Detalle` y `Respuestas_Items`.

---

## Ejecución local

1. Configurar `.env` en la raíz a partir de [`.env.example`](.env.example):
   ```env
   VITE_SUPABASE_URL=https://<tu-proyecto>.supabase.co
   VITE_SUPABASE_ANON_KEY=<tu-clave-publicable>
   ```
2. Instalar dependencias y levantar el servidor de desarrollo:
   ```bash
   npm install
   npm run dev
   ```
3. Abrir `http://localhost:5173`:
   - **Flujo del estudiante:** `/login` → `/preparacion` → `/escenario/1` → `/pausa` → `/escenario/2` → `/cierre`.
   - **Portal del administrador:** iniciar sesión con Google en `/login` con una cuenta con rol `admin` redirige automáticamente a `/admin`.

## Configuración lista para despliegue SPA (Vercel)

El archivo [`vercel.json`](vercel.json) ya incluye la regla de reescritura hacia `/index.html` para soportar rutas directas de React Router; al conectar el repositorio en Vercel solo deben configurarse las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
