import { AdditiveBlending, MeshBasicMaterial, NormalBlending, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleGoldStrike extends DiceSFX {
    static id = "PlayAnimationParticleGoldStrike";
    static specialEffectName = "DICESONICE.PlayAnimationParticleGoldStrike";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleGoldStrike.webp";
    static moments = ["result"];
    static sound = "modules/dice-so-nice/sfx/sounds/goldstrike.mp3";
    static materials = null;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static burst({ ConstantValue }, count, time = 0) {
        return { time, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 };
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationParticleGoldStrike.sound));
        const [ember, nuggets, glint] = await Promise.all([
            this.loadAsset(DiceSFXManager.TextureLoader, "modules/dice-so-nice/sfx/textures/blaze_ember.webp"),
            this.loadAsset(DiceSFXManager.TextureLoader, "modules/dice-so-nice/sfx/textures/goldstrike_nuggets.webp"),
            this.loadAsset(DiceSFXManager.TextureLoader, "modules/dice-so-nice/sfx/textures/goldstrike_glint.webp")
        ]);
        const glintMaterial = new MeshBasicMaterial({ map: glint, transparent: true, blending: AdditiveBlending, depthWrite: false });
        glintMaterial.userData.glow = true;
        this.materials = {
            glint: glintMaterial,
            dust: new MeshBasicMaterial({ map: ember, transparent: true, blending: AdditiveBlending, depthWrite: false }),
            nuggets: new MeshBasicMaterial({ map: nuggets, transparent: true, blending: NormalBlending, depthWrite: false })
        };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ColorRange, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;
        const Gold = PlayAnimationParticleGoldStrike;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        const at = this.dicemesh.parent.position.clone();
        at.y = Math.max(at.y, 0.3 * u);
        const floor = 0.03 * u;
        const toss = {
            type: "GoldToss",
            initialize(particle) {
                const angle = Math.random() * 2 * Math.PI;
                const out = (1.5 + Math.random() * 5.5) * u;
                particle.velocity.set(Math.cos(angle) * out, (6 + Math.random() * 8) * u, Math.sin(angle) * out);
                particle.spin = (Math.random() * 2 - 1) * 16;
                particle.glint = 0;
            },
            update(particle, delta) {
                if (!(delta > 0)) return;
                const v = particle.velocity;
                const grounded = particle.position.y <= floor + 1e-6;
                v.y -= 45 * u * delta;
                if (particle.position.y < floor && v.y < 0) {
                    particle.position.y = floor;
                    v.y = -v.y * 0.3;
                    if (v.y < 1.5 * u) v.y = 0;
                    v.x *= 0.55;
                    v.z *= 0.55;
                    particle.spin *= 0.5;
                }
                if (grounded) {
                    v.x *= 0.92 ** (delta * 60);
                    v.z *= 0.92 ** (delta * 60);
                }
                particle.rotation += particle.spin * delta;
                if (particle.glint <= 0 && Math.random() < 1.2 * delta) particle.glint = 1;
                particle.glint = Math.max(0, particle.glint - delta * 6);
                particle.color.x *= 1 + 1.3 * particle.glint;
                particle.color.y *= 1 + 1.3 * particle.glint;
                particle.color.z *= 1 + 1.6 * particle.glint;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const nuggets = new ParticleSystem({
            duration: 0.3,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(2.4, 3),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.16 * u, 0.3 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startTileIndex: new IntervalValue(0, 4),
            startColor: new ColorRange(new Vector4(0.95, 0.6, 0.1, 1), new Vector4(1.05, 0.76, 0.22, 1)),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [Gold.burst(quarks, 30), Gold.burst(quarks, 20, 0.08), Gold.burst(quarks, 14, 0.18)],
            behaviors: [
                new ColorOverLife(Gold.gradient(quarks, [[1, 1, 1, 0], [1, 1, 1, 1]], [[1, 0], [1, 0.85], [0, 1]])),
                toss
            ],
            material: Gold.materials.nuggets,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 1
        });
        const glints = new ParticleSystem({
            duration: 2.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.2, 0.4),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.45 * u, 0.9 * u),
            startRotation: new IntervalValue(-0.3, 0.3),
            emissionOverTime: Gold.curve(quarks, 40, 30, 22, 8),
            behaviors: [
                {
                    type: "GoldGlint",
                    initialize(particle) {
                        const count = nuggets.particleNum;
                        if (!count) { particle.life = 0; return; }
                        particle.on = nuggets.particles[Math.floor(Math.random() * count)];
                        particle.position.copy(particle.on.position);
                    },
                    update(particle) {
                        if (particle.on) particle.position.copy(particle.on.position);
                    },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new SizeOverLife(Gold.curve(quarks, 0, 1, 1, 0)),
                new ColorOverLife(Gold.gradient(quarks, [[2, 1.7, 1, 0], [1.6, 1.1, 0.4, 1]], [[1, 0], [1, 1]]))
            ],
            material: Gold.materials.glint,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const flash = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.35),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(3.2 * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [Gold.burst(quarks, 1)],
            behaviors: [
                new SizeOverLife(Gold.curve(quarks, 0.5, 1, 1.05, 1.1)),
                new ColorOverLife(Gold.gradient(quarks, [[2, 1.6, 0.7, 0], [1.4, 0.8, 0.2, 1]], [[1, 0], [0, 1]]))
            ],
            material: Gold.materials.glint,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const dust = new ParticleSystem({
            duration: 0.2,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(1, 2),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.05 * u, 0.1 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [Gold.burst(quarks, 120)],
            behaviors: [
                {
                    type: "GoldDust",
                    initialize(particle) {
                        const angle = Math.random() * 2 * Math.PI;
                        const out = (1 + Math.random() * 6) * u;
                        particle.velocity.set(Math.cos(angle) * out, (1 + Math.random() * 5) * u, Math.sin(angle) * out);
                    },
                    update(particle, delta) {
                        if (!(delta > 0)) return;
                        particle.velocity.multiplyScalar(0.93 ** (delta * 60));
                        particle.velocity.y -= 2 * u * delta;
                    },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new ColorOverLife(Gold.gradient(quarks, [[2.6, 2, 0.8, 0], [1.8, 1.1, 0.3, 1]], [[1, 0], [0.8, 0.6], [0, 1]]))
            ],
            material: Gold.materials.dust,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const streaks = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.2, 0.38),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.07 * u, 0.11 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [Gold.burst(quarks, 36)],
            behaviors: [
                {
                    type: "GoldStreak",
                    initialize(particle) {
                        const angle = Math.random() * 2 * Math.PI;
                        const out = (9 + Math.random() * 9) * u;
                        particle.velocity.set(Math.cos(angle) * out, Math.random() * 2 * u, Math.sin(angle) * out);
                    },
                    update(particle, delta) {
                        if (delta > 0) particle.velocity.multiplyScalar(0.86 ** (delta * 60));
                    },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new ColorOverLife(Gold.gradient(quarks, [[3, 2.5, 1.4, 0], [2.2, 1.3, 0.3, 0.5], [1.2, 0.5, 0.08, 1]], [[1, 0], [0, 1]]))
            ],
            material: Gold.materials.dust,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 2.5 / u,
            renderOrder: 1
        });
        this.systems = [nuggets, dust, glints, streaks, flash];
        for (const system of this.systems) {
            system.emitter.position.copy(at);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.playSound(PlayAnimationParticleGoldStrike.sound);
    }

    render() {
        if (!this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        this.destroyed = true;
    }
}
