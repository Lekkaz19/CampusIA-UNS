import { auditNetwork, compare, connectPaths, history, joinLines, lineLength, meters, nearestSegment, pathSnap, same,
  splitAt, splitLine, straightenLine, vertices, withVertices } from './model.mjs';

const $ = id => document.getElementById(id);
const map = $('map');
const storage = 'uns-campusia:editor-cartografico:v1';
const copies = storage + ':copia:';
const source = await fetch('/data.json').then(response => {
  if (!response.ok) throw new Error('No se pudo cargar la cartografía local.');
  return response.json();
}).catch(error => { $('message').textContent = error.message; throw error; });
const session = history(source.current);
const layerInputs = [...document.querySelectorAll('[data-layer]')];
const enabled = key => layerInputs.find(input => input.dataset.layer === key).checked;
const editable = () => $('version').value === 'proposed';
const readFeatures = () => editable() ? session.state.features : source[$('version').value];
const pointKind = kind => ['access', 'reference'].includes(kind);
const featureLayer = kind => kind === 'path' ? 'network' : pointKind(kind) ? 'position' : 'visual';
const toWorld = ([lon, lat]) => [(lon + 78.513) * 109_920, (-lat - 9.12) * 111_195];
const fromWorld = ([x, y]) => [Number((x / 109_920 - 78.513).toFixed(9)), Number((-y / 111_195 - 9.12).toFixed(9))];
const coordinates = source.current.filter(f => f.properties.kind === 'path').flatMap(vertices).map(toWorld);
const xs = coordinates.map(p => p[0]), ys = coordinates.map(p => p[1]);
const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
let view, selected, vertex, mode = 'select', draft = [], straightFrom, drag, gps, space = false, hovered, previewSnap;
const multiple = new Set();
let extension;
let wheel = 0, wheelPoint, wheelFrame;

function text(tag, value) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}
function svg(tag, data) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(data)) element.setAttribute(key, value);
  return element;
}
const message = value => { $('message').textContent = value; };
const makeId = kind => kind + ':borrador:' + crypto.randomUUID();
const target = () => readFeatures().find(item => item.id === selected) ??
  (editable() ? source.current.find(item => item.id === selected) : undefined);
const isExisting = () => editable() && session.state.features.some(item => item.id === selected);

function size() { return [Math.max(1, map.clientWidth), Math.max(1, map.clientHeight)]; }
function center() {
  const [w, h] = size(), [minX, minY, maxX, maxY] = bounds;
  const scale = Math.max((maxX - minX + 65) / w, (maxY - minY + 65) / h);
  view = { x: (minX + maxX - w * scale) / 2, y: (minY + maxY - h * scale) / 2, scale };
  renderMap();
}
function screen(event) {
  const rect = map.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}
function geographic([x, y]) { return fromWorld([view.x + x * view.scale, view.y + y * view.scale]); }
function zoom(scale, [x, y] = size().map(value => value / 2)) {
  const next = Math.max(0.006, Math.min(18, view.scale * scale));
  view = { x: view.x + x * (view.scale - next), y: view.y + y * (view.scale - next), scale: next };
  renderMap();
}

function palette(kind) {
  const dark = document.documentElement.dataset.theme === 'dark';
  const colors = dark ? {
    campus: '#2d3831', building: '#676054', street: '#5d646d', sport: '#446f65', garden: '#49684b',
    green: '#355247', square: '#776f56', courtyard: '#726a57', road_area: '#626c74', sidewalk: '#858475',
    surface: '#777263', tree: '#82a967', walk_surface: '#b0a68d',
  } : {
    campus: '#f4f0e3', building: '#cbb69a', street: '#bbb8ac', sport: '#a7cbbd', garden: '#b3cf92',
    green: '#c2d8aa', square: '#e4cc9f', courtyard: '#e0d0b2', road_area: '#c4c7c6', sidewalk: '#e1dac7',
    surface: '#d8c8a8', tree: '#729e54', walk_surface: '#d0b581',
  };
  return colors[kind] ?? 'var(--manual)';
}
const layerWeight = { campus: 0, street: 1, road_area: 2, sidewalk: 3, surface: 3, courtyard: 3,
  garden: 3, green: 3, square: 3, sport: 4, walk_surface: 5, tree_row: 5, building: 6, tree: 7 };

