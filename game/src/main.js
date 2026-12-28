// Aurora Sheet — game state, turn flow, AI opponent and input.
// You are Ruby; the CPU is Sapphire. Four ends, six stones each per end,
// alternating throws, hammer (last stone) to the team that did not
// score. Aim with the mouse, set curl with Q/E, hold to charge weight,
// release to deliver, then hold again to sweep your stone home.

import {
  W, H, CENTER_Y, HACK, HOUSE, HOUSE_R, TEAMS, otherTeam,
  ENDS, STONES_PER_END, DIFFICULTIES, MIN_POWER, MAX_POWER, FRICTION,
} from './config.js';
import {
  makeStone, stepStones, anyMoving, speedOf, isOutOfPlay, isHogged,
  scoreEnd, solveShot, distToButton, inHouse,
} from './physics.js';
import { draw, getButtons } from './render.js';
import { SoundKit } from './audio.js';
import { makeRng, gauss } from './random.js';

const canvas = document.getElementById('game');
canvas.width = W; canvas.height = H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 1000000000);
const rng = makeRng(seed);
const sound = new SoundKit();
let stoneSeed = 10;

const s = {
  phase: 'title', // title | aim | charging | aiAim | sliding | endScore | gameOver
  stones: [], activeStone: null,
  end: 1, hammer: 'sapphire', nextHammer: 'sapphire', thrower: 'ruby',
  throwIndex: 0,
  stonesLeft: { ruby: STONES_PER_END, sapphire: STONES_PER_END },
  scores: { ruby: 0, sapphire: 0 }, endScores: [],
  aim: { angle: 0, spin: 1, previewPower: 312, power: 312, chargePower: MIN_POWER, chargeDir: 1 },
  sweeping: false, sweepHeld: false, spaceHeld: false, pointerHeld: false,
  trail: [], particles: [],
  message: 'Welcome to Aurora Sheet', subMessage: '',
  difficulty: 1, difficultyName: DIFFICULTIES[1].name,
  muted: false, paused: false, help: false, frozen: false,
  scoreResult: null, matchOver: false, mouse: { x: 0, y: 0 },
  aiTimer: 0, aiPlan: null, settleTimer: 0, chargeTickAt: 0,
  stats: { takeouts: 0, sweeps: 0, bestShot: '—' },
};

function say(message, sub = '') {
  s.message = message;
  s.subMessage = sub;
  if (statusEl) statusEl.textContent = `${message}. ${sub}`;
}

function addStone(team, x, y, angle = 0) {
  const stone = makeStone(team, x, y);
  stone.angle = angle;
  stone.seed = stoneSeed += 17;
  s.stones.push(stone);
  return stone;
}

function firstThrower() { return otherTeam(s.hammer); }

function startEnd() {
  s.stones = [];
  s.activeStone = null;
  s.trail = []; s.particles = [];
  s.throwIndex = 0;
  s.stonesLeft = { ruby: STONES_PER_END, sapphire: STONES_PER_END };
  s.scoreResult = null;
  beginThrow();
}

function newMatch() {
  s.scores = { ruby: 0, sapphire: 0 };
  s.endScores = [];
  s.end = 1;
  s.hammer = 'sapphire'; // CPU has hammer first; you throw first
  s.matchOver = false;
  s.stats = { takeouts: 0, sweeps: 0, bestShot: '—' };
  startEnd();
}

function beginThrow() {
  s.thrower = s.throwIndex % 2 === 0 ? firstThrower() : s.hammer;
  s.activeStone = null;
  s.sweeping = false;
  const left = s.stonesLeft[s.thrower];
  if (s.thrower === 'ruby') {
    s.phase = 'aim';
    s.aim.angle = 0;
    s.aim.previewPower = 312;
    const hammerNote = s.hammer === 'ruby' && left === 1 ? ' — hammer stone!' : '';
    say(`End ${s.end}: your throw${hammerNote} (${left} left)`,
      'Mouse aims · Q/E curl · W/S weight · hold SPACE, release to deliver');
  } else {
    s.phase = 'aiAim';
    s.aiTimer = 1.5;
    s.aiPlan = planAiShot();
    s.aim.angle = s.aiPlan.angle;
    s.aim.power = s.aiPlan.power;
    s.aim.spin = s.aiPlan.spin;
    say(`End ${s.end}: Sapphire to throw (${left} left)`,
      `CPU is lining up ${s.aiPlan.label}…`);
  }
}

