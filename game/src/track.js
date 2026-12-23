// track.js — the Solaris Shores circuit: segment road, zones, scenery, minimap shape.
//
// The road is a loop of short segments. Each segment knows its curve (how hard
// the road bends), its height at both ends, which scenery zone it sits in, and
// what stands on it (palms, item boxes, boost pads, the shortcut lane).

export const SEG_LEN = 200;          // world units per segment
export const ROAD_HALF = 2100;       // half the road width in world units
export const RUMBLE = 3;             // segments per colour band
export const TOTAL_LAPS = 3;

const ZONES = {
  beach:  { groundA: '#f2c879', groundB: '#eab968', roadA: '#5a5f73', roadB: '#54586c', rumbleA: '#ff5d5d', rumbleB: '#fff4e0', lane: '#ffe9b8' },
  canyon: { groundA: '#8a5aa8', groundB: '#7d4f9c', roadA: '#4c4666', roadB: '#463f5e', rumbleA: '#37e0c8', rumbleB: '#f4ecff', lane: '#c8fff2' },
  town:   { groundA: '#3f7d6b', groundB: '#38705f', roadA: '#555a70', roadB: '#4f5468', rumbleA: '#ffb347', rumbleB: '#fff4e0', lane: '#ffe9b8' },
};
export const zonePalette = (name) => ZONES[name];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeInOut = (a, b, t) => a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
const easeIn = (a, b, t) => a + (b - a) * t * t;

