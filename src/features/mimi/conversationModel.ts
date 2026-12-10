import { normalize } from '../catalog/campus.ts';
import { buildingIds, locationId } from '../catalog/catalogEntry.ts';
import { GPS, type GpsMeasurement } from '../navigation/gpsModel.ts';
import type { AssistantAction, AssistantContext, AssistantReply } from './mimiService.ts';

type AssistantTurn = { id: number; question: string; reply?: AssistantReply; error?: string };
export type AssistantThread = { input: string; turns: AssistantTurn[]; context: AssistantContext; nextId: number; updatedAt?: number };

export function freshContext(context: AssistantContext, updatedAt: number, now = Date.now()): AssistantContext {
  return now - updatedAt < 30 * 60_000 ? context : {};
}

export function currentConversationReply(signal: AbortSignal, sentWith: string | undefined, current: string | undefined) {
  return !signal.aborted && sentWith === current;
}

export function conversationOrigin(message: string, context: AssistantContext, manualOrigin?: number,
  approved?: GpsMeasurement, now = Date.now()) {
  const text = normalize(message);
  const route = /\b(?:ruta|llego|llegar|llevame|ir|distancia|demoro|tardo|camino|me falta)\b/.test(text)
    || context.pendiente === 'destino_ruta' || context.pendiente === 'origen_ruta';
  const explicit = /\b(?:desde (?!aqui\b)|parto de |salgo de )/.test(text);
  const nearby = /\b(?:cerca|cercan[oa]s?|proxim[oa]s?|metros|me falta)\b/.test(text);
  const allowed = nearby || (route && !explicit && !manualOrigin && !context.origen);
  const gps = allowed && approved && now - Date.parse(approved.medido) <= GPS.maxAge ? approved : undefined;
  return { origen_preferido: manualOrigin, gps };
}

export function conversationAction(action: AssistantAction) {
  if (action.tipo === 'ficha' && action.ficha && (locationId(action.ficha) || buildingIds(action.ficha))) {
    return { kind: 'push', href: { pathname: '/place/[id]', params: { id: action.ficha } } } as const;
  }
  if (action.tipo === 'ruta' && action.destino) {
    return { kind: 'push', href: { pathname: '/route/[id]', params: {
      id: 'u-' + action.destino, ...(action.origen ? { origen: String(action.origen) } : {}),
      ...(action.origen_gps ? { automatico: '1' } : {}),
      ...(action.ficha && buildingIds(action.ficha)?.room ? { ficha: action.ficha } : {}),
    } } } as const;
  }
  if (action.tipo === 'elegir' && action.mensaje) return { kind: 'message', message: action.mensaje } as const;
  if (action.tipo === 'avisos') return { kind: 'tab', href: '/(tabs)/notices' } as const;
  if (action.tipo === 'aviso') {
    return { kind: 'push', href: { pathname: '/(tabs)/notices', params: {
      modo: 'cercanos', ...(action.origen ? { referencia: String(action.origen) } : {}),
      ...(action.aviso ? { aviso: action.aviso } : {}),
    } } } as const;
  }
  if (action.tipo === 'cercanos') {
    return { kind: 'push', href: { pathname: '/nearby', params: {
      ...(action.origen ? { referencia: String(action.origen) } : {}),
    } } } as const;
  }
}
