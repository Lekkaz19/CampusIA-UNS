export const colors = { red:'#B3132B', darkRed:'#8A0F21', navy:'#183B63', green:'#21856A', background:'#F3F5F8', white:'#FFFFFF', text:'#1B2733', muted:'#596779', border:'#E0E5EC', elevated:'#EDF1F6', onAccent:'#FFFFFF' };

export const tones = {
  red: [colors.red, '#FBE9EC'],
  green: ['#176C55', '#E0F2EC'],
  navy: [colors.navy, '#E4ECF5'],
  blue: ['#19578B', '#E4ECF5'],
  amber: ['#9A5C0A', '#FCF0DC'],
} as const;
export type Tone = keyof typeof tones;

export const accents = {
  uns: ['Rojo UNS', '#B3132B', '#FFA8B6'],
  navy: ['Azul marino', '#183B63', '#A9D3FF'],
  forest: ['Verde bosque', '#22694E', '#99DFB5'],
  violet: ['Violeta', '#6848A5', '#D3BBFF'],
  teal: ['Turquesa', '#126C70', '#8CE1DD'],
  terracotta: ['Terracota', '#964717', '#FFC098'],
  pink: ['Rosa', '#913760', '#FFB2D4'],
  graphite: ['Grafito', '#454F5C', '#C9D2DF'],
} as const;
export type Accent = keyof typeof accents;
export type ThemeMode = 'system' | 'light' | 'dark';
export type AppearanceSettings = { mode: ThemeMode; accent: Accent };
export const defaultAppearance: AppearanceSettings = { mode: 'system', accent: 'uns' };

export function decodeAppearance(value: unknown): AppearanceSettings {
  if (!value || typeof value !== 'object') return defaultAppearance;
  const { mode, accent } = value as Partial<AppearanceSettings>;
  return {
    mode: mode === 'light' || mode === 'dark' ? mode : 'system',
    accent: accent && Object.hasOwn(accents, accent) ? accent : 'uns',
  };
}

export function makeAppearance(accent: Accent, dark: boolean) {
  const [, lightAccent, darkAccent] = accents[accent];
  const action = dark ? darkAccent : lightAccent;
  const themed = dark ? {
    ...colors, white: '#202833', background: '#131920', elevated: '#2C3643', text: '#F5F7FB',
    muted: '#BBC6D4', border: '#414D5C', red: '#FFA8B6', darkRed: '#FFA8B6', green: '#8ADDB3',
    navy: action, onAccent: '#141820',
  } : { ...colors, navy: action };
  return {
    dark, colors: { ...themed, accent: action },
    tones: dark ? { red: [themed.red, '#442831'], green: [themed.green, '#233B34'],
      navy: [action, '#2D3744'], blue: ['#A9D3FF', '#233648'], amber: ['#FFD398', '#43362A'] } as const : {
      ...tones, navy: [action, '#E9EDF3'] as const,
    },
  };
}

export type Appearance = ReturnType<typeof makeAppearance>;
