"""
Genera el estímulo acústico exacto de calibración por umbral absoluto de Zhao et al. (2022):
"Robust and Efficient Online Auditory Psychophysics", Trends in Hearing 26:1-24.
https://doi.org/10.1177/23312165221118792

Especificaciones exactas del paper:
- Ruido blanco gaussiano de 1.0 s (reproducido en bucle continuo)
- Filtro paso banda: 80 Hz - 8000 Hz
- Rampas de entrada y salida tipo coseno elevado (raised-cosine) de 100 ms
- Amplitud RMS normalizada exactamente a 0.000399 (-67.98 dBFS / 26.00 dB en Praat),
  valor original validado por Zhao et al. (2022). La ganancia de salida de las pistas
  experimentales se ajusta en audioEngine.js (-8.0 dB, gain = 0.3981) según la fórmula
  de la p. 19 de Zhao et al. para obtener ~74 dB(A) en ruido y ~39 dB(A) en calma.
- Exportado en WAV PCM sin compresión de 24 bits (estéreo diótico L = R, 44 100 Hz)
  para preservar con precisión matemática una señal de nivel ultra bajo sin cuantización MP3.
"""

from pathlib import Path
import wave
import numpy as np

SAMPLE_RATE = 44100
DURATION_SEC = 1.0
RAMP_SEC = 0.100
LOWCUT_HZ = 80.0
HIGHCUT_HZ = 8000.0
TARGET_RMS = 0.000399
SEED = 20220801  # Semilla fija para reproducibilidad exacta

OUT_PATH = Path(__file__).resolve().parent.parent / "public" / "audio" / "calibracion_zhao_v3.wav"


def crear_rampa_coseno_elevado(n_muestras: int, n_rampa: int) -> np.ndarray:
    ventana = np.ones(n_muestras, dtype=np.float64)
    t = np.linspace(0.0, np.pi, n_rampa, endpoint=False)
    fade_in = 0.5 * (1.0 - np.cos(t))
    fade_out = 0.5 * (1.0 + np.cos(t))
    ventana[:n_rampa] = fade_in
    ventana[-n_rampa:] = fade_out
    return ventana


def escribir_wav_pcm24_estereo(ruta: Path, senal_mono: np.ndarray, fs: int) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    escala_24 = (1 << 23) - 1
    enteros = np.clip(np.round(senal_mono * escala_24), -(1 << 23), escala_24).astype(np.int32)
    # Estéreo diótico (L = R) para comportamiento idéntico en todos los navegadores
    estereo = np.empty(enteros.size * 2, dtype=np.int32)
    estereo[0::2] = enteros
    estereo[1::2] = enteros

    # Empaquetar signed 24-bit little-endian (3 bytes por muestra)
    raw = estereo.astype("<i4").view(np.uint8).reshape(-1, 4)[:, :3].tobytes()

    with wave.open(str(ruta), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(3)  # 24-bit PCM
        wf.setframerate(fs)
        wf.writeframes(raw)


def leer_wav_pcm24_estereo(ruta: Path) -> tuple[int, np.ndarray, np.ndarray]:
    with wave.open(str(ruta), "rb") as wf:
        assert wf.getnchannels() == 2, "Debe ser estéreo"
        assert wf.getsampwidth() == 3, "Debe ser 24-bit PCM"
        fs = wf.getframerate()
        raw = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.uint8).reshape(-1, 3)

    # Extensión de signo de 24 a 32 bits
    sign = np.where((raw[:, 2] & 0x80) != 0, 0xFF, 0x00).astype(np.uint8)
    padded = np.column_stack([raw, sign])
    enteros = padded.view("<i4").reshape(-1)
    escala_24 = float((1 << 23) - 1)
    flotantes = enteros.astype(np.float64) / escala_24
    return fs, flotantes[0::2], flotantes[1::2]


def main() -> None:
    rng = np.random.default_rng(SEED)
    n_muestras = int(round(SAMPLE_RATE * DURATION_SEC))
    n_rampa = int(round(SAMPLE_RATE * RAMP_SEC))

    # 1. Ruido blanco gaussiano
    ruido = rng.standard_normal(n_muestras)

    # 2. Filtro paso banda exacto 80-8000 Hz en dominio frecuencial (fase cero)
    espectro = np.fft.rfft(ruido)
    freqs_gen = np.fft.rfftfreq(n_muestras, d=1.0 / SAMPLE_RATE)
    espectro[(freqs_gen < LOWCUT_HZ) | (freqs_gen > HIGHCUT_HZ)] = 0.0
    filtrado = np.fft.irfft(espectro, n=n_muestras)

    # 3. Rampas raised-cosine de 100 ms (bucle suave sin clics)
    ventana = crear_rampa_coseno_elevado(n_muestras, n_rampa)
    moldeado = filtrado * ventana

    # 4. Normalización exacta a RMS = 0.000399 (26.00 dB en Praat)
    rms_actual = float(np.sqrt(np.mean(moldeado ** 2)))
    normalizado = moldeado * (TARGET_RMS / rms_actual)

    # 5. Guardar WAV PCM 24-bit estéreo y re-leer desde disco para auditoría exacta
    escribir_wav_pcm24_estereo(OUT_PATH, normalizado, SAMPLE_RATE)
    fs_leido, canal_l, canal_r = leer_wav_pcm24_estereo(OUT_PATH)

    rms_leido = float(np.sqrt(np.mean(canal_l ** 2)))
    dbfs_leido = 20.0 * np.log10(rms_leido)
    praat_db = 20.0 * np.log10(rms_leido / 2e-5)
    pico_max = float(np.max(np.abs(canal_l)))

    # Verificación espectral por FFT
    freqs = np.fft.rfftfreq(canal_l.size, d=1.0 / fs_leido)
    potencia = np.abs(np.fft.rfft(canal_l)) ** 2
    en_banda = potencia[(freqs >= LOWCUT_HZ) & (freqs <= HIGHCUT_HZ)].sum()
    pct_en_banda = 100.0 * float(en_banda / potencia.sum())

    assert np.array_equal(canal_l, canal_r), "Los canales L y R deben ser idénticos"
    assert abs(rms_leido - TARGET_RMS) < 1e-6, f"RMS fuera de tolerancia: {rms_leido}"
    assert pct_en_banda > 99.0, f"Energía fuera de banda 80-8000 Hz: {pct_en_banda:.2f}%"

    print(f"Archivo generado : {OUT_PATH}")
    print(f"Tamaño en disco  : {OUT_PATH.stat().st_size:,} bytes")
    print(f"Formato          : WAV PCM 24-bit · Estéreo (L=R) · {fs_leido} Hz · {canal_l.size / fs_leido:.3f} s")
    print(f"RMS verificado   : {rms_leido:.6f} (objetivo {TARGET_RMS:.6f})")
    print(f"Nivel dBFS       : {dbfs_leido:.2f} dBFS")
    print(f"Nivel Praat      : {praat_db:.2f} dB (estímulo exacto de Zhao et al. = 26.00 dB)")
    print(f"Pico máximo      : {pico_max:.6f} (sin clipping)")
    print(f"Energía 80-8000Hz: {pct_en_banda:.2f} %")


if __name__ == "__main__":
    main()
