import { AdditiveBlending, Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationParticleSixShots extends DiceSFX {
    static id = "PlayAnimationParticleSixShots";
    static specialEffectName = "DICESONICE.PlayAnimationParticleSixShots";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleSixShots.webp";
    static sound = "modules/dice-so-nice/sfx/sounds/sixshots.mp3";
    static materials = null;
    static holeGeometry = null;
    static shots = 6;
    static gap = 0.12;
    static duration = 2.8;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const texture = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const [ember, smoke, flakes, flash, hole] = await Promise.all([
            texture("blaze_ember.webp"), texture("blaze_smoke.webp"), texture("blaze_flakes.webp"),
            texture("sixshots_flash.webp"), texture("sixshots_hole.webp")
        ]);
        const flashMaterial = new MeshBasicMaterial({ map: flash, transparent: true, blending: AdditiveBlending, depthWrite: false });
        flashMaterial.userData.glow = true;
        this.materials = {
            flash: flashMaterial,
            spark: new MeshBasicMaterial({ map: ember, transparent: true, blending: AdditiveBlending, depthWrite: false }),
            dust: new MeshBasicMaterial({ map: smoke, transparent: true, blending: NormalBlending, depthWrite: false }),
            chips: new MeshBasicMaterial({ map: flakes, transparent: true, blending: NormalBlending, depthWrite: false }),
            hole: new MeshBasicMaterial({ map: hole, transparent: true, blending: NormalBlending, depthWrite: false })
        };
        this.holeGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, RotationOverLife, SizeOverLife } = quarks;
        const Shots = PlayAnimationParticleSixShots;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        const center = this.dicemesh.parent.position;
        const start = Math.random() * 2 * Math.PI;
        const turn = Math.random() < 0.5 ? 1 : -1;
        this.spots = [];
        for (let i = 0; i < Shots.shots; i++) {
            const angle = start + turn * i * (2 * Math.PI / Shots.shots) + (Math.random() - 0.5) * 0.5;
            const radius = (1.7 + Math.random() * 0.5) * u;
            this.spots.push({
                at: new Vector3(center.x + Math.cos(angle) * radius, 0.03 * u, center.z + Math.sin(angle) * radius),
                away: new Vector3(Math.cos(angle), 0, Math.sin(angle)),
                time: i * Shots.gap + (i ? (Math.random() - 0.5) * 0.04 : 0)
            });
        }
        const spots = this.spots;
        const shotAt = system => spots.findLast(spot => spot.time <= system.emissionState.time + 1e-4) ?? spots[0];
        const place = (spread, lift, speedMin, speedMax) => ({
            type: "ShotPlace",
            initialize(particle, system) {
                const spot = shotAt(system);
                particle.position.copy(spot.at);
                const angle = (Math.random() * 2 - 1) * spread;
                const cos = Math.cos(angle), sin = Math.sin(angle);
                const speed = (speedMin + Math.random() * (speedMax - speedMin)) * u;
                particle.velocity.set(spot.away.x * cos - spot.away.z * sin, lift * (0.3 + 0.7 * Math.random()), spot.away.x * sin + spot.away.z * cos).multiplyScalar(speed);
            },
            update() {},
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
        const fall = (gravity, drag) => ({
            type: "ShotFall",
            initialize() {},
            update(particle, delta) {
                if (!(delta > 0)) return;
                const v = particle.velocity;
                v.y -= gravity * u * delta;
                v.multiplyScalar(drag ** (delta * 60));
                if (particle.position.y < 0.02 * u && v.y < 0) {
                    particle.position.y = 0.02 * u;
                    v.y *= -0.3;
                    v.x *= 0.6;
                    v.z *= 0.6;
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
        const bursts = count => spots.map(spot => ({ time: spot.time, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }));
        const shots = (settings) => new ParticleSystem({
            duration: Shots.shots * Shots.gap + 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startSpeed: new ConstantValue(0),
            emissionOverTime: new ConstantValue(0),
            renderOrder: 1,
            ...settings
        });
        const flash = shots({
            startLife: new ConstantValue(0.11),
            startSize: new IntervalValue(1.7 * u, 2.1 * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionBursts: bursts(1),
            behaviors: [
                place(0, 0, 0, 0),
                new SizeOverLife(Shots.curve(quarks, 0.6, 1, 1, 0.9)),
                new ColorOverLife(Shots.gradient(quarks, [[2.4, 2.1, 1.5, 0], [1.8, 0.8, 0.2, 1]], [[1, 0], [0, 1]]))
            ],
            material: Shots.materials.flash,
            renderMode: RenderMode.BillBoard
        });
        const sparks = shots({
            startLife: new IntervalValue(0.12, 0.3),
            startSize: new IntervalValue(0.06 * u, 0.09 * u),
            emissionBursts: bursts(12),
            behaviors: [
                place(Math.PI, 0.5, 5, 12),
                fall(20, 0.88),
                new ColorOverLife(Shots.gradient(quarks, [[3, 2.6, 1.8, 0], [2.2, 1, 0.2, 0.4], [1, 0.2, 0.02, 1]], [[1, 0], [0, 1]]))
            ],
            material: Shots.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 3 / u
        });
        const chips = shots({
            startLife: new IntervalValue(0.45, 0.8),
            startSize: new IntervalValue(0.09 * u, 0.17 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startTileIndex: new IntervalValue(0, 4),
            emissionBursts: bursts(12),
            behaviors: [
                place(1.1, 1.2, 1.5, 5),
                fall(28, 0.95),
                new RotationOverLife(new IntervalValue(-14, 14)),
                new ColorOverLife(Shots.gradient(quarks, [[0.45, 0.33, 0.2, 0], [0.32, 0.23, 0.14, 1]], [[1, 0], [1, 0.7], [0, 1]]))
            ],
            material: Shots.materials.chips,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2
        });
        const dust = shots({
            startLife: new IntervalValue(0.8, 1.3),
            startSize: new IntervalValue(0.5 * u, 0.8 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionBursts: bursts(5),
            behaviors: [
                place(1.2, 0.3, 0.4, 1.8),
                fall(0, 0.94),
                new RotationOverLife(new IntervalValue(-1.2, 1.2)),
                new SizeOverLife(Shots.curve(quarks, 0.5, 1.3, 1.9, 2.3)),
                new ColorOverLife(Shots.gradient(quarks, [[0.85, 0.73, 0.55, 0], [0.72, 0.64, 0.52, 1]], [[0.8, 0], [0.45, 0.35], [0, 1]]))
            ],
            material: Shots.materials.dust,
            renderMode: RenderMode.BillBoard
        });
        const fired = () => spots.filter(spot => spot.hole?.visible);
        const wisps = new ParticleSystem({
            duration: 2,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.7, 1.1),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.25 * u, 0.4 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionOverTime: Shots.curve(quarks, 40, 35, 20, 0),
            behaviors: [
                {
                    type: "ShotWisp",
                    initialize(particle) {
                        const holes = fired();
                        if (!holes.length) { particle.life = 0; return; }
                        particle.position.copy(holes[Math.floor(Math.random() * holes.length)].at);
                        particle.velocity.set(0.35 * u, 0.6 * u, -0.25 * u).multiplyScalar(0.5 + Math.random());
                    },
                    update() {}, frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new RotationOverLife(new IntervalValue(-1, 1)),
                new SizeOverLife(Shots.curve(quarks, 0.6, 1.2, 1.8, 2.2)),
                new ColorOverLife(Shots.gradient(quarks, [[0.78, 0.77, 0.75, 0], [0.62, 0.62, 0.62, 1]], [[0, 0], [0.45, 0.2], [0, 1]]))
            ],
            material: Shots.materials.dust,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.systems = [wisps, dust, chips, sparks, flash];
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.holeMaterial = MaterialSpares.take(Shots.materials.hole);
        this.holeMaterial.opacity = 1;
        for (const spot of spots) {
            spot.hole = new Mesh(Shots.holeGeometry, this.holeMaterial);
            spot.hole.position.set(spot.at.x, 0.002, spot.at.z);
            spot.hole.rotation.y = Math.random() * 2 * Math.PI;
            spot.hole.scale.setScalar(1.5 * u);
            spot.hole.visible = false;
            this.box.scene.add(spot.hole);
        }
        this.time = 0;
        this.last = performance.now();
        this.playSound(Shots.sound);
    }

    render() {
        const Shots = PlayAnimationParticleSixShots;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        for (const spot of this.spots) {
            if (t < spot.time) continue;
            spot.hole.visible = true;
            const age = t - spot.time;
            spot.hole.scale.setScalar(this.unit * (1.5 + 0.45 * Math.max(0, 1 - age / 0.12)));
        }
        this.holeMaterial.opacity = 1 - Math.min(1, Math.max(0, (t - (Shots.duration - 0.7)) / 0.7));
        if (t > Shots.duration && !this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        for (const spot of this.spots ?? []) if (spot.hole) this.box.scene.remove(spot.hole);
        MaterialSpares.giveBack(PlayAnimationParticleSixShots.materials.hole, this.holeMaterial);
        this.destroyed = true;
    }
}
