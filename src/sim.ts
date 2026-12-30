import { BASE_TUNING, newCar, slipAngle, speedOf, stepCar, type CarInput, type CarState } from './physics';
import { CONDITIONS, HOURS, ITEMS, PAINTS, QUOTAS, SENTENCES, STORES, itemById, type Condition, type ConditionId, type Item, type ItemId, type Mods, type SentenceId } from './content';
import { makeRng, type Rng } from './rng';

export const LOT = { hx: 62, hz: 44 };
const POST_R = 0.42;
/** Three circles cover the body well enough and keep collision cheap. */
export const BODY = [-1.3, 0, 1.3];
export const BODY_R = 0.84;
/** Below this, touching a post is a tap (m/s). Above it, the night is over. */
export const TAP_SPEED = 1.3;

export interface Post { x: number; z: number; lit: boolean }
export type PropKind = 'parked' | 'corral' | 'cart' | 'plow' | 'guard';
export interface Prop {
  kind: PropKind; x: number; z: number; heading: number;
  /** half length / half width of the box; carts use hw as a radius */
  hl: number; hw: number;
  vx: number; vz: number; w: number; tint: number;
}
export interface Ice { x: number; z: number; rx: number; rz: number; rot: number }

export type SimEvent =
  | { type: 'bank'; points: number; mult: number }
  | { type: 'lost'; points: number; why: string }
  | { type: 'trick'; name: string; points: number }
  | { type: 'thud'; speed: number; kind: PropKind | 'bank' }
  | { type: 'tap' }
  | { type: 'quota' }
  | { type: 'busted' }
  | { type: 'crash'; speed: number; post: Post };

export interface NightStats {
  dents: number; cartsHit: number; donuts: number; maypoles: number; taps: number; busted: number;
  bestChain: number; topSpeed: number; closest: number; slideMeters: number; crashSpeed: number;
}

export type Phase = 'driving' | 'hourover' | 'crashed' | 'cold' | 'dawn';

class GripMap {
  static readonly CELL = 1;
  readonly w = LOT.hx * 2 + 8;
  readonly h = LOT.hz * 2 + 8;
  readonly cells = new Float32Array(this.w * this.h);
  base = 1;
  reset(base: number) { this.base = base; this.cells.fill(base); }
  private idx(x: number, z: number) {
    const i = Math.floor(x + this.w / 2), j = Math.floor(z + this.h / 2);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }
  at = (x: number, z: number) => { const i = this.idx(x, z); return i < 0 ? this.base : this.cells[i]; };
  stamp(x: number, z: number, r: number, v: number) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dz * dz > r * r) continue;
      const i = this.idx(x + dx, z + dz);
      if (i >= 0) this.cells[i] = v;
    }
  }
}

export const inIce = (p: Ice, x: number, z: number) => {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(p.rot), s = Math.sin(p.rot);
  return ((dx * c + dz * s) / p.rx) ** 2 + ((-dx * s + dz * c) / p.rz) ** 2 < 1;
};

export class Night {
  readonly rng: Rng;
  readonly store: string;
  readonly paint: (typeof PAINTS)[number];
  readonly conditionOrder: Condition[];
  posts: Post[] = [];
  props: Prop[] = [];
  ice: Ice[] = [];
  grip = new GripMap();
  car: CarState = newCar();
  items: ItemId[] = [];
  mods!: Mods;

  hour = 0;
  timeLeft = 60;
  phase: Phase = 'driving';
  hourScore = 0;
  total = 0;

  chain = 0;
  chainTime = 0;
  chainIdle = 0;
  mult = 1;
  sliding = false;
  postBonus = 1;
  clearance = Infinity;
  nearest: Post | null = null;
  zipLeft = 0;
  guardHeat = 0;

  stats: NightStats = {
    dents: 0, cartsHit: 0, donuts: 0, maypoles: 0, taps: 0, busted: 0,
    bestChain: 0, topSpeed: 0, closest: Infinity, slideMeters: 0, crashSpeed: 0,
  };
  events: SimEvent[] = [];

