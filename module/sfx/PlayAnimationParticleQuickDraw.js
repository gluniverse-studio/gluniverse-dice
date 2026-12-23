import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationParticleQuickDraw extends DiceSFX {
    static id = "PlayAnimationParticleQuickDraw";
    static specialEffectName = "DICESONICE.PlayAnimationParticleQuickDraw";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleQuickDraw.webp";
    static moments = ["disappear"];
    static shotTime = 0.16;
    static kickDuration = 0.18;
    static holeFadeStart = 0.72;
    static holeFadeEnd = 1.18;
    static materials = null;
    static plane = null;
    static active = 0;
    static batchAt = 0;
    static batchIdx = 0;
    static reticleColor = new Color(1, 0.22, 0.08).multiplyScalar(1.35);
    static sounds = [1, 2, 3].map(i => `modules/dice-so-nice/sfx/sounds/quickdraw_shot_${i}.mp3`);

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => {
            for (const src of PlayAnimationParticleQuickDraw.sounds) foundry.audio.AudioHelper.preloadSound(src);
        });
        const load = (name, srgb = false) => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`).then(t => {
            if (srgb) t.colorSpace = SRGBColorSpace;
            return t;
        });
        const [ember, smoke, flakes, flash, hole, reticle] = await Promise.all([
            load("blaze_ember.webp"),
            load("blaze_smoke.webp"),
            load("blaze_flakes.webp"),
            load("sixshots_flash.webp"),
            load("sixshots_hole.webp"),
            load("targetlock_reticle.webp", true)
        ]);
        const additive = (map, glow) => {
            const mat = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glow;
            return mat;
        };
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = {
            flashGlow: additive(flash, true),
            flashPlain: additive(flash, false),
            sparkGlow: additive(ember, true),
            sparkPlain: additive(ember, false),
            dust: normal(smoke),
            chips: normal(flakes),
            hole: normal(hole),
            reticle: new MeshBasicMaterial({ color: this.reticleColor.clone(), map: reticle, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false })
        };
        this.plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    }

    async play() {
        const Draw = PlayAnimationParticleQuickDraw;
        const M = Draw.materials;
        const holder = this.dicemesh.parent;
        if (!holder) return false;

        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, RotationOverLife, SizeOverLife } = quarks;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        const at = holder.position.clone();
        this.startPos = at.clone();
        this.startQuat = holder.quaternion.clone();
        this.startScale = holder.scale.clone();

        //nothing tells an effect which dice disappear together, so the ones starting within 60 ms are shot one after the other
        const now = performance.now();
        if (now - Draw.batchAt > 60) {
            Draw.batchAt = now;
            Draw.batchIdx = 0;
        }
        const idx = Draw.batchIdx++;
        this.delay = idx === 0 ? 0 : Math.min(idx * 0.055, 0.42) + (Math.random() - 0.5) * 0.012;

        const crowd = Draw.active++;
        this.counted = true;
        const big = crowd < 3 ? 1.0 : 0.85;
        const many = n => Math.max(1, Math.round(crowd < 3 ? n : n * 0.55));
        const flashMat = crowd < 3 ? M.flashGlow : M.flashPlain;
        const sparkMat = crowd < 3 ? M.sparkGlow : M.sparkPlain;

        const kickAngle = Math.random() * Math.PI * 2;
        this.kickDir = new Vector3(Math.cos(kickAngle), 0, Math.sin(kickAngle));
        this.tumbleAxis = new Vector3(-Math.sin(kickAngle), 0.35, Math.cos(kickAngle)).normalize();
        this.tumbleQuat = new Quaternion();

        this.reticleMat = MaterialSpares.take(M.reticle);
        this.reticleMat.opacity = 0;
        this.reticleMat.userData.glow = false;
        this.reticle = new Mesh(Draw.plane, this.reticleMat);
        this.reticle.position.set(at.x, at.y + 0.85 * u, at.z);
        this.reticle.renderOrder = 2;
        this.reticle.visible = false;
        this.box.scene.add(this.reticle);

        this.holeMat = MaterialSpares.take(M.hole);
        this.holeMat.opacity = 1;
        this.hole = new Mesh(Draw.plane, this.holeMat);
        this.hole.position.set(at.x, 0.002, at.z);
        this.hole.rotation.y = Math.random() * Math.PI * 2;
        this.hole.scale.setScalar(1.3 * u * big);
        this.hole.visible = false;
        this.box.scene.add(this.hole);

        const impactAt = new Vector3(at.x, 0.04 * u, at.z);
        const shotT = this.delay + Draw.shotTime;
        const once = count => [{ time: shotT, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }];

        const scatter = (lift, speedMin, speedMax) => ({
            type: "QuickDrawScatter",
            initialize(p) {
                p.position.copy(impactAt);
                const a = Math.random() * Math.PI * 2;
                const spd = (speedMin + Math.random() * (speedMax - speedMin)) * u;
                p.velocity.set(Math.cos(a) * spd, lift * (0.35 + 0.65 * Math.random()) * spd, Math.sin(a) * spd);
            },
            update() {},
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });

        const fall = (gravity, drag) => ({
            type: "QuickDrawFall",
            initialize() {},
            update(p, delta) {
                if (!(delta > 0)) return;
                const v = p.velocity;
                v.y -= gravity * u * delta;
                v.multiplyScalar(drag ** (delta * 60));
                if (p.position.y < 0.02 * u && v.y < 0) {
                    p.position.y = 0.02 * u;
                    v.y *= -0.32;
                    v.x *= 0.62;
                    v.z *= 0.62;
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });

        const base = {
            duration: shotT + 0.08,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startSpeed: new ConstantValue(0),
            emissionOverTime: new ConstantValue(0),
            renderOrder: 1
        };

        const flash = new ParticleSystem({
            ...base,
            startLife: new ConstantValue(0.11),
            startSize: new IntervalValue(1.6 * u * big, 1.85 * u * big),
            startRotation: new IntervalValue(0, Math.PI),
            emissionBursts: once(1),
            behaviors: [
                scatter(0, 0, 0),
                new SizeOverLife(Draw.curve(quarks, 0.6, 1.0, 1.0, 0.85)),
                new ColorOverLife(Draw.gradient(quarks, [[2.0, 1.75, 1.15, 0], [1.6, 0.72, 0.16, 1]], [[1, 0], [0, 1]]))
            ],
            material: flashMat,
            renderMode: RenderMode.BillBoard
        });

        const sparks = new ParticleSystem({
            ...base,
            startLife: new IntervalValue(0.20, 0.42),
            startSize: new IntervalValue(0.075 * u, 0.115 * u),
            emissionBursts: once(many(18)),
            behaviors: [
                scatter(0.58, 4.5, 10.5),
                fall(20, 0.88),
                new ColorOverLife(Draw.gradient(quarks, [[3.0, 2.5, 1.7, 0], [2.2, 0.95, 0.18, 0.42], [1.0, 0.2, 0.02, 1]], [[1, 0], [0, 1]]))
            ],
            material: sparkMat,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 2.8 / u
        });

        const chips = new ParticleSystem({
            ...base,
            startLife: new IntervalValue(0.42, 0.72),
            startSize: new IntervalValue(0.09 * u, 0.17 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startTileIndex: new IntervalValue(0, 4),
            emissionBursts: once(many(13)),
            behaviors: [
                scatter(1.15, 1.4, 4.6),
                fall(28, 0.95),
                new RotationOverLife(new IntervalValue(-14, 14)),
                new ColorOverLife(Draw.gradient(quarks, [[0.46, 0.34, 0.21, 0], [0.32, 0.23, 0.14, 1]], [[1, 0], [1, 0.7], [0, 1]]))
            ],
            material: M.chips,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2
        });

        const dust = new ParticleSystem({
            ...base,
            startLife: new IntervalValue(0.55, 0.88),
            startSize: new IntervalValue(0.45 * u * big, 0.72 * u * big),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionBursts: once(many(5)),
            behaviors: [
                scatter(0.32, 0.45, 1.65),
                fall(0, 0.93),
                new RotationOverLife(new IntervalValue(-1.2, 1.2)),
                new SizeOverLife(Draw.curve(quarks, 0.5, 1.25, 1.75, 2.1)),
                new ColorOverLife(Draw.gradient(quarks, [[0.85, 0.73, 0.55, 0], [0.72, 0.64, 0.52, 1]], [[crowd < 3 ? 0.72 : 0.48, 0], [0.4, 0.35], [0, 1]]))
            ],
            material: M.dust,
            renderMode: RenderMode.BillBoard
        });

        const wispStart = shotT + 0.04;
        const wisps = new ParticleSystem({
            duration: wispStart + 0.58,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.55, 0.85),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.24 * u * big, 0.38 * u * big),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(many(12)),
            behaviors: [
                {
                    type: "QuickDrawWisp",
                    initialize(p, sys) {
                        if (sys.emissionState.time < wispStart) { p.life = 0; return; }
                        p.position.copy(impactAt);
                        p.velocity.set(0.38 * u, 0.65 * u, -0.26 * u).multiplyScalar(0.55 + 0.8 * Math.random());
                    },
                    update() {},
                    frameUpdate() {},
                    reset() {},
                    clone() { return this; }
                },
                new RotationOverLife(new IntervalValue(-1.1, 1.1)),
                new SizeOverLife(Draw.curve(quarks, 0.6, 1.15, 1.7, 2.1)),
                new ColorOverLife(Draw.gradient(quarks, [[0.78, 0.77, 0.75, 0], [0.62, 0.62, 0.62, 1]], [[0, 0], [crowd < 3 ? 0.42 : 0.28, 0.22], [0, 1]]))
            ],
            material: M.dust,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });

        this.systems = [wisps, dust, chips, sparks, flash];
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.big = big;
        this.time = 0;
        this.last = performance.now();
    }

    render() {
        const Draw = PlayAnimationParticleQuickDraw;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const lt = this.time - this.delay;
        const u = this.unit;

        if (lt >= 0 && !this.fired) {
            this.fired = true;
            this.playSound(Draw.sounds);
        }

        if (lt >= 0 && lt < Draw.shotTime + 0.06) {
            this.reticle.visible = true;
            const p = Math.min(1, lt / Draw.shotTime);
            const ease = 1 - (1 - p) ** 3;
            this.reticle.scale.setScalar((2.35 - 0.9 * ease) * u * this.big);
            this.reticle.rotation.y = (1 - ease) * 0.7;
            const fadeOut = lt > Draw.shotTime ? Math.max(0, 1 - (lt - Draw.shotTime) / 0.06) : 1;
            const fadeIn = Math.min(1, lt / 0.05);
            this.reticleMat.opacity = fadeIn * fadeOut;
        } else {
            this.reticle.visible = false;
        }

        if (lt >= Draw.shotTime) {
            const age = lt - Draw.shotTime;
            this.hole.visible = lt < Draw.holeFadeEnd;
            if (this.hole.visible) {
                const pop = Math.max(0, 1 - age / 0.1);
                this.hole.scale.setScalar((1.38 + 0.35 * pop) * u * this.big);
                this.holeMat.opacity = 1 - Math.min(1, Math.max(0, (lt - Draw.holeFadeStart) / (Draw.holeFadeEnd - Draw.holeFadeStart)));
            }

            const holder = this.dicemesh.parent;
            if (this.dicemesh.visible && holder) {
                if (age >= Draw.kickDuration) {
                    this.dicemesh.visible = false;
                } else {
                    const p = age / Draw.kickDuration;
                    const s = Math.max(0.01, 1 - p ** 2.2);
                    const out = (1 - (1 - p) ** 2) * 1.15 * u;
                    const arc = Math.sin(p * Math.PI * 0.78) * 0.58 * u;
                    holder.position.set(
                        this.startPos.x + this.kickDir.x * out,
                        this.startPos.y + arc,
                        this.startPos.z + this.kickDir.z * out
                    );
                    holder.scale.set(this.startScale.x * s, this.startScale.y * s, this.startScale.z * s);
                    this.tumbleQuat.setFromAxisAngle(this.tumbleAxis, p * Math.PI * 2.2);
                    holder.quaternion.copy(this.tumbleQuat).multiply(this.startQuat);
                }
            }
        }

        if (lt > Draw.holeFadeEnd && !this.systems.some(system => system.emitter.parent)) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationParticleQuickDraw.active--;
        for (const system of this.systems ?? []) system.dispose();
        if (this.reticle) this.box.scene.remove(this.reticle);
        if (this.hole) this.box.scene.remove(this.hole);
        MaterialSpares.giveBack(PlayAnimationParticleQuickDraw.materials.reticle, this.reticleMat);
        MaterialSpares.giveBack(PlayAnimationParticleQuickDraw.materials.hole, this.holeMat);
        this.destroyed = true;
    }
}
