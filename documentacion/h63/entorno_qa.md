# Entorno QA reproducible

## Requisitos

Usa Python 3.11, Node 24.23.0, PostgreSQL 17 con PostGIS 3.6 y pgRouting 4.0.1 en Windows. El procedimiento requiere los binarios `initdb`, `pg_ctl`, `pg_dump`, `pg_restore` y `psql` de PostgreSQL 17, además del catálogo autorizado disponible en `127.0.0.1:5432/uns_campusia_dev`. Se valida la lista exacta de doce tablas con datos antes de restaurar. El origen se consulta con `pg_dump`; las migraciones y las pruebas de escritura se ejecutan solo en un clúster nuevo.

## Instalación independiente

Desde la raíz del repositorio, clona en un directorio nuevo. Usa el SHA indicado en el informe de cierre y conserva el lockfile.

```powershell
git clone --no-hardlinks . dist/h635-clon
Set-Location dist/h635-clon
git checkout --detach ba790440c3b5de37c0f2abc695a12e1b937dc1bb
fnm env --shell powershell | Out-String | Invoke-Expression
fnm use 24.23.0
npm ci
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-dev.txt -c documentacion/h62/python_clon.txt
.\.venv\Scripts\python.exe -m pip check
```

## Ejecución y limpieza

Abre una terminal limpia sin `backend/.env` ni variables de Render, OpenRouter o credenciales de aplicación. El asistente solicita el acceso de lectura al origen con una entrada oculta. En automatización local admite `UNS_QA_SOURCE_PASSWORD` en el proceso. La credencial de origen se retira del entorno del proceso antes de iniciar FastAPI.

```powershell
New-Item -ItemType Directory -Force dist | Out-Null
.\.venv\Scripts\python.exe -m scripts.pruebas.qa_h635 --pg-bin 'C:\Program Files\PostgreSQL\17\bin' --puerto 55435 --evidencia dist/qa_h635.json
```

El asistente exige un puerto libre de rango alto, restringe el clúster y FastAPI a loopback y comprueba el directorio de datos de la instancia antes de crear la base. Usa `uns_campusia_dev` dentro de ese clúster separado para conservar las guardas de la suite. Crea roles lector y escritor con contraseñas efímeras distintas y autenticación SCRAM. Restaura el catálogo en `public` y ejecuta las migraciones versionadas para crear el esquema operativo vacío y sus permisos. Restringe el lector al catálogo permitido, con `accesos_uns` fuera de sus permisos. Las cuentas y avisos de QA son sintéticos.

El asistente ejecuta Pytest, el contrato HTTP, la regresión cartográfica y los verificadores MJS. Al finalizar detiene el clúster propio y libera su directorio temporal, incluidos los archivos efímeros de contraseñas y el catálogo preparado. La evidencia JSON registra el SHA, versiones y resultados. Si el proceso termina fuera de su limpieza normal, identifica el directorio exacto bajo `dist/h635-qa-*` del clon y comprueba su puerto y PID antes de detener ese clúster local con `pg_ctl -D <ruta-del-pgdata-QA> -m fast -w stop`.