  private spin = 0;
  private wind = 0;
  private orbitPost: Post | null = null;
  private orbitAngle = 0;
  private quotaMet = false;
  private hitCooldown = 0;
  private guardSleep = 0;
  private plowLeg = 0;

  constructor(readonly seed: number, readonly sentence: SentenceId = 'none') {
    this.rng = makeRng(seed);
    this.store = this.rng.pick(STORES);
    this.paint = this.rng.pick(PAINTS);
    this.conditionOrder = this.rng.shuffle(CONDITIONS).slice(0, HOURS - 1);
    this.placePosts();
    this.beginHour(0);
  }

  get quota() { return QUOTAS[this.hour]; }
  get conditions(): Condition[] { return this.conditionOrder.slice(0, this.hour); }
  has(id: ConditionId) { return this.conditions.some((c) => c.id === id); }
  get madeQuota() { return this.hourScore >= this.quota; }
  /** 150% of quota earns a second pick. */
  get picks() { return this.hourScore >= this.quota * 1.5 ? 2 : 1; }

  /** Items that make sense to offer: nothing you already have. */
  offer(n = 3): Item[] {
    return this.rng.shuffle(ITEMS.filter((i) => !this.items.includes(i.id))).slice(0, n);
  }

  take(id: ItemId) { if (!this.items.includes(id)) this.items.push(id); }

  /** Clock on the dash: each in-game hour is one round. */
  get clock() {
    const f = 1 - Math.max(0, this.timeLeft) / this.mods.hourSeconds;
    const m = Math.min(59, Math.floor(f * 60));
    return `${this.hour === 0 ? 12 : this.hour}:${String(m).padStart(2, '0')}`;
  }

  private placePosts() {
    const r = this.rng;
    // The one in the middle is always there.
    this.posts.push({ x: r.range(-3, 3), z: r.range(-3, 3), lit: true });
    const spots = [[-40, -20], [-40, 21], [-19, 23], [-20, -23], [20, -22], [19, 23], [41, -20], [40, 21]];
    for (const [x, z] of r.shuffle(spots).slice(0, r.int(5, 6))) {
      this.posts.push({ x: x + r.range(-4, 4), z: z + r.range(-4, 4), lit: true });
    }
  }

  beginHour(hour: number) {
    this.hour = hour;
    this.mods = {
      tuning: { ...BASE_TUNING }, score: 1, chainGrowth: 0.32, grace: 0.85, postRange: 6.5, hourSeconds: 60, zipTies: 0,
    };
    SENTENCES[this.sentence].apply(this.mods);
    for (const id of this.items) itemById(id).apply(this.mods);
    const powder = this.has('powder');
    if (powder) this.mods.tuning.drag *= 1.7;
    this.timeLeft = this.mods.hourSeconds;
    this.zipLeft = this.mods.zipTies;
    this.hourScore = 0;
    this.quotaMet = false;
    this.phase = 'driving';
    this.resetChain();
    this.guardHeat = 0;
    this.guardSleep = 4;
    this.plowLeg = 0;
    this.events = [];

    this.car = newCar(-LOT.hx + 9, LOT.hz - 8, -0.5);
    this.grip.reset(powder ? 0.88 : 1);
    const r = this.rng;
    this.posts.forEach((p) => (p.lit = true));
    if (this.has('dark')) r.shuffle(this.posts).slice(0, Math.ceil(this.posts.length / 2)).forEach((p) => (p.lit = false));

    this.ice = [];
    if (this.has('ice')) {
      for (let i = 0; i < 9; i++) {
        const p = { x: r.range(-52, 52), z: r.range(-34, 34), rx: r.range(4, 8), rz: r.range(2.5, 4.5), rot: r.range(0, 3) };
        this.ice.push(p);
        for (let z = -9; z <= 9; z++) for (let x = -9; x <= 9; x++) {
          if (inIce(p, p.x + x, p.z + z)) this.grip.stamp(p.x + x, p.z + z, 0, 0.32);
        }
      }
    }
    this.placeProps();
  }

