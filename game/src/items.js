// items.js — the pickups: what the boxes hold, who gets what, and what they do.
//
// Four items, weighted by race position so the back of the pack can fight its
// way forward: leaders mostly draw defence, tail-enders draw comebacks.

export const ITEMS = {
  comet:  { name: 'Comet Boost', glyph: '☄', colour: '#ff8c42', blurb: 'A burst of flame speed.' },
  shield: { name: 'Bubble Shield', glyph: '◍', colour: '#37e0c8', blurb: 'Blocks one hit, then pops.' },
  ink:    { name: 'Ink Slick', glyph: '●', colour: '#7d4f9c', blurb: 'Drop it behind you. Spin city.' },
  orb:    { name: 'Spark Orb', glyph: '✦', colour: '#ffd23f', blurb: 'Homes in on the kart ahead.' },
};

// Position 1..8 -> weights. The further back, the better the box.
const WEIGHTS = [
  { comet: 1, shield: 5, ink: 5, orb: 0 },
  { comet: 2, shield: 4, ink: 4, orb: 1 },
  { comet: 3, shield: 3, ink: 3, orb: 2 },
  { comet: 4, shield: 2, ink: 2, orb: 3 },
  { comet: 5, shield: 2, ink: 1, orb: 3 },
  { comet: 6, shield: 1, ink: 1, orb: 4 },
  { comet: 7, shield: 1, ink: 1, orb: 5 },
  { comet: 8, shield: 1, ink: 0, orb: 6 },
];

export function rollItem(position, rng) {
  const table = WEIGHTS[Math.max(0, Math.min(7, position - 1))];
  let total = 0;
  for (const key of Object.keys(table)) total += table[key];
  let pick = rng() * total;
  for (const key of Object.keys(table)) {
    pick -= table[key];
    if (pick <= 0) return key;
  }
  return 'comet';
}

// A dropped ink slick waiting on the road, and a spark orb in flight.
// Both live in world space: z along the track, offset across it.
export class Hazards {
  constructor() {
    this.slicks = [];   // {z, offset, owner, bornAt}
    this.orbs = [];     // {z, offset, owner, target, speed}
  }

  clear() {
    this.slicks.length = 0;
    this.orbs.length = 0;
  }

  dropSlick(kart, now) {
    this.slicks.push({ z: kart.z - 500, offset: kart.offset, owner: kart, bornAt: now });
  }

  launchOrb(kart, target) {
    this.orbs.push({ z: kart.z + 600, offset: kart.offset, owner: kart, target, speed: kart.speed + 5200 });
  }

  // Advance orbs toward their targets; returns karts that got hit this step.
  update(dt, trackLength) {
    const hits = [];
    for (const orb of this.orbs) {
      const gap = wrapGap(orb.target.z - orb.z, trackLength);
      orb.speed = Math.min(orb.speed + 9000 * dt, 17500);
      orb.z += orb.speed * dt;
      const want = orb.target.offset;
      orb.offset += Math.max(-2.4 * dt, Math.min(2.4 * dt, want - orb.offset));
      if (gap < 700 && Math.abs(orb.offset - want) < 0.34) {
        hits.push(orb.target);
        orb.done = true;
      } else if (gap < -4000) {
        orb.done = true; // overshot into the sunset
      }
    }
    this.orbs = this.orbs.filter((o) => !o.done);
    return hits;
  }

  // Which kart (if any) just drove through a slick it does not own?
  slickVictim(kart, now, trackLength) {
    for (const slick of this.slicks) {
      if (slick.owner === kart && now - slick.bornAt < 2.5) continue;
      const gap = Math.abs(wrapGap(kart.z - slick.z, trackLength));
      if (gap < 340 && Math.abs(kart.offset - slick.offset) < 0.30) {
        slick.done = true;
        this.slicks = this.slicks.filter((s) => !s.done);
        return true;
      }
    }
    return false;
  }
}

// Signed shortest distance along a looping track.
export function wrapGap(delta, trackLength) {
  let d = ((delta % trackLength) + trackLength) % trackLength;
  if (d > trackLength / 2) d -= trackLength;
  return d;
}
