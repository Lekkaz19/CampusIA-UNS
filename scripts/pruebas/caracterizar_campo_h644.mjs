import assert from 'node:assert/strict';
import { advance, buildTrack, emptyProgress, pointAt } from '../../src/features/navigation/navigationModel.ts';

const track = buildTrack([[0, 0], [.00018, 0]]);
const end = pointAt(track, track.total);
const fix = (at, index) => ({ position: pointAt(track, at), timestamp: index * 3500, accuracy: 3, speed: 0 });

export function replay(atValues, initial = emptyProgress()) {
  return atValues.reduce((history, at, i) => {
    history.push(advance(track, history.at(-1)?.progress ?? initial, fix(at, i), end));
    return history;
  }, []);
}

if (process.argv.includes('--referencia')) {
  const drift = replay([0, 9, 0, 9, 0, 9]);
  assert.ok(drift.some(step => step.progress.travelled > 0), 'H.6.4.4: ruido contado como distancia');
  const stationary = replay([11, 11, 11, 11], { ...emptyProgress(), at: 7 });
  assert.equal(stationary.at(-1).status, 'arrived');
  assert.equal(stationary.at(-1).progress.travelled, 0);
  console.log('Referencia: el ruido incrementa el progreso y la cercanía inmóvil se convierte en llegada.');
}