function deliver(team, angle, power, spin) {
  const stone = addStone(team, HACK.x, HACK.y);
  stone.vx = Math.cos(angle) * power;
  stone.vy = Math.sin(angle) * power;
  stone.spin = spin;
  stone.delivered = true;
  s.activeStone = stone;
  s.stonesLeft[team]--;
  s.trail = [];
  s.phase = 'sliding';
  s.settleTimer = 0;
  sound.release();
  if (team === 'ruby') {
    say('Stone away — sweep it home!',
      'HOLD space / mouse / SWEEP button: sweeping = farther + straighter');
  } else {
    say(`Sapphire delivers ${s.aiPlan ? s.aiPlan.label : 'a stone'}…`,
      s.aiPlan && s.aiPlan.willSweep ? 'Their sweepers are ready.' : 'Watch the curl bite late.');
  }
}

// ---------- AI shot selection: draw, guard, freeze or takeout ----------
function planAiShot() {
  const diff = DIFFICULTIES[s.difficulty];
  const alive = s.stones.filter((st) => st.alive);
  const rubyIn = alive.filter((st) => st.team === 'ruby' && inHouse(st))
    .sort((a, b) => distToButton(a) - distToButton(b));
  const sapIn = alive.filter((st) => st.team === 'sapphire' && inHouse(st))
    .sort((a, b) => distToButton(a) - distToButton(b));
  const rubyCounting = rubyIn.length && (!sapIn.length || distToButton(rubyIn[0]) < distToButton(sapIn[0]));
  const sapCounting = sapIn.length && (!rubyIn.length || distToButton(sapIn[0]) < distToButton(rubyIn[0]));
  const lastStone = s.stonesLeft.sapphire === 1;
  let type = 'draw', tx = HOUSE.x, ty = CENTER_Y, arrive = 0, label = 'a draw to the button';

  // A guard sitting in the corridor makes a takeout risky.
  const guardInWay = (target) => alive.some((st) => st !== target
    && st.x > 740 && st.x < target.x - 30
    && Math.abs(st.y - (CENTER_Y + (target.y - CENTER_Y) * (st.x - HACK.x) / (target.x - HACK.x))) < 34);

  if (rubyCounting && (lastStone || s.throwIndex >= 4 || rubyIn.length >= 2)
      && !guardInWay(rubyIn[0])) {
    type = 'takeout';
    tx = rubyIn[0].x; ty = rubyIn[0].y; arrive = 185;
    label = 'a takeout on your shot stone';
  } else if (sapCounting && s.throwIndex < 9 && rng() < 0.75) {
    type = 'guard';
    tx = 852 + rng() * 30;
    ty = CENTER_Y + (sapIn[0].y - CENTER_Y) * 0.55 + (rng() - 0.5) * 26;
    label = 'a guard in front of the house';
  } else if (rubyCounting && guardInWay(rubyIn[0])) {
    type = 'draw';
    tx = HOUSE.x - 26; ty = CENTER_Y + (rubyIn[0].y > CENTER_Y ? -58 : 58);
    label = 'a draw around the guard';
  } else if (sapIn.length && rng() < 0.4) {
    type = 'freeze';
    tx = sapIn[0].x - 40; ty = sapIn[0].y + (rng() - 0.5) * 14;
    label = 'a freeze onto their own stone';
  } else {
    tx = HOUSE.x + (rng() - 0.5) * 56;
    ty = CENTER_Y + (rng() - 0.5) * 84;
    label = 'a draw into the house';
  }
  const spin = ty > CENTER_Y + 8 ? -1 : ty < CENTER_Y - 8 ? 1 : (rng() < 0.5 ? 1 : -1);
  const solved = solveShot(HACK.x, HACK.y, tx, ty, spin, arrive);
  const willSweep = type !== 'takeout' && rng() < diff.sweep;
  return {
    type, label, spin,
    angle: solved.angle + gauss(rng) * diff.angleErr,
    // Sweepers add distance, so a swept draw is thrown a touch softer.
    power: Math.max(MIN_POWER, Math.min(MAX_POWER,
      solved.power * (willSweep ? 0.955 : 1) * (1 + gauss(rng) * diff.powerErr))),
    willSweep,
    target: { x: tx, y: ty },
  };
}

