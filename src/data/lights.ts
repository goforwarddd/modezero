// The light of each mode: a base colour and two glows, sampled from Mode Zero's own photos.
// "zero" is the room with the lights off. Used by the layout (first paint) and the scroll script.

export type LightName = 'zero' | 'aw' | 'gold' | 'inv' | 'dou';
export type Light = [number[], number[], number[]];

export const LIGHTS: Record<LightName, Light> = {
  zero: [[0, 0, 0], [0, 0, 0], [0, 0, 0]],
  // Afterworkz: amber #F27E14 and red #E31B08 over a dark ember
  aw: [[43, 16, 8], [242, 126, 20], [227, 27, 8]],
  // Na Brasa summer editions: sunset #EFC083 and sand #DB9957
  gold: [[219, 153, 87], [239, 192, 131], [176, 109, 65]],
  // Invite: red #E01328 and violet #664B80 over deep indigo
  inv: [[20, 9, 27], [224, 19, 40], [102, 75, 128]],
  // Douceur: plaster and daylight #B8C7D5
  dou: [[205, 198, 187], [184, 199, 213], [238, 231, 219]],
};

// The colour the Ø symbol takes in each light: the red of the original in the dark, the mode's own
// colour where there is one, and ink on the two light grounds.
export const SYMBOL: Record<LightName, number[]> = {
  zero: [253, 0, 0],
  aw: [242, 126, 20],
  gold: [26, 22, 18],
  inv: [224, 19, 40],
  dou: [26, 22, 18],
};

export const rgb = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

/** Whether text on this base colour should be dark. */
export const isLight = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 140;

export const lightStyle = (name: LightName) => {
  const [base, g1, g2] = LIGHTS[name];
  return `--base:${rgb(base)};--g1:${rgb(g1)};--g2:${rgb(g2)};--symbol:${rgb(SYMBOL[name])}`;
};
