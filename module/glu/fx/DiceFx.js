// GLUniverse Dice: impact particles and the settle glow (ROADMAP M4).
//
// Impacts come from the simulation's collision timeline: both workers append the contact
// position (meters) as the 5th element of each `detectedCollides` entry. ThrowEngine replaces
// its own copy with the sound list, so noteSimulation() keeps the raw one. While a throw
// replays, every frame spawns the impacts of the frames it passed. When the replay reaches its
// last frame, the number on the face that landed up is "forged": it ignites from its centre,
// flashes, cools from warm to white, and keeps a steady white glow while the die stays on the
// board.
//
// Everything here is drawn by our own objects in the board scene: no dice material is changed,
// so it works with every system, preset and material. tick() is driven from Smoothness.shouldRender.
import {
    AdditiveBlending, BufferAttribute, BufferGeometry, Color, Mesh, Points, ShaderMaterial, Vector2, Vector3, Matrix3
} from 'three';
import { MODULE_ID } from '../LegacyIdentity.js';
import { settlePresentation } from './DicePresentation.js'; //M8: glow hue and emphasis
import { retireMaterial } from '../ProgramKeeper.js';
import { frameDue } from '../RenderBoard.js';

export const PARTICLES_SETTING = "impactParticles";
export const GLOW_SETTING = "settleGlow";

const MAX_PARTICLES = 768;
const GRAVITY = -2.2;          // m/s^2, light sparks
const STAGGER = 0.06;          // s between dice lighting up, capped at STAGGER_MAX
const STAGGER_MAX = 0.18;
const UP = new Vector3(0, 1, 0);

export function registerFxSettings() {
    for (const [key, i18n] of [[PARTICLES_SETTING, "ImpactParticles"], [GLOW_SETTING, "SettleGlow"]]) {
        game.settings.register(MODULE_ID, key, {
            name: `GLUDICE.Settings.${i18n}.Name`,
            hint: `GLUDICE.Settings.${i18n}.Hint`,
            scope: "client",
            config: true,
            type: Boolean,
            default: true
        });
    }
}

function setting(key) {
    try {
        return game.settings.get(MODULE_ID, key) !== false;
    } catch {
        return false;
    }
}

// === particle pool =========================================================================

// DSN's renderer uses logarithmicDepthBuffer: custom shaders must write log depth too, or they
// fail the depth test against the dice and the desk.
const POINTS_VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
varying float vAlpha;
varying vec3 vColor;
uniform float uPixelRatio;
void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * 900.0 / max(-mv.z, 0.01);
    #include <logdepthbuf_vertex>
}`;

const POINTS_FRAGMENT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying float vAlpha;
varying vec3 vColor;
void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = dot(d, d) * 4.0;
    float a = vAlpha * smoothstep(1.0, 0.0, r);
    a *= a;
    if (a < 0.003) discard;
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(vColor * a, a);
}`;

class ParticlePool {
    constructor() {
        const n = MAX_PARTICLES;
        this.pos = new Float32Array(n * 3);
        this.vel = new Float32Array(n * 3);
        this.col = new Float32Array(n * 3);
        this.size = new Float32Array(n);
        this.alpha = new Float32Array(n);
        this.life = new Float32Array(n);
        this.maxLife = new Float32Array(n);
        this.drag = new Float32Array(n);
        this.next = 0;
        this.alive = 0;
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(this.pos, 3));
        g.setAttribute('aColor', new BufferAttribute(this.col, 3));
        g.setAttribute('aSize', new BufferAttribute(this.size, 1));
        g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1));
        this.material = new ShaderMaterial({
            vertexShader: POINTS_VERTEX,
            fragmentShader: POINTS_FRAGMENT,
            uniforms: { uPixelRatio: { value: 1 } },
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending
        });
        this.points = new Points(g, this.material);
        this.points.frustumCulled = false;
        this.points.renderOrder = 10;
        this.points.name = 'gluniverse-dice-fx';
    }

    spawn(x, y, z, vx, vy, vz, color, size, life, drag = 1.5) {
        const i = this.next;
        this.next = (this.next + 1) % MAX_PARTICLES;
        this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
        this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
        this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
        this.size[i] = size;
        this.life[i] = life;
        this.maxLife[i] = life;
        this.drag[i] = drag;
        this.alpha[i] = 1;
        this.spawned = true;
    }

    /** @returns {boolean} any particle alive */
    update(dt) {
        if (!this.alive && !this.spawned) return false;
        this.spawned = false;
        let alive = 0;
        for (let i = 0; i < MAX_PARTICLES; i++) {
            if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
            this.life[i] -= dt;
            if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
            alive++;
            const k = Math.exp(-this.drag[i] * dt);
            this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k;
            this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * k + GRAVITY * dt;
            this.pos[i * 3] += this.vel[i * 3] * dt;
            this.pos[i * 3 + 1] = Math.max(0.001, this.pos[i * 3 + 1] + this.vel[i * 3 + 1] * dt);
            this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
            const t = this.life[i] / this.maxLife[i];
            this.alpha[i] = Math.min(1, t * 2.5);
        }
        const g = this.points.geometry;
        for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) g.attributes[name].needsUpdate = true;
        this.alive = alive;
        return alive > 0;
    }
}

