import { AdditiveBlending, Color, MeshBasicMaterial, NormalBlending, Object3D, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleLastCinder extends DiceSFX {
    static id = "PlayAnimationParticleLastCinder";
    static specialEffectName = "DICESONICE.PlayAnimationParticleLastCinder";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleLastCinder.webp";
    static moments = ["disappear"];
    static materials = null;
    static active = 0;
    static charColor = new Color(0.022, 0.017, 0.014);
    static hotEmissive = new Color(0.42, 0.075, 0.008);
    static sound = "modules/dice-so-nice/sfx/sounds/lastcinder.mp3";

    static smooth(a, b, t) {
        const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
        return x * x * (3 - 2 * x);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationParticleLastCinder.sound));
        const [smoke, flakes, ember] = await Promise.all(["smoke", "flakes", "ember"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/blaze_${name}.webp`)));
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        const additive = (map, glow) => {
            const mat = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glow;
            return mat;
        };
        this.materials = {
            smoke: normal(smoke),
            flakes: normal(flakes),
            emberGlow: additive(ember, true),
            emberPlain: additive(ember, false)
        };
    }

    async play() {
        const Cinder = PlayAnimationParticleLastCinder;
        const M = Cinder.materials;
        const mesh = this.dicemesh;
        const holder = mesh?.parent;
        if (!holder) return false;

        //count before awaiting so every die in a simultaneous roll sees the same crowd size
        Cinder.active++;
        this.counted = true;
        const { ApplyForce, CircleEmitter, ColorOverLife, ConstantValue, Gradient, IntervalValue, ParticleSystem, RenderMode, RotationOverLife } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.u = u;

        const crowded = Cinder.active > 3;
        const many = n => Math.max(1, Math.round(crowded ? n * 0.62 : n));
        const emberMat = crowded ? M.emberPlain : M.emberGlow;
        const smokeAlpha = crowded ? 0.26 : 0.36;

        this.dieMat = mesh.die?.isolateMaterial?.() ?? null;
        if (this.dieMat) {
            this.origColor = this.dieMat.color?.clone() ?? null;
            this.origEmissive = this.dieMat.emissive?.clone() ?? null;
            this.origEnv = this.dieMat.envMapIntensity;
        }

        this.pivot = new Object3D();
        this.pivot.position.copy(holder.position);
        this.pivot.position.y += 0.32 * u;
        this.pivot.rotation.x = -Math.PI / 2;
        this.box.scene.add(this.pivot);

        this.radius = 0.74 * u;
        const layers = [
            {
                rate: many(24),
                burst: many(4),
                size: 0.72,
                colors: [[0.08, 0.055, 0.04, 0], [0.18, 0.16, 0.15, 1]],
                alpha: smokeAlpha,
                mat: M.smoke,
                tiled: false
            },
            {
                rate: many(110),
                burst: many(18),
                size: 0.16,
                colors: [[2.0, 0.72, 0.06, 0], [1.0, 0.14, 0.01, 0.35], [0.05, 0.03, 0.02, 0.65], [0.12, 0.10, 0.10, 1]],
                alpha: 1,
                mat: M.flakes,
                tiled: true
            },
            {
                rate: many(155),
                burst: many(16),
                size: 0.135,
                colors: [[2.5, 1.65, 0.42, 0], [1.8, 0.32, 0.015, 0.45], [0.9, 0.07, 0, 1]],
                alpha: 1,
                mat: emberMat,
                tiled: false
            }
        ];

        this.rings = [];
        this.systems = layers.map((layer, i) => {
            const gradient = new Gradient(
                layer.colors.map(([r, g, b, x]) => [new Vector3(r, g, b), x]),
                [[0, 0], [layer.alpha, 0.09], [layer.alpha, 0.52], [0, 1]]
            );
            const shape = new CircleEmitter({ radius: this.radius, thickness: 0.62 });
            this.rings.push(shape);
            const system = new ParticleSystem({
                duration: 0.50,
                looping: false,
                autoDestroy: true,
                shape,
                startLife: new IntervalValue(0.28, 0.58),
                startSize: new IntervalValue(layer.size * u * 0.55, layer.size * u),
                startSpeed: new IntervalValue(0.15 * u, 0.85 * u),
                startRotation: new IntervalValue(0, Math.PI * 2),
                ...(layer.tiled ? { startTileIndex: new IntervalValue(0, 4), uTileCount: 2, vTileCount: 2 } : {}),
                emissionOverTime: new ConstantValue(layer.rate),
                emissionBursts: [{ time: 0.34, count: new ConstantValue(layer.burst), cycle: 1, interval: 0, probability: 1 }],
                behaviors: [
                    new ApplyForce(new Vector3(0.8, 0.3, -0.5), new ConstantValue(8 * u)),
                    new RotationOverLife(new IntervalValue(-6, 6)),
                    new ColorOverLife(gradient)
                ],
                material: layer.mat,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1 + i
            });
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
            return system;
        });

        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationParticleLastCinder.sound);
    }

    render() {
        const Cinder = PlayAnimationParticleLastCinder;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;

        if (this.dicemesh.visible) {
            const charK = Math.min(1, t / 0.24);
            if (this.dieMat && this.origColor) {
                this.dieMat.color.copy(this.origColor).lerp(Cinder.charColor, 1 - (1 - charK) ** 2);
                if (this.origEnv !== undefined) this.dieMat.envMapIntensity = this.origEnv * (1 - charK);
                if (this.dieMat.emissive && this.origEmissive) {
                    const heat = t > 0.14 ? Math.sin(Math.min(1, (t - 0.14) / 0.24) * Math.PI) : 0;
                    this.dieMat.emissive.copy(this.origEmissive).lerp(Cinder.hotEmissive, heat * 0.36);
                }
            }
            if (t >= 0.38) this.dicemesh.visible = false;
        }

        const left = 1 - Cinder.smooth(0.10, 0.50, t);
        const r = Math.max(0.24 * this.u, this.radius * left);
        for (const ring of this.rings) ring.radius = r;

        if (t >= 0.52 && !this.systems.some(system => system.emitter.parent)) {
            this.destroy(true);
        }
    }

    destroy(finished = false) {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationParticleLastCinder.active--;
        if (!finished) {
            this.dicemesh.visible = true;
            if (this.dieMat && this.origColor) {
                this.dieMat.color.copy(this.origColor);
                if (this.origEnv !== undefined) this.dieMat.envMapIntensity = this.origEnv;
                if (this.dieMat.emissive && this.origEmissive) this.dieMat.emissive.copy(this.origEmissive);
            }
        }
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
