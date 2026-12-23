import { AdditiveBlending, MeshBasicMaterial, NormalBlending, Object3D, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';

export class PlayAnimationParticleCinderDraft extends DiceSFX {
    static id = "PlayAnimationParticleCinderDraft";
    static specialEffectName = "DICESONICE.PlayAnimationParticleCinderDraft";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleCinderDraft.webp";
    static moments = ["throw"];
    static materials = null;
    static live = new Set();
    static wind = [0.86, -0.51];
    static sound = "modules/dice-so-nice/sfx/sounds/cinderdraft.mp3";

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationParticleCinderDraft.sound));
        const load = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const [trail, ember, stick, flakes, smoke] = await Promise.all(["wisps_trail.webp", "blaze_ember.webp", "blaze_stick.webp", "blaze_flakes.webp", "blaze_smoke.webp"].map(load));
        const additive = (map, glow) => {
            const mat = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glow;
            return mat;
        };
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = {
            coreGlow: additive(trail, true),
            corePlain: additive(trail, false),
            sheath: additive(trail, false),
            emberGlow: additive(ember, true),
            emberPlain: additive(ember, false),
            stickGlow: additive(stick, true),
            stickPlain: additive(stick, false),
            flakes: normal(flakes),
            smoke: normal(smoke)
        };
    }

    async play() {
        const Fx = PlayAnimationParticleCinderDraft;
        Fx.live.add(this);
        const quarks = await import('dice-so-nice-quarks');
        const { ApplyForce, ColorOverLife, ColorRange, ConstantValue, IntervalValue, Noise, ParticleSystem, PointEmitter, RenderMode, RotationOverLife, SizeOverLife } = quarks;
        const renderer = await this.particleRenderer();
        this.crowded = Fx.live.size > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        this.time = 0;
        this.last = performance.now();
        this.still = 0;
        this.ending = -1;
        this.ended = false;
        this.walked = 0;
        this.speedNorm = 1;
        this.phase = Math.random() * Math.PI * 2;
        this.previous = this.dicemesh.parent.position.clone();
        this.headPos = this.previous.clone();

        const effect = this;
        const ribbons = [
            { width: (this.crowded ? 0.36 : 0.52) * u, len: 0.34, hot: true, jitter: 0.07 * u, mat: this.crowded ? Fx.materials.corePlain : Fx.materials.coreGlow, order: 2 },
            { width: (this.crowded ? 0.68 : 0.98) * u, len: 0.46, hot: false, jitter: 0.16 * u, mat: Fx.materials.sheath, order: 1 }
        ];

        this.ribbons = ribbons.map((cfg, idx) => {
            const follow = {
                type: "CinderDraftFollow",
                initialize() {},
                update(p) {
                    const wobble = effect.speedNorm * cfg.jitter;
                    const a = effect.time * (18 + idx * 7) + effect.phase + idx * 2.1;
                    p.position.set(
                        effect.headPos.x + Math.cos(a) * wobble,
                        Math.max(0.06 * u, effect.headPos.y + Math.sin(a * 1.3) * wobble * 0.5),
                        effect.headPos.z + Math.sin(a) * wobble
                    );
                },
                frameUpdate() {}, reset() {}, clone() { return this; }
            };
            const tail = {
                type: "CinderDraftTail",
                initialize() {},
                update(p, delta) {
                    if (delta > 0) p.length = Math.min(Math.round(cfg.len / delta), 80);
                    const records = p.previous;
                    const count = Math.max(records.length - 1, 1);
                    const liveFade = effect.ending < 0 ? Math.min(1, effect.time / 0.08) * (0.25 + 0.75 * effect.speedNorm) : Math.max(0, 1 - effect.ending / 0.28);
                    let i = 0;
                    for (const rec of records.values()) {
                        const t = 1 - i++ / count;
                        const fade = (1 - t) ** 1.6 * liveFade;
                        const flicker = 0.85 + 0.15 * Math.sin(effect.time * 32 + t * 12 + effect.phase + idx);
                        rec.size = cfg.width * (0.15 + 0.85 * (1 - t) ** 0.75) * (0.4 + 0.6 * liveFade) * flicker;
                        if (cfg.hot) {
                            rec.color.set(
                                (2.2 - 1.1 * t) * fade,
                                (1.55 - 1.35 * t) * fade,
                                (0.55 - 0.52 * t) * fade,
                                fade
                            );
                        } else {
                            rec.color.set(
                                (1.45 - 0.85 * t) * fade * 0.75,
                                (0.45 - 0.38 * t) * fade * 0.75,
                                (0.05 - 0.04 * t) * fade * 0.75,
                                fade * 0.72
                            );
                        }
                    }
                },
                frameUpdate() {}, reset() {}, clone() { return this; }
            };
            return new ParticleSystem({
                duration: 0.05,
                looping: false,
                autoDestroy: true,
                worldSpace: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(1000),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(cfg.width),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
                behaviors: [follow, tail],
                material: cfg.mat,
                renderMode: RenderMode.Trail,
                rendererEmitterSettings: { startLength: new ConstantValue(22) },
                renderOrder: cfg.order
            });
        });

        const windVec = new Vector3(Fx.wind[0], 0, Fx.wind[1]);
        const upVec = new Vector3(0, 1, 0);
        const queued = settings => {
            const shape = new ParticleQueue();
            const system = new ParticleSystem({
                duration: 1,
                looping: true,
                autoDestroy: true,
                worldSpace: true,
                shape,
                startSpeed: new ConstantValue(0),
                emissionOverTime: new ConstantValue(0),
                ...settings
            });
            shape.system = system;
            system.queue = shape;
            return system;
        };

        this.flakes = queued({
            startLife: new IntervalValue(0.65, 1.25),
            startSize: new IntervalValue(0.14 * u, 0.26 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startTileIndex: new IntervalValue(0, 4),
            uTileCount: 2,
            vTileCount: 2,
            behaviors: [
                new ApplyForce(upVec, new ConstantValue(0.95 * u)),
                new ApplyForce(windVec, new ConstantValue(3.4 * u)),
                new Noise(new ConstantValue(2.4), new ConstantValue(0.45 * u)),
                new RotationOverLife(new IntervalValue(-7, 7)),
                new ColorOverLife(Fx.gradient(quarks, [[2.1, 0.72, 0.09, 0], [1.1, 0.22, 0.02, 0.24], [0.16, 0.14, 0.13, 0.52], [0.14, 0.13, 0.13, 1]], [[0, 0], [0.95, 0.08], [0.8, 0.6], [0, 1]]))
            ],
            material: Fx.materials.flakes,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.embers = queued({
            startLife: new IntervalValue(0.35, 0.75),
            startSize: new IntervalValue(0.065 * u, 0.13 * u),
            behaviors: [
                new ApplyForce(upVec, new ConstantValue(1.1 * u)),
                new ApplyForce(windVec, new ConstantValue(2.2 * u)),
                new Noise(new ConstantValue(3.0), new ConstantValue(0.4 * u)),
                new SizeOverLife(Fx.curve(quarks, 0.8, 1, 0.65, 0)),
                new ColorOverLife(Fx.gradient(quarks, [[2.8, 1.75, 0.45, 0], [2.1, 0.55, 0.04, 0.45], [0.9, 0.1, 0.01, 1]], [[0, 0], [1, 0.1], [0.85, 0.6], [0, 1]]))
            ],
            material: this.crowded ? Fx.materials.emberPlain : Fx.materials.emberGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.smoke = queued({
            startLife: new IntervalValue(0.55, 0.95),
            startSize: new IntervalValue(0.38 * u, 0.62 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startColor: new ColorRange(new Vector4(0.14, 0.12, 0.11, 1), new Vector4(0.24, 0.20, 0.18, 1)),
            behaviors: [
                new ApplyForce(upVec, new ConstantValue(0.65 * u)),
                new ApplyForce(windVec, new ConstantValue(1.8 * u)),
                new RotationOverLife(new IntervalValue(-1.2, 1.2)),
                new SizeOverLife(Fx.curve(quarks, 0.5, 1.0, 1.35, 1.65)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.7, 0.7, 0.7, 1]], [[0, 0], [this.crowded ? 0.18 : 0.30, 0.2], [0, 1]]))
            ],
            material: Fx.materials.smoke,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });

        this.systems = [...this.ribbons, this.smoke, this.flakes, this.embers];
        this.pivot = new Object3D();
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.playSound(PlayAnimationParticleCinderDraft.sound);
    }

    shed(x, y, z, vx, vz) {
        const u = this.u;
        const spread = 0.32 * u;
        const px = x + (Math.random() - 0.5) * spread;
        const py = Math.max(0.08 * u, y + (Math.random() - 0.3) * spread * 0.6);
        const pz = z + (Math.random() - 0.5) * spread;
        this.flakes.queue.push({
            x: px, y: py, z: pz,
            vx: vx * 0.12 + (Math.random() - 0.5) * 0.7 * u,
            vy: (0.25 + 0.65 * Math.random()) * u,
            vz: vz * 0.12 + (Math.random() - 0.5) * 0.7 * u
        });
        this.embers.queue.push({
            x: px, y: py, z: pz,
            vx: vx * 0.18 + (Math.random() - 0.5) * 1.1 * u,
            vy: (0.35 + 0.9 * Math.random()) * u,
            vz: vz * 0.18 + (Math.random() - 0.5) * 1.1 * u
        });
        if (Math.random() < (this.crowded ? 0.25 : 0.5)) {
            this.smoke.queue.push({
                x: px, y: py, z: pz,
                vx: vx * 0.08 + (Math.random() - 0.5) * 0.35 * u,
                vy: (0.2 + 0.3 * Math.random()) * u,
                vz: vz * 0.08 + (Math.random() - 0.5) * 0.35 * u
            });
        }
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const u = this.u;
        const pos = this.dicemesh.parent.position;
        this.headPos.copy(pos);

        if (this.ending < 0) {
            const dx = pos.x - this.previous.x;
            const dy = pos.y - this.previous.y;
            const dz = pos.z - this.previous.z;
            const dist = Math.hypot(dx, dy, dz);
            const speed = delta > 0 ? dist / delta : 0;
            const targetNorm = Math.min(1, speed / (5.5 * u));
            this.speedNorm += (targetNorm - this.speedNorm) * Math.min(1, delta * 12);

            const step = (this.crowded ? 0.42 : 0.24) * u;
            this.walked += dist;
            const vx = delta > 0 ? dx / delta : 0;
            const vz = delta > 0 ? dz / delta : 0;
            while (this.walked >= step && dist > 1e-6) {
                this.walked -= step;
                const k = 1 - this.walked / dist;
                this.shed(
                    this.previous.x + dx * k,
                    this.previous.y + dy * k,
                    this.previous.z + dz * k,
                    vx, vz
                );
            }

            this.still = dist < 0.002 * u ? this.still + 1 : 0;
            if ((this.still > 12 && this.time > 0.6) || this.time > 12 || this.dicemesh.die?.onBoard === false) {
                this.ending = 0;
                const puffs = this.crowded ? 3 : 6;
                for (let i = 0; i < puffs; i++) this.shed(pos.x, pos.y + 0.15 * u, pos.z, 0, 0);
            }
        } else {
            this.ending += delta;
            if (this.ending > 0.30 && !this.ended) {
                this.ended = true;
                for (const r of this.ribbons) {
                    for (let i = 0; i < r.particleNum; i++) r.particles[i].life = r.particles[i].age;
                }
                for (const s of [this.flakes, this.embers, this.smoke]) s.endEmit();
            }
        }
        this.previous.copy(pos);

        if (this.ended && this.systems.every(s => !s.emitter.parent || s.particleNum === 0)) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationParticleCinderDraft.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
