// Visual effects: pooled sprite particles, projectiles, explosions, the nuclear
// strike sequence and ambient emitters (smoke, dust, steam, exhaust).

import { TILE, FLAG, SUPERWEAPON } from '../../shared/constants.js';
import * as fx from '../sprites/fx.js';

const MAX_PARTICLES = 1600;
const NUKE_RADIUS_PX = SUPERWEAPON.radius * TILE;

export class Effects {
  constructor(atlas, terrain, camera) {
    this.atlas = atlas;
    this.terrain = terrain;
    this.camera = camera;
    this.free = Array.from({ length: MAX_PARTICLES }, () => ({}));
    this.particles = [];
    this.freeProjectiles = Array.from({ length: 512 }, () => ({}));
    this.projectiles = [];
    this.texts = [];
    this.delayed = [];
    this.missiles = [];
    this.hazards = []; // irradiated areas
    this.flash = 0;
    this.time = 0;
    this.tracers = Array.from({ length: 16 }, (_, d) => atlas.effect(`tracer:${d}`, () => fx.tracer(d)));
    this.rockets = Array.from({ length: 16 }, (_, d) => [0, 1].map((f) => atlas.effect(`rocket:${d}:${f}`, () => fx.rocketSprite(d, f))));
    this.shells = { shell: atlas.effect('shell', () => fx.shellSprite('shell')), heavy: atlas.effect('shell:h', () => fx.shellSprite('heavy')) };
    this.flashes = Array.from({ length: 8 }, (_, d) => [true, false].map((big) => atlas.effect(`muzzle:${d}:${big}`, () => fx.muzzleFlash(d, big))));
    this.sparks = [0, 1, 2].map((s) => atlas.effect(`spark:${s}`, () => fx.spark(s * 7)));
    this.debris = [0, 1, 2, 3, 4].map((s) => atlas.effect(`debris:${s}`, () => fx.debrisChunk(s)));
    this.scorches = {
      small: [0, 1].map((s) => atlas.effect(`scorch:s:${s}`, () => fx.scorch(9, s + 3, false))),
      large: [0, 1].map((s) => atlas.effect(`scorch:l:${s}`, () => fx.scorch(15, s + 9, false))),
      crater: atlas.effect('crater', () => fx.scorch(14, 5, true)),
      nuke: atlas.effect('nukecrater', () => fx.scorch(90, 21, true)),
    };
  }

  spawn(frames, x, y, opts = {}) {
    const p = this.free.pop();
    if (!p) return null;
    p.frames = frames;
    p.x = x;
    p.y = y;
    p.z = opts.z || 0;
    p.vx = opts.vx || 0;
    p.vy = opts.vy || 0;
    p.vz = opts.vz || 0;
    p.gravity = opts.gravity || 0;
    p.drag = opts.drag || 0;
    p.age = 0;
    p.life = opts.life || 0.6;
    p.fps = opts.fps || 0;
    p.fade = opts.fade ?? 0.25;
    p.alpha = opts.alpha ?? 1;
    this.particles.push(p);
    return p;
  }

  later(delay, fn) {
    this.delayed.push({ at: this.time + delay, fn });
  }

  // ------------------------------------------------------------- primitives

  explosion(x, y, size, z = 0) {
    const frames = this.atlas.explosion(size, Math.random() < 0.5 ? 0 : 1);
    this.spawn(frames, x, y, { z, life: size > 40 ? 0.75 : 0.5, fade: 0.1 });
  }

  smoke(x, y, z, size = 10, opts = {}) {
    this.spawn(this.atlas.smoke(size, Math.random() < 0.5 ? 0 : 1), x, y, {
      z, vz: 16 + Math.random() * 10, vx: 3 + Math.random() * 5, life: 1.1 + Math.random() * 0.5, ...opts,
    });
  }

  dust(x, y, size = 12, opts = {}) {
    this.spawn(this.atlas.dust(size, Math.random() < 0.5 ? 0 : 1), x, y, {
      z: 1, vz: 5, vx: (Math.random() - 0.5) * 12, vy: (Math.random() - 0.5) * 8, life: 0.7, alpha: 0.85, ...opts,
    });
  }

