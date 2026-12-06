export function placeHref(id: string) {
  return { pathname: '/place/[id]' as const, params: { id } };
}
