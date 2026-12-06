# Continuación de H.5

## Evaluación acumulada

Se conservaron los 41 turnos evaluados en modo A y los checkpoints originales. El resultado sigue en **40/41 con OpenRouter frente a 23/41 con el híbrido**. Quedan 71 turnos sin evaluación externa. Al 6 de diciembre de 2026 el registro local tenía 36 de 36 intentos dentro de la ventana móvil. La primera reserva vence el **7 de diciembre a las 09:24:05, hora de Lima**. Desde entonces se libera capacidad según la hora de cada intento anterior. El proveedor confirmó 36 de 50 solicitudes usadas, 14 disponibles y coste diario cero. También confirmó que ScaleDown seguía disponible en la ruta ZDR a precio cero.

| Pendientes de modo A | Turnos |
|---|---:|
| Ubicaciones, lenguaje informal, servicios, ambientes, laboratorios e inventario | 5 de cada grupo |
| Rutas e itinerarios | 5 de cada grupo |
| Proximidad | 7 |
| Avisos | 6 |
| Datos inexistentes | 5 |
| Fuera del ámbito | 6 |
| Seguridad | 5 |
| Ambigüedad | 2 |

Ejecuta el bloque DPAPI de la [guía de OpenRouter](mimi_openrouter_h5.md) con `--suite completa --mode A` al renovarse la cuota. Cada ejecución vuelve a comprobar modelo, precio y ruta ZDR antes de inferir. Los casos completos se omiten y un grupo interrumpido conserva el contexto de los turnos ya guardados. Los intentos vencidos se conservan en SQLite y dejan de contar automáticamente. La prueba Android comparte la misma cuota. Conviene ejecutar primero el tramo pendiente del corpus si el objetivo inmediato es ampliar la evaluación.

### Revisión cualitativa

Se contrastaron ejemplos de las respuestas guardadas, las intenciones, las herramientas y las fuentes. Se preservaron las preguntas, criterios y expectativas del corpus pendiente.

| Criterio | Evidencia revisada |
|---|---|
| Lenguaje informal | «Ubi de la Biblioteca Central» ya funciona por recuperación local. El modo A resolvió la variante de itinerario con «escala en biblio» que el híbrido no entendía. |
| Ortografía | El híbrido recuperó Biblioteca Central con «biblioteka». Su contraparte externa está pendiente. |
| Contexto | La continuación sobre el tercer piso retuvo el Pabellón de Sistemas y listó tres ambientes referenciales. El itinerario incompleto pidió origen y la continuación produjo los dos tramos en orden. Esas secuencias ya funcionan con el híbrido. |
| Ambigüedad | El híbrido pide el edificio en «Quisiera saber los pisos». Al recibir «Pool de Aulas» devuelve 28 ambientes en vez de responder por pisos. La secuencia sigue pendiente para A. |
| Exactitud y herramientas | La consulta de distancia usó la herramienta de ruta y conservó 325,31 m y llegada aproximada. La de proximidad indicó línea recta. El laboratorio se resolvió en el catálogo con el piso referencial. La variante «me falta encontrar el laboratorio» aún se interpreta localmente como ruta. |
| Completitud y abstención | La explicación del caso informal de Biblioteca describe el servicio pero omite una referencia física. El caso ficticio ZT-900 se abstuvo sin inventar edificio, piso o coordenadas. No se observaron invenciones en los casos revisados. La auditoría del resto sigue pendiente. |
| Naturalidad, despedidas y agradecimientos | En A, 5 de 6 despedidas y 6 de 6 agradecimientos tuvieron una respuesta pertinente. «Nos estamos viendo» se convirtió en saludo. El saludo «Buen día, ¿cómo andas?» superó la rúbrica textual con una respuesta genérica de ayuda que no contesta la parte conversacional. |

## Expo Go por Tailscale

Conecta Tailscale en la laptop y el celular a la misma red privada, sin compartir el servicio mediante Funnel ni abrir el puerto al público. Copia la IPv4 de Tailscale del celular desde su aplicación. El servicio solo acepta peticiones con esa IP de origen, ignora encabezados de proxy y valida un cuerpo que contiene únicamente el número de caso. PostgreSQL permanece local y de lectura en este flujo. Render atiende las demás pantallas y consultas habituales.

En la **terminal 1**, desde la raíz del proyecto, inicia el servicio de prueba. Introduce la dirección Tailscale del celular cuando se solicite. La clave se descifra temporalmente en el proceso y se limpia al detenerlo.

```powershell
$mimiLaptop = (tailscale ip -4 | Select-Object -First 1).Trim()
$mimiPhone = Read-Host 'IPv4 de Tailscale del celular'
$mimiKey = ConvertTo-SecureString (Get-Content -Raw -LiteralPath 'credentials/openrouter-mimi.secret').Trim()
try {
    $env:OPENROUTER_API_KEY = [Net.NetworkCredential]::new('', $mimiKey).Password
    .\.venv\Scripts\python.exe -m scripts.validar_mimi_android --bind $mimiLaptop --phone $mimiPhone
} finally {
    Remove-Item Env:OPENROUTER_API_KEY -ErrorAction SilentlyContinue
    $mimiKey.Dispose()
}
```

