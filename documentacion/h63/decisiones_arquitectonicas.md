# Decisiones arquitectónicas

| Decisión | Consecuencia |
| --- | --- |
| Monolito modular | Un único proceso FastAPI mantiene el contrato público. Los routers, servicios, repositorios y adaptadores se separan cuando existe una frontera comprobable. |
| Navegación geoespacial en PostgreSQL | PostGIS y pgRouting conservan geometrías, proyecciones y costes. Los servicios explicitan la validación del origen GPS y el carácter aproximado de la llegada. |
| Autenticación opaca y mínima exposición | Scrypt, tokens revocables, roles de ejecución y SecureStore. El limitador de intentos confirma por separado; las mutaciones de negocio mantienen su atomicidad. |
| Mimi híbrido por defecto | La evaluación externa queda restringida a la configuración privada, con respaldo híbrido. H.6.3.5 usa dependencias simuladas para las pruebas que lo requieren. |
| Fachadas transitorias del frontend | Mantienen la compatibilidad de puntos históricos; el transporte compartido no depende de funcionalidades específicas. |
| Catálogo QA aislado | Se restaura únicamente el esquema geográfico autorizado en un clúster nuevo, con migraciones y cuentas sintéticas. Los puertos y credenciales del clúster se limitan a loopback. |
| Expo SDK 58 y TypeScript versionado | Se alinean seis dependencias mediante Expo CLI. Se conservan las inclusiones de declaraciones generadas del `tsconfig.json` versionado. Los avisos de minimatch quedan registrados para H.6.4. |

En H.6.4 conviene medir arranque y latencias de los flujos principales con el mismo dispositivo y servidor, y evaluar la cadena de minimatch contra versiones compatibles sin degradar el SDK. La generación de APK corresponde a una fase posterior.