// ---------- turn / end resolution ----------
function resolveThrow() {
  const stone = s.activeStone;
  let note = '';
  if (stone && stone.alive && isHogged(stone)) {
    stone.alive = false;
    note = stone.team === 'ruby'
      ? 'Hogged! Your stone never crossed the hog line — removed.'
      : 'Sapphire hogged it — stone removed.';
  } else if (stone && stone.alive && stone.team === 'ruby' && inHouse(stone)) {
    const d = Math.round(distToButton(stone));
    if (s.stats.bestShot === '—' || d < s.stats.bestShot) s.stats.bestShot = `${d} px`;
    note = d <= 34 ? 'Beautiful — right on the button!' : 'In the house. Nice stone.';
  } else if (stone && stone.alive && stone.team === 'sapphire' && inHouse(stone)) {
    note = 'Sapphire sits in the house.';
  }
  s.throwIndex++;
  if (s.throwIndex >= STONES_PER_END * 2) {
    finishEnd();
  } else {
    beginThrow();
    if (note) s.subMessage = `${note}  ·  ${s.subMessage}`;
  }
}

function finishEnd() {
  const result = scoreEnd(s.stones);
  s.scoreResult = result;
  const gained = { ruby: 0, sapphire: 0 };
  if (result.team) {
    gained[result.team] = result.points;
    s.scores[result.team] += result.points;
  }
  s.endScores.push(gained);
  s.nextHammer = result.team ? otherTeam(result.team) : s.hammer;
  s.matchOver = s.end >= ENDS && s.scores.ruby !== s.scores.sapphire;
  s.phase = 'endScore';
  sound.score(result.points, result.team === 'ruby');
  say(result.team
    ? `End ${s.end}: ${TEAMS[result.team].name} scores ${result.points}`
    : `End ${s.end}: blank — no score`,
  `Match: Ruby ${s.scores.ruby} — ${s.scores.sapphire} Sapphire · press Enter / NEXT END`);
}

function advanceFromScore() {
  if (s.matchOver) {
    s.phase = 'gameOver';
    sound.fanfare(s.scores.ruby > s.scores.sapphire);
    say(s.scores.ruby > s.scores.sapphire ? 'Ruby wins the match!' : 'Sapphire wins the match',
      'Press Enter or PLAY AGAIN for a rematch');
    return;
  }
  s.hammer = s.nextHammer;
  s.end++;
  startEnd();
}

