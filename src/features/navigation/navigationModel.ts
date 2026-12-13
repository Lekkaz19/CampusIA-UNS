import type { Position } from '../../shared/types/geography.ts';
import type { GpsFix } from './gpsModel.ts';

export const NAV = {
  intervalMs: 2200, distanceIntervalM: 2, maxAgeMs: 12_000, maxAccuracyM: 20,
  minimumMovementM: 3.5, onRouteM: 10, deviationM: 18, deviationSamples: 3, deviationMs: 6000,
  retryMs: 12_000, arrivalM: 14, arrivalAccuracyM: 8, arrivalSamples: 3, arrivalMs: 5000,
  paceMMin: 78, turnMinDegrees: 32, maneuverSpacingM: 14,
} as const;

const RAD = Math.PI / 180;
const R = 6_371_000;
export function metricDelta([a, b]: Position, [c, d]: Position) {
  return [(c - a) * RAD * R * Math.cos((b + d) / 2 * RAD), (d - b) * RAD * R] as const;
}
export function meters(a: Position, b: Position) {
  return Math.hypot(...metricDelta(a, b));
}

type Segment = { a: Position; b: Position; from: number; size: number; direction: number };
export type Turn = { at: number; move: 'left' | 'right' | 'slight-left' | 'slight-right' | 'continue' };
export type Track = { points: Position[]; segments: Segment[]; total: number; turns: Turn[] };
export type Projection = { at: number; separation: number; point: Position; direction: number };
const scale = (a: Position, b: Position, t: number): Position => [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t];
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const signedTurn = (a: number, b: number) => ((b-a+540)%360)-180;
export function followBearing(previous: number, direction: number | undefined) {
  if (direction === undefined || !Number.isFinite(direction)) return previous;
  const turn = signedTurn(previous, direction);
  return Math.abs(turn) < 12 ? previous : (previous + clamp(turn, -28, 28) + 360) % 360;
}
function bearing(a: Position, b: Position) {
  const [x, y] = metricDelta(a, b);
  return (Math.atan2(x,y) / RAD + 360) % 360;
}

export function pointAt(track: Track, at: number): Position {
  let lower=0, upper=track.segments.length-1;
  while (lower < upper) {
    const i = Math.floor((lower+upper)/2);
    const candidate = track.segments[i];
    if (at <= candidate.from+candidate.size) upper=i; else lower=i+1;
  }
  const segment = track.segments[lower];
  return segment ? scale(segment.a, segment.b, clamp((at-segment.from)/segment.size,0,1)) : track.points[0];
}

export function buildTrack(points: Position[]): Track {
  const segments: Segment[] = [];
  let total = 0;
  points.slice(1).forEach((b, index) => {
    const a = points[index];
    const size = meters(a,b);
    if (size < .02) return;
    segments.push({ a,b,from:total,size,direction:bearing(a,b) });
    total += size;
  });
  const track: Track = { points, segments, total, turns: [] };
  const candidates: { turn: Turn; strength: number }[] = [];
  for (const segment of segments.slice(1)) {
    const at = segment.from;
    if (at < 5 || total-at < 5) continue;
    const p = pointAt(track, at);
    const angle = signedTurn(bearing(pointAt(track, at-7), p), bearing(p, pointAt(track, at+7)));
    if (Math.abs(angle) < NAV.turnMinDegrees || Math.abs(angle) > 155) continue;
    const move = Math.abs(angle) < 53 ? (angle < 0 ? 'slight-left' : 'slight-right') : angle < 0 ? 'left' : 'right';
    const strong = { turn: { at, move }, strength: Math.abs(angle) } as { turn: Turn; strength: number };
    const previous = candidates.at(-1);
    if (!previous || at - previous.turn.at >= NAV.maneuverSpacingM) candidates.push(strong);
    else if (strong.strength > previous.strength) candidates[candidates.length-1] = strong;
  }
  track.turns = candidates.map(item => item.turn);
  return track;
}

export function project(track: Track, position: Position, lastAt: number, windowM: number) {
  let nearest: Projection | undefined;
  let nearby: Projection | undefined;
  let distant: Projection | undefined;
  for (const s of track.segments) {
    const [x,y] = metricDelta(s.a,s.b);
    const [px,py] = metricDelta(s.a,position);
    const fraction = clamp((x*px+y*py)/(x*x+y*y),0,1);
    const point = scale(s.a,s.b,fraction);
    const item = { at:s.from+s.size*fraction, separation:meters(point,position), point, direction:s.direction };
    if (!nearest || item.separation < nearest.separation) nearest = item;
    if (Math.abs(item.at-lastAt)<=windowM && (!nearby || item.separation < nearby.separation)) nearby = item;
    if (Math.abs(item.at-lastAt)>windowM && (!distant || item.separation < distant.separation)) distant = item;
  }
  if (!nearest && track.points[0]) {
    nearest = { at:0, separation:meters(track.points[0],position), point:track.points[0], direction:0 };
    nearby = nearest;
  }
  return { nearest, nearby, distant, ambiguous: !!nearest && (!nearby || nearby.separation - nearest.separation > 4)
      && nearest.separation <= NAV.onRouteM };
}