  private free(x: number, z: number, d: number) {
    return this.posts.every((p) => Math.hypot(p.x - x, p.z - z) > d)
      && this.props.every((p) => Math.hypot(p.x - x, p.z - z) > d)
      && Math.hypot(this.car.x - x, this.car.z - z) > 14;
  }

  private placeProps() {
    const r = this.rng;
    this.props = [];
    const add = (kind: PropKind, x: number, z: number, heading: number, hl: number, hw: number) =>
      this.props.push({ kind, x, z, heading, hl, hw, vx: 0, vz: 0, w: 0, tint: r.next() });
    const scatter = (n: number, d: number, put: (x: number, z: number) => void) => {
      for (let tries = 0; n > 0 && tries < 300; tries++) {
        const x = r.range(-LOT.hx + 8, LOT.hx - 8), z = r.range(-LOT.hz + 8, LOT.hz - 8);
        if (this.free(x, z, d)) { put(x, z); n--; }
      }
    };
    // Parked cars huddle by the store, plus a few strays.
    const parked = 4 + (this.has('nightshift') ? 9 : 0);
    for (let i = 0, slot = r.int(0, 3); i < Math.min(parked, 7); i++, slot += r.int(1, 4)) {
      add('parked', -36 + slot * 3.1, -LOT.hz + 4.6, Math.PI / 2 + r.range(-0.05, 0.05), 2.15, 0.88);
    }
    if (parked > 7) scatter(parked - 7, 8, (x, z) => add('parked', x, z, Math.PI / 2 + r.range(-0.08, 0.08), 2.15, 0.88));
    scatter(2, 9, (x, z) => add('corral', x, z, Math.PI / 2, 2.6, 1.0));
    scatter(this.has('carts') ? 16 : 5, 4, (x, z) => add('cart', x, z, r.range(0, 6.3), 0.5, 0.5));
    if (this.has('plow')) add('plow', LOT.hx - 9, -LOT.hz + 10, Math.PI / 2, 3.3, 1.35);
    if (this.has('guard')) add('guard', LOT.hx - 6, -LOT.hz + 6, Math.PI / 2, 1.25, 0.7);
  }

  private resetChain() {
    this.chain = 0; this.chainTime = 0; this.chainIdle = 0; this.mult = 1; this.sliding = false;
    this.spin = 0; this.orbitPost = null; this.orbitAngle = 0; this.postBonus = 1;
  }

  private bank() {
    if (this.chain > 0) {
      const points = Math.round(this.chain * this.mult);
      this.hourScore += points;
      this.total += points;
      this.stats.bestChain = Math.max(this.stats.bestChain, points);
      if (points >= 20) this.events.push({ type: 'bank', points, mult: this.mult });
    }
    this.resetChain();
    if (!this.quotaMet && this.madeQuota) { this.quotaMet = true; this.events.push({ type: 'quota' }); }
  }

  private lose(why: string) {
    const points = Math.round(this.chain * this.mult);
    this.resetChain();
    if (points >= 20) this.events.push({ type: 'lost', points, why });
  }

  /** Quit while you're ahead. Only allowed once the quota is in. */
  callIt() { if (this.phase === 'driving' && this.madeQuota) this.endHour(); }

  private endHour() {
    this.bank();
    if (!this.madeQuota) this.phase = 'cold';
    else if (this.hour === HOURS - 1) this.phase = 'dawn';
    else this.phase = 'hourover';
  }