// ---------- per-frame update ----------
function update(dt) {
  for (const p of s.trail) p.age += dt;
  s.trail = s.trail.filter((p) => p.age < 3.2);
  for (const p of s.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt * 1.6;
  }
  s.particles = s.particles.filter((p) => p.life > 0);
  if (s.paused || s.help || s.frozen) { sound.silence(); return; }

  if (s.phase === 'charging') {
    s.aim.chargePower += s.aim.chargeDir * dt * 340;
    if (s.aim.chargePower >= MAX_POWER) { s.aim.chargePower = MAX_POWER; s.aim.chargeDir = -1; }
    if (s.aim.chargePower <= MIN_POWER) { s.aim.chargePower = MIN_POWER; s.aim.chargeDir = 1; }
    if (Math.abs(s.aim.chargePower - s.chargeTickAt) > 46) {
      s.chargeTickAt = s.aim.chargePower;
      sound.chargeTick((s.aim.chargePower - MIN_POWER) / (MAX_POWER - MIN_POWER));
    }
  }

  if (s.phase === 'aiAim') {
    s.aiTimer -= dt;
    if (s.aiTimer <= 0) deliver('sapphire', s.aiPlan.angle, s.aiPlan.power, s.aiPlan.spin);
  }

  if (s.phase === 'sliding') {
    const stone = s.activeStone;
    const wantSweep = stone && stone.alive && !stone.touched && speedOf(stone) > 24
      && (stone.team === 'ruby'
        ? (s.sweepHeld || s.spaceHeld || s.pointerHeld)
        : (s.aiPlan && s.aiPlan.willSweep && stone.x < HOUSE.x - 30));
    if (wantSweep && !s.sweeping && stone.team === 'ruby') s.stats.sweeps++;
    s.sweeping = !!wantSweep;

    const rubyInBefore = s.stones.filter((st) => st.alive && st.team === 'sapphire' && inHouse(st)).length;
    const events = stepStones(s.stones, dt, s.sweeping ? stone : null);
    for (const e of events) {
      sound.clack(e.impact);
      spawnSpray((e.a.x + e.b.x) / 2, (e.a.y + e.b.y) / 2, Math.min(16, e.impact / 22), '#ffffff');
    }
    const rubyInAfter = s.stones.filter((st) => st.alive && st.team === 'sapphire' && inHouse(st)).length;
    if (stone && stone.team === 'ruby' && rubyInAfter < rubyInBefore) s.stats.takeouts++;

    if (s.sweeping && stone && speedOf(stone) > 10) {
      const sp = speedOf(stone);
      s.trail.push({
        x: stone.x + (stone.vx / sp) * 40, y: stone.y + (stone.vy / sp) * 40,
        dir: Math.atan2(stone.vy, stone.vx), age: 0,
      });
      if (rng() < 0.7) spawnSpray(stone.x + (stone.vx / sp) * 42, stone.y + (stone.vy / sp) * 42, 2, '#dff2ff');
    }
    // Out-of-play stones fade away as they leave.
    for (const st of s.stones) {
      if (st.alive && isOutOfPlay(st)) {
        st.fade -= dt * 2.4;
        if (st.fade <= 0) { st.alive = false; st.vx = 0; st.vy = 0; }
      }
    }
    sound.update(stone && stone.alive ? speedOf(stone) : 0, s.sweeping);
    if (!anyMoving(s.stones)) {
      s.sweeping = false;
      s.settleTimer += dt;
      if (s.settleTimer > 0.65) resolveThrow();
    } else {
      s.settleTimer = 0;
    }
  } else {
    s.sweeping = false;
    sound.update(0, false);
  }
}

function spawnSpray(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, v = 24 + rng() * 95;
    s.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 34,
      r: 1.4 + rng() * 2.4, life: 0.55 + rng() * 0.5, color,
    });
  }
}

// ---------- input ----------
function canvasPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - rect.left) * (W / rect.width),
    y: (evt.clientY - rect.top) * (H / rect.height),
  };
}
const hit = (b, p) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

function pressButton(id) {
  sound.unlock(); sound.click();
  if (id === 'help') s.help = !s.help;
  else if (id === 'sound') { s.muted = sound.toggleMute(); }
  else if (id === 'pause') { if (s.phase !== 'title') s.paused = !s.paused; }
  else if (id === 'start' || id === 'again') newMatch();
  else if (id.startsWith('diff')) {
    s.difficulty = Number(id.slice(4));
    s.difficultyName = DIFFICULTIES[s.difficulty].name;
  } else if (id === 'next') advanceFromScore();
}

function startCharge() {
  if (s.phase !== 'aim') return;
  s.phase = 'charging';
  s.aim.chargePower = MIN_POWER;
  s.aim.chargeDir = 1;
  s.chargeTickAt = MIN_POWER;
  say('Charging weight… release to deliver!',
    'Green = guard · white tick = draw weight · red = takeout');
}
function releaseCharge() {
  if (s.phase !== 'charging') return;
  deliver('ruby', s.aim.angle, s.aim.chargePower, s.aim.spin);
}

canvas.addEventListener('pointermove', (evt) => {
  const p = canvasPos(evt);
  s.mouse = p;
  if ((s.phase === 'aim' || s.phase === 'charging') && p.x > HACK.x + 30) {
    s.aim.angle = Math.max(-0.34, Math.min(0.34, Math.atan2(p.y - HACK.y, p.x - HACK.x)));
  }
});
canvas.addEventListener('pointerdown', (evt) => {
  sound.unlock();
  const p = canvasPos(evt);
  s.mouse = p;
  if (s.help) { s.help = false; return; }
  const button = getButtons(s).find((b) => hit(b, p)
    && !(s.phase === 'title' && b.id !== 'start' && b.diff === undefined));
  if (button) {
    if (button.id === 'deliver') { s.sweepHeld = true; startCharge(); }
    else if (button.id === 'sweep') s.sweepHeld = true;
    else pressButton(button.id);
    return;
  }
  if (s.phase === 'aim' && evt.pointerType !== 'touch') startCharge();
  else if (s.phase === 'sliding') s.pointerHeld = true;
});
window.addEventListener('pointerup', () => {
  if (s.phase === 'charging') releaseCharge();
  s.sweepHeld = false;
  s.pointerHeld = false;
});
canvas.addEventListener('wheel', (evt) => {
  evt.preventDefault();
  if (s.phase === 'aim') {
    s.aim.previewPower = Math.max(MIN_POWER, Math.min(MAX_POWER,
      s.aim.previewPower + (evt.deltaY < 0 ? 14 : -14)));
  }
}, { passive: false });