function renderFeature(feature, delta, overlay = false) {
  const { id, geometry, properties } = feature;
  const kind = properties.kind;
  const point = geometry.type === 'Point';
  const polygon = geometry.type === 'Polygon';
  const focused = !overlay && id === selected;
  const ink = focused ? 'var(--accent)' : delta === 'modified' ? 'var(--changed)' :
    delta === 'new' ? 'var(--new)' : delta === 'removed' ? 'var(--removed)' : kind === 'route' ? '#2375ca' : palette(kind);
  const attr = { class: 'feature', stroke: ink, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'stroke-width': focused || kind === 'route' ? 4 : kind === 'street' ? 3 : 1.6,
    fill: overlay || delta === 'removed' ? 'none' : point || polygon ? ink : 'none' };
  if (overlay || delta === 'removed') {
    attr['pointer-events'] = overlay ? 'none' : 'stroke';
    attr['stroke-dasharray'] = '5 4';
    attr['stroke-opacity'] = overlay ? 0.6 : 0.85;
  }
  if (!overlay && kind !== 'route') attr['data-id'] = id;
  if (multiple.has(id) && !focused) attr.class += ' multi';
  const points = list => list.map(p => toWorld(p).join(',')).join(' ');
  let shape;
  if (point) {
    const [cx, cy] = toWorld(geometry.coordinates);
    shape = svg('circle', { ...attr, cx, cy, r: (pointKind(kind) ? 5 : 3.6) * view.scale });
    if (pointKind(kind) && delta !== 'removed' && !overlay) {
      shape.setAttribute('stroke', 'var(--paper)');
      shape.setAttribute('stroke-width', focused ? 3 : 1.5);
    }
  } else if (polygon) {
    shape = svg('path', { ...attr, 'fill-rule': 'evenodd', 'fill-opacity': focused ? 0.65 : 0.85,
      d: geometry.coordinates.map(ring => 'M ' + points(ring) + ' Z').join(' ') });
  } else {
    shape = svg('polyline', { ...attr, points: points(geometry.coordinates) });
  }
  if (!overlay) {
    const label = svg('title', {});
    label.textContent = (properties.name ?? id) + (properties.source ? ' · ' + properties.source : '');
    shape.append(label);
  }
  map.append(shape);
  if (!overlay && !point && !polygon && kind !== 'route' && delta !== 'removed') {
    map.append(svg('polyline', { class: 'line-hit', 'data-id': id, points: points(geometry.coordinates), fill: 'none',
      stroke: 'transparent', 'stroke-width': 16, 'pointer-events': 'stroke', 'vector-effect': 'non-scaling-stroke' }));
  }
  const labelPoint = pointKind(kind) ? geometry.coordinates : properties.labelPosition;
  if (!overlay && delta !== 'removed' && labelPoint && properties.name && view.scale < (point ? 1.1 : 0.65)) {
    const [x, y] = toWorld(labelPoint);
    const label = svg('text', { 'pointer-events': 'none', x: x + 7 * view.scale, y: y - 5 * view.scale,
      'font-size': 11 * view.scale, fill: 'var(--ink)', stroke: 'var(--paper)', 'stroke-width': 2.5 * view.scale,
      'paint-order': 'stroke', 'font-weight': 600 });
    label.textContent = properties.name;
    map.append(label);
  }
}

