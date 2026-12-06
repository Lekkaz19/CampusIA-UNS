# Diagramas actuales posteriores a H.6.2

Los [diez diagramas de H.6.1](../h61/diagramas/README.md) preservan la arquitectura previa y la propuesta original.

## Composición y rutas

```mermaid
flowchart LR
  A[app Expo Router 19 rutas] --> F[src/features]
  F --> S[src/shared servicios, hooks, UI y tipos]
  S -->|HTTPS| M[backend.main]
  M --> P[infrastructure.postgres]
  M --> H[modules.mimi.hosted]
  M --> R[Routers HTTP]
  R --> Auth[auth y usuarios]
  R --> D[catálogo, navegación, proximidad y avisos]
  Auth --> P
  D --> P
  H -->|reserva| P
  P --> PG[(PostgreSQL + PostGIS + pgRouting)]
```

## Dependencias de Mimi

```mermaid
flowchart TD
  M[main lifespan] --> H[mimi.hosted]
  API[backend.api] --> H
  H --> AUTH[auth sesión y rol]
  H --> C[mimi.conversacion]
  H --> REVIEW[review confirmación privada]
  H --> O[openrouter adaptador]
  O --> Q[quota PostgreSQL]
  C --> L[dialogo y lenguaje]
  C --> R[recuperacion]
  C --> GIS[catálogo y GIS]
  GIS --> DB[infrastructure.postgres]
  M --> DB
  Q --> PG[(contador persistente)]
```

## Contratos cliente

```mermaid
flowchart LR
  HTTP[shared/services/campus] --> GEO[shared/types/geography]
  GPS[navigation/gpsModel] --> GEO
  HTTP --> GPS
  ACC[shared/services/account] --> N[notices/types]
  MAP[notices/mapNotices] --> N
  HTTP --> CACHE[shared/services/requestCache]
  UI[CampusUI] --> PALETTE[shared/theme/palette]
```

Las flechas muestran dependencias de código. La API no cambia su formato ni ruta. Los dos tipos compartidos ya no dependen de sus clientes.