export function currentNavigationReply(active: { id: string; owner: string } | undefined,
  expected: { id: string; owner: string }, currentOwner: string, signal: AbortSignal) {
  return !signal.aborted && active?.id === expected.id && active?.owner === expected.owner && currentOwner === expected.owner;
}

export function recalculationAvailable(pending: boolean, lastRequest: number | undefined, now = Date.now()) {
  return !pending && (lastRequest === undefined || now-lastRequest >= NAV.retryMs);
}

export function navigationMetrics(track: Track, position: number) {
  const remaining = Math.max(0, track.total-position);
  return { remaining, minutes: Math.ceil(remaining/NAV.paceMMin),
    percent: track.total > 0 ? Math.round(clamp(position/track.total,0,1)*100) : 0 };
}

export function splitTrack(track: Track, at: number) {
  if (!track.segments.length) return { walked: [], remaining: [] };
  const index = track.segments.findIndex(s => at <= s.from+s.size);
  const pivot = index === -1 ? track.segments.length-1 : index;
  const p = pointAt(track, at);
  return { walked: [...track.segments.slice(0,pivot+1).map(s=>s.a),p],
    remaining: [p,...track.segments.slice(pivot).map(s=>s.b)] };
}

export type Progress = { at: number; travelled: number; sample?: GpsFix; anchor?: GpsFix; projection?: Projection;
  smoothed?: Position; deviation?: { since: number; count: number }; arrival?: { since: number; count: number }; reverse: number;
  next?: Turn; joiningFrom?: Position; uncreditedSteps?: number; motion?: { direction: number; count: number };
  recovering?: boolean };
export const emptyProgress = (): Progress => ({ at:0, travelled:0, reverse:0 });
export function usableFix(fix: GpsFix | undefined, now = Date.now()): fix is GpsFix & { accuracy: number } {
  return !!fix && fix.accuracy !== null && fix.accuracy > 0 && fix.accuracy <= NAV.maxAccuracyM &&
    Number.isFinite(fix.timestamp) && fix.timestamp <= now + 8000 && now-fix.timestamp <= NAV.maxAgeMs &&
    fix.position.every(Number.isFinite) && Math.abs(fix.position[0]) <= 180 && Math.abs(fix.position[1]) <= 90;
}

export function canStartNavigation(gpsStatus: string, fix: GpsFix | undefined, connectedDestination: boolean, now = Date.now()) {
  return connectedDestination && (gpsStatus === 'ready' || gpsStatus === 'validating' || gpsStatus === 'ambiguous') && usableFix(fix, now);
}

export function activeNavigationFix(status: string, fix: GpsFix | undefined, since: number, now = Date.now()):
  fix is GpsFix & { accuracy: number } {
  return status === 'tracking' && usableFix(fix, now) && fix.timestamp >= since;
}

type AccurateFix = GpsFix & { accuracy: number };
export const acquisition = { samples: 3, windowMs: 20_000, attempts: 3, retryMs: 2200 } as const;

export function collectInitialFix(previous: AccurateFix[], fix: AccurateFix) {
  if (previous.some(item => item.timestamp >= fix.timestamp)) return previous;
  return [...previous.filter(item => fix.timestamp - item.timestamp <= NAV.maxAgeMs), fix].slice(-acquisition.samples);
}

export function stableInitialFix(samples: AccurateFix[]) {
  if (samples.length < acquisition.samples || samples.at(-1)!.timestamp - samples[0].timestamp < 2000) return;
  if (samples.some(a => samples.some(b => meters(a.position, b.position) > Math.max(7, (a.accuracy + b.accuracy) * .7)))) return;
  const scored = samples.map(fix => ({ fix, score: samples.reduce((sum, other) => sum + meters(fix.position, other.position), 0) }));
  return scored.sort((a, b) => a.score - b.score || a.fix.accuracy - b.fix.accuracy || b.fix.timestamp - a.fix.timestamp)[0].fix;
}

function countEvidence(prior: { since: number; count: number } | undefined, timestamp: number) {
  return prior?.count ? { since: prior.since, count: prior.count+1 } : { since:timestamp,count:1 };
}