function renderMap() {
  if (!view) return;
  const [w, h] = size();
  map.setAttribute('viewBox', [view.x, view.y, w * view.scale, h * view.scale].join(' '));
  map.replaceChildren();
  hovered = undefined;
  const approx = view.scale * 95;
  const power = 10 ** Math.floor(Math.log10(approx));
  const measure = ([5, 2, 1].find(n => n * power <= approx) ?? 1) * power;
  $('scale-label').textContent = Number(measure.toPrecision(2)).toLocaleString('es-PE') + ' m';
  $('scale-line').style.width = measure / view.scale + 'px';
  const features = readFeatures();
  const delta = editable() ? compare(source.current, features) : { changed: new Map(), removed: [] };
  for (const layer of ['visual', 'network']) {
    if (!enabled(layer)) continue;
    const list = features.filter(item => featureLayer(item.properties.kind) === layer);
    list.sort((a, b) => (layerWeight[a.properties.kind] ?? 8) - (layerWeight[b.properties.kind] ?? 8));
    for (const item of list) renderFeature(drag?.feature?.id === item.id ? drag.feature : item, delta.changed.get(item.id));
  }
  if ($('overlay').checked && $('version').value !== 'original') for (const item of source.original) {
    if (enabled(featureLayer(item.properties.kind)) && featureLayer(item.properties.kind) !== 'position')
      renderFeature(item, undefined, true);
  }
  if (enabled('nodes') && enabled('network')) {
    const drawn = new Set();
    for (const item of features.filter(f => f.properties.kind === 'path')) for (const p of vertices(item)) {
      if (drawn.has(p.join())) continue;
      drawn.add(p.join());
      const [cx, cy] = toWorld(p);
      map.append(svg('circle', { cx, cy, r: 1.8 * view.scale, fill: 'var(--manual)', 'pointer-events': 'none' }));
    }
  }
  const route = source.routes.find(item => item.id === $('example').value);
  if (enabled('route') && route) renderFeature(route);
  if (enabled('position')) {
    for (const item of features.filter(f => featureLayer(f.properties.kind) === 'position'))
      renderFeature(drag?.feature?.id === item.id ? drag.feature : item, delta.changed.get(item.id));
    if (enabled('route') && route) {
      for (const [index, point] of [route.geometry.coordinates[0], route.geometry.coordinates.at(-1)].entries()) {
        const [cx, cy] = toWorld(point);
        map.append(svg('circle', { cx, cy, r: 6 * view.scale, fill: index ? '#b3132b' : '#21856a',
          stroke: '#fff', 'stroke-width': 1.7 * view.scale, 'pointer-events': 'none' }));
      }
    }
    if (gps) {
      const [cx, cy] = toWorld(gps.point);
      map.append(svg('circle', { cx, cy, r: gps.accuracy, fill: '#1769d2', 'fill-opacity': 0.11, 'pointer-events': 'none' }));
      map.append(svg('circle', { cx, cy, r: 5 * view.scale, fill: '#1769d2', stroke: '#fff',
        'stroke-width': 2 * view.scale, 'pointer-events': 'none' }));
    }
  }
  for (const item of delta.removed) if (enabled(featureLayer(item.properties.kind))) renderFeature(item, 'removed');
  const current = drag?.feature ?? target();
  if (isExisting() && current && enabled(featureLayer(current.properties.kind))) {
    vertices(current).forEach((p, index) => {
      const [cx, cy] = toWorld(p);
      map.append(svg('circle', { class: 'handle', cx, cy, r: 8 * view.scale, 'data-vertex': index,
        fill: vertex === index || straightFrom === index ? 'var(--accent)' : 'var(--paper)',
        stroke: 'var(--accent)', 'stroke-width': 1.5 }));
    });
  }
  if (draft.length) {
    map.append(svg('polyline', { class: 'draft-line', fill: 'none', stroke: 'var(--new)', 'stroke-width': 3,
      'stroke-dasharray': '5 3', 'pointer-events': 'none', points: draft.map(p => toWorld(p).join(',')).join(' ') }));
    for (const point of draft) {
      const [cx, cy] = toWorld(point);
      map.append(svg('circle', { cx, cy, r: 4 * view.scale, fill: 'var(--new)', 'pointer-events': 'none' }));
    }
  }
  drawSnap();
}

function inspect() {
  const item = target();
  const box = $('inspect');
  box.replaceChildren();
  $('editing').hidden = !item || !editable();
  $('undo').disabled = !editable() || !session.canUndo;
  $('redo').disabled = !editable() || !session.canRedo;
  for (const id of ['draw', 'edit', 'connect', 'join-mode', 'split-mode']) $(id).disabled = !editable();
  if (!item) { box.append(text('p', 'Selecciona un elemento del mapa para ver su ficha.')); return; }
  const points = vertices(item);
  const line = item.geometry.type === 'LineString';
  const state = isExisting() ? compare(source.current, session.state.features).changed.get(item.id) : undefined;
  const details = text('dl', '');
  const pairs = [['ID', item.id], ['Nombre', item.properties.name || 'Sin nombre'],
    ['Fuente', item.properties.source || 'Sin fuente registrada'], ['Tipo', item.properties.pathType || item.properties.kind],
    ['Vértices', points.length]];
  if (line) pairs.push(['Longitud', lineLength(points).toLocaleString('es-PE', { maximumFractionDigits: 2 }) + ' m']);
  if (editable()) pairs.push(['Estado', !isExisting() ? 'Eliminado' : state === 'new' ? 'Nuevo' : state ? 'Modificado' : 'Actual']);
  for (const [key, value] of pairs) details.append(text('dt', key), text('dd', value));
  box.append(details);
  if (item.geometry.type !== 'Point' || isExisting()) {
    const list = text('ul', '');
    list.className = 'vertices';
    points.forEach((p, index) => {
      const li = text('li', '');
      const button = text('button', (index + 1) + ' · ' + p.map(n => n.toFixed(7)).join(', '));
      button.setAttribute('aria-pressed', String(vertex === index));
      button.addEventListener('click', () => pickVertex(index));
      li.append(button);
      list.append(li);
    });
    box.append(list);
  }
  $('add-vertex').disabled = !isExisting() || item.geometry.type === 'Point';
  $('delete-vertex').disabled = !isExisting() || vertex === undefined || points.length <= (line ? 2 : 3);
  $('split').disabled = !isExisting() || !line || vertex === undefined || vertex === 0 || vertex === points.length - 1;
  $('join').disabled = !isExisting() || !line;
  $('extend').disabled = !isExisting() || !line || item.properties.kind !== 'path';
  $('straighten').disabled = !isExisting() || !line;
  $('delete').disabled = !isExisting();
  $('restore').disabled = !editable() || !source.current.some(f => f.id === selected) || (isExisting() && !state);
}