// === state per box ==========================================================================

function fxState(box) {
    if (!box._gluFx) box._gluFx = { pool: null, glows: [], lastTime: 0 };
    return box._gluFx;
}

function pool(box) {
    const s = fxState(box);
    if (!s.pool) s.pool = new ParticlePool();
    if (box.scene && s.pool.points.parent !== box.scene) box.scene.add(s.pool.points);
    s.pool.material.uniforms.uPixelRatio.value = box.renderer?.getPixelRatio?.() ?? 1;
    return s.pool;
}

const IMPACT_DICE = new Color(1.0, 0.85, 0.55);
const IMPACT_TABLE = new Color(0.75, 0.78, 0.85);

function spawnImpact(box, entry) {
    const [source, , , strength, p] = entry;
    if (!p || !(strength > 0)) return;
    const P = pool(box);
    const dice = source === 'dice';
    const n = Math.round((dice ? 6 : 4) + strength * (dice ? 12 : 8));
    const y0 = dice ? p[1] : Math.max(0.002, Math.min(p[1], 0.01));
    for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2;
        const h = Math.random() * 0.8 + 0.2;
        const s = (dice ? 0.35 : 0.18) + Math.random() * (dice ? 0.6 : 0.25) * strength;
        P.spawn(p[0], y0, p[2], Math.cos(a) * s, h * s * (dice ? 1.2 : 0.8), Math.sin(a) * s,
            dice ? IMPACT_DICE : IMPACT_TABLE, (dice ? 0.0035 : 0.005) * (0.6 + Math.random() * 0.8),
            (dice ? 0.28 : 0.45) + Math.random() * 0.2, dice ? 3 : 5);
    }
}

// === settle glow ===========================================================================

