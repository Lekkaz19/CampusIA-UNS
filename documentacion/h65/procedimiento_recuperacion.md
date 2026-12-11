# Recuperación

Puedes abrir una copia independiente de H.6.4.5 sin tocar el árbol de trabajo actual.

```powershell
git bundle verify dist/h65-respaldo/h645-aceptado.bundle
git clone -b h6.4.5-aceptado dist/h65-respaldo/h645-aceptado.bundle dist/h645-recuperacion
git -C dist/h645-recuperacion rev-parse HEAD
```

Si un despliegue autorizado falla, identifica en **Events** el último despliegue activo comprobado y usa **Rollback** sobre ese despliegue cuando esté disponible. Conserva Auto-Deploy desactivado. Después verifica salud y acceso con una cuenta de validación. La recuperación de código no requiere migrar o revertir Supabase para H.6.5. [Rollbacks de Render](https://render.com/docs/rollbacks)

Si Supabase indica que el proyecto está pausado, abre el proyecto y usa **Resume project** en el Dashboard. Espera a que esté disponible y comprueba salud desde Render. Si el Dashboard ya no ofrece reanudar, registra el diagnóstico y detén el despliegue hasta revisar el respaldo con el propietario. [Pausa y reanudación de proyectos Supabase](https://supabase.com/docs/guides/platform/free-project-pausing)
