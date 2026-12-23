// karts.js — the eight racers: player physics, AI drivers, drift and spins.
//
// Every kart lives in track space: z along the loop, offset across the road
// (-1..1 is tarmac, beyond that is sand), speed in world units per second.

import { SEG_LEN, clamp } from './track.js';
import { wrapGap } from './items.js';

export const MAX_SPEED = 11800;
export const BOOST_SPEED = 15600;
const OFFROAD_LIMIT = 4600;

export const RACER_DEFS = [
  { name: 'YOU',   body: '#ff4757', trim: '#ffe9b8', helmet: '#fff4e0' },
  { name: 'MIRA',  body: '#37e0c8', trim: '#0f5f56', helmet: '#ff8c42' },
  { name: 'OTTO',  body: '#ffd23f', trim: '#8a5a00', helmet: '#3742fa' },
  { name: 'JUNO',  body: '#a55eea', trim: '#3d1d63', helmet: '#ffd23f' },
  { name: 'PIKE',  body: '#2ed573', trim: '#0d5c31', helmet: '#ff4757' },
  { name: 'SABLE', body: '#3742fa', trim: '#ffd23f', helmet: '#37e0c8' },
  { name: 'ROOK',  body: '#ff8c42', trim: '#7a2e00', helmet: '#a55eea' },
  { name: 'WREN',  body: '#ff6bca', trim: '#7a1450', helmet: '#2ed573' },
];

let kartSerial = 0;

export class Kart {
  constructor(def, isPlayer, skill) {
    this.id = kartSerial++;
    this.name = def.name;
    this.body = def.body;
    this.trim = def.trim;
    this.helmet = def.helmet;
    this.isPlayer = isPlayer;
    this.skill = skill;            // 0.9 .. 1.02 top-speed factor for AI
    this.resetForGrid(0, 0);
  }

  resetForGrid(z, offset) {
    this.z = z;                    // position along the loop, may exceed one lap
    this.offset = offset;
    this.speed = 0;
    this.lap = 1;
    this.progress = z;             // z plus whole laps, for standings
    this.item = null;
    this.itemRoulette = 0;         // seconds left of the item-slot shuffle
    this.boostUntil = 0;
    this.shield = false;
    this.spinUntil = 0;
    this.spinAngle = 0;
    this.drifting = 0;             // -1 left, 0 none, 1 right
    this.driftCharge = 0;
    this.steerVisual = 0;          // -1..1, for leaning the sprite
    this.finishedAt = null;
    this.bestLap = null;
    this.lapStartedAt = 0;
    this.aiLane = this.offset;
    this.aiWander = Math.random() * 6.28;
    this.aiItemAt = 0;
  }

  get spinning() { return this.spinUntil > 0; }

  topSpeed(now) {
    if (this.spinUntil > now) return 0;
    return now < this.boostUntil ? BOOST_SPEED : MAX_SPEED * (this.isPlayer ? 1 : this.skill);
  }

  // One hit, exactly one spin — unless a bubble shield eats it.
  takeHit(now, events) {
    if (this.spinUntil > now) return;
    if (this.shield) {
      this.shield = false;
      events.push({ type: 'shieldPop', kart: this });
      return;
    }
    this.spinUntil = now + 1.15;
    this.drifting = 0;
    this.driftCharge = 0;
    events.push({ type: 'spin', kart: this });
  }
}

// Player driving: throttle, brake, steering, centrifugal push, drift.
export function drivePlayer(kart, input, seg, dt, now, events) {
  const speedRatio = kart.speed / MAX_SPEED;
  const onCut = seg.cutLane && kart.offset < -0.82 && kart.offset > -1.62;
  const offRoad = Math.abs(kart.offset) > 1 && !onCut;

  if (kart.spinUntil > now) {
    kart.speed = Math.max(0, kart.speed - MAX_SPEED * 1.6 * dt);
    kart.spinAngle += dt * 11;
  } else {
    const cap = offRoad ? OFFROAD_LIMIT : kart.topSpeed(now);
    if (input.gas) kart.speed += (kart.speed < cap ? 5600 : -9000) * dt;
    else kart.speed -= 2600 * dt;
    if (input.brake) kart.speed -= 9800 * dt;
    if (offRoad && kart.speed > OFFROAD_LIMIT) kart.speed -= 7200 * dt;
    kart.speed = clamp(kart.speed, 0, BOOST_SPEED);
  }

  // Drift: hold SHIFT and steer at speed. Charge builds; release for a mini-turbo.
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  if (input.drift && steer !== 0 && kart.speed > MAX_SPEED * 0.42 && kart.spinUntil <= now) {
    if (kart.drifting === 0) events.push({ type: 'driftStart', kart });
    kart.drifting = steer;
  }
  if (kart.drifting !== 0) {
    if (!input.drift || kart.speed < MAX_SPEED * 0.3) {
      if (kart.driftCharge > 0.55) {
        kart.boostUntil = Math.max(kart.boostUntil, now + 0.55 + kart.driftCharge * 0.5);
        events.push({ type: 'miniTurbo', kart });
      }
      kart.drifting = 0;
      kart.driftCharge = 0;
    } else {
      kart.driftCharge = Math.min(1.6, kart.driftCharge + dt);
      kart.speed = Math.max(kart.speed - 500 * dt, MAX_SPEED * 0.55);
    }
  }

  const steerPower = (kart.drifting !== 0 ? 3.1 : 2.05) * Math.min(1, speedRatio * 2.4);
  const driftBias = kart.drifting !== 0 ? kart.drifting * 0.55 : 0;
  kart.offset += (steer * steerPower + driftBias) * dt;
  // The bend throws you outward; drifting into it cancels most of the push.
  const push = seg.curve * speedRatio * speedRatio * (kart.drifting !== 0 ? 0.10 : 0.30);
  kart.offset -= push * dt;
  kart.offset = clamp(kart.offset, -2.3, 2.3);
  kart.steerVisual += ((kart.drifting !== 0 ? kart.drifting : steer) - kart.steerVisual) * Math.min(1, dt * 9);

  advance(kart, dt, onCut ? 1.14 : 1);
  return { offRoad, onCut };
}