const GLOW_VERTEX = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    #include <logdepthbuf_vertex>
}`;

const GLOW_FRAGMENT = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uIntensity;   // brightness envelope (flash > 1 at ignition, rest < 1)
uniform float uSpread;      // halo radius envelope, 0..1
uniform float uReveal;      // radius of the ignition front, in face units (0 = centre)
uniform float uHeat;        // 1 = just forged (warm), 0 = cooled to white
uniform vec2 uCenter;       // the face's centre in the label atlas
uniform vec2 uScale;        // 1 / the face's extent in the atlas
uniform float uBloom;       // DSN's globalBloom: 1 while its bloom pass renders
uniform sampler2D uMask;
uniform vec3 uTint;         // M8: the colour the glow cools to (white, or the die's hue)
uniform float uGain;        // M8: emphasis (lead die brighter, the one that lost quieter)
varying vec2 vUv;
float gluLabel(vec2 uv) {
    //DSN's emissive canvas: black face, numbers in grey (#999)
    return smoothstep(0.08, 0.45, texture2D(uMask, uv).r);
}
void main() {
    vec2 px = 1.0 / vec2(textureSize(uMask, 0));
    float core = gluLabel(vUv);
    //forging: light ignites at the centre of the digit and runs out through its strokes
    float dist = length((vUv - uCenter) * uScale);
    float lit = 1.0 - smoothstep(uReveal - 0.07, uReveal, dist);
    float delta = dist - uReveal;
    float front = exp(-delta * delta / 0.0016) * step(0.001, uReveal) * (1.0 - step(0.98, uReveal));
    float energy = uIntensity * uGain;
    vec3 rim = mix(uTint, vec3(1.0, 0.42, 0.09), uHeat);
    // Bloom already blurs the mask. Feed it only the strokes, with a capped peak.
    float a = core * min(0.44, energy * (0.26 * lit + 0.35 * front));
    vec3 col = mix(vec3(1.0), rim, 0.65);
    if (uBloom < 0.5) {
        // Two rings in face units. A dark inner outline separates counters on pale dice.
        vec2 d = max(px, 0.012 / uScale);
        float nearMask = max(max(gluLabel(vUv + vec2(d.x, 0.0)), gluLabel(vUv - vec2(d.x, 0.0))),
                             max(gluLabel(vUv + vec2(0.0, d.y)), gluLabel(vUv - vec2(0.0, d.y))));
        vec2 r = d * mix(1.3, 2.9, uSpread);
        float spill = (gluLabel(vUv + r) + gluLabel(vUv - r)
                     + gluLabel(vUv + vec2(r.x, -r.y)) + gluLabel(vUv - vec2(r.x, -r.y))) * 0.25;
        float stroke = core * min(1.0, energy * (1.32 * lit + 1.6 * front));
        float outline = nearMask * min(0.78, energy * (lit + front)) * (1.0 - core);
        float halo = spill * min(0.8, energy * uSpread * (lit + front)) * (1.0 - nearMask) * (1.0 - core);
        vec3 heart = mix(vec3(1.0), rim, 0.23);
        a = stroke + outline + halo;
        col = (heart * stroke * (1.0 + 0.35 * front) + rim * halo) / max(a, 0.001);
    }
    if (a < 0.003) discard;
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4(col, min(a, 1.0));
}`;

