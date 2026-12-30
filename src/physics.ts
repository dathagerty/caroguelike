/**
 * Front-wheel-drive car on snow: a two-axle ("bicycle") model with a friction
 * circle on each axle.
 *
 * All the FWD character falls out of which axle gets which job:
 *  - engine torque only reaches the front, so throttle eats steering grip and
 *    the car pushes wide;
 *  - lifting or braking shifts weight forward and the light rear steps out;
 *  - the handbrake locks only the rear wheels. A locked tyre can't resist
 *    sideways motion any better than forward motion, so the back comes round.
 *
 * Coordinates: x right, z down the lot. heading 0 faces +x, and positive
 * rotation takes +x toward +z.
 */
export interface CarTuning {
  /** Peak friction coefficient of each axle on ordinary packed snow. */
  muFront: number;
  muRear: number;
  /** Engine force at the front wheels, N. */
  power: number;
  brake: number;
  /** 0..1, how completely the handbrake locks the rears. */
  handbrake: number;
  mass: number;
  inertia: number;
  /** Rolling + snow drag, 1/s-ish. */
  drag: number;
}

export const BASE_TUNING: CarTuning = {
  muFront: 0.7,
  muRear: 0.56,
  power: 6900,
  brake: 6500,
  handbrake: 0.85,
  mass: 1040,
  inertia: 1350,
  drag: 0.09,
};

export interface CarState {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  /** yaw rate */
  w: number;
  steer: number;
  frontSpin: number;
  rearLocked: number;
  /** smoothed longitudinal accel, for weight transfer and body pitch */
  ax: number;
  ay: number;
}

export interface CarInput {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
}

export const CAR = { a: 1.0, b: 1.55, cg: 0.5, length: 4.1, width: 1.68, maxSteer: 0.66 };
const G = 9.81;
const STEP = 1 / 240;

export const newCar = (x = 0, z = 0, heading = 0): CarState => ({
  x, z, heading, vx: 0, vz: 0, w: 0, steer: 0, frontSpin: 0, rearLocked: 0, ax: 0, ay: 0,
});

export const speedOf = (c: CarState) => Math.hypot(c.vx, c.vz);

