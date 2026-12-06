# UNS CampusIA · Fase G.1

## Autenticación y aislamiento

El fallo original estaba en `app/access.tsx`. El botón de visitante ejecutaba una navegación a las pestañas sin modificar el token ni la cuenta. La restauración podía publicar una renovación tardía porque el indicador de montaje solo se consultaba antes de esperar FastAPI. SecureStore conservaba el token de la cuenta anterior y una nueva apertura volvía a intentar restaurarlo.

`src/data/authSession.ts` controla inicialización, sesión cerrada, visitante, sesión autenticada, cierre y expiración. SecureStore conserva un único registro con modo y token solo si corresponde. Los tokens legados se validan mediante la renovación existente. Elegir visitante invalida la generación anterior, cancela las solicitudes privadas, limpia la memoria de la cuenta, sobrescribe la credencial y fija el modo visitante. Las escrituras se serializan. Una credencial renovada que llegue después de la transición se descarta y se intenta revocar. La revocación remota necesita conectividad. Si el almacenamiento no permite sobrescribir, se intenta borrar el registro seguro antes de dar acceso.

El cliente HTTP mantiene una única autorización activa, rechaza claves de una identidad anterior y descarta respuestas privadas al cambiar de sesión. FastAPI sigue comprobando token, vigencia y rol. Una sesión válida se puede restaurar al reabrir la aplicación. Una sesión vencida vuelve a Cuenta. Si FastAPI está inaccesible durante la inicialización, no se muestra un perfil autenticado y se ofrece reintentar o ingresar como visitante. Favoritos, recientes, rutas, historial, preferencias y conversación quedan sujetos a su identidad. La actividad previa de PostgreSQL queda intacta.

Para comprobar en Expo Go, entra con la cuenta administrativa, cierra sesión e ingresa como visitante. Abre Perfil y comprueba que solo está disponible la actividad del visitante. Cierra completamente Expo Go y vuelve a abrir el QR o dirección para comprobar que mantiene ese modo. Repite con una cuenta autenticada todavía válida para verificar la restauración legítima. Los endpoints protegidos se prueban también mediante FastAPI, sin depender de lo que aparece en pantalla.

## Mimi

G trataba saludos distintos de las formas exactas como búsquedas, podía usar «onde» como parte del nombre y buscaba la frase completa en consultas de tiempo sin extraer ambos extremos. La respuesta de ubicación mencionaba el catálogo sin citar el campo de referencia. G.1 normaliza variantes del habla, identifica el propósito antes de buscar y separa conectores y extremos de ruta. La referencia se lee de PostgreSQL. Las cifras siguen saliendo del motor peatonal. «Cuánto me falta» usa GPS válido cuando está disponible o explica que la cifra pertenece al recorrido consultado.

La evaluación de 25 preguntas, separada de las cuatro consultas reportadas, pasó de **8 a 23 respuestas completas**, de **17 a 24 intenciones**, de **0 a 5 orígenes correctos** y de **5 a 11 destinos correctos**. Se recuperaron las 4 referencias textuales esperadas. Quedan dos discrepancias: «info de comunicaciones» carece de una resolución confiable y AG-1 devuelve el ambiente y su piso, pero se clasifica como consulta de ubicación. Los informes de escritorio están en `dist/evaluacion-g1-previa.json` y `dist/evaluacion-g1.json`.

Se ejecutó una red neuronal local real con 192 entradas dispersas de palabras y trigramas, 16 unidades ocultas tanh y softmax. Se entrenó en CPU con 570 ejemplos del corpus de adaptación, excluyendo coincidencias normalizadas del conjunto de prueba. Cubrió 7 clases y acertó **8/25** intenciones. Obtuvo **0,815 ms de mediana, 1,599 ms de p95** y un pico de **1,813 MiB de asignaciones Python**, sin incluir memoria base del intérprete. Tras detener temporalmente el supervisor se midieron **763 MiB libres**. El clasificador no identifica entidades por sí solo. El motor híbrido queda activo por su mayor exactitud y por preservar consultas geográficas verificables. El experimento es reproducible con `python -m scripts.evaluar_neuronal_g1`.

Se conservaron como alternativas documentadas el modelo generativo Qwen2.5 de 0,5 B Apache 2.0, llama.cpp con licencia MIT y los embeddings multilingual‑e5‑small MIT con cuantización ONNX como opción. No se descargaron sus pesos ni se midió su calidad en este equipo. El RAG activo conserva sus vectores de términos y conceptos y el adaptador optativo de G. [Qwen2.5](https://ollama.com/library/qwen2.5:0.5b-instruct) · [llama.cpp](https://github.com/ggml-org/llama.cpp) · [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small) · [cuantización ONNX](https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html)

## Pisos y comprobaciones

Cada inventario nuevo empieza con todos sus pisos cerrados. Un encabezado usa el icono de capas y muestra el conteo de ambientes y la flecha correspondiente. El acordeón mantiene un solo piso abierto. Consultar un ambiente en la ventana inferior conserva el componente del edificio y su desplazamiento. La comprobación del desplazamiento y el gesto Atrás requiere Expo Go en Android.

- Copia previa en `dist/recuperacion-g1-20261205-174219`.
- Pruebas de condiciones de carrera y encabezados HTTP en `scripts/verificar-sesion-g1.mjs`.
- Casos reportados de Mimi en `backend/tests/test_mimi_g1.py`. Evaluación comparativa en `scripts/evaluar_mimi_g1.py`.
- El arranque remoto sigue utilizando los puertos 18010 y 18011. Para cargar la versión nueva, cierra Expo Go y abre la dirección habitual de Tailscale.
