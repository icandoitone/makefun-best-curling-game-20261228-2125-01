// Rendering: the whole arena is drawn live on one 1280x720 canvas —
// aurora over a night arena, a pebbled ice sheet seen from above with
// the house on the right, shaded granite stones, sweepers with a glossy
// brush trail, and a polished scoreboard HUD. No images, no fonts, no
// network: gradients, arcs and seeded speckles only.

import {
  W, H, SHEET, CENTER_Y, HACK, HOUSE, HOUSE_R, RING_R, STONE_R,
  HOG_X, BACK_X, TEAMS, ENDS, STONES_PER_END, weightName,
} from './config.js';
import { simulateShot, distToButton } from './physics.js';
import { makeRng } from './random.js';

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const pebbleRng = makeRng(20261228);
const PEBBLE = Array.from({ length: 1100 }, () => ({
  x: SHEET.x + pebbleRng() * SHEET.w,
  y: SHEET.y + pebbleRng() * SHEET.h,
  r: 0.7 + pebbleRng() * 1.7,
  a: 0.05 + pebbleRng() * 0.13,
}));
const crowdRng = makeRng(777);
const CROWD = Array.from({ length: 420 }, () => ({
  x: crowdRng() * W,
  row: Math.floor(crowdRng() * 3),
  hue: crowdRng(),
  bob: crowdRng() * Math.PI * 2,
}));
const STARS = Array.from({ length: 130 }, () => ({
  x: crowdRng() * W, y: crowdRng() * 130, r: crowdRng() * 1.4 + 0.3,
}));

