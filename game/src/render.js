// render.js — everything you see: sunset sky, segment road, procedural
// scenery and kart sprites, particles, HUD, minimap, menu and results.
//
// No image files: every sprite is drawn once onto an offscreen canvas by the
// painters below, then blitted with perspective scale as the road unrolls.

import { SEG_LEN, ROAD_HALF, TOTAL_LAPS, zonePalette, clamp } from './track.js';
import { ITEMS } from './items.js';
import { MAX_SPEED, BOOST_SPEED } from './karts.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const CAMERA_HEIGHT = 1180;
const CAMERA_DEPTH = 0.84;
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
const DRAW_DISTANCE = 150;
const FOG_DENSITY = 4.6;

const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// ------------------------------------------------------------------ painters
function paintKart(def) {
  const c = makeCanvas(240, 190);
  const g = c.getContext('2d');
  // rear tyres
  g.fillStyle = '#191922';
  for (const x of [18, 178]) { roundRect(g, x, 108, 46, 72, 14); g.fill(); }
  g.fillStyle = '#2c2c3a';
  for (const x of [28, 188]) { roundRect(g, x, 118, 26, 52, 10); g.fill(); }
  // spoiler
  g.fillStyle = '#23232f';
  g.fillRect(62, 52, 13, 36); g.fillRect(165, 52, 13, 36);
  g.fillStyle = shade(def.body, -26);
  roundRect(g, 30, 32, 180, 22, 9); g.fill();
  g.fillStyle = def.trim;
  roundRect(g, 30, 46, 180, 8, 4); g.fill();
  g.fillStyle = shade(def.body, -44);
  roundRect(g, 24, 26, 16, 36, 6); g.fill();
  roundRect(g, 200, 26, 16, 36, 6); g.fill();
  // body shell
  const grad = g.createLinearGradient(0, 70, 0, 180);
  grad.addColorStop(0, def.body); grad.addColorStop(1, shade(def.body, -38));
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(38, 178); g.quadraticCurveTo(30, 104, 74, 88);
  g.lineTo(166, 88); g.quadraticCurveTo(210, 104, 202, 178);
  g.closePath(); g.fill();
  // side pods + stripe
  g.fillStyle = def.trim;
  roundRect(g, 40, 138, 160, 16, 8); g.fill();
  g.fillStyle = 'rgba(255,255,255,.85)';
  roundRect(g, 108, 92, 24, 84, 10); g.fill();
  // seat and driver
  g.fillStyle = '#23232f';
  roundRect(g, 84, 62, 72, 52, 16); g.fill();
  g.fillStyle = def.body;
  roundRect(g, 92, 78, 56, 40, 14); g.fill();           // racing suit
  g.fillStyle = def.helmet;
  g.beginPath(); g.arc(120, 56, 30, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(20,20,40,.85)';
  roundRect(g, 94, 46, 52, 16, 8); g.fill();             // visor
  g.fillStyle = def.trim;
  g.fillRect(114, 26, 12, 34);                           // helmet stripe
  // exhausts
  g.fillStyle = '#9aa3b2';
  for (const x of [76, 148]) { roundRect(g, x, 160, 16, 20, 5); g.fill(); }
  g.fillStyle = '#3a3f4d';
  for (const x of [80, 152]) { g.beginPath(); g.arc(x + 4, 172, 5, 0, Math.PI * 2); g.fill(); }
  return c;
}

function paintPalm() {
  const c = makeCanvas(220, 320); const g = c.getContext('2d');
  g.strokeStyle = '#7a4a21'; g.lineWidth = 17; g.lineCap = 'round';
  g.beginPath(); g.moveTo(104, 318); g.quadraticCurveTo(96, 210, 122, 118); g.stroke();
  g.strokeStyle = '#1e9e62'; g.lineWidth = 13;
  for (let i = 0; i < 7; i++) {
    const a = -0.25 - i * 0.42;
    g.beginPath(); g.moveTo(122, 116);
    g.quadraticCurveTo(122 + Math.cos(a) * 62, 116 + Math.sin(a) * 52 - 26,
      122 + Math.cos(a) * 104, 116 + Math.sin(a) * 84 + 34);
    g.stroke();
  }
  g.fillStyle = '#8a5a00';
  for (const [x, y] of [[112, 126], [132, 130]]) { g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.fill(); }
  return c;
}

function paintUmbrella() {
  const c = makeCanvas(220, 220); const g = c.getContext('2d');
  g.strokeStyle = '#8a6a3a'; g.lineWidth = 8;
  g.beginPath(); g.moveTo(112, 218); g.lineTo(104, 92); g.stroke();
  const cols = ['#ff5d5d', '#fff4e0', '#37e0c8', '#fff4e0'];
  for (let i = 0; i < 4; i++) {
    g.fillStyle = cols[i];
    g.beginPath(); g.moveTo(106, 88);
    g.arc(106, 96, 102, Math.PI + i * Math.PI / 4, Math.PI + (i + 1) * Math.PI / 4);
    g.closePath(); g.fill();
  }
  return c;
}

function paintCrystal() {
  const c = makeCanvas(200, 300); const g = c.getContext('2d');
  const shards = [[100, 8, 46, 292, '#b983ff'], [52, 96, 34, 204, '#8a5ae0'], [148, 120, 30, 180, '#d3a6ff']];
  for (const [x, top, w, h, col] of shards) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(x, top); g.lineTo(x + w / 2, top + h * 0.4); g.lineTo(x + w / 3, top + h);
    g.lineTo(x - w / 3, top + h); g.lineTo(x - w / 2, top + h * 0.4);
    g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.4)';
    g.beginPath(); g.moveTo(x, top); g.lineTo(x + w / 5, top + h * 0.42); g.lineTo(x, top + h); g.closePath(); g.fill();
  }
  return c;
}