export function advance(track: Track, previous: Progress, fix: GpsFix & { accuracy: number }, arrivalPoint: Position) {
  if (previous.sample && fix.timestamp <= previous.sample.timestamp) return { progress: previous, status: 'unchanged' as const };
  const elapsed = previous.sample ? (fix.timestamp-previous.sample.timestamp)/1000 : 0;
  const gap = elapsed > NAV.maxAgeMs / 1000;
  const step = previous.sample ? meters(previous.sample.position,fix.position) : 0;
  if (previous.sample && !gap && step > 4*Math.max(1,elapsed)+Math.max(9, fix.accuracy+(previous.sample.accuracy ?? 0))) {
    return { progress: { ...previous, deviation:undefined, arrival:undefined, motion:undefined, uncreditedSteps:0 }, status:'unstable' as const };
  }
  const direction = previous.sample && !gap && step >= Math.max(1.5, Math.min(4, fix.accuracy * .3))
    ? bearing(previous.sample.position, fix.position) : undefined;
  const motion = direction === undefined ? undefined : { direction,
    count: previous.motion && Math.abs(signedTurn(previous.motion.direction, direction)) <= 65 ? previous.motion.count + 1 : 1 };
  const anchor = gap ? undefined : previous.anchor;
  const moving = !!anchor && !!motion && motion.count >= 2 &&
    meters(anchor.position, fix.position) >= Math.max(3.5, (fix.accuracy + (anchor.accuracy ?? fix.accuracy)) * .75);
  // Retain a bounded budget across bends while each step stays physically plausible.
  const uncreditedSteps = direction === undefined ? 0 : Math.min(28, (previous.uncreditedSteps ?? 0) + step);
  const reach = Math.max(24, Math.min(48, uncreditedSteps * 1.45 + 4));
  const matched = project(track, fix.position, previous.at, moving ? reach : 24);
  const nearest = matched.nearest;
  const local = matched.nearby;
  const progress: Progress = { ...previous, sample:fix, motion, projection:local, uncreditedSteps,
    smoothed: moving || !previous.smoothed ? fix.position : previous.smoothed };
  if (!anchor || (motion?.count === 1 && previous.sample && !gap)) progress.anchor = previous.sample && !gap ? previous.sample : fix;
  if (gap) {
    progress.recovering = true;
    progress.deviation=undefined;
    progress.arrival=undefined;
    progress.reverse=0;
  }
  const closeToArrival = !gap && !previous.joiningFrom && fix.accuracy <= NAV.arrivalAccuracyM &&
    meters(fix.position, arrivalPoint) + fix.accuracy <= NAV.arrivalM &&
    (project(track, fix.position, track.total, NAV.arrivalM).nearby?.separation ?? Infinity) <= NAV.onRouteM;
  progress.arrival = closeToArrival ? countEvidence(progress.arrival, fix.timestamp) : undefined;
  const nearArrival = !!progress.arrival && progress.arrival.count >= NAV.arrivalSamples &&
    fix.timestamp - progress.arrival.since >= NAV.arrivalMs;
  if (progress.recovering && !previous.joiningFrom && moving && nearest &&
      nearest.separation <= Math.min(6, fix.accuracy) && fix.accuracy <= NAV.arrivalAccuracyM) {
    const alternative = project(track, fix.position, nearest.at, 24).distant;
    if (!alternative || alternative.separation > fix.accuracy + nearest.separation) {
      progress.at = nearest.at;
      progress.projection = nearest;
      progress.recovering = undefined;
      progress.anchor = fix;
      progress.uncreditedSteps = 0;
      progress.next = track.turns.find(item => item.at >= progress.at + 2);
      return { progress, status: nearArrival ? 'near' as const : 'onRoute' as const };
    }
  }
  if (matched.ambiguous) {
    progress.deviation=undefined;
    return { progress, status:nearArrival ? 'near' as const : 'ambiguous' as const };
  }
  const away = nearest && nearest.separation >= NAV.deviationM && nearest.separation - fix.accuracy >= 8;
  if (previous.joiningFrom) {
    if (local && local.separation <= NAV.onRouteM && local.at <= 12) {
      progress.joiningFrom = undefined;
      progress.anchor = fix;
      progress.uncreditedSteps = 0;
    } else if (!away || meters(previous.joiningFrom, fix.position) < Math.max(10, fix.accuracy)) {
      progress.deviation = undefined;
      progress.arrival = undefined;
      return { progress, status: 'joining' as const };
    }
  }
  if (away && (moving || previous.deviation)) progress.deviation=countEvidence(progress.deviation,fix.timestamp);
  else if (nearest && nearest.separation <= NAV.onRouteM) progress.deviation=undefined;
  else if (progress.deviation) {
    progress.deviation = { since:fix.timestamp, count:0 };
  }
  if (progress.deviation && away) {
    progress.arrival=undefined;
    const confirmed = moving && progress.deviation.count>=NAV.deviationSamples && fix.timestamp-progress.deviation.since>=NAV.deviationMs;
    return { progress,status:confirmed ? 'deviated' as const : 'checking' as const };
  }

  if (local && local.separation <= NAV.onRouteM && !gap) {
    const delta = local.at-previous.at;
    const threshold = Math.max(NAV.minimumMovementM,fix.accuracy*.46);
    const aligned = !!motion && Math.abs(signedTurn(motion.direction, local.direction + (delta<0 ? 180 : 0))) <= 80;
    if (!previous.joiningFrom && moving && aligned && Math.abs(delta)>=threshold && Math.abs(delta)<=uncreditedSteps*1.45+4) {
      progress.at=local.at;
      progress.travelled+=Math.abs(delta);
      progress.anchor=fix;
      progress.uncreditedSteps=0;
    }
  }
  const retained = previous.next && previous.next.at >= progress.at-3 && progress.at >= previous.at-5;
  progress.next = retained ? previous.next : track.turns.find(item=>item.at>=progress.at+2);
  return { progress,status:nearArrival ? 'near' as const : 'onRoute' as const };
}