  update(dt: number, input: CarInput) {
    if (this.phase !== 'driving') return;
    const c = this.car;
    // Short sub-steps so nothing fast can tunnel through a light post.
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < n && this.phase === 'driving'; i++) {
      stepCar(c, input, this.mods.tuning, dt / n, this.grip.at);
      this.moveProps(dt / n);
      this.collide();
    }
    if (this.phase !== 'driving') return;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    this.stats.topSpeed = Math.max(this.stats.topSpeed, speedOf(c));
    this.score(dt);
    this.timeLeft -= dt;
    // The clock can't cut off a live slide, but it can't be milked either.
    if (this.timeLeft <= 0 && (this.chain === 0 || this.timeLeft < -4)) this.endHour();
  }

  private bodyClearance(p: Post) {
    const c = this.car, cos = Math.cos(c.heading), sin = Math.sin(c.heading);
    let d = Infinity;
    for (const o of BODY) d = Math.min(d, Math.hypot(c.x + cos * o - p.x, c.z + sin * o - p.z));
    return Math.max(0, d - BODY_R - POST_R);
  }

  private score(dt: number) {
    const c = this.car, v = speedOf(c);
    const slip = Math.abs(slipAngle(c));
    const angle = Math.min(slip, Math.PI - slip);
    this.sliding = v > 2.4 && angle > 0.21;

    this.nearest = null; this.clearance = Infinity;
    for (const p of this.posts) {
      const d = this.bodyClearance(p);
      if (d < this.clearance) { this.clearance = d; this.nearest = p; }
    }
    const near = Math.max(0, 1 - this.clearance / this.mods.postRange);
    this.postBonus = 1 + 3 * near * near + near;

    if (this.sliding) {
      this.chainIdle = 0;
      this.chainTime += dt;
      this.stats.slideMeters += v * dt;
      this.stats.closest = Math.min(this.stats.closest, this.clearance);
      this.mult = Math.min(6, 1 + this.chainTime * this.mods.chainGrowth);
      this.chain += v * Math.sin(Math.min(angle, 1.2)) * 9 * this.postBonus * this.mods.score * dt;
    } else if (this.chain > 0) {
      this.chainIdle += dt;
      if (this.chainIdle > this.mods.grace) { this.bank(); return; }
    }
    if (this.chain <= 0) return;

    // A donut is one full turn of the body inside a single chain.
    this.spin += c.w * dt;
    if (Math.abs(this.spin) >= Math.PI * 2) {
      this.spin -= Math.sign(this.spin) * Math.PI * 2;
      this.stats.donuts++;
      this.trick('Donut', 60);
    }
    // Going all the way round a post, close, is worth a lot more.
    const p = this.nearest;
    if (p && this.clearance < 11) {
      const a = Math.atan2(c.z - p.z, c.x - p.x);
      if (this.orbitPost !== p) { this.orbitPost = p; this.wind = a; this.orbitAngle = 0; }
      let d = a - this.wind;
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      this.wind = a;
      this.orbitAngle += d;
      if (Math.abs(this.orbitAngle) >= Math.PI * 2) {
        this.orbitAngle = 0;
        this.stats.maypoles++;
        this.trick('Maypole', 260);
      }
    } else this.orbitPost = null;
  }

  private trick(name: string, base: number) {
    const points = Math.round(base * this.mods.score);
    this.chain += points;
    this.events.push({ type: 'trick', name, points });
  }

  private moveProps(dt: number) {
    const gust = this.has('carts');
    for (const p of this.props) {
      if (p.kind === 'cart') {
        const f = Math.exp(-dt * (gust ? 0.35 : 0.9));
        p.vx *= f; p.vz *= f; p.w *= f;
        if (gust) { p.vx += (1.3 + 1.3 * Math.sin(this.timeLeft * 0.7 + p.tint * 9)) * dt * 0.6; p.vz += Math.sin(this.timeLeft * 0.43 + p.tint * 5) * dt * 0.6; }
        p.x += p.vx * dt; p.z += p.vz * dt; p.heading += p.w * dt;
        const mx = LOT.hx - 1.5, mz = LOT.hz - 1.5;
        if (Math.abs(p.x) > mx) { p.x = Math.sign(p.x) * mx; p.vx *= -0.4; }
        if (Math.abs(p.z) > mz) { p.z = Math.sign(p.z) * mz; p.vz *= -0.4; }
        for (const q of this.posts) {
          const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1, o = p.hw + POST_R - d;
          if (o > 0) { p.x += (dx / d) * o; p.z += (dz / d) * o; const vn = (p.vx * dx + p.vz * dz) / d; if (vn < 0) { p.vx -= 1.4 * vn * dx / d; p.vz -= 1.4 * vn * dz / d; } }
        }
      } else if (p.kind === 'plow') this.drivePlow(p, dt);
      else if (p.kind === 'guard') this.driveGuard(p, dt);
    }
  }

  private drivePlow(p: Prop, dt: number) {
    // Back and forth, a lane at a time, on lanes that miss the posts.
    const lanes = [-32, -11, 11, 33];
    const lane = lanes[this.plowLeg % lanes.length];
    const dir = this.plowLeg % 2 ? 1 : -1;
    const goal = { x: dir * (LOT.hx - 9), z: lane };
    const turning = Math.abs(p.z - lane) > 0.6;
    const tx = turning ? p.x : goal.x, tz = lane;
    const want = Math.atan2(tz - p.z, turning ? 0 : tx - p.x);
    let d = want - p.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.heading += Math.max(-1.6 * dt, Math.min(1.6 * dt, d));
    const speed = Math.abs(d) > 0.3 ? 0 : 6.5;
    p.vx = Math.cos(p.heading) * speed; p.vz = Math.sin(p.heading) * speed;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (speed > 0) this.grip.stamp(p.x, p.z, 2, 1.35);
    if (!turning && (goal.x - p.x) * dir < 0.5) this.plowLeg++;
  }

  private driveGuard(p: Prop, dt: number) {
    const c = this.car;
    this.guardSleep -= dt;
    const asleep = this.guardSleep > 0;
    const tx = asleep ? LOT.hx - 6 : c.x, tz = asleep ? -LOT.hz + 6 : c.z;
    const dist = Math.hypot(tx - p.x, tz - p.z);
    let want = Math.atan2(tz - p.z, tx - p.x);
    // Steer round posts; he's done this for eleven years.
    for (const q of this.posts) {
      const dx = q.x - p.x, dz = q.z - p.z, dd = Math.hypot(dx, dz);
      if (dd < 5) want = Math.atan2(-dz, -dx) + 1.1;
    }
    let d = want - p.heading;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    p.heading += Math.max(-2.2 * dt, Math.min(2.2 * dt, d));
    const speed = dist < (asleep ? 1.5 : 3.6) ? 0 : 4.6;
    p.vx = Math.cos(p.heading) * speed; p.vz = Math.sin(p.heading) * speed;
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (!asleep && dist < 6.5) {
      this.guardHeat += dt / 1.5;
      if (this.guardHeat >= 1) {
        this.guardHeat = 0; this.guardSleep = 14; this.stats.busted++;
        this.timeLeft = Math.max(1, this.timeLeft - 8);
        this.lose('He wants to see your license');
        this.events.push({ type: 'busted' });
      }
    } else this.guardHeat = Math.max(0, this.guardHeat - dt * 0.7);
  }

  private collide() {
    const c = this.car;
    for (const o of BODY) {
      const cos = Math.cos(c.heading), sin = Math.sin(c.heading);
      const px = c.x + cos * o, pz = c.z + sin * o;

      for (const p of this.posts) {
        const dx = px - p.x, dz = pz - p.z, d = Math.hypot(dx, dz) || 1e-3, over = BODY_R + POST_R - d;
        if (over <= 0) continue;
        const speed = speedOf(c);
        const hit = -this.pointVel(px, pz, dx / d, dz / d);
        if (hit > TAP_SPEED) {
          this.stats.crashSpeed = speed;
          this.lose('');
          this.events.push({ type: 'crash', speed, post: p });
          this.phase = 'crashed';
          return;
        }
        if (this.push(px, pz, dx / d, dz / d, over, 0.1) > 0.25 && this.hitCooldown <= 0) {
          this.hitCooldown = 0.8; this.stats.taps++; this.events.push({ type: 'tap' });
        }
      }

      for (const p of this.props) {
        const dx = px - p.x, dz = pz - p.z;
        if (Math.abs(dx) + Math.abs(dz) > 9) continue;
        if (p.kind === 'cart') {
          const d = Math.hypot(dx, dz) || 1e-3, over = BODY_R + p.hw - d;
          if (over <= 0) continue;
          const nx = dx / d, nz = dz / d, vn = -this.pointVel(px, pz, nx, nz) + (p.vx * nx + p.vz * nz);
          p.x -= nx * over; p.z -= nz * over;
          if (vn > 0) {
            p.vx -= nx * vn * 1.5; p.vz -= nz * vn * 1.5; p.w += (vn * (p.tint - 0.5)) * 4;
            c.vx += nx * vn * 0.05; c.vz += nz * vn * 0.05;
            if (vn > 1.5) { this.stats.cartsHit++; this.events.push({ type: 'thud', speed: vn, kind: 'cart' }); }
          }
          continue;
        }
        // Circle against an oriented box
        const pc = Math.cos(p.heading), ps = Math.sin(p.heading);
        const lx = dx * pc + dz * ps, lz = -dx * ps + dz * pc;
        const qx = Math.max(-p.hl, Math.min(p.hl, lx)), qz = Math.max(-p.hw, Math.min(p.hw, lz));
        let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), over = BODY_R - d;
        if (over <= 0) continue;
        if (d < 1e-4) { // centre is inside: leave by the nearest side
          if (p.hl - Math.abs(lx) < p.hw - Math.abs(lz)) { ex = Math.sign(lx) || 1; ez = 0; over = BODY_R + p.hl - Math.abs(lx); }
          else { ex = 0; ez = Math.sign(lz) || 1; over = BODY_R + p.hw - Math.abs(lz); }
          d = 1;
        }
        const nx = (ex * pc - ez * ps) / d, nz = (ex * ps + ez * pc) / d;
        this.thud(this.push(px, pz, nx, nz, over, 0.3, p.vx, p.vz), p.kind);
      }

      // Plowed banks around the edge: soft, but they end the slide.
      const bx = LOT.hx - Math.abs(px) - BODY_R, bz = LOT.hz - Math.abs(pz) - BODY_R;
      if (bx < 0) this.thud(this.push(px, pz, -Math.sign(px), 0, -bx, 0.05), 'bank');
      if (bz < 0) this.thud(this.push(px, pz, 0, -Math.sign(pz), -bz, 0.05), 'bank');
    }
  }

  private pointVel(px: number, pz: number, nx: number, nz: number) {
    const c = this.car, rx = px - c.x, rz = pz - c.z;
    return (c.vx - c.w * rz) * nx + (c.vz + c.w * rx) * nz;
  }

  /** Move the car out along the normal and apply an impulse. Returns closing speed. */
  private push(px: number, pz: number, nx: number, nz: number, over: number, bounce: number, ovx = 0, ovz = 0) {
    const c = this.car, t = this.mods.tuning;
    c.x += nx * over; c.z += nz * over;
    const vn = this.pointVel(px, pz, nx, nz) - (ovx * nx + ovz * nz);
    if (vn >= 0) return 0;
    const rn = (px - c.x) * nz - (pz - c.z) * nx;
    const j = (-(1 + bounce) * vn) / (1 / t.mass + (rn * rn) / t.inertia);
    c.vx += (j * nx) / t.mass; c.vz += (j * nz) / t.mass; c.w += (j * rn) / t.inertia;
    return -vn;
  }

  private thud(speed: number, kind: PropKind | 'bank') {
    if (speed < (kind === 'bank' ? 2.5 : 1.2) || this.hitCooldown > 0) return;
    this.hitCooldown = 0.6;
    this.events.push({ type: 'thud', speed, kind });
    if (kind !== 'bank') this.stats.dents++;
    if (this.zipLeft > 0) { this.zipLeft--; return; }
    this.lose(kind === 'bank' ? 'Snowbank' : kind === 'plow' ? 'Hit the plow' : kind === 'parked' ? 'Hit a parked car' : kind === 'guard' ? 'Hit security' : 'Hit the corral');
  }
}
