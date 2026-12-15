# Material suplementario

Anexos técnicos correspondientes a las secciones de desarrollo y evaluación técnica del artículo *«Evaluación de la contaminación acústica y su efecto sobre la atención y el rendimiento académico durante las evaluaciones en ambientes universitarios»* (Universidad de las Fuerzas Armadas ESPE).

El entrenamiento del clasificador se encuentra en [`ml/entrenar_modelo.py`](../../ml/entrenar_modelo.py) y los motores de audio y visión en [`src/lib/audioEngine.js`](../../src/lib/audioEngine.js) y [`src/lib/visionEngine.js`](../../src/lib/visionEngine.js).

---

## 1. Modelo de atención visual (bosque aleatorio y MediaPipe)

La selección y validación del clasificador entrenado sobre los 6244 registros del conjunto *Students Attention Detection Dataset V3* (4995 registros de entrenamiento y 1249 de prueba, con validación cruzada estratificada de cinco pliegues) se presenta en la **Figura S1** y la **Figura S2**. Se eligió el bosque aleatorio frente al perceptrón multicapa porque generó menos falsas alarmas al identificar distracciones.

![Comparativa entre regresión logística, perceptrón multicapa y bosque aleatorio](ml-comparativa-modelos-f1.png)

*Figura S1. Comparativa de desempeño en validación cruzada de cinco pliegues y conjunto de prueba entre regresión logística, perceptrón multicapa y bosque aleatorio seleccionado. Fuente: elaboración propia a partir de [`ml/metricas_modelo.json`](../../ml/metricas_modelo.json).*

<br />

![Matriz de confusión del bosque aleatorio sobre 1249 registros de prueba](ml-matriz-confusion-rf.png)

*Figura S2. Matriz de confusión del clasificador de bosque aleatorio sobre los 1249 registros de prueba: 600 casos atentos acertados, 49 falsas alarmas, 112 distracciones no detectadas y 488 distracciones acertadas. Fuente: elaboración propia.*

---

En la **Figura S3** se muestra el peso de los catorce rasgos geométricos utilizados por el modelo, calculados a partir de los puntos de referencia faciales mostrados en la **Figura S4**. El proceso completo de decisión mediante votación promedio de los veinticinco árboles exportados (`modelo_atencion.json`) se ilustra en la **Figura S5**.

![Importancia porcentual de los catorce rasgos en el bosque aleatorio](ml-importancia-rasgos-rf.png)

*Figura S3. Importancia relativa de los catorce rasgos geométricos en el bosque aleatorio; la dirección de la mirada centrada o en pantalla y la orientación lateral o frontal de la cabeza concentran más del 77 % del peso del modelo. Fuente: elaboración propia.*

<br />

![Puntos de referencia faciales utilizados por el código](vision-mediapipe-landmarks.png)

*Figura S4. Puntos de referencia faciales extraídos con MediaPipe para calcular proporciones geométricas independientes de la resolución: contornos oculares (33, 133, 362 y 263), nariz (1), boca (13 y 14) e iris (468 y 473). Fuente: elaboración propia.*

<br />

![Esquema de votación promedio entre veinticinco árboles de decisión](ml-votacion-25-arboles-rf.png)

*Figura S5. Ejemplo de inferencia en el navegador para un caso con la cabeza de frente y la mirada desviada: el modelo promedia la probabilidad de veinticinco árboles de decisión y clasifica como distraído cuando el resultado alcanza o supera 0,5. Fuente: elaboración propia.*

---

## 2. Detección de picos espectrales y correlación temporal

El comportamiento de las señales de ruido urbano y calma durante los primeros sesenta segundos respecto al umbral adaptativo se detalla en la **Figura S6**, mientras que el cruce temporal contra las transiciones de atención visual en una ventana de tres segundos se muestra en la **Figura S7**.

![Evolución del volumen eficaz, energía espectral y umbral adaptativo durante sesenta segundos](audio-fft-picos-umbral-adaptativo.png)

*Figura S6. Comparación durante sesenta segundos entre la pista de ruido urbano y la pista de calma respecto al piso mínimo de −32 decibelios relativos a escala completa (panel superior), junto con la energía espectral en la banda de 600 a 4500 hercios y su umbral adaptativo móvil para detectar picos (panel inferior). Fuente: elaboración propia.*

<br />

![Línea de tiempo de picos sonoros con ventana de tres segundos y distracciones](correlacion-picos-ventana-3s.png)

*Figura S7. Cruce temporal entre los picos detectados por el motor de audio y los episodios de distracción registrados por el motor de visión usando el reloj local del navegador; solo cuentan como asociadas al ruido las distracciones iniciadas dentro de los tres segundos posteriores a un pico. Fuente: elaboración propia.*

---

## 3. Auditoría técnica de la interfaz en escritorio

La **Figura S8** recoge los resultados de la auditoría automática ejecutada sobre la pantalla de inicio de sesión desplegada en producción.

![Captura de auditoría técnica en escritorio con Google Lighthouse](auditoria-lighthouse-escritorio.png)

*Figura S8. Auditoría en modo escritorio mediante Google Lighthouse sobre la vista de inicio de sesión en producción, con puntuación de 100 en rendimiento, 93 en accesibilidad (única observación por contraste de 3,8 a 1 en textos auxiliares grises), 100 en buenas prácticas y 82 en posicionamiento web. Fuente: elaboración propia.*