function paintSpire() {
  const c = makeCanvas(220, 340); const g = c.getContext('2d');
  g.fillStyle = '#5d3a80';
  g.beginPath(); g.moveTo(110, 6); g.lineTo(176, 338); g.lineTo(44, 338); g.closePath(); g.fill();
  g.fillStyle = '#7d4f9c';
  g.beginPath(); g.moveTo(110, 6); g.lineTo(176, 338); g.lineTo(110, 338); g.closePath(); g.fill();
  g.fillStyle = '#ffd9a0';
  g.beginPath(); g.moveTo(110, 6); g.lineTo(132, 66); g.lineTo(88, 66); g.closePath(); g.fill();
  return c;
}

function paintHouse() {
  const c = makeCanvas(260, 240); const g = c.getContext('2d');
  g.fillStyle = '#f4e3c8'; g.fillRect(30, 96, 200, 142);
  g.fillStyle = '#c94f42';
  g.beginPath(); g.moveTo(12, 100); g.lineTo(130, 22); g.lineTo(248, 100); g.closePath(); g.fill();
  g.fillStyle = '#ffd23f';
  for (const x of [58, 112, 166]) g.fillRect(x, 128, 34, 42);
  g.fillStyle = '#5d3a1a'; g.fillRect(112, 184, 38, 54);
  g.fillStyle = '#37e0c8'; g.fillRect(30, 96, 200, 10);
  return c;
}

