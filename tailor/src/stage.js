// Het podium: trekt een of meer stukken aan het onzichtbare lichaam aan en laat je eromheen draaien.
import * as THREE from "three";
import { armAt, bodyFor, Field } from "./body.js";
import { foot, Mate } from "./mate.js";
import { boots } from "./shoe.js";
import { covered, iron, refine } from "./drape.js";
import { Motion } from "./leven.js";
import { Live } from "./live.js";
import { CHEST, FOOT, FORE, rest, Rig, SHIN } from "./rig.js";
import { sew } from "./sim.js";
import { normals, shade, Viewer } from "./view.js";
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
const LIFT = 0.3;
/** Hoe los valt een stof? Leer en jeans zwaaien nauwelijks, zijde en tricot juist wel. */
const LOS = {
  denim: 0.6,
  leer: 0.45,
  suede: 0.6,
  tweed: 0.75,
  brei: 1.1,
  jersey: 1.2,
  katoen: 1.1,
  satijn: 1.6,
  nylon: 0.8,
  corduroy: 0.7,
  keper: 0.8,
  linnen: 1,
  dons: 0.45,
};
/** Hoe snel elke stof weer stil hangt: satijn wappert lang na, leer niet. */
const DEMPT = { satijn: 2.2, jersey: 3.2, katoen: 3.4, linnen: 3.4, brei: 4, nylon: 3.6, keper: 4.6, corduroy: 5, denim: 5.4, tweed: 5.4, suede: 6, leer: 7.5, dons: 5.5 };
const idle = () => new Promise((r) => setTimeout(r, 0)),
  ease = (t) => 1 - (1 - t) ** 3;

