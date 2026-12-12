const radians = Math.PI / 180;
export const same = (a, b) => a[0] === b[0] && a[1] === b[1];
export const meters = (a, b) => 6_371_000 * 2 * Math.asin(Math.min(1, Math.hypot(
  Math.sin((b[1] - a[1]) * radians / 2),
  Math.sin((b[0] - a[0]) * radians / 2) * Math.sqrt(Math.cos(a[1] * radians) * Math.cos(b[1] * radians)),
)));
export const lineLength = points => points.slice(1).reduce((sum, p, index) => sum + meters(points[index], p), 0);
export function vertices(feature) {
  const { type, coordinates } = feature.geometry;
  return type === 'Point' ? [coordinates] : type === 'Polygon' ? coordinates[0].slice(0, -1) : coordinates;
}

export function withVertices(feature, points) {
  const { type, coordinates } = feature.geometry;
  return { ...feature, geometry: { type, coordinates: type === 'Point' ? points[0] :
    type === 'Polygon' ? [[...points, points[0]], ...coordinates.slice(1)] : points } };
}

export function projectOnSegment(point, a, b) {
  const scale = Math.cos(point[1] * radians);
  const dx = (b[0] - a[0]) * scale;
  const dy = b[1] - a[1];
  const fraction = dx || dy ? Math.max(0, Math.min(1,
    ((point[0] - a[0]) * scale * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
  return { point: fraction === 0 ? a : fraction === 1 ? b : [a[0] + fraction * (b[0] - a[0]), a[1] + fraction * dy], fraction };
}

export function nearestSegment(point, points, closed = false) {
  const ring = closed ? [...points, points[0]] : points;
  let best;
  for (let index = 0; index < ring.length - 1; index++) {
    const candidate = projectOnSegment(point, ring[index], ring[index + 1]);
    const distance = meters(point, candidate.point);
    if (!best || distance < best.distance) best = { ...candidate, distance, index };
  }
  return best;
}

export function snapToVertex(point, features, tolerance, exclude) {
  let best = point;
  let distance = tolerance;
  for (const feature of features) {
    if (feature.id === exclude || feature.geometry.type !== 'LineString') continue;
    for (const candidate of vertices(feature)) {
      const gap = meters(candidate, point);
      if (gap < distance) { best = candidate; distance = gap; }
    }
  }
  return best;
}

export function pathSnap(point, features, tolerance, exclude) {
  let best, preferredVertex;
  for (const feature of features) {
    if (feature.id === exclude || feature.properties.kind !== 'path' || feature.geometry.type !== 'LineString') continue;
    const points = vertices(feature);
    const match = nearestSegment(point, points);
    if (!match || match.distance > tolerance) continue;
    const index = match.fraction === 0 ? match.index : match.fraction === 1 ? match.index + 1 : undefined;
    if (!best || match.distance < best.distance || (match.distance === best.distance && index !== undefined)) {
      best = { ...match, id: feature.id, vertex: index,
        kind: index === undefined ? 'segment' : index === 0 || index === points.length - 1 ? 'end' : 'vertex' };
    }
    for (const [vertex, candidate] of points.entries()) {
      const distance = meters(point, candidate);
      if (distance > tolerance * 0.45 || (preferredVertex && preferredVertex.distance <= distance)) continue;
      preferredVertex = { point: candidate, distance, id: feature.id, vertex,
        kind: vertex === 0 || vertex === points.length - 1 ? 'end' : 'vertex' };
    }
  }
  return preferredVertex ?? best;
}

export function splitAt(feature, match, id) {
  if (match.vertex !== undefined) return splitLine(feature, match.vertex, id);
  const points = [...vertices(feature)];
  points.splice(match.index + 1, 0, match.point);
  return splitLine(withVertices(feature, points), match.index + 1, id);
}

export function connectPaths(sender, index, receiver, match, id) {
  const points = [...vertices(sender)];
  if (sender.id === receiver.id || match.id !== receiver.id || sender.properties.kind !== 'path' ||
    receiver.properties.kind !== 'path' || (index !== 0 && index !== points.length - 1))
    throw new Error('Elige un extremo y un punto de otro camino.');
  if (same(points[index === 0 ? 1 : index - 1], match.point))
    throw new Error('La conexión dejaría un segmento sin longitud.');
  points[index] = match.point;
  const connected = withVertices(sender, points);
  if (match.kind === 'end') return { replace: [connected] };
  const [first, second] = splitAt(receiver, match, id);
  return { replace: [connected, first], add: [second] };
}

export function splitLine(feature, index, id) {
  const points = vertices(feature);
  if (feature.geometry.type !== 'LineString' || index <= 0 || index >= points.length - 1)
    throw new Error('Selecciona un vértice interior del tramo para dividirlo.');
  return [withVertices(feature, points.slice(0, index + 1)), withVertices({
    ...feature, id, properties: { ...feature.properties,
      derivedFrom: [...new Set([feature.id, ...(feature.properties.derivedFrom ?? [])])] },
  }, points.slice(index))];
}

export function joinLines(first, second) {
  if (first.id === second.id || first.properties.kind !== second.properties.kind ||
    first.geometry.type !== 'LineString' || second.geometry.type !== 'LineString')
    throw new Error('Selecciona dos tramos distintos de la misma capa.');
  if (first.properties.pathType && second.properties.pathType && first.properties.pathType !== second.properties.pathType)
    throw new Error('Los tipos de camino registrados son distintos.');
  const a = vertices(first), b = vertices(second);
  for (const left of [a, [...a].reverse()]) {
    for (const right of [b, [...b].reverse()]) {
      if (!same(left.at(-1), right[0])) continue;
      return withVertices({ ...first, properties: { ...first.properties,
        source: [...new Set([first.properties.source, second.properties.source].filter(Boolean))].join(' · '),
        derivedFrom: [...new Set([...(first.properties.derivedFrom ?? []), second.id, ...(second.properties.derivedFrom ?? [])])],
      } }, [...left, ...right.slice(1)]);
    }
  }
  throw new Error('Los tramos deben compartir un extremo. Ajusta sus extremos a un nodo primero.');
}

export function straightenLine(feature, from, to, paths = []) {
  const points = vertices(feature);
  if (feature.geometry.type !== 'LineString' || to - from < 2 || from < 0 || to >= points.length || same(points[from], points[to]))
    throw new Error('Selecciona dos vértices distintos con puntos intermedios.');
  const connected = paths.filter(item => item.id !== feature.id && item.properties.kind === 'path').flatMap(vertices);
  const junctions = points.slice(from + 1, to).filter(point => connected.some(candidate => same(point, candidate)));
  return withVertices(feature, [...points.slice(0, from + 1), ...junctions, ...points.slice(to)]);
}

const pointValid = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
  && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
const ringValid = ring => Array.isArray(ring) && ring.length >= 4 && ring.every(pointValid)
  && same(ring[0], ring.at(-1)) && new Set(ring.slice(0, -1).map(p => p.join())).size >= 3;

function simpleRing(ring) {
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a, b, p) => Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) &&
    Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
  for (let x = 0; x < ring.length - 1; x++) {
    const a = ring[x], b = ring[x + 1];
    if (same(a, b)) return false;
    for (let y = x + 2; y < ring.length - 1; y++) {
      if (x === 0 && y === ring.length - 2) continue;
      const c = ring[y], d = ring[y + 1];
      const ac = turn(a, b, c), ad = turn(a, b, d), ca = turn(c, d, a), cb = turn(c, d, b);
      if ((ac * ad < 0 && ca * cb < 0) || (!ac && on(a, b, c)) || (!ad && on(a, b, d)) ||
        (!ca && on(c, d, a)) || (!cb && on(c, d, b))) return false;
    }
  }
  return true;
}
export function validateFeatures(features) {
  if (!Array.isArray(features) || features.length > 5000) throw new Error('La sesión debe contener hasta 5000 elementos.');
  const ids = new Set();
  for (const item of features) {
    const { id, geometry, properties } = item ?? {};
    const coords = geometry?.coordinates;
    const valid = geometry?.type === 'Point' ? pointValid(coords) : geometry?.type === 'Polygon'
      ? Array.isArray(coords) && coords.length > 0 && coords.every(ringValid)
      : geometry?.type === 'LineString' && Array.isArray(coords) && coords.length >= 2 && coords.every(pointValid)
        && new Set(coords.map(p => p.join())).size >= 2;
    if (item?.type !== 'Feature' || typeof id !== 'string' || !id || ids.has(id) || !properties ||
      typeof properties.kind !== 'string' || (properties.kind === 'path' && geometry?.type !== 'LineString') ||
      (properties.derivedFrom !== undefined && (!Array.isArray(properties.derivedFrom) ||
        properties.derivedFrom.some(value => typeof value !== 'string'))) || !valid)
      throw new Error('Elemento inválido o ID repetido: ' + (id ?? 'sin ID'));
    ids.add(id);
  }
  return features;
}

function difference(a, b) {
  const ids = new Map(a.map(feature => [feature.id, feature]));
  return b.filter(feature => !ids.has(feature.id) || JSON.stringify(ids.get(feature.id)) !== JSON.stringify(feature));
}

export function compare(before, after) {
  const ids = new Set(after.map(feature => feature.id));
  const originals = new Set(before.map(feature => feature.id));
  return { changed: new Map(difference(before, after).map(feature => [feature.id, originals.has(feature.id) ? 'modified' : 'new'])),
    removed: before.filter(feature => !ids.has(feature.id)) };
}

export function history(initial) {
  const undo = [], redo = [];
  let state = { features: validateFeatures(initial), log: [] };
  return {
    get state() { return state; },
    get canUndo() { return undo.length > 0; },
    get canRedo() { return redo.length > 0; },
    apply(label, features) {
      validateFeatures(features);
      const delta = compare(state.features, features);
      if (!delta.changed.size && !delta.removed.length) return;
      undo.push(state);
      redo.length = 0;
      state = { features, log: [...state.log, { at: new Date().toISOString(), label,
        changed: [...delta.changed], removed: delta.removed.map(item => item.id) }] };
    },
    undo() { if (undo.length) { redo.push(state); state = undo.pop(); } },
    redo() { if (redo.length) { undo.push(state); state = redo.pop(); } },
    restore(draft) {
      if (draft?.version !== 1 || draft.coordinateSystem !== 'EPSG:4326' || !Array.isArray(draft.log))
        throw new Error('Formato de sesión incompatible. Se espera EPSG:4326.');
      const features = validateFeatures(draft.features);
      const log = draft.log.map(entry => {
        if (!entry || typeof entry.label !== 'string' || typeof entry.at !== 'string' ||
          !Array.isArray(entry.changed) || !Array.isArray(entry.removed)) throw new Error('Registro de sesión inválido.');
        return entry;
      });
      undo.push(state);
      redo.length = 0;
      state = { features, log };
    },
  };
}

// La auditoría opera sobre la geometría dibujada, sin inferir conectividad autorizada ni costos.
export function auditNetwork(features) {
  const paths = features.filter(feature => feature.properties.kind === 'path');
  const nodes = new Map(), neighbors = new Map(), pairs = new Set(), segments = [], issues = [];
  const key = p => p.join(',');
  const report = (kind, first, second, point) => {
    const id = [kind, ...[first, second].filter(Boolean).sort()].join('|');
    if (pairs.has(id)) return;
    pairs.add(id);
    issues.push({ kind, ids: [first, second].filter(Boolean), point });
  };
  for (const feature of features) {
    if (feature.geometry.type === 'Polygon' && feature.geometry.coordinates.some(ring => !simpleRing(ring)))
      report('Polígono con anillo inválido', feature.id, null, vertices(feature)[0]);
  }
  for (const { id, geometry: { coordinates } } of paths) {
    for (let index = 0; index < coordinates.length; index++) {
      const a = coordinates[index];
      const ak = key(a);
      if (!nodes.has(ak)) nodes.set(ak, a);
      if (!neighbors.has(ak)) neighbors.set(ak, new Set());
      const b = coordinates[index + 1];
      if (!b) continue;
      const distance = meters(a, b);
      if (distance < 0.25) report('Segmento menor a 25 cm', id, null, a);
      if (index > 0 && distance > 0.25 && meters(coordinates[index - 1], a) + distance > meters(coordinates[index - 1], b) * 2)
        report('Giro cerrado o zigzag', id, null, a);
      if (index > 0 && nearestSegment(a, [coordinates[index - 1], b]).distance < 0.05 && distance > 0)
        report('Vértice casi colineal', id, null, a);
      if (distance) segments.push({ id, index, a, b });
      neighbors.get(ak).add(key(b));
      if (!neighbors.has(key(b))) neighbors.set(key(b), new Set());
      neighbors.get(key(b)).add(ak);
    }
  }
  const visited = new Set();
  let components = 0;
  for (const node of nodes.keys()) {
    if (visited.has(node)) continue;
    components++;
    const pending = [node];
    while (pending.length) {
      const next = pending.pop();
      if (visited.has(next)) continue;
      visited.add(next);
      pending.push(...neighbors.get(next));
    }
  }
  const ends = [...nodes].filter(([id]) => neighbors.get(id).size === 1).map(([, point]) => point);
  for (const [i, { a, b, id, index }] of segments.entries()) {
    const x = b[0] - a[0], y = b[1] - a[1];
    for (let j = i + 1; j < segments.length; j++) {
      const { a: c, b: d, id: other, index: otherIndex } = segments[j];
      if (id === other && Math.abs(otherIndex - index) <= 1) continue;
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
          Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
      const u = d[0] - c[0], v = d[1] - c[1];
      const p = c[0] - a[0], q = c[1] - a[1];
      const cross = x * v - y * u;
      const endpoint = same(a, c) || same(a, d) || same(b, c) || same(b, d);
      if (Math.abs(cross) < 1e-16) {
        if (Math.abs(p * y - q * x) > 1e-16) continue;
        const shared = (same(a, c) && same(b, d)) || (same(a, d) && same(b, c));
        const axis = Math.abs(x) >= Math.abs(y) ? 0 : 1;
        const overlap = Math.min(Math.max(a[axis], b[axis]), Math.max(c[axis], d[axis])) -
          Math.max(Math.min(a[axis], b[axis]), Math.min(c[axis], d[axis]));
        if (shared || overlap > 1e-9) report(shared ? 'Segmento duplicado' : 'Solape lineal', id, other, a);
      } else if (!endpoint) {
        const t = (p * v - q * u) / cross, s = (p * y - q * x) / cross;
        if (t >= -1e-9 && t <= 1 + 1e-9 && s >= -1e-9 && s <= 1 + 1e-9)
          report('Cruce sin vértice compartido', id, other, [a[0] + t * x, a[1] + t * y]);
      }
    }
  }
  for (const point of ends) {
    const owner = segments.find(segment => same(point, segment.a) || same(point, segment.b));
    for (const segment of segments) {
      if (segment.id === owner?.id) continue;
      const candidate = projectOnSegment(point, segment.a, segment.b).point;
      const distance = meters(point, candidate);
      if (distance > 0.01 && distance <= 3) report('Extremo a menos de 3 m de otro tramo', owner.id, segment.id, point);
    }
  }
  return { paths: paths.length, nodes: [...nodes.values()], components, ends: ends.length, issues };
}
