# Fase H.2 · Migración de UNS CampusIA a Supabase

El 6 de diciembre de 2026 se restauró el catálogo del proyecto de validación Supabase en São Paulo. Se usó el pooler en modo sesión por el puerto 5432. El FastAPI de prueba corrió en la laptop y se conectó a Supabase con las dos cuentas de ejecución por separado. Render y GitHub quedaron fuera de la migración.

| Componente | Referencia local | Supabase |
| --- | --- | --- |
| PostgreSQL | 17.11 | 17.12 |
| PostGIS | 3.6.2 | 3.3.7 |
| pgRouting | 4.0.1 | 3.4.1 |

PostGIS y pgRouting se instalaron en `extensions`. Antes de importar se ensayaron Dijkstra, DijkstraCost, componentes, transformación y proyección con datos sintéticos dentro de una transacción revertida. Se mantuvo la función `ruta_entre_ubicaciones` y el SRID métrico 32717. Las geometrías para la aplicación se transforman a 4326. Se omitió el comentario del esquema público que producía el volcado de Windows.

## Datos restaurados

| Tabla | Filas |
| --- | ---: |
| accesos_uns | 0 |
| alias_lugares | 8 |
| ambientes_uns | 140 |
| caminos_uns | 107 |
| categorias_uns | 9 |
| edificios_ubicaciones_uns | 14 |
| edificios_uns | 14 |
| pisos_uns | 36 |
| red_aristas_uns | 313 |
| red_nodos_uns | 223 |
| ubicaciones_red_uns | 34 |
| ubicaciones_uns | 34 |
| **Total** | **932** |

Las siete migraciones de aplicación crearon el esquema operativo vacío. Se verificó que usuarios, sesiones, avisos, auditoría, favoritos, recientes, intentos y los tres tipos de historial estaban vacíos. Los pisos y puntos de llegada conservan su carácter referencial.

## Seguridad y alcance de TLS

- Los roles `uns_campusia_api` y `uns_campusia_writer` se autentican con secretos independientes y tienen límite de cuatro conexiones cada uno. El lector consulta el catálogo, la función de rutas y la vista de avisos vigentes. Escritura conserva las operaciones de cuenta y gestión previstas. Solo puede editar `descripcion` y `referencia` en el catálogo. Se comprobó el rechazo de la edición geométrica y se revirtió la prueba de edición de texto.
- Supabase activó RLS en las 12 tablas del catálogo. Se mantuvo esa protección y se añadieron 19 políticas reservadas a los dos roles de ejecución. El archivo [hosted_catalog_rls.sql](../backend/hosted_catalog_rls.sql) reproduce este ajuste. Los roles `anon`, `authenticated` y `service_role` tienen cero permisos de lectura o escritura de columnas sobre tablas y vistas privadas de CampusIA. La Data API permaneció desactivada.
- Tras activar **Enforce SSL on incoming connections**, se repitió la conexión con `sslmode=verify-full` y el certificado del proyecto. El propietario, el lector y el escritor autenticaron por el pooler. En las tres sesiones `pg_stat_ssl` reportó `ssl=true` y `TLSv1.3` para el tramo pooler → PostgreSQL. [Comportamiento del pooler documentado por Supabase](https://supabase.com/kb/troubleshooting/pg_stat_ssl-shows-ssl-false-when-connecting-via-the-connection-pooler-59edc3)
- Los secretos locales están cifrados con DPAPI bajo `credentials/`, ignorado por Git. Los archivos de configuración de desarrollo conservan sus conexiones originales.

## Evidencia de integridad

Se comparó cada una de las 12 tablas contra `uns_campusia_h_validation`, así como 36 índices, 62 restricciones, 10 secuencias y tres vistas. El catálogo tiene tres índices GiST. Las geometrías de ubicaciones, caminos, aristas y nodos son válidas, con SRID 32717 y sin nulos. Las aristas y los nodos forman una sola componente.

Supabase inicializó `extra_float_digits=0`, que cambia el texto de algunos números y, por tanto, la huella textual de aristas. El primer intento se revirtió al detectar la diferencia. La comprobación de bytes EWKB y de ambos costes en coma flotante confirmó la igualdad. Con `SET extra_float_digits=3` en ambos clientes coincidieron las huellas textuales:

- Aristas `dc629139fc69930bf9c8cf534424f9d6`.
- Nodos `56777b55f8d0921f4fb197196e8cdf79`.

| Recorrido | Distancia | Tramos |
| --- | ---: | ---: |
| Puerta 1 → EPISI | 325,31 m | 20 |
| Puerta 2 → Biblioteca Central | 736,11 m | 28 |
| Plaza Central → Pool de Aulas | 239,27 m | 9 |
| Comedor Universitario → EPISI | 357,63 m | 20 |

Se compararon también las coordenadas de cada recorrido con tolerancia de 0,00000001 grados. FastAPI obtuvo respuestas correctas para salud, ubicaciones, categorías, edificios, búsqueda, mapa, avisos y las rutas privadas rechazaron visitantes. Se verificaron GPS sintético desde una arista, punto ambiguo, punto desconectado, proximidad a 50/100/200/300 m y un itinerario de Mimi con parada de 435,33 m.

## Respaldo y reversión

Respaldo remoto autorizado `dist/fase-h/respaldo-supabase-20261206-003919/campusia-catalogo-y-estructura.backup`. Incluye el catálogo y la estructura operativa. Excluye todos los datos de `campusia`. Su SHA-256 es `7055F75ACC66B6539FDDFCF7211FD95339777A5BF0CD66DB8D5BF52047092460`. Se verificó el índice mediante `pg_restore --list`. El directorio está protegido y excluido de Git.

Para recuperar, confirma un proyecto vacío autorizado, sus versiones y su certificado. Usa `pg_restore --list` para verificar el respaldo y restaura solo los objetos de CampusIA. El camino reproducible es el archivo original `dist/fase-h/exportacion/catalogo.sql` generado para el esquema real de PostGIS, las siete migraciones operativas, `backend/hosted_permissions.sql` y el ajuste RLS. Crea primero las extensiones y los dos roles. Aplica las revocaciones sobre las tablas y secuencias del catálogo y comprueba el acceso usando los roles reales. El respaldo posterior contiene las políticas que existían al exportar. Al utilizarlo, crea los roles antes de restaurar las políticas y comprueba su existencia antes de ejecutar el ajuste RLS. La [guía de despliegue](despliegue_fase_h.md) detalla el orden de conexión e importación.

Antes de confirmar una nueva restauración, exige que coincidan las filas, las huellas binarias, las geometrías, la componente y la ruta de referencia. Repite las pruebas de FastAPI con la base nueva. Una importación fallida dentro de la transacción se revierte automáticamente. Para revertir una conexión de la app, vuelve a la configuración del último entorno validado y conserva la base remota para diagnóstico. Cualquier retiro de objetos posterior al commit se decide sobre un destino identificado y requiere autorización específica.

Coste de servicios contratados S/ 0,00.

**Cierre de H.2.** La repetición posterior a exigir TLS confirmó los permisos de ejecución, las huellas del catálogo, la ruta de referencia y la disponibilidad de FastAPI local contra Supabase. El servicio Render se prepara en H.3, según la [guía de despliegue](despliegue_fase_h.md).
