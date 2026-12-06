const listeners = new Set<() => void>();
export function onNoticeChange(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function announceNoticeChange<T>(value: T): T {
  listeners.forEach(listener => listener());
  return value;
}
