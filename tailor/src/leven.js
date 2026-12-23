// Beweging van het lijf: ademen, wiegen, meezwaaien als je draait, een sprongetje van blijdschap. De stof reageert daarop.
import { rest } from "./rig.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Sprongetje: door de knieën, los van de grond, en verend landen. Hoogte van de heupen op tijd t. */
const UP = 0.2,
  AIR = 0.42,
  LAND = 0.42,
  HIGH = 6;
const hop = (t) => {
  if (t < UP) return -2.6 * Math.sin((t / UP) * Math.PI * 0.75);
  if (t < UP + AIR) {
    const q = (t - UP) / AIR;
    return HIGH * 4 * q * (1 - q) - 1.84 * (1 - q) ** 6;
  }
  const q = (t - UP - AIR) / LAND;
  return q < 1 ? -2.3 * Math.sin(q * Math.PI) * (1 - q * 0.5) : 0;
};
export const HOP = UP + AIR + LAND;

export class Motion {
  constructor() {
    this.t = 0;
    this.w = 0; // draaisnelheid, gladgestreken
    this.al = 0;
    this.out = this.vOut = this.lag = this.vLag = 0;
    this.jump = -1;
    this.energy = 1; // slapend wiegt het maatje bijna niet
    this.gustT = 6;
    this.p = rest();
  }
  hop() {
    if (this.jump < 0) this.jump = 0;
  }
  /** Zuchtje wind; vanzelf af en toe, of als je op de kleren tikt. */
  blow(x, z, sec = 0.7) {
    this.wind = { x, z, t: 0, sec };
  }
  /** Houding voor nu. spin: draaisnelheid van het lijf in rad/s. */
  step(dt, spin, sleepy = false) {
    this.t += dt;
    const w0 = this.w,
      k = 1 - Math.exp(-dt * 14);
    this.w += (clamp(spin, -8, 8) - this.w) * k;
    this.al = clamp((this.w - w0) / Math.max(dt, 1e-3), -55, 55);
    this.energy += ((sleepy ? 0.3 : 1) - this.energy) * (1 - Math.exp(-dt * 1.5));
    // armen: door het draaien naar buiten, de romp blijft bij het aanzetten even achter
    const spring = (x, v, to, f, z) => {
      const a = (to - x) * f * f - 2 * z * f * v;
      v += a * dt;
      return [x + v * dt, v];
    };
    [this.out, this.vOut] = spring(this.out, this.vOut, clamp(this.w * this.w * 0.005, 0, 0.36), 8, 0.35);
    [this.lag, this.vLag] = spring(this.lag, this.vLag, clamp(-this.al * 0.012, -0.22, 0.22), 9, 0.4);
    let y = 0,
      air = 0;
    if (this.jump >= 0) {
      this.jump += dt;
      if (this.jump >= HOP) this.jump = -1;
      else {
        y = hop(this.jump);
        air = Math.max(0, this.jump > UP && this.jump < UP + AIR ? y : 0);
      }
    }
    let gust = null;
    this.gustT -= dt;
    if (this.gustT < 0) {
      this.gustT = 7 + Math.random() * 9;
      if (!sleepy) this.blow((Math.random() - 0.5) * 260, 90 + Math.random() * 120, 1.3);
    }
    if (this.wind) {
      const g = this.wind;
      g.t += dt;
      if (g.t > g.sec) this.wind = null;
      else {
        const s = Math.sin((g.t / g.sec) * Math.PI);
        gust = [g.x * s, g.z * s, this.t * 5];
      }
    }
    this.gust = gust;
    return this.at(this.t, y, air);
  }
  /** De rusthouding op tijd t, met heupen op hoogte y en voeten los van de grond. */
  at(t, y = 0, air = 0) {
    const e = this.energy,
      s = Math.sin(t * 0.62) * e, // gewicht van het ene been op het andere
      b = Math.sin(t * 1.55), // adem
      p = this.p,
      flap = clamp(y / HIGH, -0.5, 1);
    p.x = 1.25 * s;
    p.z = 0.35 * Math.sin(t * 0.41 + 1) * e;
    p.y = -0.35 - 0.16 * s * s + y;
    p.tilt = -0.02 * s;
    p.turn = 0.03 * Math.sin(t * 0.37 + 2) * e;
    p.lean = 0.034 * s;
    p.twist = 0.045 * Math.sin(t * 0.43) * e + this.lag;
    p.bow = 0.012 * b + (1 - e) * 0.05 - 0.05 * Math.min(0, y) * 0.3;
    const L = 0.05 * Math.sin(t * 0.62 - 0.7) * e;
    p.arm = [
      0.012 * b + this.out + 0.34 * Math.max(0, flap),
      L + 0.02,
      0.05 + 0.03 * s + 0.12 * Math.max(0, flap),
      0.012 * b + this.out + 0.34 * Math.max(0, flap),
      -L + 0.02,
      0.05 - 0.03 * s + 0.12 * Math.max(0, flap),
    ];
    p.lift = [air, air];
    p.fwd = [0, 0];
    return p;
  }
}
