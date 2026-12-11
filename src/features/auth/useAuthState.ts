import { useEffect, useRef, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { apiBase } from '../../shared/services/http';
import { bindPrivateSession } from '../../shared/services/privateSession';
import { accountRoleLabels } from './accountLabels';
import { createAuthSession, type SessionState } from './authSession';
import { authApi, type Account } from './authService';
import { activityApi } from '../profile/activityService';
import { useBackendConnection } from '../../shared/components/BackendConnection';

const base = apiBase();
const STORE = base?.startsWith('https://')
  ? 'uns.campusia.session.' + Array.from(base, char => char.charCodeAt(0).toString(16).padStart(2, '0')).join('')
  : 'uns.campusia.session';
const roles = { ...accountRoleLabels, miembro: 'Miembro UNS' } as const;
export type Role = 'Visitante' | typeof roles[Account['rol']];
export const canManagePlaces = (role: Role) => role === 'Administrador';
export const canManageNotices = (role: Role) => role === 'Empleado' || canManagePlaces(role);

export function useAuthState(clearPrivate: () => void) {
  const { state: connection, check } = useBackendConnection();
  const [session, setSession] = useState<SessionState>({ phase: 'initializing' });
  const account = session.phase === 'authenticated' ? session.credentials.perfil : undefined;
  const token = session.phase === 'authenticated' ? session.credentials.token : undefined;
  const ready = session.phase !== 'initializing' && session.phase !== 'closing';
  const sessionError = 'notice' in session ? session.notice : undefined;
  const identity = useRef<string | undefined>(undefined);
  const [auth] = useState(() => {
    const coordinator = createAuthSession({
      read: () => SecureStore.getItemAsync(STORE),
      write: value => SecureStore.setItemAsync(STORE, value),
      erase: () => SecureStore.deleteItemAsync(STORE),
      available: check,
      renew: authApi.renew, revoke: authApi.logout,
      publish: value => {
        const credentials = value.phase === 'authenticated' ? value.credentials : undefined;
        const owner = credentials?.perfil.id ?? (value.phase === 'guest' ? 'guest' : undefined);
        if (identity.current !== owner || !owner) clearPrivate();
        identity.current = owner;
        bindPrivateSession(credentials?.token, coordinator.expire);
        setSession(value);
      },
    });
    return coordinator;
  });

  useEffect(() => {
    bindPrivateSession(undefined, auth.expire);
    void auth.restore();
    return () => { auth.invalidate(); bindPrivateSession(undefined, auth.expire); };
  }, [auth]);

  useEffect(() => {
    if ((connection === 'available' || connection === 'recovered') && session.phase === 'signedOut' && session.deferred) {
      void auth.restore();
    }
  }, [auth, connection, session]);

  const expiry = session.phase === 'authenticated' ? session.credentials.vence : undefined;
  useEffect(() => {
    if (!token || !expiry) return;
    const remaining = Date.parse(expiry) - Date.now();
    if (!Number.isFinite(remaining)) return;
    const timer = setTimeout(() => auth.expire(token), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [token, expiry, auth]);

  async function signIn(email: string, password: string, name?: string) {
    if (!await check()) throw new Error('No pudimos conectar. Vuelve a intentarlo.');
    return auth.login(() => authApi.login(email, password, name));
  }

  const signOut = () => auth.exit('signedOut');
  const enterGuest = () => auth.exit('guest');
  const retrySession = () => { setSession({ phase: 'initializing' }); void auth.restore(); };

  async function changePassword(current: string, next: string) {
    if (!token) return;
    await auth.replace(() => authApi.password(token, current, next));
  }

  async function savePreference(satellite: boolean) {
    if (!token) return;
    const prefs = await activityApi.preferences(token, satellite);
    if (auth.current() === token) setSession(value => value.phase === 'authenticated' ?
      { ...value, credentials: { ...value.credentials, perfil: { ...value.credentials.perfil, preferencias: prefs } } } : value);
  }

  const role: Role = account ? roles[account.rol] : 'Visitante';
  return { identity, role, account, token, ready, authPhase: session.phase, sessionError, signIn, signOut,
    enterGuest, retrySession, changePassword, savePreference };
}