function render() { renderMap(); inspect(); }
function setMode(value) {
  mode = value;
  map.dataset.mode = value;
  previewSnap = undefined;
  if (value !== 'draw' && value !== 'extend') draft = [];
  if (value !== 'extend') extension = undefined;
  for (const [id, key] of Object.entries({ select: 'select', pan: 'pan', edit: 'edit', draw: 'draw', connect: 'connect', 'join-mode': 'join', 'split-mode': 'split' }))
    $(id).setAttribute('aria-pressed', String(value === key));
  if (value !== 'straighten') straightFrom = undefined;
  $('drawing').hidden = value !== 'draw' && !(value === 'extend' && extension);
  for (const control of $('drawing').querySelectorAll('label,input,select')) control.hidden = value === 'extend';
}
function change(label, { replace = [], remove = [], add = [] }) {
  const updates = new Map(replace.map(item => [item.id, item]));
  session.apply(label, [...session.state.features.filter(item => !remove.includes(item.id))
    .map(item => updates.get(item.id) ?? item), ...add]);
  $('auditResults').replaceChildren();
  if (mode === 'edit') previewSnap = undefined;
  else setMode('select');
  message(label);
  render();
}
function guarded(action) {
  try { action(); } catch (error) { message(error.message); }
}
function pickVertex(index) {
  guarded(() => {
    if (mode === 'extend' && draft.length === 0) { beginExtension(index); return; }
    if (mode === 'straighten' && straightFrom !== undefined && straightFrom !== index) {
      const item = target();
      vertex = undefined;
      change('Tramo enderezado · ' + item.id, {
        replace: [straightenLine(item, Math.min(straightFrom, index), Math.max(straightFrom, index), session.state.features)],
      });
      return;
    }
    if (mode === 'connect' && index !== 0 && index !== vertices(target()).length - 1) throw new Error('Selecciona un extremo del camino.');
    vertex = index;
    if (mode === 'connect') message('Pulsa el tramo receptor cuando veas el indicador de ajuste.');
    if (mode === 'straighten') { straightFrom = index; message('Selecciona el vértice final del segmento que quieres enderezar.'); }
    render();
  });
}
function tolerance() {
  return Math.max(0.1, Math.min(15, Number($('tolerance').value) || 3));
}
function getSnap(point, item) {
  return $('snap').checked && enabled('network') ? pathSnap(point, session.state.features, tolerance(), item?.id) : undefined;
}
function drawSnap() {
  map.querySelector('[data-snap-preview]')?.remove();
  if (!previewSnap) return;
  const [cx, cy] = toWorld(previewSnap.point);
  const marker = svg('g', { 'data-snap-preview': previewSnap.kind, 'pointer-events': 'none' });
  marker.append(svg('circle', { cx, cy, r: 9 * view.scale, fill: 'var(--paper)', 'fill-opacity': 0.85,
    stroke: 'var(--new)', 'stroke-width': 2 * view.scale }));
  marker.append(svg('path', { d: `M${cx - 4 * view.scale} ${cy}h${8 * view.scale} M${cx} ${cy - 4 * view.scale}v${8 * view.scale}`,
    stroke: 'var(--new)', 'stroke-width': 2 * view.scale }));
  const label = svg('title', {});
  label.textContent = previewSnap.kind === 'segment' ? 'Ajuste a segmento' : previewSnap.kind === 'end' ? 'Ajuste a extremo' : 'Ajuste a vértice';
  marker.append(label);
  map.append(marker);
}
function beginExtension(index) {
  const item = target(), points = vertices(item);
  if (index !== 0 && index !== points.length - 1) throw new Error('Elige uno de los extremos del camino.');
  extension = { id: item.id, atStart: index === 0 };
  draft = [points[index]];
  $('drawing').hidden = false;
  $('finish').textContent = 'Terminar extensión';
  message('Pulsa para agregar puntos y termina la extensión.');
  render();
}
function connectAt(point, hit) {
  const sender = target();
  if (!sender || sender.properties.kind !== 'path' || vertex === undefined) throw new Error('Selecciona el extremo de salida.');
  const receiver = session.state.features.find(item => item.id === hit);
  const match = $('snap').checked ? getSnap(point, sender) :
    receiver?.properties.kind === 'path' && receiver.id !== sender.id
      ? pathSnap(point, [receiver], 10 * view.scale) : undefined;
  if (!match) throw new Error('No hay un camino receptor en el punto seleccionado. Comprueba la tolerancia y las capas.');
  const destination = session.state.features.find(item => item.id === match.id);
  if (!confirm('¿Confirmar la conexión a ' + destination.id + '? Verifica que el paso físico esté libre.')) return;
  change('Conexión de ' + sender.id + ' a ' + destination.id, connectPaths(sender, vertex, destination, match, makeId('path')));
  vertex = undefined;
  render();
}
map.addEventListener('wheel', event => {
  event.preventDefault();
  wheel += event.deltaY * (event.deltaMode === 1 ? 15 : event.deltaMode === 2 ? map.clientHeight : 1);
  wheelPoint = screen(event);
  if (wheelFrame !== undefined) return;
  wheelFrame = requestAnimationFrame(() => {
    zoom(Math.exp(Math.max(-0.65, Math.min(0.65, wheel * 0.0019))), wheelPoint);
    wheel = 0;
    wheelFrame = undefined;
  });
}, { passive: false });
map.addEventListener('pointerdown', event => {
  if (event.button !== 0 && event.button !== 1) return;
  map.focus({ preventScroll: true });
  const point = screen(event);
  const handle = event.target.closest('[data-vertex]');
  const hit = event.target.closest('[data-id]')?.dataset.id;
  drag = { start: point, view: { ...view }, hit, handle: handle ? Number(handle.dataset.vertex) : undefined,
    pan: mode === 'pan' || space || event.altKey || event.button === 1, multi: event.shiftKey };
  map.setPointerCapture(event.pointerId);
});
map.addEventListener('pointermove', event => {
  if (!drag) {
    const hit = event.target.closest('[data-id]')?.dataset.id;
    if (hit !== hovered) {
      map.querySelector('.hovered')?.classList.remove('hovered');
      const shape = hit && map.querySelector(`.feature[data-id="${CSS.escape(hit)}"]`);
      if (shape) shape.classList.add('hovered');
      hovered = hit;
    }
    if ((mode === 'connect' && vertex !== undefined) || mode === 'extend' || (mode === 'draw' && $('kind').value === 'path')) {
      previewSnap = getSnap(geographic(screen(event)), mode === 'draw' ? undefined : target());
      drawSnap();
    }
    return;
  }
  const [x, y] = screen(event);
  const dx = x - drag.start[0], dy = y - drag.start[1];
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  if (!drag.pan && mode === 'edit' && drag.handle !== undefined && isExisting()) {
    const item = target();
    const points = [...vertices(item)];
    const point = geographic([x, y]);
    previewSnap = item.properties.kind === 'path' ? getSnap(point, item) : undefined;
    points[drag.handle] = previewSnap?.point ?? point;
    drag.feature = withVertices(item, points);
  } else if (drag.pan) {
    view = { ...drag.view, x: drag.view.x - dx * view.scale, y: drag.view.y - dy * view.scale };
  }
  renderMap();
});
map.addEventListener('pointercancel', () => { drag = undefined; render(); });
map.addEventListener('pointerup', event => {
  const previous = drag;
  drag = undefined;
  if (!previous) return;
  guarded(() => {
    if (previous.feature) {
      const interior = previewSnap?.kind === 'segment';
      vertex = previous.handle;
      change('Vértice desplazado · ' + previous.feature.id, { replace: [previous.feature] });
      if (interior) message('Vértice desplazado. Usa Conectar para crear un nodo compartido en el tramo receptor.');
      return;
    }
    if (previous.moved || previous.pan) return;
    const point = geographic(screen(event));
    if (mode === 'extend' && extension && previous.handle === undefined) {
      draft = [...draft, getSnap(point, target())?.point ?? point];
    } else if (mode === 'connect' && vertex !== undefined && (previous.handle === undefined || previous.handle === vertex)) {
      connectAt(point, previous.hit);
    } else if (mode === 'draw') {
      if (pointKind($('kind').value)) draft = [point];
      else draft = [...draft, $('kind').value === 'path' ? getSnap(point)?.point ?? point : point];
    } else if (mode === 'split') {
      const item = session.state.features.find(feature => feature.id === previous.hit) ?? target();
      if (item?.properties.kind !== 'path') throw new Error('Pulsa en el interior de un tramo peatonal.');
      const match = previous.handle !== undefined ? { vertex: previous.handle } :
        pathSnap(point, [item], 10 * view.scale);
      if (!match) throw new Error('Pulsa en el interior de un tramo peatonal.');
      const [first, second] = splitAt(item, match, makeId('path'));
      selected = item.id; vertex = undefined;
      change('Tramo dividido · ' + item.id, { replace: [first], add: [second] });
    } else if ((mode === 'add' || mode === 'edit' && previous.hit === selected) && previous.handle === undefined) {
      const item = target();
      const points = [...vertices(item)];
      const closest = nearestSegment(point, points, item.geometry.type === 'Polygon');
      if (!closest || closest.distance > 18 * view.scale || closest.fraction < 0.001 || closest.fraction > 0.999)
        throw new Error('Pulsa cerca del interior de un segmento.');
      const snapped = item.properties.kind === 'path' ? getSnap(closest.point, item)?.point ?? closest.point : closest.point;
      if (points.some(p => same(p, snapped))) throw new Error('Ese punto ya existe en el elemento.');
      vertex = closest.index + 1;
      points.splice(vertex, 0, snapped);
      change('Vértice agregado · ' + item.id, { replace: [withVertices(item, points)] });
    } else if (mode === 'join') {
      if (!selected) { selected = previous.hit; render(); return; }
      const first = target(), second = session.state.features.find(item => item.id === previous.hit);
      if (!second) throw new Error('Selecciona en el mapa el segundo tramo.');
      change('Tramos unidos · ' + first.id + ' y ' + second.id, { replace: [joinLines(first, second)], remove: [second.id] });
    } else if (previous.handle !== undefined) pickVertex(previous.handle);
    else if (mode !== 'straighten' && mode !== 'extend') {
      if (previous.multi && previous.hit) {
        if (multiple.has(previous.hit)) multiple.delete(previous.hit); else multiple.add(previous.hit);
      } else {
        multiple.clear();
        if (previous.hit) multiple.add(previous.hit);
      }
      selected = previous.hit;
      vertex = undefined;
      if (previous.multi) message(multiple.size + ' elementos seleccionados.');
      else if (selected) message('Selecciona un vértice o utiliza las herramientas del elemento.');
    }
    render();
  });
  renderMap();
});

