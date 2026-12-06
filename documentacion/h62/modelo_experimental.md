# Archivo externo del modelo local

Se conservó `dist/mimi-local/qwen.gguf` y se verificó una copia en el respaldo externo `CampusIA-recuperacion-h61-20261206-133915/modelo-experimental/qwen.gguf`. El binario mide 491 400 032 bytes. Su SHA-256 en ambas ubicaciones es `74A4DA8C9FDBCD15BD1F6D01D621410D31C6FC00986F5EB687824E7B93D7A9DB`.

La cabecera identifica Qwen2.5-0.5B-Instruct, versión de metadatos v0.1, formato GGUF v3, tipo de archivo 15 y versión de cuantización 2. La distribución oficial del modelo declara Apache-2.0. Esta auditoría comparó los dos archivos locales y no descargó el binario oficial para certificar identidad byte a byte. [Ficha y licencia de Qwen](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF)

Para restaurar, verifica el SHA-256 con `Get-FileHash -Algorithm SHA256` en la copia externa. Con el servicio de evaluación detenido, copia el archivo a `dist/mimi-local/qwen.gguf` cuando la ruta de destino esté libre y vuelve a verificar el hash. Los evaluadores G.2 usan el servicio local configurado; las rutas actuales, ejecutables y resultados se conservaron. El modelo no se carga en Render ni se publica en Git.
