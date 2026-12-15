# Material suplementario

Aquí reunimos las gráficas técnicas y capturas de verificación que complementan la sección de desarrollo y evaluación técnica de nuestro artículo sobre contaminación acústica, atención y rendimiento académico en evaluaciones universitarias, realizado en la Universidad de las Fuerzas Armadas ESPE.

El código de entrenamiento del clasificador está en [`ml/entrenar_modelo.py`](../../ml/entrenar_modelo.py), mientras que los motores de audio y análisis visual se encuentran en [`src/lib/audioEngine.js`](../../src/lib/audioEngine.js) y [`src/lib/visionEngine.js`](../../src/lib/visionEngine.js).

---

## 1. Modelo de atención visual con bosque aleatorio y MediaPipe

Para entrenar y comparar los clasificadores usamos los 6244 registros del conjunto *Students Attention Detection Dataset V3*, separados de forma estratificada en 4995 registros de entrenamiento y 1249 de prueba, además de una validación cruzada de cinco pliegues. En las figuras **S1**, **S2** y **S3** se resumen esos resultados. Escogimos el bosque aleatorio por encima del perceptrón multicapa porque produjo menos falsas alarmas al identificar distracciones.

![Comparativa entre regresión logística, perceptrón multicapa y bosque aleatorio](ml-comparativa-modelos-f1.png)

*Figura S1. Comparación de rendimiento entre regresión logística, perceptrón multicapa y el bosque aleatorio elegido, tanto en validación cruzada como en el conjunto de prueba. Fuente: elaboración propia con datos de [`ml/metricas_modelo.json`](../../ml/metricas_modelo.json).*

<br />

![Reporte de clasificación detallado por clase para los tres modelos evaluados](ml-reporte-clasificacion-tres-modelos.png)

*Figura S2. Salida en consola al ejecutar [`ml/entrenar_modelo.py`](../../ml/entrenar_modelo.py) con el desglose por clase de los 1249 registros de prueba, divididos en 649 casos atentos y 600 distraídos, para los tres clasificadores probados. Fuente: elaboración propia.*

<br />

![Matriz de confusión del bosque aleatorio sobre 1249 registros de prueba](ml-matriz-confusion-rf.png)

*Figura S3. Matriz de confusión del bosque aleatorio sobre los 1249 registros de prueba, con 600 aciertos en la clase atento, 49 falsas alarmas, 112 distracciones no detectadas y 488 distracciones bien identificadas. Fuente: elaboración propia.*

---

En la **Figura S4** se observa cuánto pesa cada uno de los catorce rasgos geométricos dentro del bosque aleatorio, los cuales se calculan a partir de los puntos faciales ilustrados en la **Figura S5**. Luego, la **Figura S6** muestra cómo votan los veinticinco árboles guardados en `modelo_atencion.json` para clasificar cada muestra en el navegador.

![Importancia porcentual de los catorce rasgos en el bosque aleatorio](ml-importancia-rasgos-rf.png)

*Figura S4. Peso relativo de los catorce rasgos geométricos en el bosque aleatorio, donde la mirada centrada o dirigida a la pantalla y el giro de la cabeza reúnen más del 77 % de la decisión del modelo. Fuente: elaboración propia.*

<br />

![Puntos de referencia faciales utilizados por el código](vision-mediapipe-landmarks.png)

*Figura S5. Puntos de referencia faciales que toma MediaPipe en el código para trabajar con proporciones independientes de la cámara, correspondientes a los índices 33, 133, 362 y 263 alrededor de los ojos, el punto 1 en la nariz, los puntos 13 y 14 en la boca y el 468 junto al 473 para ambos iris. Fuente: elaboración propia.*

<br />

![Esquema de votación promedio entre veinticinco árboles de decisión](ml-votacion-25-arboles-rf.png)

*Figura S6. Ejemplo real de cómo deciden los veinticinco árboles del modelo exportado cuando el estudiante mantiene la cabeza de frente pero desvía la mirada, promediando sus probabilidades hasta superar el umbral de 0,5 y marcarlo como distraído. Fuente: elaboración propia.*

---

## 2. Verificación acústica de estímulos y detección de picos

Las figuras **S7** a **S11** muestran las mediciones hechas con FFmpeg tanto sobre el archivo de calibración como sobre las cuatro pistas sonoras usadas en los escenarios. La **Figura S7** confirma que la pista de calibración quedó en −67,98 decibelios relativos a escala completa, valor que redondeamos a −68,0 en el artículo, mientras que las figuras **S8**, **S9**, **S10** y **S11** documentan la sonoridad integrada y el rango dinámico de cada pista.

![Medición estadística con FFmpeg del estímulo de calibración de Zhao](audio-ffmpeg-astats-calibracion.png)