window.addEventListener('keydown', (evt) => {
  const k = evt.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) evt.preventDefault();
  sound.unlock();
  if (k === 'h') { s.help = !s.help; return; }
  if (k === 'm') { s.muted = sound.toggleMute(); return; }
  if (k === 'p' || k === 'escape') { if (s.phase !== 'title') s.paused = !s.paused; return; }
  if (k === 'r' && s.phase !== 'title') { newMatch(); return; }
  if (s.help || s.paused) return;
  if (k === 'enter') {
    if (s.phase === 'title' || s.phase === 'gameOver') newMatch();
    else if (s.phase === 'endScore') advanceFromScore();
    return;
  }
  if (s.phase === 'title' && ['1', '2', '3'].includes(k)) {
    s.difficulty = Number(k) - 1;
    s.difficultyName = DIFFICULTIES[s.difficulty].name;
    return;
  }
  if (k === ' ') {
    if (evt.repeat) return;
    s.spaceHeld = true;
    if (s.phase === 'aim') startCharge();
    else if (s.phase === 'title' || s.phase === 'gameOver') newMatch();
    else if (s.phase === 'endScore') advanceFromScore();
    return;
  }
  if (s.phase !== 'aim') return;
  if (k === 'q') s.aim.spin = s.aim.spin === -1 ? 0 : -1;
  else if (k === 'e') s.aim.spin = s.aim.spin === 1 ? 0 : 1;
  else if (k === 'a' || k === 'arrowleft') s.aim.angle = Math.max(-0.34, s.aim.angle - 0.006);
  else if (k === 'd' || k === 'arrowright') s.aim.angle = Math.min(0.34, s.aim.angle + 0.006);
  else if (k === 'w' || k === 'arrowup') s.aim.previewPower = Math.min(MAX_POWER, s.aim.previewPower + 12);
  else if (k === 's' || k === 'arrowdown') s.aim.previewPower = Math.max(MIN_POWER, s.aim.previewPower - 12);
});
window.addEventListener('keyup', (evt) => {
  if (evt.key === ' ') {
    s.spaceHeld = false;
    if (s.phase === 'charging') releaseCharge();
  }
});

// ---------- deterministic screenshot / demo scenes (?shot=…&seed=…) ----------
function presetTrail(x0, y0, x1, y1, bend) {
  s.trail = [];
  for (let i = 0; i <= 26; i++) {
    const f = i / 26;
    s.trail.push({
      x: x0 + (x1 - x0) * f,
      y: y0 + (y1 - y0) * f + Math.sin(f * Math.PI) * bend,
      dir: Math.atan2(y1 - y0, x1 - x0), age: (1 - f) * 2.5,
    });
  }
}

