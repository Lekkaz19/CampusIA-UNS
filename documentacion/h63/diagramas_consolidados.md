# Diagramas consolidados

## Tres niveles y despliegue

```mermaid
flowchart LR
  Android["Android / Expo"] -->|HTTPS| Render["FastAPI en Render"]
  Render -->|TLS verificado| Supabase[("PostgreSQL / Supabase")]
  Supabase --- GIS["PostGIS y pgRouting"]
  Metro["Metro local"] -. "Entrega código en desarrollo" .-> Android
  Android -. "Modalidad QA" .-> Local["FastAPI local"]
  Local --> Dev[("PostgreSQL de desarrollo")]
```

Render y Supabase representan la infraestructura existente. Las pruebas locales validan el candidato H.6.3 antes de su publicación.

## Composición y módulos

```mermaid
flowchart LR
  App["Expo Router"] --> Features["Auth · Perfil · Mapa · Catálogo · Navegación · Avisos · Admin · Mimi"]
  Features --> Services["Clientes de dominio y controles compartidos"]
  Services --> HTTP["Transporte, caché y sesión"]
  HTTP --> Main["FastAPI / main.py"]
  Main --> Routers["Adaptadores HTTP"]
  Main --> Pools["Infraestructura y pools"]
  Routers --> Modules["Catálogo · Navegación · Proximidad · Auth · Usuarios · Avisos · Mimi"]
  Modules --> Queries["Consultas parametrizadas y repositorios específicos"]
  Queries --> Pg[("PostgreSQL")]
  Pools --> Pg
```

## Mimi

```mermaid
flowchart LR
  Chat --> Hook["useMimiConversation"]
  Hook --> API["Cliente Mimi"]
  API --> Use["Casos de uso"]
  Use --> Port["CampusTools"]
  Port --> Campus["Servicios del campus"]
  Use --> Engine["Motor híbrido"]
  Use -. "Validación privada autorizada" .-> External["OpenRouter opcional"]
```

## Autenticación

```mermaid
sequenceDiagram
  participant Expo
  participant SecureStore
  participant API as FastAPI
  participant DB as PostgreSQL
  Expo->>API: Login o renovación
  API->>DB: Valida cuenta y persiste hash del token
  API-->>Expo: Token opaco y expiración
  Expo->>SecureStore: Guarda la sesión
  Expo->>API: Petición con token
  API->>DB: Verifica vigencia y permisos
```

## Navegación y avisos

```mermaid
flowchart LR
  Phone["GPS en primer plano"] --> Observer["Observador compartido"]
  Origin["Origen manual"] --> Nav["Sesión de navegación"]
  Observer --> Nav
  Nav --> Spatial["PostGIS y pgRouting"]
  Spatial --> Map["Mapa, progreso y llegada aproximada"]
  Admin["Edición de aviso"] --> NoticeService["Servicio y auditoría"]
  NoticeService --> Publish["Estado y vigencia"]
  Publish --> Public["Listado, detalle y mapa"]
  Publish --> Restricted["Vistas de proximidad y Mimi"]
  Admin --> Refresh["Evento local y refresco agrupado"]
  Refresh --> Public
```