// AI driving: follow a racing line, brake for bends, dodge rivals, use items.
export function driveAi(kart, track, rivals, dt, now, playerProgress, rng, events, useItem) {
  const ahead = track.segmentAt(kart.z + SEG_LEN * 9);
  const here = track.segmentAt(kart.z);
  const bend = Math.max(Math.abs(here.curve), Math.abs(ahead.curve));

  // Mild rubber-banding keeps the pack honest without feeling rigged.
  const gapToPlayer = playerProgress - kart.progress;
  const rubber = clamp(gapToPlayer / 60000, -0.03, 0.075);
  let cap = kart.topSpeed(now) * (1 + rubber);
  cap *= clamp(1.10 - bend * 0.042, 0.74, 1.03);          // lift off for hairpins
  if (Math.abs(kart.offset) > 1) cap = Math.min(cap, OFFROAD_LIMIT + 900);

  if (kart.spinUntil > now) {
    kart.speed = Math.max(0, kart.speed - MAX_SPEED * 1.6 * dt);
    kart.spinAngle += dt * 11;
  } else if (kart.speed < cap) {
    kart.speed = Math.min(cap, kart.speed + 5200 * dt);
  } else {
    kart.speed = Math.max(cap, kart.speed - 6800 * dt);
  }

  // Racing line: apex on the inside of the coming bend, plus a personal wander.
  kart.aiWander += dt * 0.35;
  let targetLane = clamp(-ahead.curve * 0.13, -0.62, 0.62) + Math.sin(kart.aiWander) * 0.22;
  if (here.cutLane && kart.skill > 0.985) targetLane = -1.2;   // the quick ones know the Cut
  for (const other of rivals) {
    if (other === kart) continue;
    const gap = wrapGap(other.z - kart.z, track.length);
    if (gap > 0 && gap < 1500 && Math.abs(other.offset - kart.offset) < 0.42) {
      targetLane = clamp(kart.offset + (kart.offset <= other.offset ? -0.75 : 0.75), -0.85, 0.85);
      if (gap < 620 && kart.speed > other.speed) kart.speed = other.speed;
    }
  }
  const laneDelta = clamp(targetLane - kart.offset, -1, 1);
  kart.offset += laneDelta * Math.min(1, dt * 1.7);
  kart.offset -= here.curve * Math.pow(kart.speed / MAX_SPEED, 2) * 0.16 * dt;
  kart.offset = clamp(kart.offset, -1.9, 1.9);
  kart.steerVisual += (clamp(laneDelta * 1.6, -1, 1) - kart.steerVisual) * Math.min(1, dt * 6);
  kart.drifting = bend > 3.6 && kart.speed > MAX_SPEED * 0.55 ? Math.sign(ahead.curve) : 0;

  const onCut = here.cutLane && kart.offset < -0.82 && kart.offset > -1.62;
  advance(kart, dt, onCut ? 1.14 : 1);

  if (kart.item && now >= kart.aiItemAt && kart.spinUntil <= now) {
    useItem(kart, events);
  }
  void rng;
}

function advance(kart, dt, paceFactor) {
  kart.z += kart.speed * dt * paceFactor;
  kart.progress = kart.z;
}

// Kart-to-kart contact: a shove, a speed swap, and a boosted kart spins its victim.
export function resolveContacts(karts, trackLength, now, events) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const gap = wrapGap(b.z - a.z, trackLength);
      if (Math.abs(gap) > 460) continue;
      const side = b.offset - a.offset;
      if (Math.abs(side) > 0.40) continue;
      const shove = (0.40 - Math.abs(side)) * 0.5 * (side >= 0 ? 1 : -1);
      a.offset = clamp(a.offset - shove, -2.3, 2.3);
      b.offset = clamp(b.offset + shove, -2.3, 2.3);
      const aBoost = now < a.boostUntil, bBoost = now < b.boostUntil;
      if (aBoost && !bBoost && gap > 0) b.takeHit(now, events);
      else if (bBoost && !aBoost && gap < 0) a.takeHit(now, events);
      else {
        const slower = Math.min(a.speed, b.speed);
        if (gap > 0) a.speed = Math.min(a.speed, slower + 500);
        else b.speed = Math.min(b.speed, slower + 500);
        events.push({ type: 'bump', kart: gap > 0 ? a : b });
      }
    }
  }
}

export function standings(karts) {
  return [...karts].sort((a, b) => {
    if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
    if (a.finishedAt !== null) return -1;
    if (b.finishedAt !== null) return 1;
    return b.progress - a.progress;
  });
}
