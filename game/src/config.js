// Aurora Sheet — shared geometry and tuning for the whole game.
// The sheet is drawn from above, rotated so the delivery hack is on the
// left and the house is on the right: that fits a 16:9 window and keeps
// the full sheet, both teams' stones and the score in one view.

export const W = 1280;
export const H = 720;

// Sheet rectangle (the ice) in canvas pixels.
export const SHEET = { x: 64, y: 148, w: 1152, h: 452 };
export const CENTER_Y = SHEET.y + SHEET.h / 2; // 374
export const HACK = { x: 168, y: CENTER_Y }; // delivery point
export const HOUSE = { x: 1018, y: CENTER_Y }; // button (tee)
export const HOUSE_R = 148; // outer (12-foot) ring radius
export const RING_R = [148, 98, 52, 17]; // 12ft, 8ft, 4ft, button
export const STONE_R = 17;
export const HOG_X = 742; // far hog line: a stone must fully cross it
export const BACK_X = 1196; // back line behind the house
export const TEE_X = HOUSE.x;

// Physics tuning (pixels and seconds). A draw to the button needs
// sqrt(2 * FRICTION * 850) ≈ 306 px/s and takes about five and a half
// seconds to arrive — slow enough to sweep, fast enough to stay tense.
export const FRICTION = 55; // ice deceleration, px/s^2
export const SWEEP_FRICTION = 0.78; // sweeping multiplies friction by this
export const SWEEP_CURL = 0.5; // ... and curl by this (straighter line)
export const CURL = 26; // peak lateral curl acceleration, px/s^2
export const RESTITUTION = 0.93; // stone-on-stone bounciness
export const STOP_SPEED = 4; // below this a stone is at rest
export const MIN_POWER = 150; // softest delivery, px/s (a short guard)
export const MAX_POWER = 640; // hardest delivery, px/s (a firm takeout)

export const ENDS = 4;
export const STONES_PER_END = 6; // per team, alternating

export const TEAMS = {
  ruby: {
    id: 'ruby', name: 'Ruby', short: 'RUBY', human: true,
    main: '#e33b4e', dark: '#8f1626', light: '#ff8b98', jacket: '#c2273c',
  },
  sapphire: {
    id: 'sapphire', name: 'Sapphire', short: 'SAPPHIRE', human: false,
    main: '#2f7fe0', dark: '#154a8a', light: '#8fc4ff', jacket: '#1d5fb4',
  },
};
export const otherTeam = (id) => (id === 'ruby' ? 'sapphire' : 'ruby');

export const DIFFICULTIES = [
  { name: 'Rookie', angleErr: 0.011, powerErr: 0.055, sweep: 0.35 },
  { name: 'Club', angleErr: 0.006, powerErr: 0.032, sweep: 0.65 },
  { name: 'Champion', angleErr: 0.0028, powerErr: 0.017, sweep: 0.9 },
];

// Weight names shown on the power meter, by delivery speed.
export function weightName(speed) {
  if (speed < 235) return 'Guard weight';
  if (speed < 285) return 'Draw weight — short';
  if (speed < 330) return 'Draw weight — to the house';
  if (speed < 385) return 'Firm draw / raise';
  if (speed < 470) return 'Hit weight';
  if (speed < 560) return 'Takeout weight';
  return 'Peel weight — full blast';
}