function upFaceGeometry(mesh) {
    const geo = mesh.geometry;
    const pos = geo?.attributes?.position;
    if (!pos) return null;
    const uv = geo.attributes.uv;
    const index = geo.index;
    const triCount = index ? index.count / 3 : pos.count / 3;
    if (!triCount || triCount > 4000) return null;
    mesh.updateWorldMatrix(true, false);
    const nm = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
    const dots = new Float32Array(triCount);
    let best = -2;
    const vi = (t, k) => index ? index.getX(t * 3 + k) : t * 3 + k;
    for (let t = 0; t < triCount; t++) {
        a.fromBufferAttribute(pos, vi(t, 0));
        b.fromBufferAttribute(pos, vi(t, 1));
        c.fromBufferAttribute(pos, vi(t, 2));
        n.subVectors(c, b).cross(a.sub(b)).applyMatrix3(nm).normalize();
        dots[t] = n.dot(UP);
        if (dots[t] > best) best = dots[t];
    }
    if (best < 0.7) return null;
    const keep = [];
    for (let t = 0; t < triCount; t++) if (dots[t] > best - 0.02) keep.push(t);
    const out = new Float32Array(keep.length * 9);
    const outUv = uv ? new Float32Array(keep.length * 6) : null;
    keep.forEach((t, j) => {
        for (let k = 0; k < 3; k++) {
            const v = vi(t, k);
            out[j * 9 + k * 3] = pos.getX(v); out[j * 9 + k * 3 + 1] = pos.getY(v); out[j * 9 + k * 3 + 2] = pos.getZ(v);
            if (outUv) { outUv[j * 6 + k * 2] = uv.getX(v); outUv[j * 6 + k * 2 + 1] = uv.getY(v); }
        }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(out, 3));
    if (outUv) g.setAttribute('uv', new BufferAttribute(outUv, 2));
    return g;
}

function addGlow(box, mesh, look = null) {
    if (look && !look.tint) return;
    if (!mesh?.isMesh || mesh.shape === 'd4' || mesh.notation?.type === 'd4') return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    //without the number mask there is no way to tell the number from the face: no glow
    const mask = mat?.userData?.gluNumberMask;
    if (!mask) return;
    const geo = upFaceGeometry(mesh);
    if (!geo?.attributes.uv) return;
    //the face's centre and extent in the label atlas, for the ignition front
    const uvs = geo.attributes.uv.array;
    const uvMin = new Vector2(Infinity, Infinity), uvMax = new Vector2(-Infinity, -Infinity), centre = new Vector2();
    for (let i = 0; i < uvs.length; i += 2) {
        uvMin.x = Math.min(uvMin.x, uvs[i]); uvMin.y = Math.min(uvMin.y, uvs[i + 1]);
        uvMax.x = Math.max(uvMax.x, uvs[i]); uvMax.y = Math.max(uvMax.y, uvs[i + 1]);
        centre.x += uvs[i]; centre.y += uvs[i + 1];
    }
    centre.multiplyScalar(2 / uvs.length);
    const scale = new Vector2(1 / Math.max(1e-5, uvMax.x - uvMin.x), 1 / Math.max(1e-5, uvMax.y - uvMin.y));
    const glowMat = new ShaderMaterial({
        vertexShader: GLOW_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: {
            uIntensity: { value: 0 },
            uSpread: { value: 0 },
            uReveal: { value: 0 },
            uHeat: { value: 1 },
            uCenter: { value: centre },
            uScale: { value: scale },
            uBloom: game.dice3d?.uniforms?.globalBloom ?? { value: 0 },
            uMask: { value: mask },
            uTint: { value: new Color(...(look?.tint ?? [1, 1, 1])) },
            uGain: { value: look?.gain ?? 1 }
        },
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
    });
    //DSN runs its selective bloom pass only while some visible material has a non-black
    //emissive: this marks the overlay as one, so the white number blooms
    glowMat.emissive = new Color(1, 1, 1);
    const overlay = new Mesh(geo, glowMat);
    overlay.name = 'gluniverse-dice-glow';
    overlay.renderOrder = 9;
    //DSN's selective bloom only keeps objects on layer 1
    overlay.layers.enable(1);
    mesh.add(overlay);
    const glows = fxState(box).glows;
    const order = glows.filter(g => g.t < 0.05).length;
    const calm = reducedMotion();
    glows.push({
        overlay, mesh, t: 0, calm, resting: false,
        delay: Math.min(STAGGER_MAX, order * STAGGER)
    });
}

// The result moment, "forged": the digit ignites at its centre and the light runs out through
// its strokes behind a hot front, flashes, cools from warm to white, and settles to a steady
// glow that stays while the die is on the table. Times in s from the die's own start (after its
// cascade delay).
const REVEAL = 0.28, SETTLE = 0.62, HOLD = 0.86, REST_AT = 1.35, FLASH = 1.4, REST = 0.8;
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
const easeInOutSine = (x) => -(Math.cos(Math.PI * x) - 1) / 2;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

function reducedMotion() {
    try {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    } catch {
        return false;
    }
}

/** @returns {{intensity:number, spread:number, reveal:number, heat:number, resting:boolean}} */
function glowEnvelope(t, calm) {
    if (t <= 0) return { intensity: 0, spread: 0, reveal: 0, heat: 1, resting: false };
    if (calm) {
        //reduced motion: no front, heat or flash: fade in, then ease to the resting glow
        const intensity = t < 0.35 ? easeInOutSine(t / 0.35) : 1 + (REST - 1) * easeInOutSine(clamp01((t - 0.35) / 1.2));
        return { intensity, spread: 0.7, reveal: 1, heat: 0, resting: t >= 1.55 };
    }
    let intensity;
    if (t < REVEAL) intensity = FLASH * easeOutCubic(t / REVEAL);
    else if (t < SETTLE) intensity = FLASH + (1 - FLASH) * easeOutCubic((t - REVEAL) / (SETTLE - REVEAL));
    else if (t < HOLD) intensity = 1;
    else intensity = 1 + (REST - 1) * easeInOutSine(clamp01((t - HOLD) / (REST_AT - HOLD)));
    //the front runs out a little past the glyph's reach (0.75) before the face counts as lit
    const reveal = t < REVEAL ? 0.8 * easeOutCubic(t / REVEAL) : 1;
    const heat = 1 - easeInOutSine(clamp01((t - 0.15) / 0.9));
    const grow = easeOutCubic(clamp01(t / 0.45));
    const rest = t > HOLD ? 1 - 0.3 * easeInOutSine(clamp01((t - HOLD) / (REST_AT - HOLD))) : 1;
    return { intensity: Math.max(0, intensity), spread: (0.35 + 0.65 * grow) * rest, reveal, heat, resting: t >= REST_AT };
}

function inScene(obj) {
    for (let o = obj; o; o = o.parent) if (o.isScene) return true;
    return false;
}

function disposeGlow(box, g) {
    g.overlay.removeFromParent();
    g.overlay.geometry.dispose();
    //disposed, but its program (and the burn's variant) stays compiled for the next roll
    retireMaterial(box.renderer, g.overlay.material);
}

/** @returns {boolean} a glow is still animating (a resting glow needs no new frames) */
function updateGlows(box, dt) {
    const s = fxState(box);
    let animating = false;
    for (let i = s.glows.length - 1; i >= 0; i--) {
        const g = s.glows[i];
        //the die left the board (cleared, faded, rerolled): its glow goes with it
        if (!inScene(g.overlay)) { disposeGlow(box, g); s.glows.splice(i, 1); continue; }
        if (g.resting) continue;
        g.t += dt;
        const local = g.t - g.delay;
        const e = glowEnvelope(local, g.calm);
        const u = g.overlay.material.uniforms;
        u.uIntensity.value = e.intensity;
        u.uSpread.value = e.spread;
        u.uReveal.value = e.reveal;
        u.uHeat.value = e.heat;
        g.resting = e.resting;
        animating = true;
    }
    return animating;
}

// === hooks ==================================================================================

/** ThrowEngine, right after a simulation result is received. */
export function noteSimulation(throwEngine, detectedCollides) {
    throwEngine._gluFxThrow = { impacts: detectedCollides || [], iter: -1, settled: false };
}

/**
 * Called once per DiceBox frame (from Smoothness.shouldRender).
 * @returns {boolean} effects are alive and the frame should be rendered
 */
export function tickFx(box) {
    const s = fxState(box);
    s.lastBoxTick = performance.now();
    const engine = box.throwEngine;
    const th = engine?._gluFxThrow;
    if (th && engine.rolling) {
        const sparks = setting(PARTICLES_SETTING);
        const until = Math.min(engine.iteration, engine.iterationsNeeded);
        //a fast-forwarded replay (hidden tab, stale playback) skips its impacts
        if (until - th.iter > 120) th.iter = until;
        for (let i = th.iter + 1; i <= until; i++) {
            const hit = th.impacts[i];
            if (!hit) continue;
            if (sparks) spawnImpact(box, hit);
        }
        th.iter = Math.max(th.iter, until);
        if (!th.settled && engine.iterationsNeeded > 0 && engine.iteration >= engine.iterationsNeeded) {
            th.settled = true;
            const looks = settlePresentation(engine.diceList ?? []);
            if (setting(GLOW_SETTING)) for (const mesh of engine.diceList ?? []) addGlow(box, mesh, looks.get(mesh));
        }
    }
    const alive = advance(box);
    if (alive) ensureLoop(box);
    return alive;
}

function advance(box) {
    const s = fxState(box);
    const now = performance.now();
    const dt = s.lastTime ? Math.min(0.1, (now - s.lastTime) / 1000) : 1 / 60;
    s.lastTime = now;
    const glowing = updateGlows(box, dt);
    const particles = s.pool ? s.pool.update(dt) : false;
    return glowing || particles;
}

// DiceBox removes its ticker as soon as a throw's result is in, unless something else animates
// (Dice So Nice renders nothing after that frame). The glow starts on that very frame, so while
// any effect is alive and DiceBox has not ticked for a few frames, advance and render it here.
function ensureLoop(box) {
    const s = fxState(box);
    if (s.loop) return;
    const step = (now) => {
        s.loop = 0;
        if (!box.isVisible) { clearFx(box); return; }
        if (performance.now() - (s.lastBoxTick || 0) < 50 || !frameDue("fx", now)) { s.loop = requestAnimationFrame(step); return; }
        const alive = advance(box);
        try {
            box.renderScene();
        } catch (err) {
            console.warn(`${MODULE_ID} | effects render failed`, err);
            clearFx(box);
            return;
        }
        if (alive) s.loop = requestAnimationFrame(step);
    };
    s.loop = requestAnimationFrame(step);
}

function clearFx(box) {
    const s = fxState(box);
    for (const g of s.glows) disposeGlow(box, g);
    s.glows.length = 0;
    if (s.pool) { s.pool.life.fill(0); s.pool.alpha.fill(0); s.pool.alive = 0; s.pool.spawned = true; }
}