// Deterministic little random source so the circuit is identical every load.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class Track {
  constructor() {
    this.segments = [];
    this.build();
    this.length = this.segments.length * SEG_LEN;
    this.minimap = this.traceOutline();
  }

  lastY() {
    const n = this.segments.length;
    return n === 0 ? 0 : this.segments[n - 1].y2;
  }

  addSegment(curve, y, zone) {
    const n = this.segments.length;
    this.segments.push({
      index: n,
      curve,
      zone,
      y1: this.lastY(),
      y2: y,
      z1: n * SEG_LEN,
      z2: (n + 1) * SEG_LEN,
      band: Math.floor(n / RUMBLE) % 2,
      sprites: [],       // {kind, offset} roadside scenery, offset in road-half units
      itemBoxes: [],     // {offset, taken, respawnAt}
      boostPad: false,   // glowing chevron strip across the road
      cutLane: false,    // the Sunset Cut shortcut lane runs along the inside here
      startLine: false,
      karts: [],         // filled per frame by the renderer
    });
  }

  // A stretch of road: ease the curve and height in, hold, then ease out.
  addRoad(enter, hold, leave, curve, rise, zone) {
    const startY = this.lastY();
    const endY = startY + rise * SEG_LEN;
    const total = enter + hold + leave;
    for (let n = 0; n < enter; n++) {
      this.addSegment(easeInOut(0, curve, n / enter), easeInOut(startY, endY, n / total), zone);
    }
    for (let n = 0; n < hold; n++) {
      this.addSegment(curve, easeInOut(startY, endY, (enter + n) / total), zone);
    }
    for (let n = 0; n < leave; n++) {
      this.addSegment(easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total), zone);
    }
  }

  addStraight(count, zone, rise = 0) { this.addRoad(count, count, count, 0, rise, zone); }
  addCurve(count, curve, zone, rise = 0) { this.addRoad(count, count, count, curve, rise, zone); }
  addHill(count, rise, zone) { this.addRoad(count, count, count, 0, rise, zone); }

  build() {
    // Start straight on the beach, grandstands either side of the line.
    this.addStraight(14, 'beach');
    this.addCurve(22, 2.2, 'beach', 6);        // Palm Sweep, gentle right over a crest
    this.addCurve(18, -3.4, 'beach', -8);      // Umbrella Bend, left and down
    this.addStraight(10, 'beach', 4);
    // Into the crystal canyon: tighter, higher, purple.
    this.addCurve(24, 4.6, 'canyon', 14);      // Amethyst Climb
    this.addCurve(20, -5.2, 'canyon', 6);      // the Hairpin of Echoes
    this.addHill(16, -22, 'canyon');           // Crystal Drop, stomach-lurch downhill
    this.addCurve(18, 3.2, 'canyon', -4);
    // Dusk town: lamps, rooftops, a fast S.
    this.addCurve(16, -2.6, 'town', 2);
    this.addCurve(16, 2.6, 'town', -2);        // Lantern S-bend
    this.addStraight(12, 'town');
    this.addCurve(26, -4.0, 'town', 10);       // Rooftop Rise
    // Home along the shore; the Sunset Cut shortcut hugs the inside of this one.
    this.addCurve(24, 3.6, 'beach', -6);      // Sunset Bend (shortcut inside)
    this.addStraight(16, 'beach', 0);

    const segs = this.segments;
    segs[6].startLine = true;
    this.startIndex = 6;
    this.decorate();
    this.placePickups();
  }

  decorate() {
    const rng = makeRng(20261222);
    const kinds = {
      beach: ['palm', 'palm', 'umbrella', 'rock', 'sign'],
      canyon: ['crystal', 'crystal', 'spire', 'rock', 'sign'],
      town: ['house', 'lamp', 'house', 'tree', 'sign'],
    };
    for (const seg of this.segments) {
      const nearStart = Math.abs(seg.index - this.startIndex) < 16;
      if (nearStart && seg.index % 4 === 0) {
        seg.sprites.push({ kind: 'stand', offset: -3.9 });
        seg.sprites.push({ kind: 'stand', offset: 3.9 });
        continue;
      }
      if (seg.index % 2 === 0 && rng() < 0.82) {
        const list = kinds[seg.zone];
        const side = rng() < 0.5 ? -1 : 1;
        seg.sprites.push({ kind: list[Math.floor(rng() * list.length)], offset: side * (1.7 + rng() * 2.4) });
      }
      if (seg.index % 7 === 3 && rng() < 0.7) {
        seg.sprites.push({ kind: seg.zone === 'canyon' ? 'crystal' : 'palm', offset: (rng() < 0.5 ? -1 : 1) * (4.5 + rng() * 3) });
      }
      if (seg.index % 23 === 11) seg.sprites.push({ kind: 'balloon', offset: (rng() < 0.5 ? -1 : 1) * (3.4 + rng() * 2) });
    }
  }

  placePickups() {
    const segs = this.segments;
    const n = segs.length;
    // Item box rows: five boxes across the road, roughly every ninth of a lap.
    for (let row = 0; row < 9; row++) {
      const idx = Math.floor(((row + 0.55) / 9) * n);
      for (const offset of [-0.72, -0.36, 0, 0.36, 0.72]) {
        segs[idx].itemBoxes.push({ offset, taken: false, respawnAt: 0 });
      }
    }
    // Boost pads on the exits of the big corners, where a brave line pays.
    for (const frac of [0.16, 0.38, 0.58, 0.79, 0.93]) {
      const idx = Math.floor(frac * n);
      for (let k = 0; k < 3; k++) segs[(idx + k) % n].boostPad = true;
    }
    // The Sunset Cut: a packed-sand lane inside Sunset Bend. Riding it is not
    // off-road, and the shorter line carries you further per second.
    const cutStart = Math.floor(0.845 * n);
    const cutEnd = Math.floor(0.925 * n);
    for (let i = cutStart; i < cutEnd; i++) segs[i].cutLane = true;
    this.cutRange = [cutStart, cutEnd];
  }

  segmentAt(z) {
    const wrapped = ((z % this.length) + this.length) % this.length;
    return this.segments[Math.floor(wrapped / SEG_LEN) % this.segments.length];
  }

  // Integrate the curve sequence into a closed-ish outline for the minimap.
  traceOutline() {
    let heading = -Math.PI / 2;
    let x = 0, y = 0;
    const pts = [];
    const totalCurve = this.segments.reduce((sum, seg) => sum + seg.curve, 0);
    const turnPerCurve = (Math.PI * 2) / Math.max(1, totalCurve);
    for (const seg of this.segments) {
      heading += seg.curve * turnPerCurve;
      x += Math.cos(heading);
      y += Math.sin(heading);
      pts.push({ x, y });
    }
    // Nudge the tail back to the head so the loop reads as a circuit.
    const end = pts[pts.length - 1];
    pts.forEach((p, i) => {
      const t = i / pts.length;
      p.x -= end.x * t * t;
      p.y -= end.y * t * t;
    });
    const smooth = pts.map((p, i) => {
      let sx = 0, sy = 0;
      for (let k = -6; k <= 6; k++) {
        const q = pts[(i + k + pts.length) % pts.length];
        sx += q.x; sy += q.y;
      }
      return { x: sx / 13, y: sy / 13 };
    });
    const xs = smooth.map((p) => p.x), ys = smooth.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return smooth.map((p) => ({
      x: (p.x - minX) / Math.max(1, maxX - minX),
      y: (p.y - minY) / Math.max(1, maxY - minY),
    }));
  }

  minimapPoint(z) {
    const wrapped = ((z % this.length) + this.length) % this.length;
    const idx = Math.floor(wrapped / SEG_LEN) % this.minimap.length;
    return this.minimap[idx];
  }
}

export { clamp, easeIn, easeInOut };