  sparkBurst(x, y, z = 6) {
    this.spawn(this.sparks[Math.floor(Math.random() * 3)], x, y, { z, life: 0.22, fade: 0.1 });
  }

  debrisBurst(x, y, count, speed = 70) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.spawn([this.debris[i % 5]], x, y, {
        z: 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: 60 + Math.random() * 90, gravity: 260, life: 0.8 + Math.random() * 0.6,
      });
    }
  }

  floatingText(x, y, text, color) {
    this.texts.push({ x, y, text, color, age: 0 });
  }

  // ----------------------------------------------------------------- combat

  muzzle(x, y, z, angle, big) {
    const dir = Math.round((angle / (Math.PI * 2)) * 8 + 8) % 8;
    this.spawn([this.flashes[dir][big ? 0 : 1]], x, y, { z, life: 0.07, fade: 0 });
  }

  /** A shot leaving (sx, sy) for (tx, ty); `flight` 0 means hitscan. */
  newProjectile() {
    return this.freeProjectiles.pop() || {};
  }

  recycleProjectile(pr) {
    if (this.freeProjectiles.length < 512) this.freeProjectiles.push(pr);
  }

  shoot(weapon, sx, sy, sz, tx, ty, flight, targetId) {
    if (!flight) {
      const pr = this.newProjectile();
      Object.assign(pr, { kind: 'tracer', x0: sx, y0: sy, z0: sz, x1: tx, y1: ty, z1: 5, t: 0, dur: Math.min(0.12, 0.02 + Math.hypot(tx - sx, ty - sy) / 1400), targetId: 0, arc: 0, trail: 0 });
      this.projectiles.push(pr);
      return;
    }
    let kind = 'shell';
    let arc = 0;
    let z1 = 6;
    if (weapon === 'bazooka' || weapon === 'turretMissile' || weapon === 'shipMissile') kind = 'rocket';
    else if (weapon === 'howitzer') {
      kind = 'heavy';
      arc = Math.min(90, 14 + Math.hypot(tx - sx, ty - sy) * 0.28);
      z1 = 0;
    }
    const pr = this.newProjectile();
    Object.assign(pr, { kind, x0: sx, y0: sy, z0: sz, x1: tx, y1: ty, z1, arc, t: 0, dur: flight, targetId: kind === 'rocket' ? targetId : 0, trail: 0 });
    this.projectiles.push(pr);
  }

  impact(x, y, size) {
    if (size >= 2) {
      this.explosion(x, y, 40, 4);
      this.debrisBurst(x, y, 4, 40);
      this.dust(x, y, 16);
      this.terrain.addDecal(this.scorches.crater, x, y);
    } else {
      this.explosion(x, y, 14, 6);
      this.sparkBurst(x, y);
    }
  }

  unitDeath(def, x, y, color, type) {
    if (def.kind === 'infantry') {
      this.spawn([this.atlas.fallen(color, 0)], x, y, { life: 0.18, fade: 0 });
      this.later(0.18, () => this.spawn([this.atlas.fallen(color, 1)], x, y, { life: 4, fade: 0.4 }));
      this.dust(x, y, 12);
      return;
    }
    const big = type === 'heavy' || type === 'mcv';
    this.explosion(x, y, big ? 64 : 40, 6);
    this.debrisBurst(x, y, big ? 14 : 8);
    for (let i = 0; i < (big ? 4 : 2); i++) this.later(0.1 + i * 0.12, () => this.explosion(x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 12, 24, 4));
    this.terrain.addDecal(this.scorches.large[Math.random() < 0.5 ? 0 : 1], x, y);
    for (let i = 0; i < 6; i++) this.later(0.3 + i * 0.35, () => this.smoke(x + (Math.random() - 0.5) * 8, y, 4, 16));
    this.camera.shake(big ? 3 : 1.2);
  }

  buildingDeath(x, y, w, h, sold) {
    const tw = w / TILE;
    const th = h / TILE;
    if (sold) {
      for (let i = 0; i < 10; i++) this.dust(x + (Math.random() - 0.5) * w, y + (Math.random() - 0.3) * h * 0.6, 16);
      return;
    }
    const bursts = 4 + tw * th;
    for (let i = 0; i < bursts; i++) {
      this.later(i * 0.09, () => {
        const ex = x + (Math.random() - 0.5) * w;
        const ey = y + (Math.random() - 0.5) * h * 0.8;
        this.explosion(ex, ey, Math.random() < 0.3 ? 64 : 40, 8 + Math.random() * 14);
        this.debrisBurst(ex, ey, 3, 60);
      });
    }
    this.later(0.25, () => {
      this.terrain.addDecal(this.atlas.rubble(tw, th, Math.floor(Math.random() * 3)), x, y);
      this.terrain.addDecal(this.scorches.large[0], x - w * 0.2, y);
      this.terrain.addDecal(this.scorches.large[1], x + w * 0.2, y + 4);
    });
    for (let i = 0; i < 16; i++) this.later(0.3 + i * 0.2, () => this.smoke(x + (Math.random() - 0.5) * w * 0.7, y + (Math.random() - 0.5) * h * 0.5, 6, 16));
    this.camera.shake(tw > 1 ? 5 : 2);
  }

  // ------------------------------------------------------------ superweapon

  launchNuke(siloX, siloY, tx, ty, seconds) {
    this.missiles.push({ up: true, x: siloX, y: siloY, start: this.time, dur: 3, trail: 0 });
    this.missiles.push({ up: false, x: tx, y: ty, start: this.time + Math.max(0, seconds - 2.2), dur: 2.2, trail: 0 });
    for (let i = 0; i < 14; i++) this.later(i * 0.05, () => this.dust(siloX + (Math.random() - 0.5) * 50, siloY + (Math.random() - 0.5) * 30, 16));
  }

  nukeImpact(x, y, distanceFactor) {
    this.flash = Math.max(this.flash, distanceFactor);
    this.camera.shake(6 + 18 * distanceFactor);
    this.missiles = this.missiles.filter((m) => m.up);
    this.spawn(this.atlas.effect('mushroom', () => fx.mushroomCloud()), x, y, { life: 5.2, fade: 0.15 });
    this.spawn(this.atlas.effect('shockwave', () => fx.shockwave(170)), x, y, { life: 0.9, fade: 0.2 });
    this.terrain.addDecal(this.scorches.nuke, x, y);
    for (let i = 0; i < 24; i++) {
      this.later(0.05 + Math.random() * 1.2, () => {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * NUKE_RADIUS_PX;
        const ex = x + Math.cos(a) * r;
        const ey = y + Math.sin(a) * r;
        this.explosion(ex, ey, Math.random() < 0.3 ? 64 : 40, 4);
        if (i % 2 === 0) this.terrain.addDecal(this.scorches.large[i % 4 ? 0 : 1], ex, ey);
        if (i % 3 === 0) this.fireAt(ex, ey, 6 + Math.random() * 3);
      });
    }
    this.debrisBurst(x, y, 40, 190);
    this.hazards.push({ x, y, until: this.time + SUPERWEAPON.radiationTime, next: 0 });
  }

  fireAt(x, y, seconds) {
    this.spawn(this.atlas.fire(10, 14), x, y, { life: seconds, fps: 10, fade: 0.2 });
  }

  // ------------------------------------------------------------ per frame

  update(dt, world) {
    this.time += dt;
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      if (this.delayed[i].at <= this.time) {
        const [job] = this.delayed.splice(i, 1);
        job.fn();
      }
    }
    let w = 0;
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) {
        this.free.push(p);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= p.gravity * dt;
      if (p.gravity && p.z < 0) {
        p.z = 0;
        p.vz *= -0.3;
        p.vx *= 0.5;
        p.vy *= 0.5;
      }
      this.particles[w++] = p;
    }
    this.particles.length = w;

    w = 0;
    for (const pr of this.projectiles) {
      pr.t += dt / pr.dur;
      if (pr.targetId) {
        const target = world.units.get(pr.targetId);
        if (target) {
          pr.x1 = target.rx;
          pr.y1 = target.ry;
        }
      }
      if (pr.t >= 1) {
        if (pr.kind === 'tracer') this.sparkBurst(pr.x1, pr.y1, pr.z1);
        this.recycleProjectile(pr);
        continue;
      }
      if (pr.kind === 'rocket' || pr.kind === 'heavy') {
        pr.trail -= dt;
        if (pr.trail <= 0) {
          pr.trail = pr.kind === 'rocket' ? 0.035 : 0.07;
          const [x, y, z] = this.projectilePosition(pr);
          this.smoke(x, y, z, 10, { vz: 4, vx: 0, life: 0.45, alpha: 0.7 });
        }
      }
      this.projectiles[w++] = pr;
    }
    this.projectiles.length = w;

    for (const t of this.texts) {
      t.age += dt;
      t.y -= dt * 14;
    }
    this.texts = this.texts.filter((t) => t.age < 1.3);

    for (const m of this.missiles) {
      const k = (this.time - m.start) / m.dur;
      if (k < 0 || k > 1) continue;
      m.trail -= dt;
      if (m.trail <= 0) {
        m.trail = 0.03;
        const z = this.missileHeight(m, k);
        this.smoke(m.x + (Math.random() - 0.5) * 4, m.y, m.up ? z - 6 : z + 30, 16, { vz: 0, vx: 2, life: 1.3 });
      }
    }
    this.missiles = this.missiles.filter((m) => this.time - m.start <= m.dur);

    for (const h of this.hazards) {
      if (this.time >= h.next) {
        h.next = this.time + 0.08;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * SUPERWEAPON.radiationRadius * TILE;
        this.spawn(this.sparks[2], h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, { vz: 14, life: 0.8, alpha: 0.8 });
      }
    }
    this.hazards = this.hazards.filter((h) => h.until > this.time);
    this.flash = Math.max(0, this.flash - dt * 1.4);
  }

  /** Smoke, fire, steam, exhaust and dust from entities on screen. */
  emit(dt, world, view) {
    for (const b of world.buildings.values()) {
      if (b.x < view.x0 || b.x > view.x1 || b.y < view.y0 - 40 || b.y > view.y1 + 40) continue;
      b.emit -= dt;
      if (b.emit > 0 || b.flags & FLAG.CONSTRUCTING) continue;
      const damage = b.hp / b.maxHp;
      const rx = (Math.random() - 0.5) * b.w * TILE * 0.6;
      const ry = (Math.random() - 0.5) * b.h * TILE * 0.4;
      if (damage < 0.66) {
        this.smoke(b.x + rx, b.y + ry, 14, damage < 0.33 ? 16 : 10);
        if (damage < 0.33) this.fireAt(b.x + rx, b.y + ry + 6, 0.9);
        b.emit = damage < 0.33 ? 0.22 : 0.5;
      } else if (b.type === 'power' && !(b.flags & FLAG.UNPOWERED)) {
        const tower = Math.random() < 0.6 ? [-10, -8, 27] : [10.5, -11, 23];
        this.smoke(b.x + tower[0], b.y + tower[1], tower[2], 10, { alpha: 0.55, life: 1.8, vz: 12 });
        b.emit = 0.3;
      } else if (b.type === 'factory' && b.aux > 0) {
        this.smoke(b.x - 25, b.y - 24, 42, 10);
        b.emit = 0.25;
      } else if (b.type === 'refinery') {
        this.smoke(b.x - 27, b.y + 2, 36, 10, { alpha: 0.5 });
        b.emit = 0.6;
      } else b.emit = 0.5;
    }
    for (const u of world.units.values()) {
      if (u.def.kind === 'infantry') continue;
      if (u.rx < view.x0 || u.rx > view.x1 || u.ry < view.y0 || u.ry > view.y1) continue;
      u.emit -= dt;
      if (u.emit > 0) continue;
      const angle = (u.facing / 16) * Math.PI * 2;
      const backX = u.rx - Math.cos(angle) * u.def.radius * TILE * 0.9;
      const backY = u.ry - Math.sin(angle) * u.def.radius * TILE * 0.9;
      const hurt = u.hp / u.maxHp < 0.35;
      if (hurt) {
        this.smoke(u.rx, u.ry, 10, 10, { life: 0.8 });
        u.emit = 0.18;
      } else if (u.flags & FLAG.MOVING) {
        this.dust(backX, backY, 12, { alpha: 0.7, life: 0.55 });
        u.emit = 0.14 + Math.random() * 0.1;
      } else if (u.flags & FLAG.HARVESTING) {
        const fx0 = u.rx + Math.cos(angle) * 14;
        const fy0 = u.ry + Math.sin(angle) * 14;
        this.dust(fx0, fy0, 12, { life: 0.5 });
        this.spawn(this.sparks[1], fx0 + (Math.random() - 0.5) * 8, fy0, { z: 4, life: 0.25 });
        u.emit = 0.2;
      } else {
        this.smoke(backX, backY, 9, 10, { alpha: 0.35, life: 0.9, vz: 9 });
        u.emit = 1.1 + Math.random() * 0.8;
      }
    }
  }

  projectilePosition(pr) {
    const x = pr.x0 + (pr.x1 - pr.x0) * pr.t;
    const y = pr.y0 + (pr.y1 - pr.y0) * pr.t;
    const z = pr.z0 + (pr.z1 - pr.z0) * pr.t + (pr.arc ? Math.sin(Math.PI * pr.t) * pr.arc : 0);
    return [x, y, z];
  }

  missileHeight(m, k) {
    return m.up ? 8 + k * k * 520 : 620 * (1 - k);
  }

  // ----------------------------------------------------------------- drawing

  drawGround(ctx, draw) {
    for (const h of this.hazards) {
      const left = Math.min(1, (h.until - this.time) / 3);
      const [sx, sy, s] = draw.point(h.x, h.y);
      const r = SUPERWEAPON.radiationRadius * TILE * s;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, `rgba(150,255,80,${0.16 * left})`);
      g.addColorStop(1, 'rgba(150,255,80,0)');
      ctx.fillStyle = g;
      ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
  }

  drawAir(ctx, draw) {
    for (const p of this.particles) {
      const n = p.frames.length;
      const k = p.age / p.life;
      const index = p.fps ? Math.floor(p.age * p.fps) % n : Math.min(n - 1, Math.floor(k * n));
      let alpha = p.alpha;
      if (p.fade && k > 1 - p.fade) alpha *= (1 - k) / p.fade;
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      draw.sprite(p.frames[index], p.x, p.y - p.z);
    }
    ctx.globalAlpha = 1;
    for (const pr of this.projectiles) {
      const [x, y, z] = this.projectilePosition(pr);
      // Direction on screen includes the vertical component of the arc.
      const t2 = Math.min(1, pr.t + 0.04);
      const nx = pr.x0 + (pr.x1 - pr.x0) * t2;
      const ny = pr.y0 + (pr.y1 - pr.y0) * t2 - (pr.z0 + (pr.z1 - pr.z0) * t2 + (pr.arc ? Math.sin(Math.PI * t2) * pr.arc : 0));
      const angle = Math.atan2(ny - (y - z), nx - x);
      const dir = Math.round((angle / (Math.PI * 2)) * 16 + 16) % 16;
      if (pr.kind === 'heavy') {
        ctx.globalAlpha = 0.35;
        draw.sprite(this.shells.shell, x, y);
        ctx.globalAlpha = 1;
        draw.sprite(this.shells.heavy, x, y - z);
      } else if (pr.kind === 'rocket') draw.sprite(this.rockets[dir][Math.floor(this.time * 20) % 2], x, y - z);
      else if (pr.kind === 'tracer') draw.sprite(this.tracers[dir], x, y - z);
      else draw.sprite(this.shells.shell, x, y - z);
    }
    for (const m of this.missiles) {
      const k = (this.time - m.start) / m.dur;
      if (k < 0 || k > 1) continue;
      const sprite = this.atlas.effect(`nuke:${m.up}:${Math.floor(this.time * 12) % 2}`, () => fx.nukeMissile(m.up, Math.floor(this.time * 12) % 2 === 1));
      draw.sprite(sprite, m.x, m.y - this.missileHeight(m, k));
    }
  }

  drawTexts(ctx, draw) {
    if (!this.texts.length) return;
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const [sx, sy, s] = draw.point(t.x, t.y);
      ctx.font = `bold ${Math.round(8 * s)}px monospace`;
      ctx.globalAlpha = Math.min(1, (1.3 - t.age) * 2);
      ctx.fillStyle = '#000';
      ctx.fillText(t.text, sx + s, sy + s);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
