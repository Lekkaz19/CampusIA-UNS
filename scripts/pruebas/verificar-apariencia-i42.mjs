import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { accents, decodeAppearance, defaultAppearance, makeAppearance } from '../../src/shared/theme/palette.ts';

const brightness = hex => hex.slice(1).match(/../g).map(value => {
  const channel = Number.parseInt(value, 16) / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
const contrast = (foreground, background) => {
  const levels = [brightness(foreground), brightness(background)].sort((a, b) => b - a);
  return (levels[0] + 0.05) / (levels[1] + 0.05);
};
assert.deepEqual(defaultAppearance, { mode: 'system', accent: 'uns' });
assert.equal(makeAppearance('uns', false).colors.accent, '#B3132B');
assert.deepEqual(decodeAppearance({ mode: 'unknown', accent: 'constructor' }), defaultAppearance);
assert.deepEqual(decodeAppearance({ mode: 'dark', accent: 'teal' }), { mode: 'dark', accent: 'teal' });
assert.equal(Object.keys(accents).length, 8);
for (const accent of Object.keys(accents)) {
  for (const dark of [false, true]) {
    const { colors, tones } = makeAppearance(accent, dark);
    for (const background of [colors.white, colors.background, colors.elevated]) {
      for (const ink of [colors.text, colors.muted, colors.accent]) {
        assert.ok(contrast(ink, background) >= 4.5, [accent, dark, ink, background].join(' '));
      }
    }
    assert.ok(contrast(colors.onAccent, colors.accent) >= 4.5);
    for (const [ink, background] of Object.values(tones)) {
      assert.ok(contrast(ink, background) >= 4.5, [ink, background, contrast(ink, background)].join(' '));
    }
  }
}

const read = file => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
assert.ok(read('app/nearby.tsx').includes("initialMap={entrada === 'mapa'}"));
assert.ok(read('src/features/map/GeographicMap.tsx').includes('mapStyle={campusStyles[tone]}'));
assert.doesNotMatch(read('src/features/profile/ProfileScreen.tsx'), /alertSettings|useProximityPreferences/);
assert.ok(read('app/notification-settings.tsx').includes('useProximityPreferences()'));
console.log('Ocho acentos en dos temas, contraste mínimo, entrada de proximidad y preferencias verificadas.');
