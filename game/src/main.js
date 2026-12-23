// main.js — Solaris Shores GP game loop: states, input, laps, items in play,
// particles and the staged screenshot scenes (?shot=grid|race|drift|finish).

import { Track, SEG_LEN, TOTAL_LAPS, clamp, makeRng } from './track.js';
import { Kart, RACER_DEFS, drivePlayer, driveAi, resolveContacts, standings, MAX_SPEED } from './karts.js';
import { Hazards, rollItem, ITEMS } from './items.js';
import { Renderer, VIEW_W, VIEW_H } from './render.js';
import { KartAudio } from './audio.js';

const COLOUR_CHOICES = [
  { body: '#ff4757', trim: '#ffe9b8', helmet: '#fff4e0' },
  { body: '#3742fa', trim: '#ffd23f', helmet: '#37e0c8' },
  { body: '#2ed573', trim: '#0d5c31', helmet: '#ff4757' },
  { body: '#a55eea', trim: '#ffd23f', helmet: '#fff4e0' },
  { body: '#ff8c42', trim: '#2a1454', helmet: '#37e0c8' },
  { body: '#ff6bca', trim: '#7a1450', helmet: '#ffd23f' },
];
const AI_SKILLS = [1.03, 1.02, 1.01, 1.0, 0.99, 0.978, 0.965];

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.track = new Track();
    this.renderer = new Renderer(this.canvas, this.track, RACER_DEFS);
    this.audio = new KartAudio();
    this.rng = makeRng(987654321);
    this.hazards = new Hazards();
    this.particles = [];
    this.input = { gas: false, brake: false, left: false, right: false, drift: false };
    this.colourIndex = 0;
    this.colourChoices = COLOUR_CHOICES;
    this.racerDefs = RACER_DEFS;
    this.phase = 'menu';
    this.now = 0;
    this.raceTime = 0;
    this.countdown = 0;
    this.skyOffset = 0;
    this.banner = null;
    this.flash = 0;
    this.offRoad = false;
    this.frozen = false;
    this.lastBumpAt = -9;
    this.buildField();
    this.placeOnGrid();
    this.player.z = this.startZ + this.track.length * 0.09;
    this.player.progress = this.player.z;
    this.player.offset = 0;
    this.bindInput();
    this.applyShotParam();
    this.lastFrame = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  buildField() {
    this.player = new Kart(RACER_DEFS[0], true, 1);
    this.karts = [this.player];
    for (let i = 1; i < RACER_DEFS.length; i++) {
      this.karts.push(new Kart(RACER_DEFS[i], false, AI_SKILLS[i - 1]));
    }
    this.renderer.setPlayerColours(COLOUR_CHOICES[this.colourIndex]);
    this.standings = standings(this.karts);
  }

  get startZ() { return this.track.startIndex * SEG_LEN + SEG_LEN / 2; }

  placeOnGrid() {
    // Player starts sixth of eight: five rivals to chase, two mirrors full.
    const order = [this.karts[1], this.karts[2], this.karts[3], this.karts[4],
      this.karts[5], this.player, this.karts[6], this.karts[7]];
    order.forEach((kart, slot) => {
      const row = Math.floor(slot / 2);
      const col = slot % 2 === 0 ? -0.4 : 0.4;
      kart.resetForGrid(this.startZ - 1700 - row * 1280 - (slot % 2) * 160, col);
      kart.lapStartedAt = 0;
    });
    this.hazards.clear();
    this.particles.length = 0;
    for (const seg of this.track.segments) {
      for (const box of seg.itemBoxes) { box.taken = false; box.respawnAt = 0; }
    }
    this.raceTime = 0;
    this.standings = standings(this.karts);
  }

  startRace() {
    this.placeOnGrid();
    this.phase = 'countdown';
    this.countdown = 3.4;
    this.countBeeped = 4;
    this.banner = null;
    this.audio.unlock();
  }

  bindInput() {
    const keyMap = {
      ArrowUp: 'gas', KeyW: 'gas',
      ArrowDown: 'brake', KeyS: 'brake',
      ArrowLeft: 'left', KeyA: 'left',
      ArrowRight: 'right', KeyD: 'right',
      ShiftLeft: 'drift', ShiftRight: 'drift', KeyK: 'drift',
    };
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      this.audio.unlock();
      if (keyMap[e.code]) this.input[keyMap[e.code]] = true;
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'KeyJ') this.usePlayerItem();
      if (e.code === 'Enter') {
        if (this.phase === 'menu' || this.phase === 'finished') this.startRace();
      }
      if (this.phase === 'menu' && (e.code === 'ArrowLeft' || e.code === 'KeyA')) this.cycleColour(-1);
      if (this.phase === 'menu' && (e.code === 'ArrowRight' || e.code === 'KeyD')) this.cycleColour(1);
      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (this.phase === 'racing') this.phase = 'paused';
        else if (this.phase === 'paused') this.phase = 'racing';
      }
      if (e.code === 'KeyM') {
        this.audio.muted = !this.audio.muted;
        this.showBanner(this.audio.muted ? 'SOUND OFF' : 'SOUND ON', '', '#7df9ff', 1.1);
      }
      if (e.code === 'KeyR' && this.phase === 'racing') {
        this.player.offset = 0;
        this.player.speed *= 0.45;
        this.player.drifting = 0;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (keyMap[e.code]) this.input[keyMap[e.code]] = false;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      const rect = this.canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * VIEW_W / rect.width;
      const y = (e.clientY - rect.top) * VIEW_H / rect.height;
      if (this.phase === 'menu') {
        const hit = COLOUR_CHOICES.findIndex((_, i) => {
          const cx = VIEW_W / 2 + (i - (COLOUR_CHOICES.length - 1) / 2) * 64;
          return Math.hypot(x - cx, y - 586) < 30;
        });
        if (hit >= 0) { this.colourIndex = hit; this.applyColour(); return; }
        this.startRace();
      } else if (this.phase === 'finished') {
        this.startRace();
      }
    });
    const touch = (id, prop, action) => {
      const el = document.getElementById(id);
      if (!el) return;
      const on = (e) => { e.preventDefault(); this.audio.unlock(); if (action) action(); else this.input[prop] = true; };
      const off = (e) => { e.preventDefault(); if (!action) this.input[prop] = false; };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointerleave', off);
      el.addEventListener('pointercancel', off);
    };
    touch('touch-left', 'left');
    touch('touch-right', 'right');
    touch('touch-gas', 'gas');
    touch('touch-brake', 'brake');
    touch('touch-drift', 'drift');
    touch('touch-item', null, () => this.usePlayerItem());
  }

  cycleColour(dir) {
    this.colourIndex = (this.colourIndex + dir + COLOUR_CHOICES.length) % COLOUR_CHOICES.length;
    this.applyColour();
  }

  applyColour() {
    const choice = COLOUR_CHOICES[this.colourIndex];
    Object.assign(this.player, choice);
    this.renderer.setPlayerColours(choice);
  }

  showBanner(text, sub = '', colour = '#ffd23f', seconds = 2.1) {
    this.banner = { text, sub, colour, until: this.now + seconds };
  }

  usePlayerItem() {
    if (this.phase !== 'racing') return;
    this.useItem(this.player, []);
  }

  useItem(kart, events) {
    if (!kart.item || kart.itemRoulette > 0) return;
    const item = kart.item;
    kart.item = null;
    if (item === 'comet') {
      kart.boostUntil = Math.max(kart.boostUntil, this.now + 2.4);
      events.push({ type: 'boost', kart });
    } else if (item === 'shield') {
      kart.shield = true;
      events.push({ type: 'shieldUp', kart });
    } else if (item === 'ink') {
      this.hazards.dropSlick(kart, this.now);
      events.push({ type: 'ink', kart });
    } else if (item === 'orb') {
      const ahead = this.standings.filter((k) => k !== kart && k.progress > kart.progress);
      const target = ahead.length ? ahead[ahead.length - 1] : null;
      if (target) {
        this.hazards.launchOrb(kart, target);
        events.push({ type: 'orb', kart, target });
      } else {
        kart.boostUntil = Math.max(kart.boostUntil, this.now + 1.2);
        events.push({ type: 'boost', kart });
      }
    }
    if (kart.isPlayer) this.announceItem(item);
  }

  announceItem(itemKey) {
    const item = ITEMS[itemKey];
    if (itemKey === 'comet') this.audio.boost();
    else if (itemKey === 'shield') this.audio.shieldUp();
    else this.audio.blip(520, 0.16, 'square', 0.05, 760);
    this.showBanner(`${item.glyph} ${item.name.toUpperCase()}`, item.blurb, item.colour, 1.5);
  }

  frame(timestamp) {
    const dt = clamp((timestamp - this.lastFrame) / 1000, 0, 1 / 20);
    this.lastFrame = timestamp;
    if (!this.frozen) {
      this.now += dt;
      this.update(dt);
    } else {
      this.now += dt * 0.12;   // staged shots still shimmer, nothing moves
    }
    this.renderer.render(this);
    requestAnimationFrame((t) => this.frame(t));
  }

  update(dt) {
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.updateParticles(dt);
    if (this.phase === 'menu' || this.phase === 'paused') {
      this.audio.setEngine(0, false);
      return;
    }
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n < this.countBeeped && n >= 1) { this.countBeeped = n; this.audio.countBeep(false); }
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.audio.countBeep(true);
        this.showBanner('GO!', 'First to the arch after 3 laps', '#2ed573', 1.4);
        this.flash = 0.7;
        for (const kart of this.karts) kart.lapStartedAt = 0;
      }
      this.audio.setEngine(this.input.gas ? 0.45 : 0.12, true);
      return;
    }

    // racing or finished (field keeps circulating behind the results)
    this.raceTime += dt;
    const events = [];
    const playerSeg = this.track.segmentAt(this.player.z);
    const playerInput = this.phase === 'finished'
      ? { gas: true, brake: false, left: playerSeg.curve > 1.5, right: playerSeg.curve < -1.5, drift: false }
      : this.input;
    const drive = drivePlayer(this.player, playerInput, playerSeg, dt, this.now, events);
    this.offRoad = drive.offRoad;
    if (drive.onCut && this.player.speed > MAX_SPEED * 0.5 && !this.cutAnnounced) {
      this.cutAnnounced = true;
      this.showBanner('✂ THE SUNSET CUT!', 'Shorter line — hold it!', '#37e0c8', 1.8);
      this.audio.lap();
    }
    if (!drive.onCut) this.cutAnnounced = false;

    for (const kart of this.karts) {
      if (kart.isPlayer) continue;
      driveAi(kart, this.track, this.karts, dt, this.now, this.player.progress,
        this.rng, events, (k, ev) => this.useItem(k, ev));
    }
    resolveContacts(this.karts, this.track.length, this.now, events);

    for (const hitKart of this.hazards.update(dt, this.track.length)) {
      hitKart.takeHit(this.now, events);
    }
    for (const kart of this.karts) {
      if (kart.speed > 1500 && this.hazards.slickVictim(kart, this.now, this.track.length)) {
        kart.takeHit(this.now, events);
      }
      this.collectPickups(kart, events);
      this.trackLap(kart, events);
      if (kart.itemRoulette > 0) {
        kart.itemRoulette -= dt;
        if (kart.itemRoulette <= 0 && kart.pendingItem) {
          kart.item = kart.pendingItem;
          kart.pendingItem = null;
          if (!kart.isPlayer) kart.aiItemAt = this.now + 1.6 + this.rng() * 4.5;
          else {
            this.audio.pickup();
            this.showBanner(`${ITEMS[kart.item].glyph} ${ITEMS[kart.item].name.toUpperCase()}`,
              'SPACE to use it', ITEMS[kart.item].colour, 1.4);
          }
        }
      }
    }
    this.respawnBoxes();
    this.standings = standings(this.karts);
    this.skyOffset += playerSeg.curve * (this.player.speed / MAX_SPEED) * dt * 30;
    this.spawnDriveParticles(dt);
    this.handleEvents(events);
    this.audio.setEngine(clamp(this.player.speed / MAX_SPEED, 0, 1.25),
      this.phase === 'racing' || this.phase === 'finished');
  }

  collectPickups(kart, events) {
    const seg = this.track.segmentAt(kart.z);
    if (seg.boostPad && Math.abs(kart.offset) < 0.85 && kart.speed > 2000) {
      if (this.now >= kart.boostUntil - 0.05 && kart.isPlayer) {
        this.audio.boost();
        this.flash = Math.max(this.flash, 0.35);
      }
      kart.boostUntil = Math.max(kart.boostUntil, this.now + 0.95);
    }
    if (kart.item || kart.itemRoulette > 0) return;
    for (const box of seg.itemBoxes) {
      if (box.taken || Math.abs(kart.offset - box.offset) > 0.30) continue;
      box.taken = true;
      box.respawnAt = this.now + 7;
      const place = this.standings.indexOf(kart) + 1;
      kart.pendingItem = rollItem(place, this.rng);
      kart.itemRoulette = 0.75;
      events.push({ type: 'pickup', kart });
      break;
    }
  }

  respawnBoxes() {
    for (const seg of this.track.segments) {
      for (const box of seg.itemBoxes) {
        if (box.taken && this.now >= box.respawnAt) box.taken = false;
      }
    }
  }

  trackLap(kart, events) {
    const raceDistance = kart.progress - this.startZ;
    const lap = clamp(Math.floor(raceDistance / this.track.length) + 1, 1, TOTAL_LAPS);
    if (lap > kart.lap) {
      const lapTime = this.raceTime - kart.lapStartedAt;
      if (kart.lapStartedAt > 0 || kart.lap > 1) {
        kart.bestLap = kart.bestLap === null ? lapTime : Math.min(kart.bestLap, lapTime);
      }
      kart.lapStartedAt = this.raceTime;
      kart.lap = lap;
      if (kart.isPlayer && this.phase === 'racing') {
        this.audio.lap();
        if (lap === TOTAL_LAPS) this.showBanner('🏁 FINAL LAP!', 'Bring it home', '#ffd23f', 2.2);
        else this.showBanner(`LAP ${lap}`, `Best ${kart.bestLap ? kart.bestLap.toFixed(1) + 's' : '—'}`, '#7df9ff', 1.8);
      }
    }
    if (kart.finishedAt === null && raceDistance >= TOTAL_LAPS * this.track.length) {
      kart.finishedAt = this.raceTime;
      const finalLap = this.raceTime - kart.lapStartedAt;
      kart.bestLap = kart.bestLap === null ? finalLap : Math.min(kart.bestLap, finalLap);
      events.push({ type: 'finish', kart });
      if (kart.isPlayer && this.phase === 'racing') {
        this.phase = 'finished';
        this.audio.fanfare();
        this.confettiBurst();
      }
    }
  }

  handleEvents(events) {
    for (const ev of events) {
      if (ev.type === 'spin') {
        if (ev.kart.isPlayer) {
          this.audio.spin();
          this.showBanner('💫 SPUN OUT!', 'Shake it off — gas, gas, gas', '#ff6bca', 1.6);
        }
        this.starBurst(ev.kart);
      } else if (ev.type === 'shieldPop') {
        if (ev.kart.isPlayer) {
          this.audio.shieldUp();
          this.showBanner('◍ SHIELD POPPED!', 'It took the hit for you', '#37e0c8', 1.5);
        }
      } else if (ev.type === 'miniTurbo' && ev.kart.isPlayer) {
        this.audio.boost();
        this.flash = Math.max(this.flash, 0.3);
      } else if (ev.type === 'bump' && ev.kart.isPlayer && this.now - this.lastBumpAt > 0.5) {
        this.lastBumpAt = this.now;
        this.audio.bump();
      }
    }
  }

  spawnDriveParticles(dt) {
    const kart = this.player;
    const cx = VIEW_W / 2 - kart.steerVisual * 26;
    if (kart.drifting !== 0 && kart.speed > 3000) {
      const charged = kart.driftCharge > 0.55;
      for (let i = 0; i < 3; i++) {
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 240, y: VIEW_H - 42 + Math.random() * 16,
          vx: -kart.drifting * (60 + Math.random() * 130), vy: -30 - Math.random() * 70,
          life: 0.5, maxLife: 0.5, size: charged ? 5 : 8,
          colour: charged ? '#ffd23f' : 'rgba(240,240,255,.85)', shape: 'dot', rot: 0,
        });
      }
    }
    if (this.offRoad && kart.speed > 2500 && Math.random() < dt * 40) {
      this.particles.push({
        x: cx + (Math.random() - 0.5) * 260, y: VIEW_H - 36,
        vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 90,
        life: 0.65, maxLife: 0.65, size: 7 + Math.random() * 8,
        colour: 'rgba(242,200,121,.8)', shape: 'dot', rot: 0,
      });
    }
    if (this.now < kart.boostUntil && Math.random() < dt * 55) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.particles.push({
        x: VIEW_W / 2 + side * (180 + Math.random() * 420), y: Math.random() * VIEW_H * 0.8,
        vx: side * 240, vy: 520, life: 0.32, maxLife: 0.32,
        size: 3, colour: 'rgba(255,233,184,.9)', shape: 'dot', rot: 0,
      });
    }
  }

  starBurst(kart) {
    if (!kart.isPlayer) return;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      this.particles.push({
        x: VIEW_W / 2, y: VIEW_H - 190,
        vx: Math.cos(a) * 190, vy: Math.sin(a) * 130 - 60,
        life: 0.8, maxLife: 0.8, size: 5, colour: '#ffd23f', shape: 'dot', rot: 0,
      });
    }
  }

  confettiBurst() {
    const cols = ['#ff4757', '#ffd23f', '#37e0c8', '#ff6bca', '#2ed573', '#7df9ff'];
    for (let i = 0; i < 170; i++) {
      this.particles.push({
        x: Math.random() * VIEW_W, y: -30 - Math.random() * 260,
        vx: (Math.random() - 0.5) * 130, vy: 130 + Math.random() * 190,
        life: 3.4, maxLife: 3.4, size: 9 + Math.random() * 8,
        colour: cols[i % cols.length], shape: 'rect', rot: Math.random() * 6.28,
      });
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.shape === 'rect') { p.rot += dt * 5; p.vy += 60 * dt; }
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  // ------------------------------------------------------- screenshot staging
  applyShotParam() {
    const params = new URLSearchParams(location.search);
    const shot = params.get('shot');
    if (!shot) return;
    this.frozen = true;
    const L = this.track.length;
    const place = (kart, z, offset, speed) => {
      kart.z = z; kart.progress = z; kart.offset = offset; kart.speed = speed;
    };
    if (shot === 'grid') {
      this.placeOnGrid();
      this.phase = 'countdown';
      this.countdown = 2.35;
      this.now = 12;
    } else if (shot === 'race') {
      // Lap 2 in the crystal canyon, third place, boxes ahead, shield up.
      this.phase = 'racing';
      this.now = 40;
      this.raceTime = 47.3;
      const base = this.startZ + L + L * 0.362;
      place(this.player, base, 0.18, 10800);
      this.player.lap = 2;
      this.player.item = 'comet';
      this.player.shield = true;
      this.player.steerVisual = -0.4;
      place(this.karts[1], base + 2300, 0.48, 10600);
      place(this.karts[2], base + 5400, -0.38, 10400);
      this.karts[1].lap = 2; this.karts[2].lap = 2;
      place(this.karts[3], base - 1900, -0.5, 10200);
      place(this.karts[4], base - 3400, 0.45, 10000);
      place(this.karts[5], base - 5200, -0.1, 9900);
      place(this.karts[6], base - 7200, 0.2, 9700);
      place(this.karts[7], base - 9400, -0.3, 9500);
      for (const k of this.karts) k.lap = 2;
      this.hazards.slicks.push({ z: base + 4300, offset: -0.55, owner: this.karts[2], bornAt: 0 });
      this.showBanner('LAP 2', 'Crystal canyon — mind the ink!', '#7df9ff', 99);
      this.banner.until = this.now + 99;
    } else if (shot === 'drift') {
      // Final lap on the shore: full-lock drift, turbo flames, rival alongside.
      this.phase = 'racing';
      this.now = 80;
      this.raceTime = 88.6;
      const base = this.startZ + 2 * L + L * 0.115;
      place(this.player, base, 0.42, 12400);
      this.player.lap = 3;
      this.player.drifting = 1;
      this.player.driftCharge = 0.92;
      this.player.steerVisual = 0.95;
      this.player.boostUntil = this.now + 2;
      this.player.item = 'orb';
      place(this.karts[1], base + 2300, -0.3, 11000);
      place(this.karts[3], base + 1500, -0.48, 11200);
      this.karts[3].steerVisual = 0.7;
      place(this.karts[2], base - 2100, 0.5, 10400);
      place(this.karts[4], base - 3900, -0.4, 10100);
      place(this.karts[5], base - 6100, 0.1, 9900);
      place(this.karts[6], base - 8300, -0.2, 9700);
      place(this.karts[7], base - 10600, 0.3, 9500);
      for (const k of this.karts) k.lap = 3;
      for (let i = 0; i < 46; i++) {
        this.particles.push({
          x: VIEW_W / 2 + (Math.random() - 0.5) * 300, y: VIEW_H - 40 - Math.random() * 46,
          vx: -160, vy: -60, life: 0.5, maxLife: 0.5,
          size: 3 + Math.random() * 5, colour: i % 3 ? '#ffd23f' : '#fff3b0', shape: 'dot', rot: 0,
        });
      }
      this.showBanner('🏁 FINAL LAP!', 'Drift charged — release for turbo', '#ffd23f', 99);
      this.banner.until = this.now + 99;
    } else if (shot === 'finish') {
      this.phase = 'finished';
      this.now = 120;
      this.raceTime = 96.4;
      const base = this.startZ + 3 * L - 3400;
      place(this.player, base, 0, 9800);
      this.player.lap = 3;
      this.player.finishedAt = 96.4;
      this.player.bestLap = 30.8;
      this.player.item = null;
      const gaps = [2400, 4600, 7100, 9800, 12900, 16400, 20300];
      gaps.forEach((gap, i) => {
        place(this.karts[i + 1], base - gap, (i % 2 ? 0.4 : -0.4), 9600 - i * 160);
        this.karts[i + 1].lap = 3;
      });
      this.confettiBurst();
      for (const p of this.particles) { p.y += 240 + Math.random() * 200; p.life = 3; }
    } else if (shot === 'menu') {
      this.phase = 'menu';
      this.now = 5;
    }
    this.standings = standings(this.karts);
  }
}

new Game();
