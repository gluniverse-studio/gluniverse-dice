import { AdditiveBlending, MeshBasicMaterial, NormalBlending, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleNeonWake extends DiceSFX {
    static id = "PlayAnimationParticleNeonWake";
    static specialEffectName = "DICESONICE.PlayAnimationParticleNeonWake";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleNeonWake.webp";
    static moments = ["throw"];
    static materials = null;
    static live = new Set();
    static blue = { line: [0.06, 0.28, 1.75], core: [0.38, 0.68, 2.0] };
    static purple = { line: [0.64, 0.08, 1.60], core: [1.15, 0.42, 2.0] };
    static lanes = [
        { offset: -0.42, width: 0.44, color: this.blue, exposure: 1.05, brightness: 0.78 },
        { offset: -0.15, width: 0.54, color: this.blue, exposure: 1.35, brightness: 1.0 },
        { offset: 0.15, width: 0.54, color: this.purple, exposure: 1.30, brightness: 1.0 },
        { offset: 0.42, width: 0.44, color: this.purple, exposure: 1.00, brightness: 0.78 }
    ];
    static inner = [1, 2];
    static coreRibbon = { width: 0.085, brightness: 0.56 };

    static async init() {
        const map = await this.loadAsset(DiceSFXManager.TextureLoader, "modules/dice-so-nice/sfx/textures/neonwake_line.webp");
        map.colorSpace = SRGBColorSpace;
        const additive = glow => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        const line = new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, premultipliedAlpha: true, depthWrite: false });
        this.materials = { line, coreGlow: additive(true), corePlain: additive(false) };
    }

    async play() {
        const Fx = PlayAnimationParticleNeonWake;
        Fx.live.add(this);
        const { ConstantValue, ParticleSystem, PointEmitter, RenderMode } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        this.d = this.box.dicefactory.baseScale;
        this.spread = 100 * this.computeScale() / this.box.dicefactory.baseScale;
        this.raw = this.dicemesh.parent.position.clone();
        this.prevRaw = this.raw.clone();
        this.heading = null;
        this.side = new Vector3();
        this.hand = 1;
        this.smoothSpeed = 0;
        this.still = 0;
        this.age = 0;
        this.ending = false;
        this.endAge = 0;
        this.fade = 1;
        this.clock = performance.now();
        this.lanes = Fx.lanes.map(lane => ({ ...lane, head: null, headCore: null, last: null, off: false }));

        const crowded = Fx.live.size > 4;
        const many = Fx.live.size;
        this.gain = crowded ? Math.max(0.58, Math.sqrt(4 / many)) : 1;
        if (crowded) {
            this.lanes.forEach((lane, i) => {
                lane.off = !Fx.inner.includes(i);
                lane.exposure *= 0.82;
            });
        }

        const trail = (material, renderOrder) => {
            let next = 0;
            const own = {
                type: "NeonWakePoints",
                initialize(particle) {
                    particle.lane = next++;
                    particle.update = () => {};
                },
                update() {},
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            };
            const system = new ParticleSystem({
                duration: 0.05,
                looping: false,
                autoDestroy: true,
                worldSpace: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(1000),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(0.1 * this.d),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: [{ time: 0, count: new ConstantValue(Fx.lanes.length), cycle: 1, interval: 0, probability: 1 }],
                behaviors: [own],
                material,
                renderMode: RenderMode.Trail,
                rendererEmitterSettings: { startLength: new ConstantValue(1000) },
                renderOrder
            });
            system.emitter.position.copy(this.raw);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
            return system;
        };

        this.line = trail(Fx.materials.line, 1);
        this.core = trail(many > 5 ? Fx.materials.corePlain : Fx.materials.coreGlow, 2);
        this.systems = [this.line, this.core];
    }

    render() {
        const Fx = PlayAnimationParticleNeonWake;
        const now = performance.now();
        const dt = Math.min((now - this.clock) / 1000, 0.1);
        this.clock = now;
        this.age += dt;
        const d = this.d;
        const holder = this.dicemesh.parent;

        if (!this.ending) {
            this.prevRaw.copy(this.raw);
            if (holder?.parent) this.raw.copy(holder.position);
            const dx = this.raw.x - this.prevRaw.x;
            const dz = this.raw.z - this.prevRaw.z;
            const flatDist = Math.hypot(dx, dz);
            const moved3d = this.raw.distanceTo(this.prevRaw);
            const instSpeed = dt > 1e-4 ? flatDist / dt : 0;
            this.smoothSpeed += (instSpeed - this.smoothSpeed) * (1 - Math.exp(-dt / 0.06));

            if (flatDist > 0.008 * d && this.smoothSpeed > 0.65 * d) {
                this.steer(dx / flatDist, dz / flatDist, flatDist);
            }

            this.still = moved3d < 0.3 * d * dt ? this.still + dt : 0;
            if ((this.still > 0.2 && this.age > 0.5) || this.age > 10 || !holder?.parent) {
                this.ending = true;
                this.endAge = this.age;
            }
        } else {
            this.fade = Math.max(0, 1 - (this.age - this.endAge) / 0.65);
        }

        const lines = this.lists(this.line);
        const cores = this.lists(this.core);
        let points = 0;
        const speedK = Math.min(1, Math.max(0, (this.smoothSpeed - 0.12 * d) / (1.8 * d)));

        this.lanes.forEach((lane, i) => {
            if (!lines[i] || !cores[i]) return;
            if (!lane.off && !this.ending && this.heading) {
                this.lay(lane, lines[i], cores[i], 0.35 + 0.65 * speedK);
            }
            points += this.light(lane, lines[i], lane.color.line, lane.width, lane.brightness);
            this.light(lane, cores[i], lane.color.core, Fx.coreRibbon.width, lane.brightness * Fx.coreRibbon.brightness);
        });

        if (this.ending && (this.fade === 0 || points === 0)) this.finish();
        if (this.finished && !this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    lists(system) {
        const lists = [];
        for (let i = 0; i < system.particleNum; i++) lists[system.particles[i].lane] = system.particles[i].previous;
        return lists;
    }

    steer(x, z, distance) {
        if (!this.heading) {
            this.heading = new Vector3(x, 0, z);
            this.hand = 1;
        } else {
            const h = this.heading;
            if (h.x * x + h.z * z < -0.5) {
                h.negate();
                this.hand = -this.hand;
            }
            const angle = Math.atan2(h.x * z - h.z * x, h.x * x + h.z * z);
            const turn = Math.sign(angle) * Math.min(Math.abs(angle), distance / (0.28 * this.d));
            const c = Math.cos(turn), s = Math.sin(turn);
            h.set(h.x * c - h.z * s, 0, h.x * s + h.z * c).normalize();
        }
        this.side.set(-this.heading.z * this.hand, 0, this.heading.x * this.hand);
    }

    lay(lane, line, core, spreadK) {
        const d = this.d;
        const p = this.raw.clone().addScaledVector(this.side, lane.offset * d * this.spread * spreadK);
        p.y = 0.14 * d + Math.min(Math.max(this.raw.y, 0), 0.7 * d) * 0.45;
        if (lane.head) {
            lane.head.position.copy(p);
            lane.headCore.position.copy(p);
            lane.head.time = lane.headCore.time = this.age;
        } else {
            lane.head = { position: p, size: 0, color: new Vector4(), time: this.age };
            lane.headCore = { position: p.clone(), size: 0, color: new Vector4(), time: this.age };
            line.push(lane.head);
            core.push(lane.headCore);
        }
        if (!lane.last || lane.head.position.distanceTo(lane.last) >= 0.11 * d) {
            lane.last = lane.head.position.clone();
            lane.head = lane.headCore = null;
        }
    }

    light(lane, list, [r, g, b], width, brightness) {
        const exp = this.ending ? lane.exposure * 0.55 : lane.exposure;
        while (list.head && this.age - list.head.data.time > exp) list.dequeue();
        const total = list.length;
        let idx = 0;
        for (const point of list.values()) {
            const ageNorm = (this.age - point.time) / exp;
            const tailFade = Math.min(1, Math.max(0, (1 - ageNorm) / 0.55)) ** 1.4;
            const headSoft = total > 2 && idx === total - 1 ? 0.85 : 1.0;
            const k = tailFade * headSoft * this.fade * this.gain;
            point.color.set(r * k * brightness, g * k * brightness, b * k * brightness, k);
            point.size = width * this.d * (0.48 + 0.52 * tailFade);
            idx++;
        }
        return total;
    }

    finish() {
        if (this.finished) return;
        this.finished = true;
        for (const system of this.systems) {
            for (let i = 0; i < system.particleNum; i++) {
                const particle = system.particles[i];
                particle.previous.clear();
                particle.age = particle.life;
            }
            system.endEmit();
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationParticleNeonWake.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        this.destroyed = true;
    }
}
