// Stone physics: ice friction, the curl that gives the sport its name,
// elastic stone-on-stone collisions, hog/back/side-line removal, and
// house scoring. Pure functions over plain stone objects, so the same
// code drives the live game, the aim preview, the AI's shot solver and
// the headless logic tests.

import {
  SHEET, HOUSE, HOUSE_R, STONE_R, HOG_X, BACK_X,
  FRICTION, SWEEP_FRICTION, SWEEP_CURL, CURL, RESTITUTION, STOP_SPEED,
} from './config.js';

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0, spin: 0, angle: 0,
    alive: true, delivered: false, touched: false, fade: 1,
  };
}

export const speedOf = (s) => Math.hypot(s.vx, s.vy);
export const distToButton = (s) => Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y);
export const inHouse = (s) => s.alive && distToButton(s) <= HOUSE_R + STONE_R * 0.35;

/** Lateral curl acceleration for a stone: gentle at speed, biting late. */
export function curlAccel(speed, spin, sweeping) {
  if (!spin || speed <= 0) return 0;
  const bite = 62 / (speed + 62); // grows as the stone slows
  return spin * CURL * bite * (sweeping ? SWEEP_CURL : 1);
}

/**
 * Advance every stone by dt seconds. `sweepingId` is the stone being
 * swept (or null); sweeping only helps the delivered stone while it is
 * still travelling on its own. Returns collision events [{a,b,impact}]
 * so the caller can play clacks and spawn sparkle.
 */
export function stepStones(stones, dt, sweepingId = null) {
  const events = [];
  // Sub-step so a peel-weight stone cannot tunnel through another stone.
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    for (const s of stones) {
      if (!s.alive) continue;
      const sp = speedOf(s);
      if (sp <= 0) continue;
      const sweeping = sweepingId === s && s.delivered && !s.touched;
      const ux = s.vx / sp, uy = s.vy / sp;
      // Curl acts across the direction of travel.
      const ca = curlAccel(sp, s.spin, sweeping);
      s.vx += -uy * ca * h;
      s.vy += ux * ca * h;
      // Friction opposes travel and can stop the stone dead.
      const dec = FRICTION * (sweeping ? SWEEP_FRICTION : 1) * h;
      const sp2 = speedOf(s);
      if (sp2 <= dec || sp2 < STOP_SPEED) {
        s.vx = 0; s.vy = 0;
      } else {
        const f = (sp2 - dec) / sp2;
        s.vx *= f; s.vy *= f;
      }
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.angle += s.spin * h * 0.9 + sp * h * 0.004;
      s.spin *= Math.exp(-h * 0.10); // rotation slowly bleeds away
    }
    // Collisions: equal masses, exchange the normal velocity component.
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const min = STONE_R * 2;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel <= 0) continue; // already separating
        const impulse = ((1 + RESTITUTION) / 2) * rel;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        a.touched = b.touched = true;
        // A struck stone picks up a whisper of the striker's rotation.
        b.spin = b.spin * 0.4 + a.spin * 0.25;
        a.spin *= 0.55;
        if (rel > 14) events.push({ a, b, impact: rel });
      }
    }
  }
  return events;
}

export const anyMoving = (stones) => stones.some((s) => s.alive && speedOf(s) > 0);

/** A stone is out when its centre crosses a sideline or the back line. */
export function isOutOfPlay(s) {
  return s.x > BACK_X || s.x < SHEET.x - 6 ||
    s.y < SHEET.y + 4 || s.y > SHEET.y + SHEET.h - 4;
}

/** The delivered stone hogged: stopped short of the hog line untouched. */
export function isHogged(s) {
  return s.delivered && !s.touched && s.x + STONE_R < HOG_X;
}

/**
 * Score an end: only the team with the stone closest to the button
 * scores, one point per stone closer than the opponent's best.
 * Returns { team|null, points, counting:[stones] } — team null is a
 * blank end (nobody in the house, or an exact tie for shot stone).
 */
export function scoreEnd(stones) {
  const inPlay = stones.filter(inHouse)
    .map((s) => ({ s, d: distToButton(s) }))
    .sort((p, q) => p.d - q.d);
  if (inPlay.length === 0) return { team: null, points: 0, counting: [] };
  const best = inPlay[0];
  const rival = inPlay.find((p) => p.s.team !== best.s.team);
  if (rival && Math.abs(rival.d - best.d) < 0.5) {
    return { team: null, points: 0, counting: [] };
  }
  const limit = rival ? rival.d : Infinity;
  const counting = inPlay.filter((p) => p.s.team === best.s.team && p.d < limit)
    .map((p) => p.s);
  return { team: best.s.team, points: counting.length, counting };
}

/**
 * Simulate one delivery with no other stones: used for the dotted aim
 * preview and by the AI solver. Returns sampled points and where the
 * stone finishes (or where it would first touch a stone in `obstacles`).
 */
export function simulateShot(x, y, angle, power, spin, obstacles = []) {
  const ghost = makeStone('ruby', x, y);
  ghost.vx = Math.cos(angle) * power;
  ghost.vy = Math.sin(angle) * power;
  ghost.spin = spin;
  ghost.delivered = true;
  const points = [{ x, y }];
  let hit = null;
  for (let t = 0; t < 14 && speedOf(ghost) > 0; t += 1 / 120) {
    stepStones([ghost], 1 / 120);
    if (points.length === 0 || Math.hypot(ghost.x - points[points.length - 1].x,
      ghost.y - points[points.length - 1].y) > 16) {
      points.push({ x: ghost.x, y: ghost.y });
    }
    for (const o of obstacles) {
      if (o.alive && Math.hypot(ghost.x - o.x, ghost.y - o.y) < STONE_R * 2) {
        hit = o;
        break;
      }
    }
    if (hit || isOutOfPlay(ghost)) break;
  }
  points.push({ x: ghost.x, y: ghost.y });
  return { points, end: { x: ghost.x, y: ghost.y }, endSpeed: speedOf(ghost), hit };
}

/**
 * Solve a delivery that finishes at (tx,ty) — or arrives there still
 * moving at `arriveSpeed` for a takeout. Iteratively corrects angle
 * (for curl) and power (for friction) against the real simulation.
 */
export function solveShot(x, y, tx, ty, spin, arriveSpeed = 0) {
  const dist = Math.hypot(tx - x, ty - y);
  let angle = Math.atan2(ty - y, tx - x);
  let power = Math.sqrt(arriveSpeed * arriveSpeed + 2 * FRICTION * dist);
  for (let i = 0; i < 7; i++) {
    const sim = simulateShot(x, y, angle, power, spin);
    // Where the path passes closest to the target, and the miss across it.
    let closest = sim.points[0], cd = Infinity;
    for (const p of sim.points) {
      const d = Math.hypot(p.x - tx, p.y - ty);
      if (d < cd) { cd = d; closest = p; }
    }
    const along = Math.cos(angle), across = Math.sin(angle);
    const missAcross = (closest.x - tx) * -across + (closest.y - ty) * along;
    angle -= Math.atan2(missAcross, Math.max(120, dist));
    if (arriveSpeed === 0) {
      const shortBy = (tx - sim.end.x) * along + (ty - sim.end.y) * across;
      power += (FRICTION * shortBy) / Math.max(90, power) * 1.6;
    }
    power = Math.max(120, Math.min(660, power));
  }
  return { angle, power };
}
