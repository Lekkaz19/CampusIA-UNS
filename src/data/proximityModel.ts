export const proximityLimits = { outside: 70, interval: 8_000, dwell: 8_000, cooldown: 60_000, repeat: 86_400_000 } as const;
export type Presence = { first: number; count: number; inside: boolean; announced?: string };

export function observePresence(previous: Presence | undefined, distance: number, accuracy: number, now: number, radius: number) {
  const exit = radius === 50 ? proximityLimits.outside : radius + 20;
  if (distance - accuracy > exit) return undefined;
  if (distance + accuracy > radius) return previous?.inside ? previous : undefined;
  const first = previous?.first ?? now;
  const count = (previous?.count ?? 0) + 1;
  return { first, count, inside: !!previous?.inside || (count >= 2 && now-first >= proximityLimits.dwell),
    announced: previous?.announced };
}

export function canPresent(presence: Presence | undefined, revision: string, shownAt: number | undefined, now: number) {
  return !!presence?.inside && presence.announced !== revision &&
    (shownAt === undefined || now-shownAt >= proximityLimits.repeat);
}
