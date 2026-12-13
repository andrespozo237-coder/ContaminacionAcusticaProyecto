# Documentación de Pistas de Audio Experimentales (Sprint 2 · ACT-07 y ACT-09)

**Universidad de las Fuerzas Armadas ESPE**  
**Proyecto:** Evaluación de la contaminación acústica y su efecto sobre la atención y el rendimiento académico durante las evaluaciones en ambientes universitarios  
**Módulos:** M3: Audio (`ACT-07`) y M4: Lógica del servidor y normalización MP3 (`ACT-09`)  
**Responsable:** Fernando Camatón-Realpes

---

## 1. Descripción General

Para la evaluación experimental de comprensión lectora bajo dos condiciones acústicas contrastantes se seleccionaron, recortaron y procesaron en **Audacity** dos pistas sonoras continuas de **180 segundos (3 minutos)** configuradas para reproducción en bucle sin cortes audibles mediante `Web Audio API`.

---

## 2. Extracción y Recorte en Bucle de 180 s (ACT-07)

| Escenario Experimental | Archivo Recortado (WAV) | Fuente Original | Duración del Bucle | Canales y Muestreo | Edición en Audacity (ACT-07) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Escenario Adverso (Ruido Urbano)** | `public/audio/RU_3min.wav` | [YouTube — Ruido urbano (tráfico, bocinas y ambiente de calle)](https://youtu.be/g1m5M31lSFo?si=qA1y7huORxyhaE22) | 180 s (3:00 min) | Estéreo · 44 100 Hz | Extracción y recorte de tramo estable de 180 s sin silencios iniciales ni finales para reproducción cíclica continua. |
| **Escenario de Control (Sonido de Calma)** | `public/audio/Calma_3min.wav` | [YouTube — Sonido ambiental de calma](https://youtu.be/suIH-zolv7w?si=qNMNPER10BfjUVIs) | 180 s (3:00 min) | Estéreo · 44 100 Hz | Extracción y recorte de tramo continuo de 180 s con transición suavizada (fundido de entrada y de salida en los extremos) para bucle continuo sin cortes audibles. |

---

## 3. Normalización de Sonoridad (35 dB de diferencia) y Exportación MP3 (ACT-09)

| Escenario Experimental | Archivo Final Exportado (MP3) | Sonoridad Objetivo (LUFS) | Limitador de Picos | Formato y Canales | Diferencia Relativa |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Escenario Adverso (Ruido Urbano)** | `public/audio/ruido.mp3` | **`-14.0 LUFS`** | Umbral y salida a `-1.5 dB` (modo Moderno) | MP3 · Estéreo · 44 100 Hz | Referencia superior (`0 dB` rel.) |
| **Escenario de Control (Sonido de Calma)** | `public/audio/calma.mp3` | **`-49.0 LUFS`** | No requerido (picos < `-35 dB`) | MP3 · Estéreo · 44 100 Hz | **`-35.0 dB`** por debajo de `ruido.mp3` |

### Justificación Acústica y Experimental
1. **Diferencia relativa fija (35 dB):** Al normalizar la sonoridad percibida en Audacity a `-14 LUFS` (ruido urbano) y `-49 LUFS` (sonido de calma), la diferencia de **35 dB** queda grabada directamente dentro de los archivos MP3.
2. **Calibración por umbral psicofísico (Zhao et al., 2022):** Para compensar diferencias de impedancia y sensibilidad entre equipos/audífonos distintos sin oído artificial, la pantalla `/preparacion` reproduce en bucle el estímulo original validado [`public/audio/calibracion_zhao_v3.wav`](../public/audio/calibracion_zhao_v3.wav) (generado con [`scripts/generar_calibracion_zhao.py`](../scripts/generar_calibracion_zhao.py): ruido blanco gaussiano de `1.0 s`, paso banda exacto **`80–8000 Hz`**, rampas *raised-cosine* de `100 ms`, WAV PCM 24-bit estéreo `44 100 Hz`, **`RMS = 0.000399`** / `-67.98 dBFS` / `26.00 dB` en Praat, umbral promedio `~29.4 dB(A)`).
3. **Ganancia de salida calibrada en navegador (`audioEngine.js`):** Aplicando la fórmula de Zhao et al. (2022, p. 19) con el umbral validado en **interior silencioso** (Expt 1c, p. 6: `~26,0 dB(A)`):
   - **`ruido.mp3` (`-14,3 LUFS`, `-15,5 dBFS RMS`, `+52,5 dB` sobre `-68,0 dBFS`):** para alcanzar **`~75 dB(A)`** (`75,0 − 26,0 = 49,0 dB` sobre umbral → `49,0 − 52,5 = −3,5 dB`), se aplica una atenuación fija de **`-3,5 dB`** (`gain = 0,668344`) después del `AnalyserNode`, situando la pista adversa alrededor de **`~72–75 dB(A)`** en interior (y `< 79 dB(A)` en aula, siempre por debajo de `85 dB(A)`).
   - **`calma.mp3` (`-49,3 LUFS`, `-50,5 dBFS RMS`, `+17,5 dB` sobre `-68,0 dBFS`):** se reproduce con ganancia unitaria **`0,0 dB`** (`gain = 1,0`), ubicándola en **`~40–43 dB(A)`** (ambiente tranquilo claramente audible sin fatiga ni desconcentración), manteniendo un contraste efectivo fijo de **`31,5 dB`** entre condiciones sin alterar los archivos MP3 ni la detección FFT.
