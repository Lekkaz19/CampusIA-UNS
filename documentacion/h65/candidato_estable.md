# Candidato y punto de recuperación

Código consolidado y pruebas en `26b33173f7e3b1d6de3de1d4eb403f1e5e38da45`. La etiqueta local `h6.5-candidato` identifica la revisión de entrega que añade estos documentos. Para resolver su SHA completo usa `git rev-parse 'h6.5-candidato^{commit}'`.

La etiqueta local `h6.4.5-aceptado` identifica `551d1c23dc656253123e0672d072278f76230b58`. Archivo `dist/h65-respaldo/h645-aceptado.bundle`, validado con `git bundle verify`. SHA-256 `8486EA9AC49F64909A73CEA4763CB4DCF8850FE7E15CD6871810FF15B3519CBE`.

- `tsconfig.json` local elimina inclusiones explícitas de declaraciones Expo generadas y reformatea exclusiones. La revisión usa el contenido versionado en QA y conserva el cambio local con copia en `dist/h65-respaldo/tsconfig.local.json`.
- `documentacion/validacion_render_h3.md` es evidencia local de validación anterior. Se conserva sin versionar y con copia en `dist/h65-respaldo/validacion_render_h3.local.md`. El directorio de respaldo está excluido de Git.

Para Expo Go usa la raíz del candidato y uno de estos comandos según el entorno. El modo publicado apunta al servicio alojado existente y el modo local usa el backend del proyecto.

```powershell
.\scripts\campusia.ps1 local -PuertoApi 8000 -PuertoExpo 8081
```

```powershell
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
$env:EXPO_PUBLIC_API_URL = 'https://uns-campusia-validation.onrender.com'
npx.cmd --no-install expo start --clear
```

Escanea el QR con Expo Go. La ejecución con Render anterior verifica compatibilidad del cliente con el servicio que está en línea. La verificación alojada del candidato corresponde a la fase autorizada posterior.
