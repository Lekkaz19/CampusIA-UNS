import type { NavigationEnd, NavigationHistory } from '../profile/activityService.ts';
import type { GpsRoute } from './gpsModel.ts';
import { buildTrack, type Progress, type Track } from './navigationModel.ts';

export type NavigationTarget = { fid: number; name: string; ficha?: string };
export type Route = Extract<GpsRoute, { estado: 'ok' | 'mismo_nodo' }>;
export type Stage = 'preparing' | 'resuming' | 'active' | 'paused' | 'signal' | 'checking' | 'recalculating'
  | 'retry' | 'outside' | 'near' | 'arrived' | 'ended' | 'blocked';
export type NavigationSession = {
  id: string; owner: string; target: NavigationTarget; route?: Route; track?: Track; progress: Progress;
  stage: Stage; version: number; recalculations: number; committedDistance: number; startedAt?: number;
  activeFrom?: number; activeMs: number; minReading: number; lastRequest?: number; follow: boolean;
  message?: string; suspended?: boolean; end?: NavigationEnd;
};

export const stopped = (stage: Stage) => stage === 'paused' || stage === 'ended' || stage === 'arrived' || stage === 'blocked';
export const activelyTracking = (stage: Stage) => ['active','signal','checking','near','retry','outside'].includes(stage);

export function sessionId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, mark => {
    const bit = Math.floor(Math.random()*16);
    return (mark === 'x' ? bit : (bit & 3) | 8).toString(16);
  });
}

export function activeDuration(session: NavigationSession, now = Date.now()) {
  return Math.max(0, session.activeMs + (session.activeFrom === undefined ? 0 : now-session.activeFrom));
}

export function record(session: NavigationSession, now = Date.now()): NavigationHistory {
  const measured = session.committedDistance + session.progress.travelled;
  return { id: session.id, destino: session.target.fid, nombre: session.target.name,
    inicio: new Date(session.startedAt ?? now).toISOString(), fin: session.end ? new Date(now).toISOString() : null,
    estado: session.end ?? 'iniciada',
    segundos_activos: session.end ? Math.min(43200, Math.round(session.activeMs/1000)) : null,
    distancia_aprox_m: session.end && measured >= 3 ? Math.min(60000, Math.round(measured/10)*10) : null,
    recalculos: session.end ? Math.min(3600, session.recalculations) : null };
}

export function preparedTrack(target: NavigationTarget, prepared: Route) {
  if (prepared.destino !== target.fid) return;
  const track = buildTrack(prepared.geometria?.coordinates ?? [prepared.llegada.coordinates]);
  if (!track || !track.points.every(point => point.length === 2 && point.every(Number.isFinite))) return;
  if (prepared.estado === 'ok' && (track.total <= 0 ||
    Math.abs(track.total - prepared.distancia_red_m) > Math.max(1, prepared.distancia_red_m * .02))) return;
  return track;
}
