# Publicación y despliegue manual

Acciones preparadas para después de la autorización. Antes de publicar, confirma en Render que **Auto-Deploy** está en **Off** y copia el SHA completo del despliegue actualmente activo desde **Events**. La última confirmación de despliegue en la conversación fue `07b982ed6f7c73d94920a14838d9ebdac5067e23`. El SHA activo de hoy requiere confirmación en el panel. [Despliegues de Render](https://render.com/docs/deploys)

```powershell
git fetch origin main
if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar main.' }
$candidato = git rev-parse 'h6.5-candidato^{commit}'
if ($LASTEXITCODE -ne 0) { throw 'No se encontró el candidato local.' }
git merge-base --is-ancestor origin/main $candidato
if ($LASTEXITCODE -ne 0) { throw 'main avanzó de forma incompatible. Revisar antes de publicar.' }
git push origin "${candidato}:refs/heads/main"
git ls-remote --exit-code origin refs/heads/main
```

Confirma que GitHub devuelve el SHA esperado. En Render, selecciona el servicio **uns-campusia-validation**, elige **Manual Deploy → Deploy a specific commit** y selecciona el SHA que acabas de comprobar. Mantén el plan Free y Auto-Deploy en Off. Espera el estado Live y ejecuta el [protocolo alojado](validacion_alojada.md).