function paintLamp() {
  const c = makeCanvas(120, 300); const g = c.getContext('2d');
  g.strokeStyle = '#2c2c3a'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.moveTo(56, 298); g.lineTo(56, 60); g.quadraticCurveTo(56, 30, 92, 32); g.stroke();
  const glow = g.createRadialGradient(96, 44, 2, 96, 44, 44);
  glow.addColorStop(0, 'rgba(255,220,140,.95)'); glow.addColorStop(1, 'rgba(255,220,140,0)');
  g.fillStyle = glow; g.beginPath(); g.arc(96, 44, 44, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffe9b8'; g.beginPath(); g.arc(96, 44, 12, 0, Math.PI * 2); g.fill();
  return c;
}

function paintTree() {
  const c = makeCanvas(200, 280); const g = c.getContext('2d');
  g.fillStyle = '#6b4423'; g.fillRect(92, 190, 16, 88);
  for (const [x, y, r, col] of [[100, 96, 72, '#1e7d4f'], [58, 140, 48, '#27a065'], [142, 140, 48, '#27a065'], [100, 150, 54, '#2fbf71']]) {
    g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return c;
}

function paintRock() {
  const c = makeCanvas(200, 130); const g = c.getContext('2d');
  g.fillStyle = '#8d8578';
  g.beginPath(); g.moveTo(8, 126); g.lineTo(46, 44); g.lineTo(112, 16); g.lineTo(172, 58); g.lineTo(194, 126); g.closePath(); g.fill();
  g.fillStyle = '#a89d8c';
  g.beginPath(); g.moveTo(46, 44); g.lineTo(112, 16); g.lineTo(128, 126); g.lineTo(70, 126); g.closePath(); g.fill();
  return c;
}

function paintSign() {
  const c = makeCanvas(180, 220); const g = c.getContext('2d');
  g.fillStyle = '#5d3a1a'; g.fillRect(84, 96, 12, 122);
  g.fillStyle = '#ff8c42'; roundRect(g, 8, 18, 164, 84, 14); g.fill();
  g.strokeStyle = '#fff4e0'; g.lineWidth = 6; roundRect(g, 16, 26, 148, 68, 10); g.stroke();
  g.fillStyle = '#fff4e0';
  g.beginPath(); g.moveTo(56, 42); g.lineTo(104, 60); g.lineTo(56, 78); g.closePath(); g.fill();
  g.fillRect(104, 52, 34, 16);
  return c;
}

function paintStand() {
  const c = makeCanvas(420, 260); const g = c.getContext('2d');
  g.fillStyle = '#3a2a63'; g.fillRect(10, 60, 400, 196);
  const cols = ['#ff4757', '#ffd23f', '#37e0c8', '#ff6bca', '#2ed573', '#fff4e0', '#ff8c42'];
  for (let row = 0; row < 6; row++) {
    for (let i = 0; i < 26; i++) {
      g.fillStyle = cols[(i * 3 + row * 5) % cols.length];
      g.beginPath(); g.arc(28 + i * 15, 92 + row * 26, 4.2, 0, Math.PI * 2); g.fill();
    }
  }
  g.fillStyle = '#ff8c42';
  g.beginPath(); g.moveTo(0, 64); g.lineTo(210, 8); g.lineTo(420, 64); g.closePath(); g.fill();
  g.fillStyle = '#fff4e0'; g.font = '900 30px Trebuchet MS, sans-serif'; g.textAlign = 'center';
  g.fillText('SOLARIS GP', 210, 52);
  return c;
}

function paintBalloon() {
  const c = makeCanvas(180, 260); const g = c.getContext('2d');
  const stripes = ['#ff4757', '#ffd23f', '#37e0c8', '#a55eea', '#ff8c42'];
  g.save();
  g.beginPath(); g.ellipse(90, 86, 76, 82, 0, 0, Math.PI * 2); g.clip();
  stripes.forEach((col, i) => { g.fillStyle = col; g.fillRect(14 + i * 31, 0, 31, 176); });
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.beginPath(); g.ellipse(62, 52, 22, 38, -0.4, 0, Math.PI * 2); g.fill();
  g.restore();
  g.strokeStyle = '#3a2a1a'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(62, 158); g.lineTo(76, 202); g.moveTo(118, 158); g.lineTo(104, 202); g.stroke();
  g.fillStyle = '#8a5a2a'; g.fillRect(72, 200, 36, 30);
  return c;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

const SPRITE_WORLD_WIDTH = {
  palm: 1900, umbrella: 1700, crystal: 1700, spire: 2400, house: 3400,
  lamp: 900, tree: 1900, rock: 1700, sign: 1300, stand: 3400, balloon: 2100,
};

// ------------------------------------------------------------------ renderer
export class Renderer {
  constructor(canvas, track, racerDefs) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.track = track;
    this.sprites = {
      palm: paintPalm(), umbrella: paintUmbrella(), crystal: paintCrystal(),
      spire: paintSpire(), house: paintHouse(), lamp: paintLamp(),
      tree: paintTree(), rock: paintRock(), sign: paintSign(),
      stand: paintStand(), balloon: paintBalloon(),
    };
    this.kartSprites = new Map(racerDefs.map((d) => [d.name, paintKart(d)]));
    this.playerSprite = null;
  }

  setPlayerColours(def) {
    this.playerSprite = paintKart({ ...def, name: 'YOU' });
    this.kartSprites.set('YOU', this.playerSprite);
  }

  project(camX, camY, camZ) {
    const scale = CAMERA_DEPTH / camZ;
    return {
      scale,
      x: VIEW_W / 2 + scale * camX * VIEW_W / 2,
      y: VIEW_H / 2 - scale * camY * VIEW_H / 2,
      w: scale * ROAD_HALF * VIEW_W / 2,
    };
  }

  render(state) {
    const g = this.g;
    this.drawSky(state);
    this.drawRoad(state);
    this.drawPlayerKart(state);
    this.drawParticles(state);
    if (state.phase === 'menu') this.drawMenu(state);
    else {
      this.drawHud(state);
      if (state.phase === 'countdown') this.drawCountdown(state);
      if (state.phase === 'paused') this.drawPaused();
      if (state.phase === 'finished') this.drawResults(state);
    }
    if (state.flash > 0) {
      g.fillStyle = `rgba(255,240,200,${state.flash * 0.35})`;
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  drawSky(state) {
    const g = this.g;
    const sky = g.createLinearGradient(0, 0, 0, VIEW_H * 0.62);
    sky.addColorStop(0, '#2a1454');
    sky.addColorStop(0.45, '#7d2e7a');
    sky.addColorStop(0.78, '#ff7e47');
    sky.addColorStop(1, '#ffb347');
    g.fillStyle = sky;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    // banded setting sun
    const sunX = VIEW_W * 0.5 - (state.skyOffset * 0.35 % 900);
    const sunY = VIEW_H * 0.46;
    g.save();
    g.beginPath(); g.arc(sunX, sunY, 92, 0, Math.PI * 2); g.clip();
    const sunGrad = g.createLinearGradient(0, sunY - 92, 0, sunY + 92);
    sunGrad.addColorStop(0, '#ffe9b8'); sunGrad.addColorStop(1, '#ff5d5d');
    g.fillStyle = sunGrad; g.fillRect(sunX - 92, sunY - 92, 184, 184);
    g.fillStyle = 'rgba(42,20,84,.55)';
    for (let i = 0; i < 4; i++) g.fillRect(sunX - 92, sunY + 18 + i * 20, 184, 5 + i * 2);
    g.restore();
    // clouds, drifting with the bends
    g.fillStyle = 'rgba(255,214,190,.8)';
    for (let i = 0; i < 7; i++) {
      const cx = ((i * 337 - state.skyOffset * (0.5 + i * 0.07)) % (VIEW_W + 360) + VIEW_W + 360) % (VIEW_W + 360) - 180;
      const cy = 52 + (i % 3) * 46;
      for (const [dx, dy, r] of [[0, 0, 34], [38, 6, 26], [-38, 8, 24], [12, -14, 24]]) {
        g.beginPath(); g.ellipse(cx + dx, cy + dy, r * 1.7, r * 0.62, 0, 0, Math.PI * 2); g.fill();
      }
    }
    // two mountain ridges, nearer one darker
    this.ridge(state.skyOffset * 0.9, VIEW_H * 0.52, 74, '#5d2a6e');
    this.ridge(state.skyOffset * 1.7, VIEW_H * 0.575, 52, '#3d1d63');
    // sea glitter at the horizon edges
    g.fillStyle = '#2e7fa8';
    g.fillRect(0, VIEW_H * 0.575, VIEW_W, 7);
    g.fillStyle = 'rgba(255,233,184,.75)';
    for (let i = 0; i < 46; i++) {
      const x = ((i * 173 - state.skyOffset * 2.2) % VIEW_W + VIEW_W) % VIEW_W;
      g.fillRect(x, VIEW_H * 0.575 + 2 + (i % 3) * 2, 16, 2);
    }
  }

  ridge(offset, baseY, amp, colour) {
    const g = this.g;
    g.fillStyle = colour;
    g.beginPath();
    g.moveTo(0, baseY + 40);
    for (let x = 0; x <= VIEW_W; x += 32) {
      const t = (x + offset) * 0.004;
      const y = baseY - Math.abs(Math.sin(t * 1.7) * amp + Math.sin(t * 4.3) * amp * 0.35);
      g.lineTo(x, y);
    }
    g.lineTo(VIEW_W, baseY + 40);
    g.closePath(); g.fill();
  }

  drawRoad(state) {
    const g = this.g;
    const track = this.track;
    const player = state.player;
    const rawPosition = player.z - PLAYER_Z;
    const position = ((rawPosition % track.length) + track.length) % track.length;
    const baseSeg = track.segmentAt(position);
    const basePct = (((position % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
    const playerSeg = track.segmentAt(player.z);
    const playerPct = (((player.z % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
    const playerY = playerSeg.y1 + (playerSeg.y2 - playerSeg.y1) * playerPct;
    const cameraY = CAMERA_HEIGHT + playerY;

    for (const seg of track.segments) seg.karts.length = 0;
    for (const kart of state.karts) {
      if (!kart.isPlayer) track.segmentAt(kart.z).karts.push(kart);
    }

    let maxY = VIEW_H;
    let x = 0;
    let dx = -(baseSeg.curve * basePct);
    const drawn = [];

    for (let n = 0; n < DRAW_DISTANCE; n++) {
      const seg = track.segments[(baseSeg.index + n) % track.segments.length];
      const looped = seg.index < baseSeg.index;
      const camZBase = position - (looped ? track.length : 0);
      const p1 = this.project(x - player.offset * ROAD_HALF, seg.y1 - cameraY, seg.z1 - camZBase);
      x += dx; dx += seg.curve;
      const p2 = this.project(x - player.offset * ROAD_HALF, seg.y2 - cameraY, seg.z2 - camZBase);
      seg.screen1 = p1; seg.screen2 = p2; seg.clipY = maxY;
      seg.fog = 1 - Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DISTANCE, 2));
      if (seg.z1 - camZBase <= CAMERA_DEPTH || p2.y >= p1.y || p2.y >= maxY) continue;
      this.drawSegment(seg, p1, p2, state);
      drawn.push(seg);
      maxY = p1.y;
    }

    // Back to front: scenery, boxes, hazards, rival karts.
    for (let n = drawn.length - 1; n >= 0; n--) {
      const seg = drawn[n];
      for (const sprite of seg.sprites) this.drawScenery(seg, sprite, state);
      for (const box of seg.itemBoxes) {
        if (!box.taken) this.drawItemBox(seg, box, state);
      }
      for (const slick of state.hazards.slicks) {
        if (track.segmentAt(slick.z) === seg) this.drawSlick(seg, slick);
      }
      for (const orb of state.hazards.orbs) {
        if (track.segmentAt(orb.z) === seg) this.drawOrb(seg, orb, state);
      }
      if (state.phase !== 'menu') for (const kart of seg.karts) this.drawRivalKart(seg, kart, state);
      if (seg.fog > 0.02) {
        g.fillStyle = `rgba(255,150,90,${seg.fog * 0.34})`;
        g.fillRect(0, Math.floor(seg.screen2.y), VIEW_W, Math.ceil(seg.screen1.y) - Math.floor(seg.screen2.y));
      }
    }
    this.drawStartArch(state, drawn);
  }

  drawSegment(seg, p1raw, p2raw, state) {
    const g = this.g;
    const p1 = { ...p1raw, y: Math.round(p1raw.y) };
    const p2 = { ...p2raw, y: Math.round(p2raw.y) };
    const pal = zonePalette(seg.zone);
    const band = seg.band;
    g.fillStyle = band ? pal.groundA : pal.groundB;
    g.fillRect(0, p2.y, VIEW_W, p1.y - p2.y);
    // Sunset Cut packed-sand lane inside the bend
    if (seg.cutLane) {
      polygon(g, p1.x - p1.w * 1.66, p1.y, p1.x - p1.w * 0.80, p1.y,
        p2.x - p2.w * 0.80, p2.y, p2.x - p2.w * 1.66, p2.y, band ? '#e8b06a' : '#dfa55c');
      polygon(g, p1.x - p1.w * 0.86, p1.y, p1.x - p1.w * 0.80, p1.y,
        p2.x - p2.w * 0.80, p2.y, p2.x - p2.w * 0.86, p2.y, '#37e0c8');
    }
    const r1 = p1.w * 1.14, r2 = p2.w * 1.14;
    polygon(g, p1.x - r1, p1.y, p1.x + r1, p1.y, p2.x + r2, p2.y, p2.x - r2, p2.y,
      band ? pal.rumbleA : pal.rumbleB);
    polygon(g, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      band ? pal.roadA : pal.roadB);
    if (seg.boostPad) {
      const pulse = 0.5 + Math.sin(state.now * 9 + seg.index) * 0.22;
      g.globalAlpha = pulse;
      for (const laneX of [-0.45, 0.45]) {
        polygon(g, p1.x + p1.w * (laneX - 0.3), p1.y, p1.x + p1.w * (laneX + 0.3), p1.y,
          p2.x + p2.w * (laneX + 0.3), p2.y, p2.x + p2.w * (laneX - 0.3), p2.y, '#37e0c8');
      }
      g.globalAlpha = 1;
    }
    if (band) {
      for (const laneX of [-0.34, 0.34]) {
        const lw1 = p1.w * 0.035, lw2 = p2.w * 0.035;
        polygon(g, p1.x + p1.w * laneX - lw1, p1.y, p1.x + p1.w * laneX + lw1, p1.y,
          p2.x + p2.w * laneX + lw2, p2.y, p2.x + p2.w * laneX - lw2, p2.y, pal.lane);
      }
    }
    if (seg.startLine) {
      const rows = 2, cols = 10;
      for (let r = 0; r < rows; r++) {
        const ya = p2.y + (p1.y - p2.y) * (r / rows);
        const yb = p2.y + (p1.y - p2.y) * ((r + 1) / rows);
        for (let cix = 0; cix < cols; cix++) {
          g.fillStyle = (cix + r) % 2 ? '#14141e' : '#fff8ec';
          const xa = p1.x - p1.w + (2 * p1.w * cix) / cols;
          const xb = p1.x - p1.w + (2 * p1.w * (cix + 1)) / cols;
          g.fillRect(xa, ya, xb - xa + 1, yb - ya + 1);
        }
      }
    }
  }

  drawStartArch(state, drawn) {
    const seg = drawn.find((s) => s.startLine);
    if (!seg) return;
    const g = this.g;
    const p = seg.screen1;
    const halfW = p.w * 1.32;
    const topY = p.y - p.w * 1.55;
    if (topY < -80 || p.w < 26) return;
    g.fillStyle = '#2a1454';
    g.fillRect(p.x - halfW - p.w * 0.07, topY, p.w * 0.14, p.y - topY);
    g.fillRect(p.x + halfW - p.w * 0.07, topY, p.w * 0.14, p.y - topY);
    const bannerH = p.w * 0.34;
    const grad = g.createLinearGradient(p.x - halfW, 0, p.x + halfW, 0);
    grad.addColorStop(0, '#ff4757'); grad.addColorStop(0.5, '#ff8c42'); grad.addColorStop(1, '#a55eea');
    g.fillStyle = grad;
    roundRect(g, p.x - halfW, topY, halfW * 2, bannerH, Math.min(14, bannerH / 3)); g.fill();
    if (bannerH > 17) {
      g.fillStyle = '#fff8ec';
      g.font = `900 ${Math.min(44, bannerH * 0.62)}px Trebuchet MS, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('★ SOLARIS SHORES GP ★', p.x, topY + bannerH / 2 + 1);
      g.textBaseline = 'alphabetic';
    }
    void state;
  }

  drawScenery(seg, sprite, state) {
    const img = this.sprites[sprite.kind];
    const p = seg.screen1;
    const destW = p.scale * SPRITE_WORLD_WIDTH[sprite.kind] * VIEW_W / 2;
    if (destW < 3) return;
    const destH = destW * img.height / img.width;
    const bob = sprite.kind === 'balloon' ? Math.sin(state.now * 0.8 + seg.index) * destH * 0.05 + destH * 0.55 : 0;
    const destX = p.x + p.scale * sprite.offset * ROAD_HALF * VIEW_W / 2 - destW / 2;
    const destY = p.y - destH - bob;
    this.blitClipped(img, destX, destY, destW, destH, seg.clipY);
  }

  drawItemBox(seg, box, state) {
    const g = this.g;
    const p = seg.screen1;
    const size = p.scale * 460 * VIEW_W / 2;
    if (size < 4) return;
    const cx = p.x + p.scale * box.offset * ROAD_HALF * VIEW_W / 2;
    const cy = p.y - size * 0.95 + Math.sin(state.now * 3.2 + seg.index * 0.7 + box.offset * 4) * size * 0.09;
    g.save();
    g.beginPath(); g.rect(0, 0, VIEW_W, seg.clipY); g.clip();
    g.translate(cx, cy);
    g.rotate(Math.sin(state.now * 2.4 + seg.index) * 0.16);
    const grad = g.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#7df9ff'); grad.addColorStop(0.5, '#37e0c8'); grad.addColorStop(1, '#a55eea');
    g.fillStyle = grad;
    roundRect(g, -size / 2, -size / 2, size, size, size * 0.18); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = Math.max(1.5, size * 0.045);
    roundRect(g, -size / 2, -size / 2, size, size, size * 0.18); g.stroke();
    g.fillStyle = '#fff8ec';
    g.font = `900 ${size * 0.66}px Trebuchet MS, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 0, size * 0.04);
    g.restore();
    g.textBaseline = 'alphabetic';
  }

  drawSlick(seg, slick) {
    const g = this.g;
    const p = seg.screen1;
    const w = p.scale * 820 * VIEW_W / 2;
    if (w < 4) return;
    const cx = p.x + p.scale * slick.offset * ROAD_HALF * VIEW_W / 2;
    g.fillStyle = 'rgba(30,16,54,.88)';
    g.beginPath(); g.ellipse(cx, p.y - w * 0.06, w / 2, w * 0.16, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(165,94,234,.8)';
    g.beginPath(); g.ellipse(cx - w * 0.14, p.y - w * 0.1, w * 0.18, w * 0.05, -0.3, 0, Math.PI * 2); g.fill();
  }

  drawOrb(seg, orb, state) {
    const g = this.g;
    const p = seg.screen1;
    const r = Math.max(3, p.scale * 330 * VIEW_W / 2);
    const cx = p.x + p.scale * orb.offset * ROAD_HALF * VIEW_W / 2;
    const cy = p.y - r * 2.1 + Math.sin(state.now * 11) * r * 0.25;
    const glow = g.createRadialGradient(cx, cy, 1, cx, cy, r * 2.4);
    glow.addColorStop(0, 'rgba(255,210,63,.95)'); glow.addColorStop(1, 'rgba(255,140,66,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(cx, cy, r * 2.4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff3b0';
    g.beginPath(); g.arc(cx, cy, r * 0.62, 0, Math.PI * 2); g.fill();
  }

  drawRivalKart(seg, kart, state) {
    const img = this.kartSprites.get(kart.name);
    const p = seg.screen1;
    const destW = p.scale * 900 * VIEW_W / 2;
    if (destW < 5) return;
    const destH = destW * img.height / img.width;
    const destX = p.x + p.scale * kart.offset * ROAD_HALF * VIEW_W / 2;
    const destY = p.y;
    const g = this.g;
    g.save();
    g.beginPath(); g.rect(0, 0, VIEW_W, seg.clipY); g.clip();
    // contact shadow
    g.fillStyle = 'rgba(10,6,26,.4)';
    g.beginPath(); g.ellipse(destX, destY - destH * 0.02, destW * 0.46, destH * 0.09, 0, 0, Math.PI * 2); g.fill();
    if (state.now < kart.boostUntil) this.drawFlames(destX, destY - destH * 0.1, destW, state.now);
    g.translate(destX, destY - destH / 2);
    if (kart.spinUntil > state.now) g.rotate(Math.sin(kart.spinAngle) * 0.9);
    else g.rotate(kart.steerVisual * 0.07);
    g.drawImage(img, -destW / 2, -destH / 2, destW, destH);
    g.restore();
    if (kart.shield) this.drawShield(destX, destY - destH * 0.5, destW * 0.62, state.now);
    if (destW > 64) {
      g.font = `800 ${clamp(destW * 0.13, 11, 19)}px Trebuchet MS, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = 'rgba(20,10,40,.72)';
      const label = kart.name;
      const tw = g.measureText(label).width;
      roundRect(g, destX - tw / 2 - 7, destY - destH - 26, tw + 14, 21, 9); g.fill();
      g.fillStyle = '#fff8ec';
      g.fillText(label, destX, destY - destH - 11);
    }
  }

  drawShield(cx, cy, r, now) {
    const g = this.g;
    const grad = g.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
    grad.addColorStop(0, 'rgba(190,255,248,.30)');
    grad.addColorStop(0.8, 'rgba(55,224,200,.14)');
    grad.addColorStop(1, 'rgba(55,224,200,.5)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(125,249,255,${0.65 + Math.sin(now * 6) * 0.25})`;
    g.lineWidth = 3;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
  }

  drawFlames(cx, baseY, kartW, now) {
    const g = this.g;
    for (const side of [-0.21, 0.21]) {
      const fx = cx + kartW * side;
      const len = kartW * (0.34 + Math.sin(now * 43 + side * 20) * 0.09);
      const grad = g.createLinearGradient(0, baseY, 0, baseY + len);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.4, '#ff8c42'); grad.addColorStop(1, 'rgba(255,71,87,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(fx - kartW * 0.055, baseY);
      g.lineTo(fx + kartW * 0.055, baseY);
      g.lineTo(fx, baseY + len);
      g.closePath(); g.fill();
    }
  }

  blitClipped(img, x, y, w, h, clipY) {
    const g = this.g;
    const visible = clipY - y;
    if (visible <= 0) return;
    if (visible >= h) { g.drawImage(img, x, y, w, h); return; }
    const srcH = img.height * (visible / h);
    g.drawImage(img, 0, 0, img.width, srcH, x, y, w, visible);
  }

  drawPlayerKart(state) {
    if (state.phase === 'menu') return;
    const g = this.g;
    const kart = state.player;
    const img = this.playerSprite;
    const w = 318;
    const h = w * img.height / img.width;
    const shake = state.offRoad && kart.speed > 800 ? Math.sin(state.now * 47) * 4 : 0;
    const bounce = Math.sin(state.now * (6 + kart.speed / MAX_SPEED * 9)) * (kart.speed > 300 ? 2.2 : 0);
    const cx = VIEW_W / 2 - kart.steerVisual * 26 + shake;
    const baseY = VIEW_H - 26 + bounce;
    g.fillStyle = 'rgba(10,6,26,.45)';
    g.beginPath(); g.ellipse(cx, baseY - 4, w * 0.47, 20, 0, 0, Math.PI * 2); g.fill();
    if (state.now < kart.boostUntil) this.drawFlames(cx, baseY - h * 0.1, w, state.now);
    g.save();
    g.translate(cx, baseY - h / 2);
    if (kart.spinUntil > state.now) g.rotate(Math.sin(kart.spinAngle) * 0.95);
    else g.rotate(kart.steerVisual * 0.085 + (kart.drifting ? kart.drifting * 0.1 : 0));
    if (kart.drifting) g.scale(1, 0.985);
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
    if (kart.shield) this.drawShield(cx, baseY - h * 0.52, w * 0.64, state.now);
  }

  drawParticles(state) {
    const g = this.g;
    for (const p of state.particles) {
      g.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      g.fillStyle = p.colour;
      if (p.shape === 'rect') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        g.restore();
      } else {
        g.beginPath(); g.arc(p.x, p.y, p.size, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  // --------------------------------------------------------------------- HUD
  panel(x, y, w, h, alpha = 0.88) {
    const g = this.g;
    g.fillStyle = `rgba(24,12,48,${alpha})`;
    roundRect(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = 'rgba(255,179,71,.55)'; g.lineWidth = 2;
    roundRect(g, x, y, w, h, 14); g.stroke();
  }

  drawHud(state) {
    const g = this.g;
    const player = state.player;
    const place = state.standings.indexOf(player) + 1;

    // position + lap + clock, top left
    this.panel(18, 16, 252, 118);
    g.textAlign = 'left';
    g.fillStyle = '#ffb347';
    g.font = '900 58px Trebuchet MS, sans-serif';
    g.fillText(ordinal(place), 34, 76);
    g.fillStyle = '#fff8ec';
    g.font = '800 24px Trebuchet MS, sans-serif';
    g.fillText(`/ 8`, 34 + g.measureText(ordinal(place)).width + 58, 76);
    g.font = '900 27px Trebuchet MS, sans-serif';
    g.fillStyle = player.lap >= TOTAL_LAPS ? '#ffd23f' : '#7df9ff';
    g.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 112);
    g.fillStyle = '#ffd9a0';
    g.font = '700 21px Trebuchet MS, sans-serif';
    g.textAlign = 'right';
    g.fillText(formatTime(state.raceTime), 254, 112);
    g.textAlign = 'left';

    // standings tower, top right
    this.panel(VIEW_W - 212, 16, 194, 8 * 27 + 16);
    g.font = '800 19px Trebuchet MS, sans-serif';
    state.standings.forEach((kart, i) => {
      const y = 46 + i * 27;
      if (kart.isPlayer) {
        g.fillStyle = 'rgba(255,140,66,.35)';
        roundRect(g, VIEW_W - 204, y - 20, 178, 25, 8); g.fill();
      }
      g.fillStyle = kart.body;
      roundRect(g, VIEW_W - 196, y - 15, 16, 16, 4); g.fill();
      g.fillStyle = kart.isPlayer ? '#fff8ec' : '#e8ddff';
      g.fillText(`${i + 1}  ${kart.name}`, VIEW_W - 170, y);
      if (kart.finishedAt !== null) {
        g.fillStyle = '#ffd23f'; g.textAlign = 'right';
        g.fillText('FIN', VIEW_W - 34, y); g.textAlign = 'left';
      }
    });

    this.drawMinimap(state);
    this.drawSpeedo(state);
    this.drawItemSlot(state);

    if (state.banner && state.now < state.banner.until) {
      const t = clamp((state.banner.until - state.now) / 0.4, 0, 1);
      g.save();
      g.globalAlpha = t;
      g.textAlign = 'center';
      g.font = '900 54px Trebuchet MS, sans-serif';
      g.lineWidth = 9; g.strokeStyle = 'rgba(24,12,48,.85)';
      g.strokeText(state.banner.text, VIEW_W / 2, 168);
      g.fillStyle = state.banner.colour || '#ffd23f';
      g.fillText(state.banner.text, VIEW_W / 2, 168);
      if (state.banner.sub) {
        g.font = '800 24px Trebuchet MS, sans-serif';
        g.lineWidth = 6;
        g.strokeText(state.banner.sub, VIEW_W / 2, 204);
        g.fillStyle = '#fff8ec';
        g.fillText(state.banner.sub, VIEW_W / 2, 204);
      }
      g.restore();
    }
  }

  drawMinimap(state) {
    const g = this.g;
    const box = { x: 18, y: VIEW_H - 216, w: 196, h: 196 };
    this.panel(box.x, box.y, box.w, box.h, 0.74);
    const pts = this.track.minimap;
    const px = (p) => box.x + 18 + p.x * (box.w - 36);
    const py = (p) => box.y + 18 + p.y * (box.h - 36);
    g.strokeStyle = 'rgba(255,248,236,.9)';
    g.lineWidth = 7; g.lineJoin = 'round';
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(px(p), py(p)) : g.lineTo(px(p), py(p))));
    g.closePath(); g.stroke();
    g.strokeStyle = '#5a5f73'; g.lineWidth = 4;
    g.beginPath();
    pts.forEach((p, i) => (i === 0 ? g.moveTo(px(p), py(p)) : g.lineTo(px(p), py(p))));
    g.closePath(); g.stroke();
    const start = this.track.minimapPoint(this.track.startIndex * SEG_LEN);
    g.fillStyle = '#14141e';
    g.fillRect(px(start) - 5, py(start) - 5, 10, 10);
    g.fillStyle = '#fff8ec';
    g.fillRect(px(start) - 5, py(start) - 5, 5, 5);
    g.fillRect(px(start), py(start), 5, 5);
    for (const kart of state.karts) {
      const p = this.track.minimapPoint(kart.z);
      g.fillStyle = kart.body;
      g.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(20,10,40,.8)';
      g.lineWidth = kart.isPlayer ? 3 : 1.5;
      g.beginPath(); g.arc(px(p), py(p), kart.isPlayer ? 7 : 5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    g.fillStyle = '#ffd9a0';
    g.font = '800 15px Trebuchet MS, sans-serif';
    g.textAlign = 'left';
    g.fillText('SOLARIS SHORES', box.x + 14, box.y + 24);
  }

  drawSpeedo(state) {
    const g = this.g;
    const kart = state.player;
    const kmh = Math.round((kart.speed / BOOST_SPEED) * 168);
    const cx = VIEW_W - 118, cy = VIEW_H - 130;
    this.panel(VIEW_W - 226, VIEW_H - 196, 208, 176, 0.74);
    g.strokeStyle = 'rgba(255,248,236,.28)'; g.lineWidth = 13; g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy + 16, 57, Math.PI * 0.78, Math.PI * 2.22); g.stroke();
    const frac = clamp(kart.speed / BOOST_SPEED, 0, 1);
    g.strokeStyle = state.now < kart.boostUntil ? '#ff8c42' : '#37e0c8';
    g.beginPath(); g.arc(cx, cy + 16, 57, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * frac)); g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#fff8ec';
    g.font = '900 42px Trebuchet MS, sans-serif';
    g.fillText(String(kmh), cx, cy + 32);
    g.font = '800 16px Trebuchet MS, sans-serif';
    g.fillStyle = '#ffd9a0';
    g.fillText('km/h', cx, cy + 52);
    // drift charge bar
    const charge = clamp(kart.driftCharge / 1.1, 0, 1);
    g.fillStyle = 'rgba(255,248,236,.2)';
    roundRect(g, VIEW_W - 206, VIEW_H - 52, 168, 13, 6); g.fill();
    if (charge > 0) {
      g.fillStyle = charge >= 0.5 ? '#ffd23f' : '#7df9ff';
      roundRect(g, VIEW_W - 206, VIEW_H - 52, 168 * charge, 13, 6); g.fill();
    }
    g.fillStyle = '#ffd9a0'; g.font = '800 14px Trebuchet MS, sans-serif';
    g.fillText(kart.drifting ? 'DRIFT — release for turbo!' : 'DRIFT', cx, VIEW_H - 60);
    g.textAlign = 'left';
  }

  drawItemSlot(state) {
    const g = this.g;
    const kart = state.player;
    const x = 310, y = VIEW_H - 112;
    this.panel(x, y, 128, 96, 0.66);
    g.textAlign = 'center';
    let itemKey = kart.item;
    if (kart.itemRoulette > 0) {
      const keys = Object.keys(ITEMS);
      itemKey = keys[Math.floor(state.now * 14) % keys.length];
    }
    if (itemKey) {
      const item = ITEMS[itemKey];
      g.fillStyle = item.colour;
      g.font = '900 52px Trebuchet MS, sans-serif';
      g.fillText(item.glyph, x + 64, y + 58);
      g.fillStyle = '#fff8ec';
      g.font = '800 15px Trebuchet MS, sans-serif';
      g.fillText(kart.itemRoulette > 0 ? '···' : item.name, x + 64, y + 84);
    } else {
      g.fillStyle = 'rgba(255,248,236,.4)';
      g.font = '900 40px Trebuchet MS, sans-serif';
      g.fillText('?', x + 64, y + 56);
      g.font = '800 14px Trebuchet MS, sans-serif';
      g.fillText('grab a ? box', x + 64, y + 84);
    }
    g.fillStyle = '#ffd9a0';
    g.font = '800 14px Trebuchet MS, sans-serif';
    g.fillText('SPACE', x + 64, y - 8);
    g.textAlign = 'left';
  }

  drawCountdown(state) {
    const g = this.g;
    const n = Math.ceil(state.countdown);
    g.textAlign = 'center';
    if (state.countdown > 0) {
      const frac = state.countdown - Math.floor(state.countdown);
      const scale = 1 + frac * 0.35;
      g.save();
      g.translate(VIEW_W / 2, 300);
      g.scale(scale, scale);
      g.font = '900 150px Trebuchet MS, sans-serif';
      g.lineWidth = 16; g.strokeStyle = 'rgba(24,12,48,.9)';
      g.strokeText(String(n), 0, 52);
      g.fillStyle = '#ffd23f';
      g.fillText(String(n), 0, 52);
      g.restore();
      g.font = '800 22px Trebuchet MS, sans-serif';
      g.fillText('Hold W to launch · SHIFT + steer to drift · SPACE for items', VIEW_W / 2, 452);
    }
    g.textAlign = 'left';
  }

  drawPaused() {
    const g = this.g;
    g.fillStyle = 'rgba(16,8,36,.55)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.fillStyle = '#fff8ec';
    g.font = '900 64px Trebuchet MS, sans-serif';
    g.fillText('PAUSED', VIEW_W / 2, 330);
    g.font = '800 24px Trebuchet MS, sans-serif';
    g.fillStyle = '#ffd9a0';
    g.fillText('P to resume · R to reset to the track · M to mute', VIEW_W / 2, 378);
    g.textAlign = 'left';
  }

  drawResults(state) {
    const g = this.g;
    const place = state.standings.indexOf(state.player) + 1;
    g.fillStyle = 'rgba(16,8,36,.45)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    this.panel(VIEW_W / 2 - 300, 84, 600, 520, 0.88);
    g.textAlign = 'center';
    g.fillStyle = '#ffd23f';
    g.font = '900 58px Trebuchet MS, sans-serif';
    g.fillText(place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(place).toUpperCase()}`, VIEW_W / 2, 162);
    g.fillStyle = '#fff8ec';
    g.font = '800 23px Trebuchet MS, sans-serif';
    g.fillText(`Race time ${formatTime(state.player.finishedAt)} · Best lap ${formatTime(state.player.bestLap)}`, VIEW_W / 2, 200);
    g.font = '800 24px Trebuchet MS, sans-serif';
    state.standings.forEach((kart, i) => {
      const y = 252 + i * 40;
      if (kart.isPlayer) {
        g.fillStyle = 'rgba(255,140,66,.4)';
        roundRect(g, VIEW_W / 2 - 262, y - 28, 524, 36, 10); g.fill();
      }
      g.fillStyle = kart.body;
      roundRect(g, VIEW_W / 2 - 246, y - 22, 24, 24, 6); g.fill();
      g.fillStyle = '#fff8ec';
      g.textAlign = 'left';
      g.fillText(`${i + 1}.  ${kart.name}`, VIEW_W / 2 - 206, y);
      g.textAlign = 'right';
      g.fillStyle = '#ffd9a0';
      g.fillText(kart.finishedAt !== null ? formatTime(kart.finishedAt) : `+${((state.standings[0].progress - kart.progress) / MAX_SPEED).toFixed(1)}s`, VIEW_W / 2 + 246, y);
      g.textAlign = 'center';
    });
    g.fillStyle = '#7df9ff';
    g.font = '900 26px Trebuchet MS, sans-serif';
    g.fillText('Press ENTER to race again', VIEW_W / 2, 580);
    g.textAlign = 'left';
  }

  drawMenu(state) {
    const g = this.g;
    g.fillStyle = 'rgba(16,8,36,.34)';
    g.fillRect(0, 0, VIEW_W, VIEW_H);
    g.textAlign = 'center';
    g.font = '900 96px Trebuchet MS, sans-serif';
    g.lineWidth = 15; g.strokeStyle = 'rgba(24,12,48,.92)';
    g.strokeText('SOLARIS SHORES GP', VIEW_W / 2, 150);
    const grad = g.createLinearGradient(0, 70, 0, 160);
    grad.addColorStop(0, '#ffe9b8'); grad.addColorStop(0.55, '#ffb347'); grad.addColorStop(1, '#ff5d5d');
    g.fillStyle = grad;
    g.fillText('SOLARIS SHORES GP', VIEW_W / 2, 150);
    g.font = '800 27px Trebuchet MS, sans-serif';
    g.lineWidth = 7;
    g.strokeText('8 karts · 3 laps · items, drifts and one sneaky shortcut', VIEW_W / 2, 196);
    g.fillStyle = '#fff8ec';
    g.fillText('8 karts · 3 laps · items, drifts and one sneaky shortcut', VIEW_W / 2, 196);

    // the grid, posed under the title
    const defs = state.racerDefs;
    defs.forEach((def, i) => {
      const img = this.kartSprites.get(def.name);
      const w = i === 0 ? 252 : 208;
      const h = w * img.height / img.width;
      const cx = VIEW_W / 2 + (i - 3.5) * 148;
      const baseY = 468 + (i % 2) * 26;
      g.fillStyle = 'rgba(10,6,26,.4)';
      g.beginPath(); g.ellipse(cx, baseY, w * 0.46, 15, 0, 0, Math.PI * 2); g.fill();
      g.drawImage(img, cx - w / 2, baseY - h, w, h);
      g.fillStyle = '#fff8ec';
      g.font = '900 19px Trebuchet MS, sans-serif';
      g.fillText(i === 0 ? 'YOU' : def.name, cx, baseY + 30);
    });

    // colour picker
    g.font = '800 21px Trebuchet MS, sans-serif';
    g.fillStyle = '#ffd9a0';
    g.fillText('Pick your colours (← → or click):', VIEW_W / 2, 548);
    state.colourChoices.forEach((def, i) => {
      const cx = VIEW_W / 2 + (i - (state.colourChoices.length - 1) / 2) * 64;
      g.fillStyle = def.body;
      g.strokeStyle = i === state.colourIndex ? '#ffffff' : 'rgba(255,255,255,.35)';
      g.lineWidth = i === state.colourIndex ? 5 : 2;
      g.beginPath(); g.arc(cx, 586, 22, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = def.trim;
      g.beginPath(); g.arc(cx, 586, 9, 0, Math.PI * 2); g.fill();
    });

    const pulse = 0.75 + Math.sin(state.now * 4) * 0.25;
    g.globalAlpha = pulse;
    g.fillStyle = '#ffd23f';
    g.font = '900 36px Trebuchet MS, sans-serif';
    g.fillText('▶  CLICK OR PRESS ENTER TO RACE', VIEW_W / 2, 656);
    g.globalAlpha = 1;
    g.fillStyle = '#fff8ec';
    g.font = '700 20px Trebuchet MS, sans-serif';
    g.fillText('WASD / arrows drive · SHIFT drift (release = mini-turbo) · SPACE item · find the Sunset Cut inside the last bend', VIEW_W / 2, 692);
    g.textAlign = 'left';
  }
}

function polygon(g, x1, y1, x2, y2, x3, y3, x4, y4, colour) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(x3, y3); g.lineTo(x4, y4);
  g.closePath(); g.fill();
}
