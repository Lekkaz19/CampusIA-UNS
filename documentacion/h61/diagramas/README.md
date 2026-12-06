# Diagramas editables de CampusIA

## 1. Arquitectura actual

```mermaid
flowchart LR
  U[Usuario Android] --> E[Expo Router, React Native]
  E -->|HTTPS JSON y GeoJSON| F[FastAPI]
  F -->|Psycopg, pool lector y escritor| P[(PostgreSQL, PostGIS, pgRouting)]
  F -. validación privada y cuota .-> O[OpenRouter]
  E --> S[SecureStore y AsyncStorage]
  E --> L[Expo Location]
```

## 2. Arquitectura objetivo

```mermaid
flowchart LR
  UI[Presentación Android] --> API[HTTP y contratos]
  API --> UC[Servicios de aplicación por dominio]
  UC --> D[Reglas puras donde aporten valor]
  UC --> Ports[Contratos de catálogo, rutas y proveedores]
  PG[Adaptadores PostgreSQL y GIS] -. implementan .-> Ports
  OR[Adaptador OpenRouter] -. implementa .-> Ports
  C[Composición y ciclo de vida] --> PG
  C --> OR
  C --> API
  PG --> DB[(Supabase)]
```

## 3. Componentes activos

```mermaid
flowchart TD
  Layout[app/_layout.tsx] --> Session[src/data/session.tsx]
  Layout --> GPS[src/data/GpsProvider.tsx]
  Layout --> Screens[Mapa, catálogo, avisos, navegación y Mimi]
  Screens --> UI[src/components]
  Screens --> Client[src/api/campus.ts]
  Session --> Account[src/api/account.ts]
  Account --> Client
  Client --> Router[backend/api.py y routers de dominio]
  Router --> DB[backend/db.py]
```

## 4. Paquetes objetivo

```mermaid
flowchart TD
  App[app: rutas Expo] --> Feat[src/features: dominios]
  Feat --> Shared[src/shared: UI, HTTP y contratos comunes]
  Main[backend.main] --> Core[core: configuración, errores, composición]
  Main --> Mods[modules: routers y servicios]
  Main --> Infra[infrastructure: pools y conectores]
  Mods --> Ports[Contratos requeridos por módulos]
  Infra -. implementa .-> Ports
```

## 5. Despliegue de referencia

```mermaid
flowchart LR
  Repo[GitHub privado] -->|deploy manual| Render[Render Free, Uvicorn 1 worker]
  Expo[Android Expo Go] -->|HTTPS| Render
  Render -->|Session pooler TLS verify-full| DB[(Supabase Free)]
  Dev[Laptop] --> Local[(PostgreSQL local)]
  Dev -. red privada de desarrollo .-> Expo
  Render -. proveedor opcional, ZDR .-> OR[OpenRouter]
```

## 6. Dependencias actuales destacadas

```mermaid
flowchart TD
  Main[main.py] --> API[api.py]
  API --> Hosted[mimi_hosted.py]
  Hosted --> Auth[auth.py]
  Auth --> DB[db.py]
  DB -. importa en lifespan .-> Hosted
  Hosted --> Dialog[conversacion.py]
  Dialog --> Catalog[catalogo.py]
  Catalog --> Search[busqueda.py y lenguaje.py]
  Dialog --> Geo[geografia.py, gps.py y proximidad.py]
  Hosted --> Provider[mimi_openrouter.py]
  Hosted --> Quota[mimi_quota.py]
```

## 7. Autenticación

```mermaid
sequenceDiagram
  participant U as Android / sesión
  participant A as FastAPI auth.py
  participant D as PostgreSQL escritor
  U->>A: POST auth/login por HTTPS
  A->>D: Usuario activo y límites
  A->>A: Verifica scrypt
  A->>D: Registra hash del token opaco
  A-->>U: Token, vigencia y perfil
  U->>U: Guarda en SecureStore
  U->>A: Perfil o renovar con Bearer
  A->>D: Comprueba sesión, rol y vigencia
  U->>A: POST auth/salir
  A->>D: Revoca la sesión
```

## 8. Cálculo de rutas

```mermaid
sequenceDiagram
  participant U as Android
  participant R as API rutas
  participant G as PostGIS y pgRouting
  U->>R: IDs de origen/destino o medición GPS
  R->>R: Valida parámetros, precisión y antigüedad
  R->>G: Resuelve referencia o proyecta sobre la red
  G-->>R: Segmentos ordenados y costes
  R-->>U: GeoJSON EPSG:4326, distancia y estado de llegada
  U->>U: Presenta vista previa o navegación según GPS
```

## 9. Gestión de avisos

```mermaid
sequenceDiagram
  participant A as Editor autorizado
  participant F as FastAPI avisos.py
  participant P as PostgreSQL operativo
  participant U as Comunidad
  A->>A: Edita y previsualiza valores del formulario
  A->>F: Guarda, publica o retira con sesión
  F->>F: Valida rol, autor y fechas
  F->>P: Persiste cambios autorizados
  U->>F: Consulta avisos vigentes, mapa o proximidad
  F->>P: Consulta visibilidad y vigencia
  F-->>U: Lista o detalle permitido
```

## 10. Conversación de Mimi

```mermaid
flowchart TD
  Q[Mensaje y contexto local] --> H[Motor híbrido, guardas y normalización]
  H --> C[Catálogo, rutas, pisos, avisos]
  C --> R[Respuesta local fundamentada]
  H -->|baja confianza, validación privada| P[Sesión autorizada y frase sintética]
  V[Revisión nueva, local H.5.1] -. confirmación de un solo uso .-> P
  P --> B[Reserva persistente de cuota]
  B --> O[OpenRouter: interpretación estructurada]
  O --> T[Validación y herramientas locales]
  T --> R
  P -. rechazo .-> R
  B -. cuota agotada .-> R
  O -. fallo o propuesta inválida .-> R
```
