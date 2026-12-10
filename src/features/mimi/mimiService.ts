import type { GpsMeasurement } from '../navigation/gpsModel.ts';
import type { EntityType } from '../catalog/catalogService.ts';
import { CampusApiError, fetchJson } from '../../shared/services/http.ts';
import { accountRequest } from '../../shared/services/privateSession.ts';

export type AssistantContext = {
  origen?: number | null;
  destino?: number | null;
  edificio?: number | null;
  referencia?: number | null;
  cercano?: number | null;
  origen_cercano?: number | null;
  categoria?: number | null;
  radio?: 50 | 100 | 200 | 300 | null;
  herramienta?: 'catalogo' | 'inventario' | 'ruta' | 'proximidad' | 'avisos' | 'conocimiento' | null;
  consulta_pendiente?: string | null;
  parada?: number | null;
  pendiente?: 'origen_ruta' | 'destino_ruta' | 'origen_cercania' | 'edificio_inventario' | 'origen_itinerario' | null;
};
export type AssistantAction = {
  tipo: 'ficha' | 'ruta' | 'elegir' | 'avisos' | 'cercanos' | 'aviso';
  aviso?: string | null;
  etiqueta: string;
  ficha?: string | null;
  origen?: number | null;
  destino?: number | null;
  mensaje?: string | null;
  origen_gps?: boolean;
};
export type AssistantReply = {
  texto: string;
  contexto: AssistantContext;
  acciones: AssistantAction[];
  distancia_m: number | null;
  fuentes?: { ficha: string; titulo: string; tipo: EntityType; revision: string }[];
  prueba?: { caso: number; modo: 'A' | 'hibrido'; servidor_ms: number; hibrido_ms: number;
    interpretacion_externa_ms: number; recuperacion_ms: number; validacion_y_herramientas_ms: number;
    solicitud_ms?: number };
};

export function assistantValidationCase(message: string): { caso: number; local: boolean } | undefined {
  if (typeof __DEV__ === 'undefined' || !__DEV__ || !process.env.EXPO_PUBLIC_MIMI_TEST_URL) return;
  const match = /^prueba mimi ([1-5])( local)?$/i.exec(message);
  return match ? { caso: Number(match[1]), local: Boolean(match[2]) } : undefined;
}

async function requestAssistantValidation(test: { caso: number; local: boolean }, signal: AbortSignal): Promise<AssistantReply> {
  const base = process.env.EXPO_PUBLIC_MIMI_TEST_URL?.trim();
  if (!base || !/^http:\/\/100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}:8091$/.test(base)) {
    throw new CampusApiError('Configura la dirección Tailscale del servicio de prueba de Mimi.');
  }
  const started = performance.now();
  const reply = await fetchJson<AssistantReply>(base + (test.local ? '/caso/hibrido' : '/caso'), signal, { caso: test.caso });
  if (reply.prueba) reply.prueba.solicitud_ms = performance.now() - started;
  return reply;
}

export const mimiApi = {
  assistant: (mensaje: string, contexto: AssistantContext, signal: AbortSignal, origin?: { gps?: GpsMeasurement; origen_preferido?: number }, token?: string) =>
    accountRequest<AssistantReply>('/asistente', 'POST', { mensaje, contexto, ...origin }, token, signal).catch(error => {
      if (error instanceof CampusApiError && error.status === 404) {
        throw new CampusApiError('El asistente no está disponible en este servidor. Comprueba que FastAPI esté actualizado y reintenta.', 404);
      }
      throw error;
    }),
  assistantValidation: requestAssistantValidation,
};