*Figura S7. Verificación por consola de `calibracion_zhao_v3.wav` en formato de 24 bits a 44 100 hercios con dos canales idénticos y duración de un segundo, donde el nivel eficaz marca −67,9805 decibelios relativos a escala completa y el pico máximo queda en −55,1648 decibelios sin saturación. Fuente: elaboración propia.*

<br />

![Medición de sonoridad integrada de la pista de ruido urbano con tráfico](audio-ffmpeg-ebur128-ruido-trafico.png)

*Figura S8. Medición de la pista de tráfico urbano `ruido.mp3`, con una sonoridad integrada de −14,3 unidades respecto a escala completa y un rango dinámico de 11,1 unidades entre −21,0 y −9,9. Fuente: elaboración propia.*

<br />

![Medición de sonoridad integrada de la pista de ruido urbano con gente hablando](audio-ffmpeg-ebur128-ruido-voces.png)

*Figura S9. Medición de la pista de voces en plaza `ruido2.mp3`, con una sonoridad integrada de −14,9 unidades respecto a escala completa y un rango dinámico de 6,1 unidades entre −17,7 y −11,5. Fuente: elaboración propia.*

<br />

![Medición de sonoridad integrada de la pista de calma ambiental](audio-ffmpeg-ebur128-calma-ambiente.png)

*Figura S10. Medición de la pista de calma ambiental `calma.mp3`, con una sonoridad integrada de −49,3 unidades respecto a escala completa y un rango dinámico de 4,5 unidades entre −51,2 y −46,7. Fuente: elaboración propia.*

<br />

![Medición de sonoridad integrada de la pista de calma con lluvia](audio-ffmpeg-ebur128-calma-lluvia.png)

*Figura S11. Medición de la pista de calma con lluvia `calma2.mp3`, con una sonoridad integrada de −49,2 unidades respecto a escala completa y un rango dinámico de 2,5 unidades entre −50,6 y −48,1. Fuente: elaboración propia.*

---

En la **Figura S12** se compara el nivel de energía en la banda media y alta durante el primer minuto de reproducción frente al umbral móvil que dispara los picos, y la **Figura S13** ilustra cómo cruzamos esas marcas con las distracciones visuales dentro de una ventana de tres segundos.

![Evolución del volumen eficaz, energía espectral y umbral adaptativo durante sesenta segundos](audio-fft-picos-umbral-adaptativo.png)

*Figura S12. Comparación de los primeros sesenta segundos de ruido urbano y calma frente al piso mínimo de −32 decibelios relativos a escala completa en el gráfico superior, junto con la energía espectral entre 600 y 4500 hercios y su umbral móvil para marcar picos en el gráfico inferior. Fuente: elaboración propia.*

<br />

![Línea de tiempo de picos sonoros con ventana de tres segundos y distracciones](correlacion-picos-ventana-3s.png)

*Figura S13. Línea temporal con las marcas del reloj local del navegador donde coinciden los picos del motor de audio y los inicios de distracción en visión, contando solo las distracciones que aparecen dentro de los tres segundos siguientes a cada pico. Fuente: elaboración propia.*

---

## 3. Carga inicial, descarga bajo demanda y auditoría técnica

Las figuras **S14** y **S15** prueban en la pestaña de red del navegador cómo se reparten los archivos de la página al compilar con Vite. Al entrar al inicio de sesión solo se bajan los tres paquetes básicos para arrancar rápido, mientras que la biblioteca pesada para generar Excel se descarga únicamente al pulsar el botón de exportación en el panel de administrador. Por último, la **Figura S16** resume la auditoría hecha con Google Lighthouse en escritorio.

![Tráfico de red en la pantalla de inicio de sesión mostrando únicamente los paquetes iniciales](rendimiento-red-carga-inicial-login.png)

*Figura S14. Captura de red en el inicio de sesión con la caché desactivada, donde apenas se descargan tres archivos de JavaScript denominados `index`, `react` y `supabase` que suman 94,2 kilobytes transferidos por red y cerca de 90 kilobytes comprimidos, sin bajar bibliotecas de hojas de cálculo ni modelos de cámara. Fuente: elaboración propia.*

<br />

![Tráfico de red en el panel administrativo al pulsar Exportar Excel mostrando descarga diferida](rendimiento-red-carga-bajo-demanda-excel.png)

*Figura S15. Captura de red en el panel de administrador justo después de pulsar el botón para exportar a Excel, momento en el que se solicita bajo demanda el paquete `xlsx` de 146 kilobytes transferidos por red. Fuente: elaboración propia.*

<br />

![Captura de auditoría técnica en escritorio con Google Lighthouse](auditoria-lighthouse-escritorio.png)

*Figura S16. Auditoría con Google Lighthouse en modo escritorio sobre la vista de inicio de sesión publicada en producción, alcanzando 100 en rendimiento, 93 en accesibilidad debido al contraste de 3,8 a 1 en textos auxiliares grises, 100 en buenas prácticas y 82 en posicionamiento web. Fuente: elaboración propia.*