const bind = (id, action) => $(id).addEventListener('click', () => guarded(action));
bind('center', center);
for (const id of ['layers', 'details']) bind('toggle-' + id, () => {
  const collapsed = document.querySelector('main').classList.toggle(id + '-collapsed');
  $('toggle-' + id).setAttribute('aria-expanded', String(!collapsed));
  $(id).inert = collapsed;
});
bind('fullscreen', () => {
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
    .catch(() => message('El navegador bloqueó la pantalla completa.'));
});
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Salir de pantalla completa' : '⛶ Pantalla completa';
});
bind('zoom-in', () => zoom(0.75));
bind('zoom-out', () => zoom(1.33));
bind('gps', () => {
  if (gps) { gps = undefined; $('gps').textContent = 'Mostrar mi GPS'; renderMap(); return; }
  if (!navigator.geolocation) throw new Error('El navegador no permite consultar la ubicación en esta sesión.');
  $('gps').disabled = true;
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    $('gps').disabled = false;
    $('gps').textContent = 'Ocultar mi GPS';
    gps = { point: [coords.longitude, coords.latitude], accuracy: coords.accuracy };
    layerInputs.find(input => input.dataset.layer === 'position').checked = true;
    message('Ubicación del navegador · precisión estimada de ' + Math.round(coords.accuracy) + ' m.');
    renderMap();
  }, () => {
    $('gps').disabled = false;
    message('Ubicación del navegador no disponible. Comprueba el permiso y los servicios de ubicación.');
  }, { maximumAge: 0, timeout: 12_000 });
});
bind('theme', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('theme').textContent = dark ? 'Tema claro' : 'Tema oscuro';
  $('theme').setAttribute('aria-pressed', String(dark));
  renderMap();
});
bind('select', () => { setMode('select'); render(); });
bind('pan', () => { setMode('pan'); message('Arrastra para desplazar el mapa.'); render(); });
bind('edit', () => { if (!editable()) return; setMode('edit'); message('Arrastra un vertice o pulsa un segmento seleccionado para insertar.'); render(); });
bind('connect', () => { if (!editable()) return; setMode('connect'); vertex = undefined; message('Selecciona un camino y luego su vertice extremo.'); render(); });
bind('split-mode', () => { if (!editable()) return; setMode('split'); message('Pulsa un segmento o vertice interior para dividirlo.'); render(); });
bind('join-mode', () => {
  if (!editable()) return;
  if (multiple.size === 2) {
    const [first, second] = [...multiple].map(id => session.state.features.find(f => f.id === id));
    const joined = joinLines(first, second);
    selected = first.id; multiple.clear();
    change('Tramos unidos', { replace: [joined], remove: [second.id] });
    return;
  }
  setMode('join'); message('Selecciona dos tramos con un extremo compartido.'); render();
});
bind('draw', () => { selected = undefined; vertex = undefined; setMode('draw'); $('finish').textContent = 'Terminar'; message('Marca los puntos y pulsa Terminar.'); render(); });
bind('cancel', () => { setMode('select'); message('Dibujo cancelado.'); render(); });
$('kind').addEventListener('change', () => { draft = []; renderMap(); });
bind('finish', () => {
  if (mode === 'extend' && extension) {
    const item = target(), points = vertices(item);
    if (draft.length < 2) throw new Error('Agrega al menos un punto al extremo.');
    const appended = draft.slice(1);
    const next = extension.atStart ? [...appended.reverse(), ...points] : [...points, ...appended];
    change('Tramo extendido · ' + extension.id, { replace: [withVertices(item, next)] });
    return;
  }
  const kind = $('kind').value, label = $('name').value.trim(), provenance = $('source').value.trim();
  if (!provenance) throw new Error('Indica la fuente de la geometría antes de guardar el elemento.');
  const type = kind === 'path' ? 'LineString' : pointKind(kind) ? 'Point' : 'Polygon';
  if (draft.length < (type === 'Point' ? 1 : type === 'Polygon' ? 3 : 2)) throw new Error('Marca más puntos en el mapa.');
  const ring = same(draft[0], draft.at(-1)) ? draft : [...draft, draft[0]];
  const item = { type: 'Feature', id: makeId(kind),
    geometry: { type, coordinates: type === 'Point' ? draft[0] : type === 'Polygon' ? [ring] : draft },
    properties: { kind, ...(label && { name: label }), source: provenance } };
  change('Elemento dibujado · ' + item.id, { add: [item] });
  layerInputs.find(input => input.dataset.layer === featureLayer(kind)).checked = true;
  selected = item.id;
  vertex = undefined;
  render();
});
bind('extend', () => { setMode('extend'); vertex = undefined; message('Selecciona un extremo del tramo.'); render(); });
bind('add-vertex', () => { setMode('add'); message('Pulsa sobre el segmento donde quieres agregar un vértice.'); });
bind('delete-vertex', () => {
  const item = target();
  const points = vertices(item).filter((_, index) => index !== vertex);
  vertex = undefined;
  change('Vértice eliminado · ' + item.id, { replace: [withVertices(item, points)] });
});
bind('split', () => {
  const item = target();
  const [first, second] = splitLine(item, vertex, makeId(item.properties.kind));
  vertex = undefined;
  change('Tramo dividido · ' + item.id, { replace: [first], add: [second] });
});
bind('join', () => { setMode('join'); message('Selecciona el segundo tramo. Debe compartir un extremo con el primero.'); });
bind('straighten', () => { setMode('straighten'); straightFrom = vertex; message('Selecciona los dos vértices que delimitan el segmento.'); });
bind('delete', () => { if (confirm('¿Eliminar este elemento de la propuesta?')) change('Elemento eliminado · ' + selected, { remove: [selected] }); });
bind('restore', () => {
  const original = source.current.find(item => item.id === selected);
  change('Elemento restaurado · ' + selected, isExisting() ? { replace: [original] } : { add: [original] });
});
function revisit(method) {
  session[method]();
  vertex = undefined;
  setMode('select');
  $('auditResults').replaceChildren();
  render();
}
bind('undo', () => revisit('undo'));
bind('redo', () => revisit('redo'));
bind('reset', () => {
  if (!confirm('¿Restaurar toda la propuesta al candidato actual? Podrás deshacerlo.')) return;
  session.apply('Propuesta restaurada', source.current);
  selected = undefined;
  vertex = undefined;
  setMode('select');
  $('auditResults').replaceChildren();
  message('Propuesta restaurada.');
  render();
});
const draftFile = () => ({ version: source.version, coordinateSystem: 'EPSG:4326', ...session.state });
function download(name, data) {
  const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = href;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 3000);
}
function refreshDrafts() {
  const first = text('option', 'Elige un borrador');
  first.value = '';
  $('drafts').replaceChildren(first);
  const keys = Object.keys(localStorage).filter(key => key === storage || key.startsWith(copies)).sort().reverse();
  for (const key of keys) {
    const option = text('option', key === storage ? 'Borrador de la versión anterior' : key.slice(copies.length).split(' · ')[0]);
    option.value = key;
    $('drafts').append(option);
  }
}
function restoreDraft(value) {
  session.restore(value);
  $('version').value = 'proposed';
  selected = undefined; vertex = undefined; multiple.clear();
  setMode('select');
  $('auditResults').replaceChildren();
  render();
}
bind('save', () => {
  const name = prompt('Nombre de la nueva copia', 'Borrador ' + new Date().toLocaleString('es-PE'));
  if (!name?.trim()) return;
  const key = copies + name.trim().replaceAll(' · ', ' ') + ' · ' + crypto.randomUUID();
  localStorage.setItem(key, JSON.stringify(draftFile()));
  refreshDrafts();
  $('drafts').value = key;
  message('Copia guardada. Los borradores anteriores se conservan.');
});
bind('open-draft', () => {
  if (!$('drafts').value) throw new Error('Elige el borrador que quieres abrir.');
  restoreDraft(JSON.parse(localStorage.getItem($('drafts').value)));
  message('Borrador recuperado. Puedes deshacer la apertura.');
});
bind('export-session', () => download('campusia-sesion.json', draftFile()));
bind('export-geo', () => download('campusia-propuesta.geojson', { type: 'FeatureCollection', features: session.state.features }));
bind('export-log', () => {
  const delta = compare(source.current, session.state.features);
  download('campusia-registro.json', { coordinateSystem: 'EPSG:4326', operations: session.state.log,
    modifiedAndNew: [...delta.changed].map(([id, status]) => ({ id, status })), removed: delta.removed.map(item => item.id) });
});
bind('import', () => $('file').click());
$('file').addEventListener('change', async () => {
  const file = $('file').files[0];
  $('file').value = '';
  if (!file) return;
  if (file.size > 10_000_000) { message('La sesión supera 10 MB.'); return; }
  try {
    restoreDraft(JSON.parse(await file.text()));
    message('Sesión importada. Guarda si deseas conservarla en el navegador.');
    render();
  } catch (error) { message(error.message); }
});
bind('audit', () => {
  const issues = auditNetwork(readFeatures());
  const out = $('auditResults');
  const list = text('ul', '');
  list.className = 'issues';
  for (const item of issues.issues) {
    const li = text('li', '');
    const button = text('button', item.kind + ' · ' + item.ids.join(' / '));
    button.addEventListener('click', () => {
      selected = item.ids[0];
      vertex = undefined;
      const itemLayer = featureLayer(target()?.properties.kind);
      layerInputs.find(input => input.dataset.layer === itemLayer).checked = true;
      const [x, y] = toWorld(item.point), [w, h] = size();
      const scale = Math.min(view.scale, 0.5);
      view = { x: x - w * scale / 2, y: y - h * scale / 2, scale };
      render();
    });
    li.append(button);
    list.append(li);
  }
  out.replaceChildren(text('p', `${issues.paths} caminos · ${issues.components} componentes por vértices · ${issues.ends} extremos libres`),
    text('p', `${issues.issues.length} indicios para revisar`), list);
});
for (const item of source.routes) {
  const option = text('option', item.properties.name + ' · ' + item.properties.meters.toLocaleString('es-PE') + ' m');
  option.value = item.id;
  $('example').append(option);
}
function preset(key) {
  const visible = { normal: ['visual', 'position'], network: ['visual', 'network', 'nodes', 'position'],
    route: ['visual', 'route', 'position'] }[key];
  if (!visible) return;
  for (const input of layerInputs) input.checked = visible.includes(input.dataset.layer);
  renderMap();
}
$('preset').addEventListener('change', () => preset($('preset').value));
for (const input of layerInputs) input.addEventListener('change', () => { $('preset').value = 'custom'; renderMap(); });
for (const id of ['overlay', 'example']) $(id).addEventListener('change', renderMap);
$('version').addEventListener('change', () => {
  selected = undefined; vertex = undefined; setMode('select'); $('auditResults').replaceChildren(); render();
});
window.addEventListener('keydown', event => {
  if (event.target.matches('input,select,textarea')) return;
  if (event.code === 'Space' && !event.target.matches('button,a')) { event.preventDefault(); space = true; map.dataset.pan = 'true'; }
  if (event.key === 'Escape') { setMode('select'); render(); message('Herramienta cancelada.'); }
  if (editable() && (event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
    event.preventDefault(); revisit(event.shiftKey || event.key.toLowerCase() === 'y' ? 'redo' : 'undo');
  }
});
window.addEventListener('keyup', event => { if (event.code === 'Space') { space = false; map.dataset.pan = 'false'; } });
window.addEventListener('blur', () => { space = false; map.dataset.pan = 'false'; });
new ResizeObserver(() => renderMap()).observe(map);
guarded(() => {
  refreshDrafts();
  const stored = localStorage.getItem(storage);
  if (stored) { session.restore(JSON.parse(stored)); message('Borrador local recuperado.'); }
  else message('Arrastra el mapa para desplazarte y usa la rueda para acercarte.');
});
center();
inspect();
