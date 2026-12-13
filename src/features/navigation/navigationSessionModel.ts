import type { NavigationEnd, NavigationHistory } from '../profile/activityService.ts';
import { GPS, type GpsMeasurement, type GpsRoute } from './gpsModel.ts';
import { buildTrack, emptyProgress, meters, NAV, usableFix, type Progress, type Track } from './navigationModel.ts';
import type { GpsFix } from './gpsModel.ts';

export type NavigationTarget = { fid: number; name: string; ficha?: string };
export type Route = Extract<GpsRoute, { estado: 'ok' | 'mismo_nodo' }>;
export type PreparedStart = { route: Route; reading: GpsMeasurement };
export type Stage = 'preparing' | 'resuming' | 'active' | 'paused' | 'signal' | 'checking' | 'recalculating'
  | 'retry' | 'outside' | 'near' | 'arrived' | 'ended' | 'blocked';
export type NavigationSession = {
  id: string; owner: string; target: NavigationTarget; route?: Route; previewRoute?: Route; track?: Track; progress: Progress;
  stage: Stage; version: number; recalculations: number; committedDistance: number; startedAt?: number;
  activeFrom?: number; activeMs: number; minReading: number; lastRequest?: number; follow: boolean;
  message?: string; suspended?: boolean; retryConnection?: boolean; end?: NavigationEnd;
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

export function prepareNavigation(owner: string, target: NavigationTarget, now = Date.now()): NavigationSession {
  return { id:sessionId(), owner, target, progress:emptyProgress(), stage:'preparing', version:0, recalculations:0,
    committedDistance:0, activeMs:0, minReading:now, follow:true };
}

export function exitNavigation(session: NavigationSession | undefined, id: string, owner: string, now = Date.now()) {
  if (!session || session.id !== id || session.owner !== owner) return;
  const cancelled = finishNavigation(session, 'cancel', now);
  return { history: cancelled ? record(cancelled, now) : undefined };
}

export function finishNavigation(session: NavigationSession, action: 'confirmArrival' | 'finish' | 'cancel', now = Date.now()) {
  if (session.end || session.startedAt === undefined || (action === 'confirmArrival' && !session.route)) return;
  const end = action === 'confirmArrival' ? 'llegada_aproximada' : action === 'finish' ? 'finalizada' : 'cancelada';
  return { ...session, stage: action === 'confirmArrival' ? 'arrived' : 'ended', end,
    activeMs: activeDuration(session, now), activeFrom: undefined, follow: false } satisfies NavigationSession;
}

export function arrivalNeedsWarning(session: NavigationSession, fix: GpsFix | undefined, now = Date.now()) {
  return !session.route || !usableFix(fix, now) ||
    meters(fix.position, session.route.llegada.coordinates) + fix.accuracy > NAV.arrivalM;
}

export function distanceSummary(session: NavigationSession) {
  const distance = session.committedDistance + session.progress.travelled;
  return distance < 3 ? 'No disponible' : distance < 5 ? 'Menos de 10 m' : Math.round(distance / 10) * 10 + ' m';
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

export function reusePreparedNavigation(session: NavigationSession, prepared: PreparedStart | undefined,
  fix: GpsFix | undefined, now = Date.now()): NavigationSession | undefined {
  if (!prepared || !usableFix(fix, now)) return;
  const { route, reading } = prepared;
  const age = now - Date.parse(reading.medido);
  if (!Number.isFinite(age) || age < 0 || age > GPS.maxAge || !route.validacion.navegable ||
    meters([reading.longitud, reading.latitud], route.origen_gps.coordinates) > 1 ||
    meters(fix.position, route.origen_gps.coordinates) > Math.max(8, Math.min(fix.accuracy, 12))) return;
  const track = preparedTrack(session.target, route);
  if (!track) return;
  const joining = route.distancia_conexion_m > NAV.onRouteM;
  return { ...session, stage: 'active', route, track, version: 1, startedAt: now, activeFrom: now,
    minReading: fix.timestamp, progress: { ...emptyProgress(), sample: fix, smoothed: fix.position,
      anchor: joining ? undefined : fix, joiningFrom: joining ? fix.position : undefined } };
}
