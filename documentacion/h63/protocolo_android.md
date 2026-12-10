# Protocolo de aceptación en Android

El usuario confirmó la aceptación funcional de H.6.3 en su celular mediante Expo Go. Este protocolo conserva los pasos para reproducirla y completar los recorridos GPS físicos pendientes. Usa Expo Go compatible con SDK 58 y un celular con permisos de ubicación controlables.

## A · Frontend candidato y API publicada

Usa el clon del candidato con las dependencias instaladas. Este modo prueba la compatibilidad del cliente refactorizado con la API estable de Render.

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx expo start --clear --lan
```

Conecta el teléfono y la PC a la misma red para recibir el bundle de Metro y escanea el QR. Las solicitudes de la aplicación usan HTTPS hacia Render. Detén Metro con Ctrl+C.

## B · Frontend y backend H.6.3 locales

Usa la carpeta de trabajo local con `.venv` y el `backend/.env` de desarrollo autorizado. El lanzador selecciona Node 24.23.0, usa FastAPI local y configura el cliente con la IPv4 de la PC. Si ejecutas desde el clon, configura primero su acceso de desarrollo por el mecanismo local aprobado, sin copiar credenciales al repositorio.

```powershell
.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081
```

Si el equipo presenta más de una interfaz local, consulta `ipconfig` y añade `-Direccion` con la IPv4 de la interfaz en la red del celular. Para detener ambos procesos usa `.\scripts\campusia.ps1 detener`. El entorno Tailscale existente puede usarse con el lanzador `remoto` y la IPv4 Tailscale del celular. El procedimiento local no requiere Supabase.

## Fuera del campus

1. Arranca en frío en A y repite en B. Entra como visitante y comprueba el retorno a la app tras suspender y reanudar.
2. Inicia sesión, restaura la sesión al reabrir, pasa a otra cuenta y cierra sesión. Verifica que favoritos, recientes e historial correspondan a la cuenta activa.
3. Abre mapa, filtros y marcadores. Busca por ubicación, pabellón y ambiente. Abre una ficha y revisa edificios, pisos y ambientes.
4. Abre la ruta Puerta 1 → EPISI desde origen manual y prueba la vista previa. Verifica el estado fuera de cobertura.
5. Pregunta a Mimi por un lugar y una ruta. Prueba una continuación, cancela otra consulta y revisa teclado, desplazamiento y áreas seguras.
6. Consulta avisos y su vista previa. Con un rol autorizado comprueba gestión y edición en B con datos de prueba. Confirma que un miembro carece de permisos administrativos.

## Dentro del campus

1. Deniega y concede el permiso GPS. Verifica precisión, cobertura, origen automático y alternativa manual.
2. Inicia navegación desde un punto permitido, camina, pausa y reanuda. Cambia de destino, realiza un desvío seguro y comprueba el recálculo.
3. Abre otra app y reanuda CampusIA durante una ruta. Comprueba cancelación, llegada aproximada y ausencia de registros de coordenadas exactas en el historial.
4. Comprueba lugares cercanos y avisos de prueba si existen para una ubicación del recorrido.