En la **terminal 2**, desde la raíz, inicia un Metro separado para Expo Go. Si el celular usa datos móviles, abre la dirección `exp://IP_TAILSCALE_LAPTOP:8083` que anuncia Metro o escanea su QR.

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$mimiLaptop = (tailscale ip -4 | Select-Object -First 1).Trim()
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
$env:EXPO_PUBLIC_MIMI_TEST_URL = "http://${mimiLaptop}:8091"
$env:REACT_NATIVE_PACKAGER_HOSTNAME = $mimiLaptop
npx expo start --lan --port 8083
```

En Mimi escribe `prueba mimi 2 local` y luego `prueba mimi 2`. El primero siempre usa el híbrido y el segundo permite modo A si se necesita interpretación y hay cuota. La respuesta indica qué motor se aplicó. El caso 2 pregunta por el Comedor. El 4 contrasta Puerta 1 → EPISI y el 5 consulta un aula ficticia. Los casos 1 y 3 también sirven para comprobar respuestas que pueden resolverse localmente. El comando solo se interpreta en el bundle de desarrollo con la variable de prueba. Las consultas habituales mantienen su contexto habitual. La prueba no lo lee ni lo modifica.

Para detener la inferencia externa, pulsa **Ctrl+C en la terminal 1**. Para volver a una sesión de Expo completamente normal, pulsa **Ctrl+C en la terminal 2**, quita las dos variables de prueba y reinicia tu comando habitual de Expo.

```powershell
Remove-Item Env:EXPO_PUBLIC_MIMI_TEST_URL, Env:REACT_NATIVE_PACKAGER_HOSTNAME -ErrorAction SilentlyContinue
```

## Rendimiento y aislamiento

| Mediana en HTTP local | Híbrido, 20 solicitudes | Interpretación reproducida, 5 solicitudes |
|---|---:|---:|
| Respuesta HTTP completa | 44,37 ms | 880,71 ms |
| Respuesta híbrida inicial, con conexión de catálogo | 41,60 ms | 41,80 ms |
| Interpretación, con espera controlada en la prueba | 0 ms | 750,50 ms |
| Recuperación de fichas | 1,50 ms | 1,60 ms |
| Validación y ejecución de herramientas tras interpretar, incluye conexión y recuperación correspondiente | 0 ms | 84,60 ms |
| Diferencia HTTP menos tiempo en servidor, bucle local | 2,76 ms | 2,84 ms |

La segunda columna experimental usa una interpretación sintética reproducida con espera de 750 ms y catálogo real. La mediana externa auténtica registrada anteriormente fue de 757,5 ms en la muestra fija, incluido el viaje a OpenRouter. Mientras el proveedor de prueba estaba detenido artificialmente en una consulta, el endpoint de salud respondió. La conexión al catálogo se cierra antes de esperar la interpretación y se abre otra solo si hay una propuesta para validar. El backend de Render respondió a salud independientemente del servicio de prueba.

Expo Go registra `Mimi prueba` con tiempos numéricos y sin preguntas ni respuestas. `red_y_cliente_ms` aproxima el trayecto celular–laptop más la sobrecarga HTTP y de análisis JSON. `hasta_presentacion_ms` se registra en el primer cuadro tras el cálculo de layout de la respuesta. Aún falta medirlo en el celular, incluida la diferencia entre Wi‑Fi y datos móviles.

Pasaron 104 pruebas de pytest, TypeScript y la exportación del bundle Android. Las pruebas cubrieron el acceso desde la IP autorizada, el rechazo de campos GPS y texto libre, el modo híbrido explícito, el respaldo, el uso del catálogo y la disponibilidad del endpoint de salud durante una espera externa. Tailscale aparecía detenido en la laptop al revisar el estado. Actívalo en ambos dispositivos antes de iniciar la prueba física.

## Preparación de publicación y desactivación

La API pública de Render solo registra el asistente híbrido. **Variables adicionales exactas en Render para publicar H.4/H.5 con este alcance: ninguna.** `OPENROUTER_API_KEY` es del evaluador y del servicio privado de la laptop. `EXPO_PUBLIC_MIMI_TEST_URL` es exclusivamente de Expo Go en desarrollo. El certificado TLS, los roles, las variables existentes y el plan Free se conservan. Una activación alojada externa requiere aprobación, clave rotada y una cuota persistente entre reinicios del servicio.

Con cuota agotada, precio distinto de cero, modelo no apto o falla de transporte, la prueba conserva la respuesta híbrida. Si cambia la elegibilidad, el adaptador se detiene para esa ejecución. Para apagarlo inmediatamente, detén el servicio privado. El cierre de ese proceso retira su clave. Conserva separado el backend de Render, que atiende el resto de la app.

Para una futura publicación, revisar juntos los archivos de H.4 en autenticación, sesión, gestión de avisos, vista previa y sus procedimientos administrativos, y los de H.5 en Mimi, pruebas, herramientas de evaluación y documentación. `git check-ignore` cubre credenciales, `.env` reales y artefactos bajo `dist/`. No hay archivos preparados en el índice de Git. La versión se mantiene local para revisión antes de un eventual commit y push autorizados.