/** Clickable canvas buttons for the current phase (shared with input). */
export function getButtons(s) {
  const b = [
    { id: 'help', x: 1136, y: 632, w: 62, h: 40, label: 'Help' },
    { id: 'sound', x: 1206, y: 632, w: 62, h: 40, label: s.muted ? 'Muted' : 'Sound' },
    { id: 'pause', x: 1066, y: 632, w: 62, h: 40, label: s.paused ? 'Resume' : 'Pause' },
  ];
  if (s.phase === 'aim' || s.phase === 'charging') {
    b.push({ id: 'deliver', x: 872, y: 626, w: 186, h: 52, label: 'HOLD TO DELIVER', big: true });
  }
  if (s.phase === 'sliding' && s.thrower === 'ruby'
      && s.activeStone && !s.activeStone.touched) {
    b.push({ id: 'sweep', x: 872, y: 626, w: 186, h: 52, label: 'HOLD TO SWEEP!', big: true });
  }
  if (s.phase === 'title') {
    b.push({ id: 'start', x: 490, y: 516, w: 300, h: 58, label: '▶  START THE MATCH', big: true });
    for (let i = 0; i < 3; i++) {
      b.push({ id: `diff${i}`, x: 430 + i * 146, y: 452, w: 134, h: 40, label: ['Rookie', 'Club', 'Champion'][i], diff: i });
    }
  }
  if (s.phase === 'endScore') {
    b.push({ id: 'next', x: 150, y: 486, w: 250, h: 52, label: s.matchOver ? 'SEE THE RESULT' : 'NEXT END  ▶', big: true });
  }
  if (s.phase === 'gameOver') {
    b.push({ id: 'again', x: 490, y: 500, w: 300, h: 58, label: '↻  PLAY AGAIN', big: true });
  }
  return b;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.88) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14; ctx.shadowOffsetY = 4;
  rr(ctx, x, y, w, h, 14);
  ctx.fillStyle = `rgba(10,22,44,${alpha})`;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(140,200,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, str, x, y, size, color = '#eaf4ff', weight = 700, align = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function draw(ctx, s, t) {
  drawArena(ctx, t);
  drawSheet(ctx, s, t);
  if (s.phase === 'aim' || s.phase === 'charging' || s.phase === 'aiAim') drawPreview(ctx, s);
  drawTrail(ctx, s);
  for (const stone of s.stones) if (stone.alive) drawStone(ctx, stone, s);
  if (s.phase === 'aim' || s.phase === 'charging' || s.phase === 'aiAim') drawDeliverer(ctx, s, t);
  if (s.sweeping && s.activeStone) drawSweepers(ctx, s, t);
  drawParticles(ctx, s);
  drawHud(ctx, s, t);
  drawBottomBar(ctx, s, t);
  if (s.phase === 'title') drawTitle(ctx, s, t);
  if (s.phase === 'endScore') drawEndScore(ctx, s);
  if (s.phase === 'gameOver') drawGameOver(ctx, s);
  if (s.help) drawHelp(ctx);
  if (s.paused && s.phase !== 'title') {
    panel(ctx, 490, 300, 300, 92);
    text(ctx, 'PAUSED', 640, 332, 34, '#fff', 800, 'center');
    text(ctx, 'Press P or Resume to continue', 640, 366, 15, '#b9d6f5', 600, 'center');
  }
}

function drawArena(ctx, t) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#060d24');
  g.addColorStop(0.45, '#0a1a3a');
  g.addColorStop(1, '#071228');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Stars and aurora ribbons over the open-air night arena.
  ctx.fillStyle = '#cfe8ff';
  for (const star of STARS) {
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 1.7 + star.x);
    ctx.beginPath(); ctx.arc(star.x, star.y, star.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const ribbons = [
    ['rgba(64,255,190,0.20)', 26, 0.0], ['rgba(80,180,255,0.16)', 52, 1.4],
    ['rgba(190,110,255,0.12)', 80, 2.8],
  ];
  for (const [color, baseY, phase] of ribbons) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 32) {
      const y = baseY + Math.sin(x / 210 + phase + t * 0.25) * 16
        + Math.sin(x / 67 + phase * 2) * 5;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(W, 0); ctx.lineTo(0, 0); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
  }
  // Crowd banks above and below the sheet.
  for (const c of CROWD) {
    const top = c.row < 2;
    const x = c.x;
    const y = top ? 116 + c.row * 15 + Math.sin(t * 2.2 + c.bob) * 1.6
      : 608 + (c.row - 2) * 12 + Math.sin(t * 2.2 + c.bob) * 1.4;
    ctx.fillStyle = `hsl(${Math.floor(c.hue * 360)},45%,${38 + c.hue * 22}%)`;
    ctx.beginPath(); ctx.arc(x, y, 4.6, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(240,205,170,0.9)';
    ctx.beginPath(); ctx.arc(x, y - 4.4, 2.7, 0, 7); ctx.fill();
  }
  // Floodlight glow in the corners.
  for (const [x, y] of [[40, 30], [1240, 30], [40, 700], [1240, 700]]) {
    const glow = ctx.createRadialGradient(x, y, 4, x, y, 190);
    glow.addColorStop(0, 'rgba(200,230,255,0.35)');
    glow.addColorStop(1, 'rgba(200,230,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 190, y - 190, 380, 380);
  }
}

function drawSheet(ctx, s, t) {
  // Boards around the ice with the club name.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  rr(ctx, SHEET.x - 14, SHEET.y - 14, SHEET.w + 28, SHEET.h + 28, 20);
  ctx.fillStyle = '#123a6e'; ctx.fill();
  ctx.restore();
  rr(ctx, SHEET.x - 14, SHEET.y - 14, SHEET.w + 28, SHEET.h + 28, 20);
  ctx.strokeStyle = '#7fc4ff'; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, 'AURORA SHEET  •  NORTHLIGHT CURLING CLUB  •  AURORA SHEET  •  NORTHLIGHT CURLING CLUB',
    W / 2, SHEET.y - 7, 11, 'rgba(190,225,255,0.85)', 800, 'center');

  // Ice: pale blue gradient, aurora reflections, pebble speckle.
  const ice = ctx.createLinearGradient(SHEET.x, SHEET.y, SHEET.x + SHEET.w, SHEET.y + SHEET.h);
  ice.addColorStop(0, '#dceefb');
  ice.addColorStop(0.5, '#eef7fe');
  ice.addColorStop(1, '#d4e9f9');
  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12);
  ctx.fillStyle = ice; ctx.fill();
  ctx.save();
  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12); ctx.clip();
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(90,220,190,0.055)' : 'rgba(150,130,255,0.05)';
    ctx.beginPath();
    const x0 = 120 + i * 250 + Math.sin(t * 0.4 + i) * 14;
    ctx.moveTo(x0, SHEET.y); ctx.lineTo(x0 + 130, SHEET.y);
    ctx.lineTo(x0 - 60, SHEET.y + SHEET.h); ctx.lineTo(x0 - 190, SHEET.y + SHEET.h);
    ctx.closePath(); ctx.fill();
  }
  for (const p of PEBBLE) {
    ctx.fillStyle = `rgba(120,165,205,${p.a})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  // Skate-polished sheen down the middle.
  const sheen = ctx.createLinearGradient(0, CENTER_Y - 120, 0, CENTER_Y + 120);
  sheen.addColorStop(0, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.30)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(SHEET.x, CENTER_Y - 120, SHEET.w, 240);

  // Lane markings.
  ctx.strokeStyle = 'rgba(70,120,175,0.55)'; ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath(); ctx.moveTo(SHEET.x + 8, CENTER_Y); ctx.lineTo(SHEET.x + SHEET.w - 8, CENTER_Y); ctx.stroke();
  ctx.setLineDash([]);
  // Hog line (must be crossed), tee line, back line.
  line(ctx, HOG_X, '#d63a4a', 7);
  line(ctx, HOUSE.x, 'rgba(70,120,175,0.8)', 3);
  line(ctx, BACK_X, 'rgba(70,120,175,0.8)', 3);
  text(ctx, 'HOG LINE', HOG_X, SHEET.y + 18, 12, '#b02334', 800, 'center');
  text(ctx, 'BACK LINE', BACK_X - 8, SHEET.y + 18, 11, '#3d6ea5', 800, 'right');
  // Hack footholds at the delivery end.
  ctx.fillStyle = '#33506e';
  rr(ctx, HACK.x - 34, CENTER_Y - 26, 12, 20, 4); ctx.fill();
  rr(ctx, HACK.x - 34, CENTER_Y + 6, 12, 20, 4); ctx.fill();
  text(ctx, 'HACK', HACK.x - 28, CENTER_Y + 48, 11, '#3d6ea5', 800, 'center');

  // The house: blue, white, red rings and the button.
  const ringColors = ['#2f7fe0', '#f4f9ff', '#e33b4e', '#f4f9ff'];
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, RING_R[i], 0, 7);
    ctx.fillStyle = ringColors[i]; ctx.fill();
    ctx.strokeStyle = 'rgba(40,80,130,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, 5, 0, 7);
  ctx.fillStyle = '#123a6e'; ctx.fill();
  // Cross hairs through the button.
  ctx.strokeStyle = 'rgba(18,58,110,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(HOUSE.x - HOUSE_R, CENTER_Y); ctx.lineTo(HOUSE.x + HOUSE_R, CENTER_Y);
  ctx.moveTo(HOUSE.x, CENTER_Y - HOUSE_R); ctx.lineTo(HOUSE.x, CENTER_Y + HOUSE_R);
  ctx.stroke();
  ctx.restore();

  // Sidelines.
  ctx.strokeStyle = 'rgba(50,100,160,0.8)'; ctx.lineWidth = 3;
  rr(ctx, SHEET.x, SHEET.y, SHEET.w, SHEET.h, 12); ctx.stroke();

  // Scoring phase: measuring lines from counting stones to the button.
  if (s.phase === 'endScore' && s.scoreResult) {
    for (const stone of s.scoreResult.counting) {
      ctx.strokeStyle = 'rgba(255,190,40,0.95)'; ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(stone.x, stone.y); ctx.lineTo(HOUSE.x, HOUSE.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R + 7, 0, 7);
      ctx.strokeStyle = '#ffbe28'; ctx.lineWidth = 3.5; ctx.stroke();
    }
  }
}

function line(ctx, x, color, w) {
  ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x, SHEET.y + 4); ctx.lineTo(x, SHEET.y + SHEET.h - 4); ctx.stroke();
}

function drawPreview(ctx, s) {
  const power = s.phase === 'charging' ? s.aim.chargePower
    : s.phase === 'aiAim' ? s.aim.power : s.aim.previewPower;
  const sim = simulateShot(HACK.x, HACK.y, s.aim.angle, power, s.aim.spin,
    s.stones.filter((st) => st.alive));
  const team = TEAMS[s.thrower];
  sim.points.forEach((p, i) => {
    if (i === 0) return;
    const f = i / sim.points.length;
    ctx.beginPath(); ctx.arc(p.x, p.y, 4.6 - f * 2.2, 0, 7);
    ctx.fillStyle = team.main;
    ctx.globalAlpha = 0.85 - f * 0.45;
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  // Where it finishes (or first contact) gets a pulsing ring.
  const end = sim.points[sim.points.length - 1];
  ctx.beginPath(); ctx.arc(end.x, end.y, STONE_R + 3, 0, 7);
  ctx.strokeStyle = team.main; ctx.lineWidth = 2.5;
  ctx.setLineDash([5, 5]); ctx.stroke(); ctx.setLineDash([]);
  if (s.phase !== 'aiAim') {
    const label = `${weightName(power)} · ${Math.round(power)}`;
    ctx.font = `700 14px ${FONT}`;
    const w = ctx.measureText(label).width + 22;
    panel(ctx, Math.min(1060, end.x - w / 2), Math.max(SHEET.y + 10, end.y - 76), w, 30, 0.85);
    text(ctx, label, Math.min(1060, end.x - w / 2) + w / 2,
      Math.max(SHEET.y + 10, end.y - 76) + 16, 14, '#fff', 700, 'center');
  }
}

function drawTrail(ctx, s) {
  // The glossy swept path: a polished ribbon plus fading streaks.
  if (s.trail.length > 1) {
    for (const [w, style] of [[30, 'rgba(150,215,255,0.34)'], [15, 'rgba(255,255,255,0.5)']]) {
      ctx.beginPath();
      s.trail.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.strokeStyle = style; ctx.lineWidth = w;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    }
    // Brush-head scrub marks across the ribbon.
    ctx.strokeStyle = 'rgba(90,160,220,0.45)'; ctx.lineWidth = 2.5;
    for (let i = 2; i < s.trail.length; i += 2) {
      const p = s.trail[i];
      const px = -Math.sin(p.dir), py = Math.cos(p.dir);
      ctx.beginPath();
      ctx.moveTo(p.x - px * 15, p.y - py * 15);
      ctx.lineTo(p.x + px * 15, p.y + py * 15);
      ctx.stroke();
    }
  }
  for (const p of s.trail) {
    const a = Math.max(0, 0.65 * (1 - p.age / 3.2));
    if (a <= 0) continue;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.dir);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.6, `rgba(170,225,255,${a * 0.55})`);
    g.addColorStop(1, 'rgba(170,225,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, 34, 17, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
}

export function drawStone(ctx, stone, s) {
  const team = TEAMS[stone.team];
  ctx.save();
  ctx.globalAlpha = stone.fade;
  // Soft shadow, offset down-right like arena light.
  ctx.beginPath(); ctx.ellipse(stone.x + 5, stone.y + 8, STONE_R + 2, STONE_R * 0.82, 0, 0, 7);
  ctx.fillStyle = 'rgba(30,60,100,0.35)'; ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(
    stone.x - 6, stone.y - 7, 3, stone.x, stone.y, STONE_R + 2);
  body.addColorStop(0, '#f2f4f6');
  body.addColorStop(0.55, '#c3cad1');
  body.addColorStop(0.85, '#8d97a1');
  body.addColorStop(1, '#69737d');
  ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R, 0, 7);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(50,62,74,0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
  // Running band (the polished ring that touches the ice).
  ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R - 3.5, 0, 7);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  // Granite speckle, rotating with the stone so spin is visible.
  ctx.save();
  ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R - 1, 0, 7); ctx.clip();
  ctx.translate(stone.x, stone.y); ctx.rotate(stone.angle);
  ctx.fillStyle = 'rgba(70,82,94,0.5)';
  const rng = makeRng(stone.seed || 5);
  for (let i = 0; i < 26; i++) {
    const a = rng() * 7, r = rng() * (STONE_R - 3);
    ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 0.9 + rng(), 0, 7); ctx.fill();
  }
  ctx.restore();
  // Coloured top plate and handle.
  const plate = ctx.createRadialGradient(
    stone.x - 4, stone.y - 5, 2, stone.x, stone.y, 12);
  plate.addColorStop(0, team.light);
  plate.addColorStop(0.6, team.main);
  plate.addColorStop(1, team.dark);
  ctx.beginPath(); ctx.arc(stone.x, stone.y, 11.5, 0, 7);
  ctx.fillStyle = plate; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.save();
  ctx.translate(stone.x, stone.y); ctx.rotate(stone.angle);
  ctx.fillStyle = team.dark;
  rr(ctx, -9, -3.4, 18, 6.8, 3.4); ctx.fill();
  ctx.fillStyle = team.light;
  rr(ctx, -9, -3.4, 18, 2.6, 1.3); ctx.fill();
  ctx.fillStyle = '#e8edf1';
  ctx.beginPath(); ctx.arc(-7.5, 0, 2.2, 0, 7); ctx.arc(7.5, 0, 2.2, 0, 7); ctx.fill();
  ctx.restore();
  // Highlight.
  ctx.beginPath(); ctx.ellipse(stone.x - 6, stone.y - 8, 5.5, 3.4, -0.6, 0, 7);
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fill();
  // The stone in hand / just delivered gets a team ring.
  if (s && s.activeStone === stone && (s.phase === 'sliding' || s.phase === 'aim')) {
    ctx.beginPath(); ctx.arc(stone.x, stone.y, STONE_R + 5, 0, 7);
    ctx.strokeStyle = team.main; ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawPerson(ctx, x, y, team, facing, crouch = 0, brushTo = null, t = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(1.28, 1.28);
  ctx.beginPath(); ctx.ellipse(4, 16, 17, 7, 0, 0, 7);
  ctx.fillStyle = 'rgba(30,60,100,0.30)'; ctx.fill();
  ctx.rotate(facing);
  // Legs (slider shoe forward), jacket, head with team cap.
  ctx.strokeStyle = '#22314a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2, 6); ctx.lineTo(-13, 15 + crouch * 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2, 6); ctx.lineTo(13, 14); ctx.stroke();
  const jacket = ctx.createLinearGradient(0, -18, 0, 12);
  jacket.addColorStop(0, team.light); jacket.addColorStop(1, team.jacket);
  ctx.fillStyle = jacket;
  rr(ctx, -10, -16 + crouch * 5, 20, 26 - crouch * 4, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#f0c9a0';
  ctx.beginPath(); ctx.arc(0, -22 + crouch * 5, 8, 0, 7); ctx.fill();
  ctx.fillStyle = team.dark;
  ctx.beginPath(); ctx.arc(0, -24 + crouch * 5, 8, Math.PI, 0); ctx.fill();
  rr(ctx, 2, -26 + crouch * 5, 10, 3.6, 1.8); ctx.fill(); // cap brim
  if (brushTo) {
    ctx.restore();
    ctx.save();
    // Brush shaft from hands to the ice ahead of the stone.
    const hx = x + Math.cos(facing) * 8, hy = y + Math.sin(facing) * 8 - 6;
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(brushTo.x, brushTo.y); ctx.stroke();
    ctx.strokeStyle = team.jacket; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(hx + (brushTo.x - hx) * 0.35, hy + (brushTo.y - hy) * 0.35); ctx.stroke();
    // Brush head, scrubbing side to side.
    const scrub = Math.sin(t * 16) * 7;
    ctx.save();
    ctx.translate(brushTo.x, brushTo.y); ctx.rotate(facing + Math.PI / 2);
    ctx.fillStyle = '#f5c542';
    rr(ctx, -15 + scrub * 0.4, -4.5, 30, 9, 4); ctx.fill();
    ctx.strokeStyle = '#a97b12'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    for (let i = -14; i <= 14; i += 4) {
      ctx.beginPath(); ctx.moveTo(i + scrub * 0.4, 5); ctx.lineTo(i + scrub * 0.4 - 2, 10); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawDeliverer(ctx, s, t) {
  const team = TEAMS[s.thrower];
  const bob = Math.sin(t * 2.4) * 1.5;
  drawPerson(ctx, HACK.x - 44, HACK.y + bob, team, 0, 0.75);
  // The stone in hand at the hack.
  drawStone(ctx, {
    team: s.thrower, x: HACK.x, y: HACK.y, angle: s.aim.spin * 0.6,
    fade: 1, seed: 42,
  }, null);
  // Aim line from the stone.
  ctx.strokeStyle = team.main; ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(HACK.x + 20, HACK.y);
  ctx.lineTo(HACK.x + Math.cos(s.aim.angle) * 120, HACK.y + Math.sin(s.aim.angle) * 120);
  ctx.stroke(); ctx.setLineDash([]);
}

function drawSweepers(ctx, s, t) {
  const stone = s.activeStone;
  const sp = Math.hypot(stone.vx, stone.vy) || 1;
  const ux = stone.vx / sp, uy = stone.vy / sp;
  const brush = { x: stone.x + ux * 40, y: stone.y + uy * 40 };
  const team = TEAMS[stone.team];
  for (const side of [-1, 1]) {
    const px = stone.x + ux * 22 - uy * 56 * side;
    const py = stone.y + uy * 22 + ux * 56 * side;
    drawPerson(ctx, px, py, team, Math.atan2(uy, ux), 0.25,
      { x: brush.x - uy * 12 * side, y: brush.y + ux * 12 * side }, t + side);
  }
  text(ctx, 'SWEEPING!', stone.x, stone.y - 58, 17, '#0b5f8a', 900, 'center');
}

function drawParticles(ctx, s) {
  for (const p of s.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function stonePips(ctx, x, y, teamId, left, alignRight = false) {
  for (let i = 0; i < STONES_PER_END; i++) {
    const px = alignRight ? x - i * 22 : x + i * 22;
    ctx.beginPath(); ctx.arc(px, y, 8, 0, 7);
    if (i < left) {
      const g = ctx.createRadialGradient(px - 3, y - 3, 1, px, y, 9);
      g.addColorStop(0, TEAMS[teamId].light); g.addColorStop(1, TEAMS[teamId].dark);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.2; ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
}

function hammerIcon(ctx, x, y, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6);
  ctx.fillStyle = '#c98d4b'; rr(ctx, -2.5, -2, 5, 20, 2); ctx.fill();
  ctx.fillStyle = color; rr(ctx, -11, -12, 22, 11, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)'; rr(ctx, -11, -12, 22, 4, 2); ctx.fill();
  ctx.restore();
}

function drawHud(ctx, s, t) {
  // Left: player. Centre: end + hammer. Right: AI.
  panel(ctx, 24, 16, 372, 88);
  panel(ctx, 884, 16, 372, 88);
  panel(ctx, 440, 16, 400, 88);
  const ruby = TEAMS.ruby, sap = TEAMS.sapphire;
  ctx.beginPath(); ctx.arc(58, 46, 15, 0, 7); ctx.fillStyle = ruby.main; ctx.fill();
  ctx.beginPath(); ctx.arc(58, 46, 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
  text(ctx, 'RUBY — YOU', 84, 40, 21, '#fff', 800);
  text(ctx, s.thrower === 'ruby' && ['aim','charging','aiAim','sliding'].includes(s.phase) ? '● throwing' : 'stones left', 84, 64, 13, '#ffb3bc', 700);
  text(ctx, String(s.scores.ruby), 356, 48, 46, '#fff', 900, 'center');
  stonePips(ctx, 52, 88, 'ruby', s.stonesLeft.ruby);

  ctx.beginPath(); ctx.arc(1222, 46, 15, 0, 7); ctx.fillStyle = sap.main; ctx.fill();
  ctx.beginPath(); ctx.arc(1222, 46, 7, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
  text(ctx, `SAPPHIRE — CPU (${s.difficultyName})`, 1196, 40, 20, '#fff', 800, 'right');
  text(ctx, s.thrower === 'sapphire' && ['aim','charging','aiAim','sliding'].includes(s.phase) ? '● throwing' : 'stones left', 1196, 64, 13, '#a9d2ff', 700, 'right');
  text(ctx, String(s.scores.sapphire), 924, 48, 46, '#fff', 900, 'center');
  stonePips(ctx, 1228, 88, 'sapphire', s.stonesLeft.sapphire, true);

  text(ctx, 'AURORA SHEET', 640, 34, 17, '#8fe8c8', 900, 'center');
  text(ctx, `END ${Math.min(s.end, ENDS)}${s.end > ENDS ? ' (extra)' : ` / ${ENDS}`}`, 640, 60, 25, '#fff', 900, 'center');
  const hammerTeam = TEAMS[s.hammer];
  hammerIcon(ctx, 556, 86, hammerTeam.main);
  text(ctx, `Hammer: ${hammerTeam.name}${s.hammer === 'ruby' ? ' (you throw last)' : ' (CPU throws last)'}`,
    576, 88, 15, hammerTeam.light, 800);
  // Per-end score strip.
  if (s.endScores.length) {
    const strip = s.endScores.map((e, i) => `E${i + 1} ${e.ruby}–${e.sapphire}`).join('    ');
    panel(ctx, 512, 108, 256, 24, 0.92);
    text(ctx, strip, 640, 121, 13, 'rgba(220,240,255,0.95)', 700, 'center');
  }
}

function drawBottomBar(ctx, s, t) {
  panel(ctx, 24, 622, 830, 66);
  text(ctx, s.message, 44, 644, 19, '#ffffff', 800);
  text(ctx, s.subMessage, 44, 670, 14.5, '#b9d6f5', 600);
  // Power / curl readout inside the message panel, right side.
  if (s.phase === 'aim' || s.phase === 'charging' || s.phase === 'aiAim') {
    const power = s.phase === 'charging' ? s.aim.chargePower
      : s.phase === 'aiAim' ? s.aim.power : s.aim.previewPower;
    const f = (power - 150) / (640 - 150);
    text(ctx, 'WEIGHT', 592, 636, 11, '#8fc4ff', 800);
    rr(ctx, 592, 646, 150, 12, 6); ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill();
    const g = ctx.createLinearGradient(592, 0, 742, 0);
    g.addColorStop(0, '#39d98a'); g.addColorStop(0.55, '#f5c542'); g.addColorStop(1, '#e33b4e');
    rr(ctx, 592, 646, Math.max(10, 150 * Math.min(1, f)), 12, 6); ctx.fillStyle = g; ctx.fill();
    // Draw-weight marker.
    const drawF = (306 - 150) / 490;
    ctx.fillStyle = '#fff'; ctx.fillRect(592 + 150 * drawF - 1, 643, 2.5, 18);
    text(ctx, 'draw weight', 592 + 150 * drawF, 674, 11, '#d9ecff', 700, 'center');
    const curlLabel = s.aim.spin < 0 ? '◀ curl left' : s.aim.spin > 0 ? 'curl right ▶' : 'no curl';
    text(ctx, `CURL ${curlLabel}`, 750, 642, 12.5, '#ffe1a8', 800);
    text(ctx, 'Q / E to change', 750, 666, 12, '#b9d6f5', 600);
  }
  for (const b of getButtons(s)) {
    if (s.phase === 'title' && !b.big && b.diff === undefined) continue;
    drawButton(ctx, b, s, t);
  }
}

function drawButton(ctx, b, s, t) {
  const hover = s.mouse && s.mouse.x >= b.x && s.mouse.x <= b.x + b.w
    && s.mouse.y >= b.y && s.mouse.y <= b.y + b.h;
  const selected = b.diff !== undefined && b.diff === s.difficulty;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  rr(ctx, b.x, b.y, b.w, b.h, 12);
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  if (b.big) { g.addColorStop(0, '#ff5a6e'); g.addColorStop(1, '#c2273c'); }
  else if (selected) { g.addColorStop(0, '#2f9e6e'); g.addColorStop(1, '#1c7a50'); }
  else { g.addColorStop(0, hover ? '#2a4d80' : '#1b3763'); g.addColorStop(1, '#12294d'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = b.big ? 'rgba(255,255,255,0.65)' : 'rgba(140,200,255,0.45)';
  ctx.lineWidth = 1.6; ctx.stroke();
  if (b.big && (s.phase === 'sliding')) {
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(t * 9);
    rr(ctx, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 14);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
    ctx.globalAlpha = 1;
  }
  text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.big ? 19 : 15, '#fff', 800, 'center');
  ctx.restore();
}

function drawTitle(ctx, s, t) {
  ctx.fillStyle = 'rgba(4,10,26,0.45)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 330, 168, 620, 420, 0.94);
  text(ctx, 'AURORA SHEET', 640, 222, 54, '#ffffff', 900, 'center');
  text(ctx, 'curling under the northern lights', 640, 262, 19, '#8fe8c8', 700, 'center');
  const lines = [
    'Four ends · six stones each · you are Ruby, CPU is Sapphire.',
    'Only the team closest to the button scores — steal the house!',
    '',
    'Aim with the mouse · Q/E sets curl · W/S previews weight',
    'Hold SPACE (or the red button) to charge, release to deliver.',
    'While your stone slides, HOLD to sweep: farther and straighter.',
  ];
  lines.forEach((ln, i) => text(ctx, ln, 640, 302 + i * 24, 16.5, '#d9ecff', 600, 'center'));
  text(ctx, 'CPU difficulty:', 640, 438, 14, '#8fc4ff', 800, 'center');
  // Buttons (difficulty + start) are drawn by the bottom bar pass;
  // redraw them here so they sit above the title panel.
  for (const b of getButtons(s)) if (b.id === 'start' || b.diff !== undefined) drawButton(ctx, b, s, t);
}

function drawEndScore(ctx, s) {
  const r = s.scoreResult;
  panel(ctx, 96, 210, 372, 356, 0.94);
  text(ctx, `END ${Math.min(s.end, ENDS)}${s.end > ENDS ? ' (extra)' : ''} — SCORING`, 282, 248, 24, '#fff', 900, 'center');
  if (!r.team) {
    text(ctx, 'Blank end — nobody scores.', 282, 296, 19, '#d9ecff', 700, 'center');
    text(ctx, 'The hammer stays where it is.', 282, 326, 15.5, '#b9d6f5', 600, 'center');
  } else {
    const team = TEAMS[r.team];
    text(ctx, `${team.name} scores ${r.points}!`, 282, 296, 30, team.light, 900, 'center');
    text(ctx, r.counting.length === 1
      ? 'One stone closer than any rival (gold ring).'
      : `${r.counting.length} stones closer than any rival (gold rings).`,
      282, 330, 15, '#d9ecff', 600, 'center');
    const closest = Math.min(...r.counting.map(distToButton));
    text(ctx, `Shot stone centre: ${Math.round(closest)} px from the button`,
      282, 356, 14, '#b9d6f5', 600, 'center');
  }
  text(ctx, `Match:  Ruby ${s.scores.ruby}  —  ${s.scores.sapphire} Sapphire`, 282, 398, 20, '#fff', 800, 'center');
  if (!s.matchOver) {
    const nextHammer = TEAMS[s.nextHammer];
    hammerIcon(ctx, 168, 438, nextHammer.main);
    text(ctx, `Hammer next end: ${nextHammer.name}`, 188, 440, 16, nextHammer.light, 800);
  } else {
    text(ctx, 'That was the final end.', 282, 440, 16, '#ffe1a8', 800, 'center');
  }
  for (const b of getButtons(s)) if (b.id === 'next') drawButton(ctx, b, s, 0);
}

function drawGameOver(ctx, s) {
  ctx.fillStyle = 'rgba(4,10,26,0.5)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 360, 196, 560, 380, 0.95);
  const won = s.scores.ruby > s.scores.sapphire;
  text(ctx, won ? 'RUBY WINS THE MATCH!' : 'SAPPHIRE WINS', 640, 262, 44, won ? '#ffd166' : '#8fc4ff', 900, 'center');
  text(ctx, `Final score  Ruby ${s.scores.ruby} — ${s.scores.sapphire} Sapphire`, 640, 316, 24, '#fff', 800, 'center');
  const strip = s.endScores.map((e, i) => `End ${i + 1}: ${e.ruby}–${e.sapphire}`).join('    ');
  text(ctx, strip, 640, 356, 16.5, '#b9d6f5', 700, 'center');
  text(ctx, won ? 'The aurora applauds. Champion of the Northlight sheet!'
    : 'So close — sweep harder, steal the hammer, run it back.',
    640, 398, 16.5, '#d9ecff', 600, 'center');
  text(ctx, `Best shot: ${s.stats.bestShot} · Takeouts: ${s.stats.takeouts} · Sweeps: ${s.stats.sweeps}`,
    640, 434, 15, '#8fe8c8', 700, 'center');
  for (const b of getButtons(s)) if (b.id === 'again') drawButton(ctx, b, s, 0);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(4,10,26,0.62)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, 290, 120, 700, 470, 0.97);
  text(ctx, 'HOW TO PLAY — AURORA SHEET', 640, 162, 27, '#fff', 900, 'center');
  const rows = [
    ['Goal', 'After 4 ends, outscore Sapphire. Only the team with the'],
    ['', 'stone closest to the button scores, 1 per counting stone.'],
    ['Aim', 'Mouse moves the aim line. ←/→ or A/D fine-tune the angle.'],
    ['Curl', 'Q = curl left, E = curl right, (again for straight). The'],
    ['', 'dotted preview shows the curve — it bites late!'],
    ['Weight', 'W/S previews guard / draw / takeout weight on the meter.'],
    ['Deliver', 'Hold SPACE or the red button to charge, release to throw.'],
    ['Sweep', 'Hold SPACE / mouse / SWEEP while your stone slides: it'],
    ['', 'travels farther and holds a straighter line.'],
    ['Rules', 'Stones must cross the hog line; sidelines and the back'],
    ['', 'line are out. Hammer = last stone; scoring loses it.'],
    ['Keys', 'P pause · M sound · H help · R restart · Enter confirm'],
  ];
  rows.forEach(([k, v], i) => {
    if (k) text(ctx, k, 340, 202 + i * 29, 16, '#8fe8c8', 800);
    text(ctx, v, 440, 202 + i * 29, 16, '#eaf4ff', 600);
  });
  text(ctx, 'Click anywhere or press H to close', 640, 562, 14, '#8fc4ff', 700, 'center');
}
