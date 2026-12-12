// The light of each mode: a base colour and two glows, sampled from Mode Zero's own photos.
// "zero" is the room with the lights off. Used by the layout (first paint) and the scroll script.

export type LightName = 'zero' | 'aw' | 'gold' | 'inv' | 'dou' | 'hal' | 'ball' | 'cafe' | 'xmas' | 'bday';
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
  // Afterworkz somewhere else, three nights (src/components/Vibe.astro), each sampled from its own photos.
  // Halloween: magenta #BE2496 and the yellow of the tape #E29612 over a dark plum
  hal: [[24, 9, 22], [190, 36, 150], [226, 150, 18]],
  // Under the mirror ball: violet #583CDC and pink #C81E96 over deep blue
  ball: [[12, 8, 30], [88, 60, 220], [200, 30, 150]],
  // The small room: red #E21C30 and the blue of the lamps #4828C8 over a dark red
  cafe: [[30, 5, 9], [226, 28, 48], [72, 40, 200]],
  // Two more for theme nights the crew add in the admin (/admin/photos/).
  // Christmas: red #C8202C and gold #D2A03C over a dark pine green
  xmas: [[8, 24, 17], [200, 32, 44], [210, 160, 60]],
  // Birthday: gold #F0AA28 and pink #E65090 over a dark aubergine
  bday: [[28, 12, 30], [240, 170, 40], [230, 80, 144]],
};

// The colour the Ø symbol takes in each light: the red of the original in the dark, the mode's own
// colour where there is one, and ink on the two light grounds.
export const SYMBOL: Record<LightName, number[]> = {
  zero: [253, 0, 0],
  aw: [242, 126, 20],
  gold: [26, 22, 18],
  inv: [224, 19, 40],
  dou: [26, 22, 18],
  hal: [236, 168, 24],
  ball: [226, 70, 190],
  cafe: [240, 40, 56],
  xmas: [226, 52, 48],
  bday: [240, 170, 40],
};

export const rgb = (c: number[]) => `rgb(${c.map((v) => Math.round(v)).join(' ')})`;

/** Whether text on this base colour should be dark. */
export const isLight = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 > 140;

export const lightStyle = (name: LightName) => {
  const [base, g1, g2] = LIGHTS[name];
  return `--base:${rgb(base)};--g1:${rgb(g1)};--g2:${rgb(g2)};--symbol:${rgb(SYMBOL[name])}`;
};
