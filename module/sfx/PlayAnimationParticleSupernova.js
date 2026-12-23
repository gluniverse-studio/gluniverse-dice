import { AdditiveBlending, MeshBasicMaterial, NormalBlending, Object3D, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleSupernova extends DiceSFX {
    static id = "PlayAnimationParticleSupernova";
    static specialEffectName = "DICESONICE.PlayAnimationParticleSupernova";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleSupernova.webp";
    static soundPan = 0.3;
    static sound = "modules/dice-so-nice/sfx/sounds/supernova.mp3";
    static materials = null;
    //seconds before the burst
    static collapse = 0.35;
    static active = 0;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static once({ ConstantValue }, time, count) {
        return [{ time, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }];
    }

    static behavior(initialize, update = () => {}) {
        return { type: "SupernovaBehavior", initialize, update, frameUpdate() {}, reset() {}, clone() { return this; } };
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [glow, spark, ring, puff, star] = await Promise.all(["glow.webp", "spark.webp", "supernova_ring.webp", "supernova_puff.webp", "supernova_star.webp"].map(load));
        const additive = (map, glows) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glows;
            return material;
        };
        const shade = new MeshBasicMaterial({ map: glow, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = { shade, glow: additive(glow, false), core: additive(glow, true), spark: additive(spark, true), ring: additive(ring, false), puff: additive(puff, false), star: additive(star, true) };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { CircleEmitter, ColorOverLife, ConstantColor, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RandomColor, RenderMode, RotationOverLife, SizeOverLife, SpeedOverLife } = quarks;
        const Fx = PlayAnimationParticleSupernova;
        const M = Fx.materials;
        const T = Fx.collapse;
        const renderer = await this.particleRenderer();
        const baseU = 100 * this.computeScale();
        const u = baseU * 0.55;
        const at = this.dicemesh.parent.position;
        const crowd = Fx.active++;
        this.counted = true;
        const big = crowd < 3 ? 1 : 0.75;
        const many = n => Math.round(crowd < 3 ? n : n * 0.5);

        const infall = Fx.behavior((particle, system) => {
            particle.life = Math.max(0.06, T - system.emissionState.time);
            particle.velocity.copy(particle.position).multiplyScalar(-1 / particle.life);
        });
        const twinkle = Fx.behavior(particle => { particle.phase = Math.random() * 20; }, (particle, delta) => {
            particle.phase += delta * 14;
            particle.size.setScalar(particle.startSize.x * (0.55 + 0.45 * Math.sin(particle.phase)) * Math.min(1, 3 * (1 - particle.age / particle.life)));
        });

        const systems = [
            new ParticleSystem({
                duration: 0.1,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(T + 0.08),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(7 * u),
                startColor: new ConstantColor(new Vector4(0.02, 0.02, 0.07, 1)),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, 0, 1),
                behaviors: [
                    new SizeOverLife(Fx.curve(quarks, 1, 0.75, 0.45, 0.25)),
                    new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [1, 1, 1, 1]], [[0, 0], [0.45, 0.5], [0.7, 0.9], [0, 1]]))
                ],
                material: M.shade,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T - 0.06,
                looping: false,
                autoDestroy: true,
                shape: new CircleEmitter({ radius: 2.8 * u, thickness: 0.4 }),
                startLife: new ConstantValue(T),
                startSpeed: new ConstantValue(0),
                startSize: new IntervalValue(0.16 * u, 0.26 * u),
                emissionOverTime: new ConstantValue(many(520)),
                behaviors: [infall, new ColorOverLife(Fx.gradient(quarks, [[0.8, 1.2, 2.2, 0], [2.2, 2.3, 2.6, 1]], [[0, 0], [1, 0.4], [1, 1]]))],
                material: M.spark,
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.13,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: 0.1,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(T + 0.05),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(1.8 * u),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, 0, 1),
                behaviors: [
                    new SizeOverLife(Fx.curve(quarks, 0.1, 0.3, 0.6, 1)),
                    new ColorOverLife(Fx.gradient(quarks, [[0.5, 0.8, 1.5, 0], [1.8, 1.9, 2.2, 1]], [[0, 0], [1, 1]]))
                ],
                material: M.core,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(0.55),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(4.5 * u),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T, 1),
                behaviors: [
                    new SizeOverLife(Fx.curve(quarks, 0.5, 1, 1.05, 1.1)),
                    new ColorOverLife(Fx.gradient(quarks, [[2, 2, 2, 0], [0.6, 0.8, 1.6, 0.3], [0.4, 0.2, 1, 1]], [[1, 0], [0.5, 0.25], [0, 1]]))
                ],
                material: M.glow,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(0.3),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(2.2 * u),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T, 1),
                behaviors: [new ColorOverLife(Fx.gradient(quarks, [[2.5, 2.5, 2.5, 0], [1, 1.4, 2.4, 1]], [[1, 0], [0, 1]]))],
                material: M.core,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(0.75),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(7.5 * u * big),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T, 1),
                behaviors: [
                    new SizeOverLife(Fx.curve(quarks, 0.05, 0.75, 0.95, 1)),
                    new ColorOverLife(Fx.gradient(quarks, [[2, 2.2, 2.4, 0], [0.5, 1.2, 2.2, 0.4], [0.3, 0.3, 1.4, 1]], [[1, 0], [0.8, 0.4], [0, 1]]))
                ],
                material: M.ring,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.15,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(1.1),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(5.5 * u * big),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T + 0.08, 1),
                behaviors: [
                    new SizeOverLife(Fx.curve(quarks, 0.05, 0.7, 0.92, 1)),
                    new ColorOverLife(Fx.gradient(quarks, [[1.6, 0.5, 1.6, 0], [0.9, 0.2, 1.2, 0.5], [0.4, 0.1, 0.8, 1]], [[0.9, 0], [0.5, 0.5], [0, 1]]))
                ],
                material: M.ring,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new CircleEmitter({ radius: 0.5 * u, thickness: 1 }),
                startLife: new IntervalValue(0.3, 0.6),
                startSpeed: new IntervalValue(6 * u, 10 * u),
                startSize: new IntervalValue(0.08 * u, 0.15 * u),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T, many(150)),
                behaviors: [
                    new SpeedOverLife(Fx.curve(quarks, 1, 0.5, 0.25, 0.1)),
                    new ColorOverLife(Fx.gradient(quarks, [[2.4, 2.4, 2.6, 0], [0.6, 1.4, 2.4, 0.35], [0.5, 0.3, 1.8, 1]], [[1, 0], [1, 0.5], [0, 1]]))
                ],
                material: M.spark,
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.04,
                renderOrder: 1
            }),
            ...[[new Vector4(1, 0.15, 0.55, 1), new Vector4(0.5, 0.1, 1, 1)], [new Vector4(0.1, 0.3, 1, 1), new Vector4(0.1, 0.75, 0.9, 1)]].map(([a, b], i) => new ParticleSystem({
                duration: T + 0.15,
                looping: false,
                autoDestroy: true,
                shape: new CircleEmitter({ radius: 0.6 * u, thickness: 1 }),
                startLife: new IntervalValue(1.5, 2.3),
                startSpeed: new IntervalValue(1.4 * u * big, 3.4 * u * big),
                startSize: new IntervalValue(1.0 * u * big, 1.8 * u * big),
                startRotation: new IntervalValue(0, 2 * Math.PI),
                startColor: new RandomColor(a, b),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T + 0.03 * i, many(18)),
                behaviors: [
                    new SpeedOverLife(Fx.curve(quarks, 1, 0.25, 0.08, 0.03)),
                    new SizeOverLife(Fx.curve(quarks, 0.6, 1.3, 1.7, 2)),
                    new RotationOverLife(new IntervalValue(-0.6, 0.6)),
                    new ColorOverLife(Fx.gradient(quarks, [[1.1, 1.1, 1.1, 0], [0.75, 0.75, 0.75, 0.4], [0.5, 0.5, 0.5, 1]], [[0, 0], [0.45, 0.1], [0.22, 0.55], [0, 1]]))
                ],
                material: M.puff,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            })),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new CircleEmitter({ radius: 0.6 * u, thickness: 1 }),
                startLife: new IntervalValue(1.3, 2.3),
                startSpeed: new IntervalValue(0.8 * u, 3.8 * u),
                startSize: new IntervalValue(0.18 * u, 0.36 * u),
                startColor: new RandomColor(new Vector4(1, 0.85, 0.6, 1), new Vector4(0.7, 0.85, 1.2, 1)),
                startRotation: new IntervalValue(0, 0.5),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: Fx.once(quarks, T, many(70)),
                behaviors: [twinkle, new SpeedOverLife(Fx.curve(quarks, 1, 0.3, 0.12, 0.05))],
                material: M.star,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            })
        ];
        this.systems = systems;
        this.pivot = new Object3D();
        //the engine's circles are in the emitter's xy plane
        this.pivot.rotation.x = -Math.PI / 2;
        this.pivot.position.set(at.x, at.y + 0.9 * baseU, at.z);
        for (const system of systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.playSound(Fx.sound);
    }

    render() {
        if (!this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationParticleSupernova.active--;
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
