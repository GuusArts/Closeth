// Het podium: trekt een of meer stukken aan het onzichtbare lichaam aan en laat je eromheen draaien.
import * as THREE from "three";
import { bodyFor, Field } from "./body.js";
import { Mate } from "./mate.js";
import { sew } from "./sim.js";
import { normals, Viewer } from "./view.js";
import { cloth, points, tailor } from "./tailor.js";

const text = (m) => `${m.subcategory || ""} ${m.name || ""}`.toLowerCase();
/** Van huid naar buiten. */
export const rank = (m) =>
  m.over
    ? 3
    : m.category === "bottom"
      ? 0
      : m.category !== "outerwear" && m.category !== "top" && m.category !== "dress"
        ? 9
        : /winterjas|parka|lange jas|mantel/.test(text(m))
          ? 6
          : /blazer|colbert/.test(text(m))
            ? 4
            : /bodywarmer|gilet/.test(text(m))
              ? 5
              : m.category === "outerwear"
                ? 5.5
                : /\bvest\b|cardigan/.test(text(m))
                  ? 3
                  : m.category === "dress"
                    ? 1
                    : 2;
/** Kan dit stuk los gedragen worden? */
const opens = (m) => m.category === "outerwear" || /\bvest\b|cardigan|overhemd|blouse|blazer|colbert|jasje|bodywarmer|rits/.test(text(m));
/** Waar het maatje naar kijkt als er iets verandert: opzij en omlaag. */
const LOOK = { shoes: [0.12, 0.42], bottom: [0, 0.36], top: [0, 0.3], dress: [0, 0.34], outerwear: [0.55, 0.26], accessory: [0, -0.2] };
const idle = () => new Promise((r) => setTimeout(r, 0)),
  ease = (t) => 1 - (1 - t) ** 3;

