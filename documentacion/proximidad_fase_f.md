# UNS CampusIA · Proximidad y disponibilidad de navegación

## Guía de uso

Abre **Cerca de mí** desde el mapa o el buscador. Con GPS válido en Campus I puedes consultar la posición actual. Desde casa elige **Elegir referencia del campus**, por ejemplo EPISI. Selecciona 50, 100, 200 o 300 metros y filtra por las categorías del catálogo, baños, biblioteca, comedor o laboratorios registrados en edificios asociados. Las tarjetas muestran distancia **en línea recta**. **Cómo llegar** calcula por separado el recorrido peatonal. La selección de referencia no cambia el origen global del mapa ni de Mimi. **Ver resultados en el mapa** dibuja los marcadores y el círculo de búsqueda.

Desde **Avisos del campus → Cerca de mí** puedes consultar publicaciones vigentes vinculadas a un lugar. El listado general sigue mostrando avisos institucionales sin georreferencia. El perfil permite habilitar alertas en primer plano y ajustar tipo, prioridad y radio. Los ajustes y la deduplicación se guardan por cuenta o visitante en este dispositivo.

En la pantalla de ruta, **Iniciar navegación** requiere GPS reciente y validación favorable de FastAPI. Con un origen manual alejado, se confirma antes de sustituirlo como punto de partida de la sesión. La consulta final ocurre antes de abrir la navegación. La vista previa conserva el itinerario elegido. Durante la marcha se distinguen los avisos del destino, los cercanos al usuario y los vinculados a lugares a hasta 25 m de la geometría pendiente, sin inferir cierres de camino.

## Backend, datos y privacidad

- `POST /api/v1/ubicaciones/cercanas` acepta una medición GPS o un FID manual, un radio, categoría, servicio y límite. `POST /api/v1/avisos/cercanos` usa las mismas referencias y admite tipo de aviso y prioridad. Devuelve un estado de calidad explícito, resultados ordenados y `Cache-Control: no-store`.
- La búsqueda usa `ST_Transform`, `ST_DWithin` y `ST_Distance` en EPSG:32717 e integra el índice GiST existente `idx_ubicaciones_geom`. Las geometrías de lugares públicos salen en EPSG:4326. Los candidatos de laboratorio corresponden al punto exterior de un edificio que tiene ambientes registrados de ese tipo.
- La migración `007_avisos_proximidad.sql` amplía la vista de avisos vigentes y añade una vista limitada a avisos de prueba vigentes vinculados. Esto permite consultar avisos sin conceder acceso a la tabla de gestión ni modificar sus registros. El modo de listado de desarrollo puede solicitar pruebas identificadas. Las alertas automáticas y Mimi excluyen pruebas.
- Las muestras GPS viajan en el cuerpo POST, se usan en memoria y no se incluyen en la persistencia. El control de alertas guarda solo identificador, huella de revisión y fecha de presentación. El motor comparte `GpsProvider` y cancela consultas al cambiar de cuenta, desactivar alertas o dejar el primer plano.
- Mimi usa las mismas consultas y acepta GPS, referencias explícitas, categorías y radios. Conserva las respuestas de abstención cuando falta la ubicación. El alcance lingüístico se basa en patrones reconocidos y el catálogo.

| Parámetro de alertas | Valor inicial |
| --- | --- |
| Entrada y salida predeterminadas | 50 m y 70 m |
| Confirmación | Dos mediciones distintas durante al menos 8 s |
| Incertidumbre | La distancia más la precisión debe quedar dentro del radio para confirmar entrada |
| Comunicación | Una consulta activa, máximo una cada 8 s |
| Pausa entre alertas | 60 s |
| Repetición del mismo aviso y revisión | Una cada 24 horas como máximo |
| Preferencia inicial | Desactivada |

## Auditoría de los flujos

| Gravedad | Hallazgo y cambio | Comprobación |
| --- | --- | --- |
| Alta | La ruta mostraba inicio real fuera de cobertura. Se adelantó la validación y se resguardó la vista previa en el mismo flujo. | Reglas de disponibilidad y regresión de rutas |
| Alta | El catálogo carecía de un punto de entrada para explorar por cercanía sin permisos. Ahora admite una referencia manual independiente y estados sin resultados. | Consultas reales y filtros de radio |
| Alta | La proliferación de alertas puede interferir con una ruta. Hay opt-in, histéresis, deduplicación y una tarjeta dentro del panel de navegación. | Motor sintético. Pendiente comprobar Android |
| Media | Mapa, buscador, avisos y Mimi requerían pasos adicionales para encontrar próximos destinos. Se reutilizaron las rutas, fichas, favoritos, detalle de avisos y marcadores existentes en una pantalla común. | Regresión de catálogo, avisos y Mimi |
| Media | El resultado cercano puede quedar desactualizado al perder red. La pantalla distingue consulta previa y posición actual. Hay reintento y caducidad para las alertas. | Casos HTTP de rechazo y muestras antiguas |
| Baja | La jerarquía de acciones variaba según la pantalla. Se reutilizan botones, tarjetas, etiquetas de accesibilidad y el estilo compartido de controles deshabilitados. | TypeScript y bundle. Pendiente contraste y lector de pantalla en Android |

Se revisaron por regresión también fichas, pisos, buscador, filtros, autenticación, roles, preferencias, gestión, teclado, favoritos e historial. La evaluación manual con usuarios y tamaños de pantalla distintos se realiza con Expo Go. En esta fase se conservaron las pantallas existentes y se cambió la acción que dependía del contexto.

## Cómo reproducir

Inicia FastAPI local o utiliza el supervisor de la Fase E.1. Ajusta el origen HTTP al modo en uso. En Node 24:

```powershell
$env:EXPO_PUBLIC_API_URL = 'http://127.0.0.1:8000'
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-proximidad-f.mjs
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/verificar-navegacion-e.mjs
.\.venv\Scripts\python.exe -m scripts.verificar_gps_http
.\.venv\Scripts\python.exe -m pytest backend/tests -q
```

El escenario transaccional de avisos se ejecuta solo sobre `uns_campusia_dev` por loopback si el operador proporciona `UNS_QA_PG_ADMIN` mediante el entorno del proceso. Sus inserciones se revierten. En Expo Go desde casa se pueden comparar radios y categorías utilizando referencias del catálogo. El banco de escritorio prueba entrada y salida con valores sintéticos. La aplicación no incluye un selector para falsificar GPS.

En 20 solicitudes HTTP de escritorio por endpoint con referencia manual EPISI y 100 m, los lugares obtuvieron 7,08 ms de mediana y 9,40 ms de p95. Los avisos obtuvieron 5,55 ms de mediana y 8,43 ms de p95. La referencia manual Puerta 1 produjo 0, 3, 8 y 12 ubicaciones con los cuatro radios sucesivos. La evaluación independiente de Mimi mantuvo 32/32 intenciones, 12/14 destinos, 19/21 acciones y 6/6 abstenciones.

En campo, prueba desde varias puertas y cerca de edificios. Compara el radio con la distancia a pie, con y sin permisos. Repite con datos móviles y durante una navegación real. Para ensayar presentación de avisos de prueba, usa el listado de desarrollo y el banco transaccional. La aparición automática, el contraste y el consumo de batería requieren validación física. Registra resultados y evita guardar coordenadas personales en capturas.
