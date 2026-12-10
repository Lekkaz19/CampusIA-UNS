import * as Location from 'expo-location';
import { navigationApi } from './navigationService';
import { NAV } from './navigationModel';
import { GPS, permissionStage, quality, separation, toMeasurement, validationStatus, shouldReuseValidation,
  type GpsFix, type GpsMeasurement, type GpsValidation } from './gpsModel';

export type Status = 'unknown' | 'denied' | 'blocked' | 'disabled' | 'acquiring' | 'imprecise' | 'stale'
  | 'validating' | 'tracking' | 'ready' | 'outside' | 'disconnected' | 'ambiguous' | 'locationError' | 'backendError';
export type State = { status: Status; fix?: GpsFix; approved?: GpsMeasurement; validation?: GpsValidation;
  permission?: Location.PermissionStatus; services?: boolean };

type Observer = {
  prompt: boolean;
  navigation: boolean;
  current: () => State;
  publish: (state: State) => void;
  diagnostic: (value: { samples?: number; sampleInterval?: number }) => void;
  install: (control: { stop: () => void }) => void;
};

export async function runGpsObserver({ prompt, navigation, current, publish, diagnostic, install }: Observer) {
  let cancelled = false;
  let subscription: Location.LocationSubscription | undefined;
  let request: AbortController | undefined;
  let expiration: ReturnType<typeof setTimeout> | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let lastSent: { fix: GpsFix; time: number } | undefined;
  let newest = 0;
  let samples = 0;
  let previousFix: GpsFix | undefined;
  const maximumAge = navigation ? NAV.maxAgeMs : GPS.maxAge;
  const initial: State = { status: 'acquiring' };
  const cleanup = { stop: () => {
    cancelled = true;
    subscription?.remove();
    request?.abort();
    clearTimeout(expiration);
    clearTimeout(timeout);
  } };
  install(cleanup);
  publish(initial);
  diagnostic({});

  async function receive(location: Location.LocationObject, fromWatch = false) {
    if (cancelled || location.timestamp <= newest) return;
    if (navigation && location.mocked) return;
    const { latitude, longitude, accuracy, altitude, altitudeAccuracy, speed, heading } = location.coords;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
    if (location.timestamp > Date.now() + 8000) return;
    const fix: GpsFix = { position: [longitude, latitude], timestamp: location.timestamp, accuracy, altitude,
      altitudeAccuracy, speed, heading };
    if (navigation && previousFix && fix.timestamp - previousFix.timestamp < 1200 &&
      separation(fix.position, previousFix.position) < NAV.distanceIntervalM) return;
    if (navigation && fromWatch && __DEV__) {
      samples += 1;
      diagnostic({ samples, sampleInterval: samples > 1 && previousFix ? fix.timestamp - previousFix.timestamp : undefined });
    }
    previousFix = fix;
    newest = location.timestamp;
    clearTimeout(timeout);
    clearTimeout(expiration);
    const facts = { fix, permission: initial.permission, services: true };
    const signalQuality = Date.now() - fix.timestamp > maximumAge ? 'stale' : quality(fix);
    if (signalQuality !== 'fresh') {
      request?.abort();
      lastSent = undefined;
      publish({ ...facts, status: signalQuality });
      return;
    }
    expiration = setTimeout(() => {
      if (cancelled) return;
      request?.abort();
      lastSent = undefined;
      publish({ ...facts, status: 'stale' });
      // Si el usuario sigue quieto, el umbral de movimiento puede evitar nuevas entregas del observador.
      if (!navigation) void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then(receive).catch(() => undefined);
    }, Math.max(0, maximumAge - (Date.now() - fix.timestamp)));
    if (navigation) { publish({ ...facts, status: 'tracking' }); return; }
    const now = Date.now();
    if (shouldReuseValidation(lastSent, fix, now)) {
      publish({ ...current(), ...facts });
      return;
    }
    const measurement = toMeasurement(fix);
    if (!measurement) return;
    lastSent = { fix, time: now };
    request?.abort();
    const pending = new AbortController();
    request = pending;
    publish({ ...facts, status: 'validating' });
    try {
      const validation = await navigationApi.validatePosition(measurement, pending.signal);
      if (cancelled || pending.signal.aborted) return;
      const status = validationStatus(validation.estado);
      publish({ ...current(), status, validation, approved: validation.navegable ? measurement : undefined });
    } catch {
      if (!cancelled && !pending.signal.aborted) publish({ ...current(), status: 'backendError', approved: undefined });
    }
  }

  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (cancelled) return;
    if (prompt && !permission.granted && permission.canAskAgain) permission = await Location.requestForegroundPermissionsAsync();
    if (cancelled) return;
    const status = permissionStage(permission.status, permission.granted, permission.canAskAgain);
    if (status !== 'granted') {
      publish({ status, permission: permission.status });
      return;
    }
    initial.permission = permission.status;
    const services = await Location.hasServicesEnabledAsync();
    if (cancelled) return;
    if (!services) {
      publish({ status: 'disabled', permission: permission.status, services });
      return;
    }
    publish({ status: 'acquiring', permission: permission.status, services });
    timeout = setTimeout(() => {
      if (!cancelled && !newest) publish({ status: 'locationError', permission: permission.status, services });
    }, GPS.timeout);
    if (!navigation) {
      const last = await Location.getLastKnownPositionAsync({ maxAge: maximumAge, requiredAccuracy: GPS.accuracy }).catch(() => null);
      if (cancelled) return;
      if (last) void receive(last);
    }
    const active = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High,
      timeInterval: navigation ? NAV.intervalMs : GPS.watchInterval, distanceInterval: navigation ? 0 : GPS.watchDistance }, location => { void receive(location, true); }, () => {
      if (cancelled) return;
      request?.abort();
      publish({ status: 'locationError', permission: permission.status, services });
    });
    if (cancelled) active.remove();
    else subscription = active;
  } catch {
    if (!cancelled) publish({ status: 'locationError', permission: initial.permission });
  }
}