/** Signed angle between where the car points and where it is going. */
export function slipAngle(c: CarState): number {
  if (speedOf(c) < 0.8) return 0;
  const f = Math.cos(c.heading) * c.vx + Math.sin(c.heading) * c.vz;
  const s = -Math.sin(c.heading) * c.vx + Math.cos(c.heading) * c.vz;
  return Math.atan2(s, f);
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Lateral tyre curve: rises fast, peaks near 9 degrees, then falls away. */
function lateral(alpha: number): number {
  return Math.sin(1.55 * Math.atan(9.5 * alpha));
}

export function stepCar(c: CarState, input: CarInput, t: CarTuning, dt: number, grip: (x: number, z: number) => number) {
  let left = dt;
  while (left > 1e-6) {
    const h = Math.min(STEP, left);
    substep(c, input, t, h, grip);
    left -= h;
  }
}

function substep(c: CarState, inp: CarInput, t: CarTuning, h: number, grip: (x: number, z: number) => number) {
  const cos = Math.cos(c.heading);
  const sin = Math.sin(c.heading);
  const v = Math.hypot(c.vx, c.vz);

  // Steering rack: quick, with less lock at speed so keyboards stay usable.
  const lock = CAR.maxSteer * (1 - 0.4 * clamp((v - 5) / 14, 0, 1));
  const target = clamp(inp.steer, -1, 1) * lock;
  const rate = 3.4 * h;
  c.steer += clamp(target - c.steer, -rate, rate);

  // Body-frame velocity
  const u = cos * c.vx + sin * c.vz;
  const s = -sin * c.vx + cos * c.vz;

  // Loads, with weight transfer
  const L = CAR.a + CAR.b;
  const shift = clamp((t.mass * c.ax * CAR.cg) / L, -2200, 2200);
  const Nf = Math.max(800, (t.mass * G * CAR.b) / L - shift);
  const Nr = Math.max(800, (t.mass * G * CAR.a) / L + shift);

  const fx = c.x + cos * CAR.a, fz = c.z + sin * CAR.a;
  const rx = c.x - cos * CAR.b, rz = c.z - sin * CAR.b;
  const capF = t.muFront * grip(fx, fz) * Nf;
  const capR = t.muRear * grip(rx, rz) * Nr;

  // --- Front axle: steers AND drives
  const cd = Math.cos(c.steer), sd = Math.sin(c.steer);
  const vf = s + c.w * CAR.a;
  const wu = cd * u + sd * vf;
  const wv = -sd * u + cd * vf;
  // One pedal each way: brake doubles as reverse once stopped.
  let driveF = inp.throttle * t.power * (1 - clamp(u / 24, 0, 1));
  let brakeForce = 0;
  if (inp.brake > 0) {
    if (u > 0.6) brakeForce = inp.brake * t.brake;
    else driveF -= inp.brake * t.power * 0.85 * (1 - clamp(-u / 11, 0, 1));
  }
  if (inp.throttle > 0 && u < -0.6) brakeForce = Math.max(brakeForce, inp.throttle * t.brake * 0.6);
  const dir = clamp(wu / 0.4, -1, 1);
  const wantF = driveF - dir * brakeForce * 0.68;
  const over = Math.abs(wantF) / capF;
  c.frontSpin = over > 1 ? clamp((over - 1) * 2, 0, 1) : 0;
  const longF = over > 1 ? Math.sign(wantF) * capF * 0.86 : wantF;
  const latRoomF = Math.sqrt(Math.max(0.16, 1 - (longF / capF) ** 2));
  const alphaF = Math.atan2(wv, Math.max(Math.abs(wu), 0.9));
  const latF = -capF * latRoomF * lateral(alphaF);

  // --- Rear axle: just along for the ride, until you pull the lever
  const vr = s - c.w * CAR.b;
  const alphaR = Math.atan2(vr, Math.max(Math.abs(u), 0.9));
  const rollLong = -clamp(u / 0.4, -1, 1) * Math.min(brakeForce * 0.32, capR * 0.9);
  const rollLat = -capR * Math.sqrt(Math.max(0.2, 1 - (rollLong / capR) ** 2)) * lateral(alphaR);
  const lockTarget = inp.handbrake ? t.handbrake : 0;
  c.rearLocked += (lockTarget - c.rearLocked) * Math.min(1, h * (inp.handbrake ? 16 : 9));
  const vrMag = Math.hypot(u, vr) + 0.35;
  const slideLong = (-capR * 0.5 * u) / vrMag;
  const slideLat = (-capR * 0.72 * vr) / vrMag;
  const longR = rollLong + (slideLong - rollLong) * c.rearLocked;
  const latR = rollLat + (slideLat - rollLat) * c.rearLocked;

  // --- Sum in body frame
  const Fu = cd * longF - sd * latF + longR - t.drag * t.mass * u * 0.9 - 1.1 * v * u;
  const Fs = sd * longF + cd * latF + latR - t.drag * t.mass * s * 0.5;
  const Mz = CAR.a * (sd * longF + cd * latF) - CAR.b * latR - c.w * t.inertia * 0.35;

  const au = Fu / t.mass, as = Fs / t.mass;
  c.ax += (au - c.ax) * Math.min(1, h * 9);
  c.ay += (as - c.ay) * Math.min(1, h * 9);
  c.vx += (cos * au - sin * as) * h;
  c.vz += (sin * au + cos * as) * h;
  c.w += (Mz / t.inertia) * h;
  c.x += c.vx * h;
  c.z += c.vz * h;
  c.heading += c.w * h;

  // Settle instead of creeping forever.
  if (v < 0.15 && inp.throttle === 0 && inp.brake === 0) {
    c.vx *= 0.96; c.vz *= 0.96; c.w *= 0.96;
  }
}