export class Stage {
  constructor(el, o = {}) {
    this.o = o;
    this.v = new Viewer(el, o);
    this.el = el;
    this.cache = new Map();
    this.plain = new Set();
    this.parts = new Map();
    this.job = 0;
    this.spin = o.spin ?? 0.22;
    this.vy = 0;
    this.zoom = 1;
    this.auto = true;
    this.hand();
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d"),
      g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "rgba(20,14,8,.42)");
    g.addColorStop(0.45, "rgba(20,14,8,.17)");
    g.addColorStop(1, "rgba(20,14,8,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.visible = false;
    this.v.scene.add(this.floor);
    let last = 0;
    const tick = (t) => {
      if (this.dead) return;
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, (t - last) / 1000 || 0);
      last = t;
      if (document.hidden) return;
      this.move(dt);
    };
    if (!o.still) requestAnimationFrame(tick);
  }
  hand() {
    const E = this.el,
      P = new Map();
    let pinch = 0,
      moved = 0;
    E.style.touchAction = this.o.touch ?? "none";
    E.style.cursor = "grab";
    E.addEventListener("pointerdown", (e) => {
      E.setPointerCapture?.(e.pointerId);
      P.set(e.pointerId, [e.clientX, e.clientY]);
      moved = 0;
      this.held = true;
      this.vy = 0;
      this.rouse();
      E.style.cursor = "grabbing";
    });
    E.addEventListener("pointermove", (e) => {
      const p = P.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0],
        dy = e.clientY - p[1];
      P.set(e.pointerId, [e.clientX, e.clientY]);
      moved += Math.abs(dx) + Math.abs(dy);
      if (P.size === 1) {
        this.v.yaw -= dx * 0.011;
        this.vy = -dx * 0.011 * 60;
        if (!this.o.flat) this.v.pitch = Math.max(-0.25, Math.min(0.9, this.v.pitch + dy * 0.005));
        this.auto = false;
        this.dirty = true;
      } else {
        const [a, b] = [...P.values()],
          d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) this.zoom = Math.max(0.45, Math.min(1.5, (this.zoom * pinch) / d));
        pinch = d;
        this.dirty = true;
      }
    });
    const up = (e) => {
      P.delete(e.pointerId);
      pinch = 0;
      if (!P.size) {
        this.held = false;
        E.style.cursor = "grab";
        if (moved < 6 && e.type === "pointerup") this.tap(e);
        clearTimeout(this.wake);
        this.wake = setTimeout(() => {
          this.auto = true;
        }, 3500);
      }
    };
    E.addEventListener("pointerup", up);
    E.addEventListener("pointercancel", up);
    E.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && this.o.touch) return;
        e.preventDefault();
        this.zoom = Math.max(0.45, Math.min(1.5, this.zoom * (1 + e.deltaY * 0.001)));
        this.dirty = true;
      },
      { passive: false },
    );
  }
  /** Welk stuk raak je aan? */
  tap(e) {
    if (!this.o.onTap && !this.mate) return;
    const b = this.el.getBoundingClientRect(),
      r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.v.cam);
    const hit = r.intersectObjects(this.v.root.children, true)[0];
    let g = hit?.object;
    while (g && !g.userData.id) g = g.parent;
    if (g && g === this.mate?.root) {
      this.mate.poke();
      this.dirty = true;
      return;
    }
    this.o.onTap?.(g?.userData.id ?? null);
  }
  /** Iemand is er weer: even schrikken, dan door met de oude stemming. */
  rouse() {
    const m = this.mate;
    if (!m) return;
    m.quiet = 0;
    if (m.mood === "slaap") {
      m.calm = this.before ?? "blij";
      m.feel("verrast", 1.1);
    }
  }
  /** Hoe goed past de outfit? 0 tot 100, van het pasmodel in de app. Dezelfde grenzen als de woorden erbij. */
  judge(score = null) {
    const m = this.mate;
    this.score = score;
    if (!m || this.busy) return;
    this.rouse();
    m.feel(this.bare ? "oeps" : score == null || score >= 60 ? "blij" : score >= 40 ? "nieuwsgierig" : score >= 20 ? "twijfel" : "oeps");
    if (score >= 80 && !this.bare) this.cheer();
    this.dirty = true;
  }
  /** Even glunderen, bijvoorbeeld omdat de outfit een favoriet werd. */
  cheer() {
    if (!this.mate) return;
    this.mate.feel("trots", 2.8);
    this.mate.nod = 1;
  }
  move(dt) {
    const v = this.v;
    if (!this.held) {
      if (Math.abs(this.vy) > 0.02) {
        v.yaw += this.vy * dt;
        this.vy *= Math.exp(-dt * 3.2);
        this.dirty = true;
      } else if (this.mate && this.auto && this.spin) {
        // met een gezicht erbij draait het podium niet eindeloos rond, het wiegt en blijft je aankijken
        if (this.mate.mood !== "slaap") {
          this.sway = (this.sway ?? 0) + dt;
          const to = Math.round(v.yaw / (2 * Math.PI)) * 2 * Math.PI + 0.5 * Math.sin(this.sway * 0.45);
          v.yaw += (to - v.yaw) * (1 - Math.exp(-dt * 1.6));
          v.pitch += (0.04 - v.pitch) * (1 - Math.exp(-dt * 1.2));
          this.dirty = true;
        }
      } else if (this.auto && this.spin && this.parts.size) {
        v.yaw += this.spin * dt;
        this.dirty = true;
      }
    }
    if (this.mate) {
      const m = this.mate;
      if (Math.abs(this.vy) > 9 && m.mood !== "oeps") m.feel("oeps", 1.6);
      if (this.held || this.busy) m.quiet = 0;
      if (m.quiet > 40 && m.mood !== "slaap") {
        this.before = m.calm;
        m.feel("slaap");
      }
      if (m.step(dt, v.yaw)) this.dirty = true;
    }
    if (this.held) this.goalYaw = null;
    if (this.goalYaw != null) {
      const d = this.goalYaw - v.yaw;
      if (Math.abs(d) < 0.004) this.goalYaw = null;
      else v.yaw += d * (1 - Math.exp(-dt * 7));
      this.dirty = true;
    }
    const G = this.goal;
    if (G) {
      const k = 1 - Math.exp(-dt * 6);
      if (v.mid.distanceTo(G.mid) > 0.05 || Math.abs(v.dist - G.dist * this.zoom) > 0.1) {
        v.mid.lerp(G.mid, k);
        v.dist += (G.dist * this.zoom - v.dist) * k;
        this.dirty = true;
      }
    }
    if (this.dirty) {
      this.dirty = false;
      v.draw();
    }
  }
  aim(jump) {
    const v = this.v,
      keep = [v.mid.clone(), v.dist];
    v.frame(this.o.pad ?? 1.12);
    const b = new THREE.Box3().setFromObject(v.root),
      s = b.getSize(new THREE.Vector3()),
      c = b.getCenter(new THREE.Vector3());
    this.goal = { mid: v.mid.clone(), dist: v.dist };
    const w = Math.max(s.x, 26) * 1.25,
      d = Math.max(s.z, 24) * 1.7;
    this.floor.scale.set(w, d, 1);
    this.floor.position.set(c.x, b.min.y - (this.whole ? 0 : Math.min(9, s.y * 0.09)), c.z);
    this.floor.visible = this.o.floor !== false;
    if (!jump && this.shown) {
      v.mid.copy(keep[0]);
      v.dist = keep[1];
    } else v.dist = this.goal.dist * this.zoom;
    this.shown = true;
    this.dirty = true;
  }
  clear() {
    this.job++;
    for (const g of this.parts.values()) this.drop(g);
    this.parts.clear();
    this.shown = false;
    this.busy = false;
    this.floor.visible = !!this.last;
    this.dirty = true;
    if (this.mate && this.last) {
      // alles uit: het maatje staat er wat verlegen bij
      this.mate.hat();
      this.mate.fit(...this.last);
      this.bare = true;
      this.judge();
      this.aim(true);
    }
  }
  drop(g) {
    g.removeFromParent();
    g.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material || [])) {
        m.map?.dispose?.();
        m.dispose();
      }
    });
  }
  /** pieces: [{ id, im: ImageData, meta }]. Geeft per stuk terug hoe het gemaakt is. */
  async wear(pieces, tell = () => {}) {
    if (this.o.mate && !this.mate) {
      this.mate = new Mate();
      this.v.root.add(this.mate.root);
    }
    const m = this.mate,
      has = (c) => pieces.some((p) => p.meta.category === c);
    if (m) {
      this.busy = true;
      this.bare = !has("bottom") && !has("dress");
      const fresh = pieces.find((p) => !this.parts.has(p.id));
      this.rouse();
      if (this.shown) {
        m.feel("nieuwsgierig");
        const to = LOOK[fresh?.meta.category];
        if (to) m.glance(...to, 2.2);
      }
    }
    for (;;) {
      this.at = null;
      try {
        const r = await this.dress(pieces, tell);
        if (r && m) {
          this.busy = false;
          m.nod = 1;
          this.judge(this.score);
        }
        return r;
      } catch (e) {
        // één lastig stuk mag nooit de hele outfit kosten: dat stuk komt er dan zonder naaien bij
        const id = this.at;
        if (id == null || this.plain.has(id)) throw e;
        console.warn("kleermaker: zonder naaien", id, e);
        this.plain.add(id);
      }
    }
  }
  async dress(pieces, tell) {
    const job = ++this.job,
      on = () => job === this.job,
      list = pieces.map((p) => ({ ...p, rank: rank(p.meta) })).sort((a, b) => a.rank - b.rank),
      whole = (this.whole = list.length > 1 || !!this.mate);
    for (const p of list)
      if (!this.cache.has(p.id)) {
        tell("cut", p.id);
        this.at = p.id;
        await idle();
        if (!on()) return null;
        const q = points(p.im, p.meta);
        this.cache.set(p.id, { q, front: cloth(p.im, q) });
      }
    // elke laag iets ruimer dan die eronder
    let chest = 0,
      sleeve = 0,
      deg = null;
    const made = [];
    for (const p of list) {
      const k = this.cache.get(p.id),
        layered = whole && p.rank >= 3 && p.rank < 9 && chest > 0,
        over = layered
          ? { chest: chest + 3.5, sleeve: sleeve ? sleeve + 2 : 0, open: opens(p.meta), ease: opens(p.meta) ? 1.3 : 1.18 }
          : p.rank >= 4 && p.rank < 9 && this.o.open
            ? { open: true }
            : {};
      if (whole && p.rank === 0) over.inseam = 70;
      else if (whole && !layered && p.rank < 9) over.ease = 1.15;
      this.at = p.id;
      const t = tailor(p.im, p.meta, over, this.plain.has(p.id) ? { ...k.q, f: null } : k.q, k.front);
      made.push({ p, t });
      if (t.f === "t") {
        chest = Math.max(chest, t.chest);
        if (t.cloth.girths.arm) sleeve = Math.max(sleeve, t.cloth.girths.arm[t.cloth.girths.arm.length >> 1][1]);
        deg = Math.max(deg ?? 0, t.cloth.deg);
      }
    }
    deg = deg ?? 18;
    const cloths = made.filter((m) => m.t.cloth),
      legs = cloths.some((m) => m.t.f === "b");
    for (const m of cloths)
      if (m.t.f === "t" && m.t.cloth.deg !== deg) {
        const k = this.cache.get(m.p.id);
        this.at = m.p.id;
        m.t = tailor(
          m.p.im,
          m.p.meta,
          {
            chest: m.t.chest,
            sleeve: 0,
            arm: deg,
            open: whole && m.p.rank >= 3 && opens(m.p.meta),
            ease: whole && m.p.rank >= 1 ? 1.12 + 0.05 * m.p.rank : 1,
          },
          k.q,
          k.front,
        );
      }
    const body = bodyFor(
        cloths.map((m) => m.t.cloth),
        deg,
        true,
      ),
      next = new Map(),
      add = (m, g) => {
        g.userData.id = m.p.id;
        next.set(m.p.id, g);
      };
    const swap = () => {
      for (const [id, g] of this.parts) if (next.get(id) !== g) this.drop(g);
      this.parts = next;
    };
    let naked = null;
    if (cloths.length || this.mate) {
      let core = new Field(body, true),
        all = new Field(body);
      naked = all;
      const bodyLegs = legs
        ? bodyFor(
            cloths.map((m) => m.t.cloth),
            deg,
            false,
          )
        : null;
      if (whole) {
        this.v.root.visible = this.parts.size > 0;
      }
      for (const m of cloths) {
        tell("sew", m.p.id);
        this.at = m.p.id;
        await idle();
        if (!on()) return null;
        const c = m.t.cloth;
        let F = [core, all];
        if (m.t.f === "b") {
          const L = (naked = new Field(bodyLegs));
          F = [L, L];
        }
        const s = sew(c, F, { frames: 110, floor: whole ? 2.5 : -1e9 });
        while (!s.done) {
          s.step(8);
          await idle();
          if (!on()) return null;
        }
        if (whole) {
          core = core.clone();
          all = all.clone();
          const N = normals(c);
          core.wrap(c.pos, N, 0.55, c.group ? (i) => !c.group[i] : undefined);
          all.wrap(c.pos, N, 0.55);
        }
      }
    }
    if (!on()) return null;
    const fresh = [],
      tops = cloths.filter((m) => m.t.f === "t"),
      hat = list.some((p) => /muts|pet|hoed|cap\b/.test(text(p.meta)));
    for (const m of made) {
      const { t } = m;
      this.at = m.p.id;
      if (t.cloth) {
        const k = tops.indexOf(m);
        const g = this.v.add(t.cloth, t.maps, {
          ...t.look,
          lift: Math.max(0, k) * 1.6 + (this.mate ? 1.2 : 0),
          under: k >= 0 && k < tops.length - 1,
        });
        if (t.hood && (!hat || this.mate)) this.hood(g, t);
        fresh.push([m, g]);
      } else {
        const g = this.v.addPuff(t.puff, t.maps, t.look);
        if (whole) this.put(m, g, t, body);
        fresh.push([m, g]);
      }
    }
    this.at = null;
    if (this.mate) {
      this.last = [naked, body];
      this.mate.fit(naked, body, { cuffs: this.cuffs(cloths), shoes: list.some((p) => p.meta.category === "shoes") });
      const cap = fresh.find(([m]) => m.t.puff && /muts|pet|hoed|cap\b/.test(text(m.p.meta)));
      this.mate.hat(cap?.[1], cap?.[0].t.puff);
    }
    for (const [m, g] of fresh) add(m, g);
    swap();
    this.v.root.visible = true;
    this.aim();
    tell("done");
    return made.map(({ p, t }) => ({ id: p.id, sewn: !!t.cloth, iou: t.iou ?? t.points.iou }));
  }
  /** Zet de capuchon op de hals: precies waar de halspunten van de foto na het naaien zijn beland. */
  hood(g, t) {
    const c = t.cloth,
      find = (p) => {
        let best = 1e9,
          v = 0;
        for (const P of c.panels)
          if (P.face > 0 && P.name.startsWith("voor"))
            P.uv.forEach((col, i) =>
              col.forEach((q, j) => {
                const e = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
                if (e < best) {
                  best = e;
                  v = P.ids[i][j];
                }
              }),
            );
        return [0, 1, 2].map((k) => c.pos[v * 3 + k]);
      },
      a = find(t.points.L.nL),
      b = find(t.points.L.nR),
      h = this.v.addPuff(t.hood.puff, t.hood.maps, t.look);
    if (this.mate) {
      // iemand die je aankijkt draagt zijn capuchon af: hij ligt open op de rug
      const q = new THREE.Group();
      h.position.set(-t.hood.foot[0], -t.hood.foot[1], 0);
      q.add(h);
      q.scale.set(1, 0.72, 0.55);
      q.rotation.x = -2.05;
      q.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1.5, (a[2] + b[2]) / 2 - 6.5);
      return g.add(q);
    }
    h.position.set((a[0] + b[0]) / 2 - t.hood.foot[0], (a[1] + b[1]) / 2 - t.hood.foot[1], (a[2] + b[2]) / 2);
    g.add(h);
  }
  /** Lange mouwen: midden en richting van de boord, rechts en links, gespiegeld naar rechts. Daar komt de hand uit. */
  cuffs(cloths) {
    const best = [null, null];
    for (const { t } of cloths)
      if (t.f === "t")
        for (const s of [0, 1]) {
          const sum = [0, 0, 0, 0],
            up = [0, 0, 0, 0],
            p = t.cloth.pos;
          for (const P of t.cloth.panels) {
            if (!P.name.startsWith("mouw")) continue;
            for (const [ax, at] of P.open || []) {
              const I = P.ids,
                step = at === 0 ? 1 : -1,
                row = (k) => (ax === "j" ? I.map((c) => c[at + step * k]) : I[at + step * k]);
              for (const [R, o] of [
                [row(0), sum],
                [row(5), up],
              ])
                for (const v of R || [])
                  if (v !== undefined && p[v * 3] < 0 === !!s) {
                    o[0] += Math.abs(p[v * 3]);
                    o[1] += p[v * 3 + 1];
                    o[2] += p[v * 3 + 2];
                    o[3]++;
                  }
            }
          }
          if (!sum[3] || !up[3]) continue;
          const a = [0, 1, 2].map((k) => sum[k] / sum[3]),
            b = [0, 1, 2].map((k) => up[k] / up[3]),
            d = a.map((v, k) => v - b[k]),
            l = Math.hypot(...d) || 1;
          if (a[1] < 104 && (!best[s] || a[1] < best[s].at[1]))
            best[s] = { at: a.map((v, k) => v - (d[k] / l) * 0.6), to: d.map((v) => v / l) };
        }
    return best;
  }
  /** Schoenen op de vloer, muts op het hoofd, tas naast de hand. */
  put(m, g, t, body) {
    const s = text(m.p.meta),
      q = t.puff,
      k = q.pos;
    if (m.p.meta.category === "shoes") {
      let lo = 1e9,
        z0 = 1e9;
      for (let i = 0; i < k.length; i += 3) {
        lo = Math.min(lo, k[i + 1]);
        z0 = Math.min(z0, k[i + 2]);
      }
      if (q.pair) for (let i = 0; i < k.length; i += 3) k[i] += Math.sign(k[i]) * (q.stand ? 2.6 : 4);
      g.position.set(0, -lo, q.stand ? 5 : -z0 - 9);
    } else if (/muts|pet|hoed|cap/.test(s)) g.position.set(0, 172, 1);
    else if (/bril/.test(s) && this.mate) {
      g.scale.setScalar(15.4 / q.size[0]);
      g.position.set(0, 165.9, 10.2);
      this.mate.inner.add(g);
    } else if (/bril/.test(s)) g.position.set(0, 163, 9);
    else if (/tas|rugzak/.test(s)) {
      const h = body.point(1, 56);
      g.position.set(h[0] + 6, h[1] - q.size[1] / 2, h[2] + 4);
    } else g.position.set(-46, 40, 0);
  }
  shot(yaw = 0, pitch = 0.04) {
    this.v.yaw = yaw;
    this.v.pitch = pitch;
    if (this.goal) {
      this.v.mid.copy(this.goal.mid);
      this.v.dist = this.goal.dist;
    }
    this.mate?.settle(yaw);
    this.v.draw();
  }
  turnTo(y) {
    this.auto = false;
    this.vy = 0;
    const d = y - this.v.yaw;
    this.goalYaw = this.v.yaw + d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    clearTimeout(this.wake);
    this.wake = setTimeout(() => {
      this.auto = true;
    }, 5000);
  }
  resize() {
    this.v.size();
    if (this.parts.size) this.aim(true);
    this.dirty = true;
  }
  end() {
    this.dead = true;
    this.job++;
    this.v.r.dispose();
  }
}
/** Foto van het net (of data-url) naar beeldpunten, niet groter dan nodig, strak om het stuk. */
export async function picture(url, max = 640) {
  const i = new Image();
  i.crossOrigin = "anonymous";
  i.src = url;
  await i.decode();
  const f = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)),
    c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(i.naturalWidth * f));
  c.height = Math.max(1, Math.round(i.naturalHeight * f));
  const g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high";
  g.drawImage(i, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height),
    a = d.data,
    w = c.width,
    h = c.height;
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (a[(y * w + x) * 4 + 3] > 127) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
  if (x1 <= x0) throw new Error("leeg");
  return g.getImageData(x0, y0, x1 - x0, y1 - y0);
}