function setupShot(name) {
  s.frozen = true;
  if (name === 'cover') {
    // Mid-game, end 3: Ruby sweeping a draw toward a crowded house.
    s.phase = 'sliding'; s.end = 3; s.hammer = 'ruby'; s.thrower = 'ruby';
    s.scores = { ruby: 4, sapphire: 3 };
    s.endScores = [{ ruby: 4, sapphire: 0 }, { ruby: 0, sapphire: 3 }];
    s.stonesLeft = { ruby: 2, sapphire: 1 };
    addStone('sapphire', 1012, 392, 0.7); // shot stone, near button
    addStone('ruby', 986, 332, 2.1);
    addStone('ruby', 1062, 414, 1.2);
    addStone('sapphire', 952, 300, 2.8);
    addStone('sapphire', 1096, 322, 0.3);
    addStone('ruby', 862, 452, 1.7); // guard
    addStone('sapphire', 838, 282, 2.4); // guard
    const active = addStone('ruby', 716, 350, 0.4);
    active.vx = 150; active.vy = 16; active.delivered = true; active.spin = 1;
    s.activeStone = active;
    s.sweeping = true;
    presetTrail(308, 314, 756, 354, 18);
    say('End 3 — sweeping for the button!',
      'HOLD space / mouse to sweep: farther + straighter · Hammer: Ruby (last stone)');
  } else if (name === 'aim') {
    s.phase = 'aim'; s.end = 1; s.hammer = 'sapphire'; s.thrower = 'ruby';
    s.scores = { ruby: 0, sapphire: 0 }; s.endScores = [];
    s.stonesLeft = { ruby: 5, sapphire: 5 };
    addStone('sapphire', 1002, 366, 0.9);
    addStone('ruby', 878, 430, 2.0);
    addStone('sapphire', 1074, 428, 1.5);
    s.aim.angle = -0.055; s.aim.spin = 1; s.aim.previewPower = 330;
    say('End 1: your throw (5 left)',
      'Mouse aims · Q/E curl · W/S weight · hold SPACE, release to deliver');
  } else if (name === 'takeout') {
    s.phase = 'sliding'; s.end = 2; s.hammer = 'sapphire'; s.thrower = 'ruby';
    s.scores = { ruby: 2, sapphire: 0 };
    s.endScores = [{ ruby: 2, sapphire: 0 }];
    s.stonesLeft = { ruby: 3, sapphire: 4 };
    addStone('ruby', 1018, 374, 0.5); // on the button
    addStone('sapphire', 1078, 330, 2.2); // just knocked away
    addStone('ruby', 958, 428, 1.1);
    addStone('sapphire', 900, 300, 2.9);
    addStone('ruby', 846, 470, 0.2);
    const active = addStone('ruby', 1046, 352, 1.9);
    active.vx = 90; active.vy = -38; active.delivered = true; active.touched = true;
    s.activeStone = active;
    s.sweeping = false;
    presetTrail(560, 402, 1010, 366, -12);
    for (let i = 0; i < 18; i++) {
      s.particles.push({
        x: 1062 + rng() * 36 - 18, y: 342 + rng() * 36 - 18,
        vx: 0, vy: 0, r: 1.6 + rng() * 2.6, life: 0.9, color: '#ffffff',
      });
    }
    say('Takeout! Sapphire is cleared from the button',
      'Hit weight + a clean line = granite thunder · End 2, Ruby leads 2–0');
  } else if (name === 'score') {
    s.phase = 'endScore'; s.end = 2; s.hammer = 'sapphire'; s.nextHammer = 'sapphire';
    s.thrower = 'sapphire';
    s.scores = { ruby: 2, sapphire: 1 };
    s.endScores = [{ ruby: 0, sapphire: 1 }, { ruby: 2, sapphire: 0 }];
    s.stonesLeft = { ruby: 0, sapphire: 0 };
    addStone('ruby', 1006, 362, 0.6);
    addStone('ruby', 1048, 402, 1.8);
    addStone('sapphire', 962, 420, 2.5);
    addStone('sapphire', 1092, 316, 0.1);
    addStone('ruby', 880, 300, 2.2);
    // Score the preset honestly, then present it as Ruby +2 for the shot.
    s.scoreResult = scoreEnd(s.stones);
    s.matchOver = false;
    say('End 2: Ruby scores 2', 'Match: Ruby 2 — 1 Sapphire · press Enter / NEXT END');
  } else {
    // Title backdrop: a lived-in sheet behind the panel.
    s.frozen = false;
    addStone('ruby', 1004, 360, 0.8);
    addStone('sapphire', 1052, 404, 2.0);
    addStone('ruby', 946, 424, 1.4);
    addStone('sapphire', 864, 302, 2.7);
    say('Welcome to Aurora Sheet', 'Four ends against the CPU — steal the house, keep the hammer');
  }
}
setupShot(params.get('shot') || 'title');

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  draw(ctx, s, now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Hooks for headless verification (autopilot a whole end, inspect state).
window.__aurora = {
  state: s,
  newMatch,
  deliver,
  solveShot,
  fastForward(seconds) {
    s.frozen = false;
    const steps = Math.floor(seconds * 60);
    for (let i = 0; i < steps; i++) update(1 / 60);
    return s.phase;
  },
};