export class Stage {
  constructor(el, o = {}) {
    this.o = o;
    this.v = new Viewer(el, o);
    this.el = el;
    this.cache = new Map();
    this.kept = new Map();
    this.cost = 8; // hoelang het beeld ertussendoor bezig is, in ms
    this.plain = new Set();
    this.parts = new Map();
    this.job = 0;
    this.spin = o.spin ?? 0.22;
    this.vy = 0;
    this.zoom = 1;
    this.eye = new THREE.Vector3();
    this.auto = true;
    this.motion = new Motion();
    this.was = 0;
    this.slow = 0;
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
      this.keepUp(t - last);
      last = t;
      if (document.hidden) return;
      this.move(dt);
    };
    if (!o.still) requestAnimationFrame(tick);
  }
  /** Haalt dit toestel de beeldjes niet, dan iets minder scherp tekenen: liever soepel. */
  keepUp(ms) {
    if (this.busy || !this.parts.size || ms > 400) return;
    this.pace = (this.pace ?? 16) + (ms - (this.pace ?? 16)) * 0.03;
    this.beats = (this.beats ?? 0) + 1;
    if (this.beats < 90 || this.pace < 42) return;
    this.beats = 0;
    this.pace = 16;
    if (this.v.softer()) this.dirty = true;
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
        if (pinch) this.closer(pinch / d, (a[1] + b[1]) / 2);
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
        this.closer(1 + Math.max(-250, Math.min(250, e.deltaY)) * 0.0014, e.clientY);
      },
      { passive: false },
    );
  }
  /** Dichterbij of verder weg; wat er onder je vinger zit blijft onder je vinger. Dichtbij genoeg zie je de draden. */
  closer(k, clientY) {
    const G = this.goal,
      was = this.zoom,
      b = this.el.getBoundingClientRect();
    this.zoom = Math.max(0.16, Math.min(1.5, was * k));
    this.dirty = true;
    if (!G) return;
    const half = G.dist * Math.tan((this.v.cam.fov * Math.PI) / 360),
      at = 1 - (2 * (clientY - b.top)) / b.height,
      reach = half * Math.max(0, 1 - this.zoom);
    this.up = Math.max(-reach, Math.min(reach, (this.up ?? 0) + at * half * (was - this.zoom)));
  }
  /** Een duwtje, om te zien hoe de stof meebeweegt: "draai", "sprong" of "wind". */
  nudge(what) {
    this.rouse();
    this.auto = true;
    if (what === "draai") this.vy = 8.5;
    else if (what === "sprong") this.motion.hop();
    else
      this.motion.blow(
        Math.cos(this.v.yaw) * 430 - Math.sin(this.v.yaw) * 200,
        -Math.sin(this.v.yaw) * 430 - Math.cos(this.v.yaw) * 200,
        1.5,
      );
    this.dirty = true;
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
      if (this.mate.mood === "verrast" || this.mate.mood === "trots") this.motion.hop();
      this.dirty = true;
      return;
    }
    // tik je op de kleren, dan geven ze mee
    if (hit) this.motion.blow(-Math.sin(this.v.yaw) * 620, -Math.cos(this.v.yaw) * 620, 0.28);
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
    this.motion.hop();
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
      const to = this.eye.copy(G.mid);
      to.y += this.up ?? 0;
      if (v.mid.distanceTo(to) > 0.02 || Math.abs(v.dist - G.dist * this.zoom) > 0.05) {
        v.mid.lerp(to, k);
        v.dist += (G.dist * this.zoom - v.dist) * k;
        this.dirty = true;
      }
    }
    if (this.rig && this.parts.size && !this.busy) this.live(dt);
    this.was = v.yaw;
    if (this.dirty) {
      this.dirty = false;
      this.mate?.near(v.fine);
      v.draw();
    }
  }
  /** Lijf en stof een beeldje verder. De camera draait om het lijf; voor de stof voelt dat als een lijf dat draait. */
  live(dt) {
    if (dt <= 0) return;
    const w = (this.was - this.v.yaw) / dt,
      M = this.motion,
      sleepy = this.mate?.mood === "slaap",
      p = this.mate ? M.step(dt, w, sleepy) : (M.step(dt, w), rest());
    this.pose(p);
    const t0 = performance.now(),
      own = this.mate ? M.gust : null,
      moving = !!this.mate || Math.abs(M.w) > 0.02 || this.swing;
    if (moving) {
      let fast = 0;
      for (const g of this.parts.values()) {
        const L = g.userData.live;
        if (!L) continue;
        L.step(Math.min(dt, 1 / 40), M.w, M.al, own);
        fast = Math.max(fast, L.speed);
      }
      this.swing = fast > 1.5;
      this.dirty = true;
      // trage telefoon? Dan met minder stapjes per beeld
      this.slow += (performance.now() - t0 - this.slow) * 0.05;
      const n = this.slow > 10 ? 3 : this.slow < 5 ? 4 : 0;
      if (n) for (const g of this.parts.values()) if (g.userData.live) g.userData.live.sub = n;
    }
  }
  /** Zet het skelet, het maatje en alles wat eraan hangt in houding p. */
  pose(p) {
    const r = this.rig.set(p);
    this.mate?.pose(r);
    for (const g of this.parts.values())
      for (const [w, b] of g.userData.tags || []) {
        w.matrix.set(...r.m[b], 0, 0, 0, 1);
        w.matrixWorldNeedsUpdate = true;
      }
  }
  aim(jump) {
    const v = this.v,
      keep = [v.mid.clone(), v.dist];
    v.frame(this.o.pad ?? 1.12, !!this.mate);
    const b = new THREE.Box3().setFromObject(v.root);
    if (this.mate) b.max.x = -(b.min.x = -Math.max(-b.min.x, b.max.x));
    const s = b.getSize(new THREE.Vector3()),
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
        this.cache.set(p.id, { q, front: cloth(p.im, q), nr: (this.count = (this.count ?? 0) + 1) });
      }
    // elke laag iets ruimer dan die eronder
    let chest = 0,
      sleeve = 0;
    // armen ontspannen langs het lijf; onder een dikke jas staan ze iets verder uit
    // altijd dezelfde stand, dan hoeft wat al genaaid is niet opnieuw als er een jas bij komt
    const deg = 15,
      made = [];
    for (const p of list) {
      const k = this.cache.get(p.id),
        layered = whole && p.rank >= 3 && p.rank < 9 && chest > 0,
        over = layered
          ? { chest: chest + 3.5, sleeve: sleeve ? sleeve + 2 : 0, open: opens(p.meta), ease: opens(p.meta) ? 1.3 : 1.18 }
          : p.rank >= 4 && p.rank < 9 && this.o.open
            ? { open: true }
            : {};
      over.arm = deg;
      // ook een losse broek krijgt benen op maat van het lijf, tot net boven de voet: wat langer is valt onderaan dicht
      if (p.rank === 0) over.inseam = whole ? 80 : 71;
      else if (whole && !layered && p.rank < 9) over.ease = 1.15;
      this.at = p.id;
      const key = JSON.stringify(over) + this.plain.has(p.id);
      let t = k.cut?.get(key);
      if (!t) {
        t = tailor(p.im, p.meta, over, this.plain.has(p.id) ? { ...k.q, f: null } : k.q, k.front);
        if (t.cloth) t.flat = t.cloth.pos.slice();
        (k.cut ??= new Map()).set(key, t);
        if (k.cut.size > 3) k.cut.delete(k.cut.keys().next().value);
      }
      made.push({ p, t, over: !!layered, key: `${p.id}${k.nr}${key}` });
      if (t.f === "t") {
        chest = Math.max(chest, t.chest);
        // een wijde korte mouw past opgevouwen onder een jas; alleen een lange mouw vraagt om een ruimere jas
        const A = t.cloth.girths.arm;
        if (A) sleeve = Math.max(sleeve, Math.min(A[A.length >> 1][1], A[A.length - 1][0] > 35 ? 99 : 12.5));
      }
    }
    const cloths = made.filter((m) => m.t.cloth),
      legs = cloths.some((m) => m.t.f === "b");
    // een jas over een shirt heen is altijd ruimer: het lijf hoeft daar niet naar te kijken en blijft dus gelijk als de jas uitgaat
    const near = cloths.filter((m) => !m.over).map((m) => m.t.cloth),
      body = bodyFor(near, deg, true),
      next = new Map(),
      add = (m, g) => {
        g.userData.id = m.p.id;
        next.set(m.p.id, g);
      };
    const swap = () => {
      for (const [id, g] of this.parts) if (next.get(id) !== g) this.drop(g);
      this.parts = next;
    };
    // hetzelfde lijf als net? Dan mag alles wat al genaaid is blijven
    const size = (b) =>
        [...Array(16)].map((_, i) => b.kT(78 + i * 4).toFixed(3)) + "" + b.parts.map((q) => [q[2].toFixed(2), q[3].toFixed(2)]),
      bodyLegs = legs ? bodyFor(near, deg, false) : null,
      same = size(body) + (bodyLegs ? size(bodyLegs) : "") + whole;
    // de laatste paar lijven blijven bewaard, met alles wat er voor genaaid is
    const kept = this.kept.get(same) ?? { nr: (this.count = (this.count ?? 0) + 1), rig: new Rig(body), sewn: new Map(), fields: null };
    this.kept.delete(same);
    this.kept.set(same, kept);
    if (this.kept.size > 3) this.kept.delete(this.kept.keys().next().value);
    const rig = (this.rig = kept.rig),
      sewn = kept.sewn,
      side = armAt(body);
    let naked = null,
      core,
      all,
      chain = "";
    if (cloths.length || this.mate) {
      kept.fields ??= [new Field(body, true), new Field(body), bodyLegs && new Field(bodyLegs)];
      [core, all] = kept.fields;
      naked = kept.fields[2] ?? all;
      if (whole) {
        this.v.root.visible = this.parts.size > 0;
      }
      for (const m of cloths) {
        chain += "/" + m.key;
        const done = sewn.get(chain);
        if (done) {
          // opnieuw vooraan: het langst niet gebruikte valt er straks als eerste uit
          sewn.delete(chain);
          sewn.set(chain, done);
          Object.assign(m, done.m);
          ({ core, all } = done);
          continue;
        }
        tell("sew", m.p.id);
        this.at = m.p.id;
        await idle();
        if (!on()) return null;
        const c = (m.grof = { ...m.t.cloth, pos: m.t.flat.slice() }),
          sleeves = m.t.f === "t" && !c.bare;
        let F = [core, all];
        if (m.t.f === "b") {
          // op iemand rust de zoom op de voet; een losse broek valt recht om de enkels, dan blijven de pijpen uit elkaar
          const step = whole
            ? naked.clone().join((x, y, z) => foot(Math.abs(x), y, z) - 0.7, [-17, 0, -9], [17, 19, 17])
            : naked.clone().join((x, _, z) => Math.hypot(Math.abs(x) - 9.4, z + 1.4) - 4.4, [-17, 0, -9], [17, 26, 7]);
          F = [step, step];
        }
        m.F = F;
        // met geheven armen naaien en ze daarna laten zakken: zo komen de plooien onder de oksel en langs de mouw
        const arms = (k) => ({ ...rest(), arm: [k, 0, 0, k, 0, 0] }),
          floor = whole ? 1.2 : -1e9;
        for (const s of [
          () => sew(c, F, { frames: 64, sub: 10, floor, arms: side, pose: sleeves && { rig, at: () => arms(LIFT) } }),
          () => {
            m.fijn = refine(c);
            return sew(m.fijn, F, {
              frames: 56,
              sub: 8,
              floor,
              arms: side,
              tied: true,
              posed: true,
              pose: sleeves && { rig, at: (t) => (t < 0.45 ? arms(LIFT * (1 - ease(t / 0.45))) : null) },
              damp: (t) => (t < 0.55 ? 0.99 : t < 0.85 ? 0.965 : 0.9),
            });
          },
        ]) {
          const q = s();
          while (!q.done) {
            // naaien in hapjes; tekent dit toestel langzaam, dan grotere hapjes, anders wacht je vooral op het beeld
            const t = performance.now(),
              bite = Math.max(28, Math.min(160, this.cost * 1.5));
            do q.step(1);
            while (!q.done && performance.now() - t < bite);
            const u = performance.now();
            await idle();
            this.cost += (performance.now() - u - this.cost) * 0.3;
            if (!on()) return null;
          }
        }
        // Soepele stof stapelt zich bij het zakken op in kleine ribbels; echte stof valt dan in één grote plooi.
        iron(m.fijn, 22);
        if (whole) {
          core = core.clone();
          all = all.clone();
          const N = normals(m.fijn),
            g = m.fijn.group;
          core.wrap(m.fijn.pos, N, 0.55, g ? (i) => !g[i] : undefined);
          all.wrap(m.fijn.pos, N, 0.55);
        }
        sewn.set(chain, { m: { grof: m.grof, fijn: m.fijn, F }, core, all });
        if (sewn.size > 8) sewn.delete(sewn.keys().next().value);
      }
    }
    if (!on()) return null;
    rig.set(rest());
    const fresh = [],
      tops = cloths.filter((m) => m.t.f === "t"),
      hat = list.some((p) => /muts|pet|hoed|cap\b/.test(text(p.meta)));
    for (const m of made) {
      const { t } = m;
      this.at = m.p.id;
      if (t.cloth) {
        const k = tops.indexOf(m),
          // een laag eronder kent zijn buitenlagen: gaat de jas uit, dan mag die laag weer vrij bewegen
          key = kept.nr + chain + k + cloths.slice(cloths.indexOf(m)).map((q) => q.key),
          old = this.parts.get(m.p.id);
        if (old?.userData.key === key) {
          fresh.push([m, old]);
          continue;
        }
        const live = new Live(m.grof, m.fijn, m.F, rig, {
          hang: t.f === "t" ? 138 : t.f === "b" ? 102 : 104,
          floppy: LOS[t.look.kind] ?? 1,
          damp: DEMPT[t.look.kind] ?? 3.4,
          floor: whole ? 1.2 : -1e9,
        });
        // onder een jas met lange mouwen tekenen we de mouw van het shirt niet
        const jas = k >= 0 && this.mate && tops.slice(k + 1).find((q) => q.fijn && (q.t.cloth.girths.arm?.at(-1)?.[0] ?? 0) > 30);
        const g = this.v.add(m.fijn, t.maps, {
          ...t.look,
          gone: jas ? covered(m.fijn, jas.fijn) : undefined,
          live,
          ao: shade(m.fijn, all),
          lift: Math.max(0, k) * 1.6 + (this.mate ? 1.2 : 0),
          under: k >= 0 && k < tops.length - 1,
        });
        g.userData.key = key;
        if (t.hood && (!hat || this.mate)) this.hood(g, { ...t, cloth: m.fijn });
        // naar binnen toe is alles al genaaid: elke laag eronder blijft eronder
        if (whole) for (const [, u] of fresh) if (u.userData.live) Live.layer(u.userData.live, live);
        fresh.push([m, g]);
      } else {
        // van boven gefotografeerde schoenen staan al goed; de rest krijgt op iemand de vorm van een echte laars of schoen
        if (this.mate && m.p.meta.category === "shoes" && !t.puff.stand) {
          const o = new THREE.Group();
          this.v.root.add(o);
          for (const { puff, up, side } of boots(m.p.im, {
            boot: /laars|laarzen/.test(text(m.p.meta)),
            low: legs,
            leg: (y) => 3.9 + (1.9 * Math.max(0, y - 9)) / 38,
          }))
            this.tag(o, this.v.addPuff(puff, t.maps, t.look), (up ? SHIN : FOOT) + side);
          fresh.push([m, o]);
          continue;
        }
        const g = this.v.addPuff(t.puff, t.maps, t.look);
        if (whole) {
          this.put(m, g, t, body);
          if (m.p.meta.category === "shoes" || (g.parent === this.v.root && !/muts|pet|hoed|cap\b/.test(text(m.p.meta)))) {
            const o = new THREE.Group();
            this.v.root.add(o);
            this.tag(o, g, m.p.meta.category === "shoes" ? FOOT : /tas|rugzak/.test(text(m.p.meta)) ? FORE : CHEST);
            fresh.push([m, o]);
            continue;
          }
        }
        fresh.push([m, g]);
      }
    }
    this.at = null;
    if (this.mate) {
      this.last = [naked, body, { rig }];
      this.mate.fit(naked, body, { rig, cuffs: this.cuffs(cloths, body), shoes: list.some((p) => p.meta.category === "shoes") });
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
  /** Laat iets hards (schoenen, tas, capuchon) aan een bot hangen. */
  tag(g, o, bone) {
    const w = new THREE.Group();
    w.matrixAutoUpdate = false;
    w.add(o);
    g.add(w);
    (g.userData.tags ??= []).push([w, bone]);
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
      return this.tag(g, q, CHEST);
    }
    h.position.set((a[0] + b[0]) / 2 - t.hood.foot[0], (a[1] + b[1]) / 2 - t.hood.foot[1], (a[2] + b[2]) / 2);
    this.tag(g, h, CHEST);
  }
  /** Lange mouwen: hoe ver langs de onderarm zit de boord? Daar komt de hand uit. Rechts en links, gespiegeld naar rechts. */
  cuffs(cloths, body) {
    const best = [null, null],
      e = body.point(1, 28),
      d = body.dir(1, 54);
    for (const { t } of cloths)
      for (const [s, ids, above] of t.cloth.cuffs?.rows || []) {
        if (above) continue;
        const p = t.cloth.pos,
          far =
            ids.reduce((q, v) => q + (Math.abs(p[v * 3]) - e[0]) * d[0] + (p[v * 3 + 1] - e[1]) * d[1] + (p[v * 3 + 2] - e[2]) * d[2], 0) /
            ids.length,
          i = s < 0 ? 1 : 0;
        if (far > 16 && (!best[i] || far > best[i].far)) best[i] = { far, at: e.map((v, k) => v + d[k] * (far - 0.8)), to: d };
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
    } else {
      // niet te naaien: hij houdt het stuk voor zich, op de plek waar het hoort
      const legs = m.p.meta.category === "bottom";
      g.position.set(0, (legs ? 104 : 143) - q.size[1] / 2, legs ? 15 : 17);
    }
  }
  shot(yaw = 0, pitch = 0.04) {
    this.v.yaw = yaw;
    this.v.pitch = pitch;
    if (this.goal) {
      this.v.mid.copy(this.goal.mid);
      this.v.dist = this.goal.dist;
    }
    this.mate?.settle(yaw);
    if (this.rig && this.parts.size) {
      this.pose(this.mate ? this.motion.at(this.at0 ?? 2.4) : rest());
      for (const g of this.parts.values()) g.userData.live?.rest();
    }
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
