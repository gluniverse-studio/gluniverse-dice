import { AdditiveBlending, MeshBasicMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleIonWake extends DiceSFX {
    static id = "PlayAnimationParticleIonWake";
    static specialEffectName = "DICESONICE.PlayAnimationParticleIonWake";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleIonWake.webp";
    static moments = ["throw"];
    static materials = null;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [glow, spark, core, sheath] = await Promise.all(["glow.webp", "spark.webp", "ionwake_core.webp", "ionwake_sheath.webp"].map(load));
        const additive = (map, glows) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glows;
            return material;
        };
        this.materials = { glow: additive(glow, false), spark: additive(spark, true), core: additive(core, true), sheath: additive(sheath, false), band: additive(spark, true), nozzle: additive(glow, true) };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantColor, ConstantValue, IntervalValue, Noise, ParticleSystem, PointEmitter, RenderMode, SizeOverLife, SpeedOverLife } = quarks;
        this.quarks = quarks;
        const Fx = PlayAnimationParticleIonWake;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        this.at = new Vector3().copy(this.dicemesh.parent.position);
        this.from = this.at.clone();
        this.speed = new Vector3();
        this.still = 0;
        this.age = 0;
        this.last = performance.now();
        const self = this;

        const along = (back, spread) => ({
            type: "IonWakeAlong",
            initialize(particle) {
                particle.position.lerpVectors(self.from, self.at, Math.random());
                particle.velocity.addScaledVector(self.speed, -back);
                particle.velocity.x += (Math.random() * 2 - 1) * spread;
                particle.velocity.z += (Math.random() * 2 - 1) * spread;
            },
            update() {},
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
        const across = {
            type: "IonWakeAcross",
            initialize(particle) {
                const length = Math.hypot(self.speed.x, self.speed.z);
                if (length < 1e-9) return;
                const side = new Vector3(-self.speed.z / length, 0, self.speed.x / length);
                const width = particle.size.x;
                particle.position.addScaledVector(side, 0.45 * u);
                //the engine makes a stretched billboard as long as its speed. This one does not move, its speed only gives it its length across the wake
                particle.velocity.copy(side).multiplyScalar(0.9 * u / (width * 0.12));
                particle.speedModifier = 0;
            },
            update() {},
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const tail = {
            type: "IonWakeTail",
            initialize() {},
            update(particle, delta) {
                if (delta > 0) particle.length = Math.min(Math.round(0.4 / delta), 50);
                particle.size.setScalar(particle.startSize.x * (0.93 + 0.14 * Math.random()));
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };

        const ribbon = (material, size) => new ParticleSystem({
            duration: 1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(60),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(size),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [tail],
            material,
            renderMode: RenderMode.Trail,
            rendererEmitterSettings: { startLength: new ConstantValue(16), followLocalOrigin: true },
            renderOrder: 1
        });
        const sheath = ribbon(Fx.materials.sheath, 1.5 * u);
        const core = ribbon(Fx.materials.core, 0.7 * u);
        const plasma = new ParticleSystem({
            duration: 30,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.4, 0.7),
            startSpeed: new IntervalValue(0, 0.2 * u),
            startSize: new IntervalValue(0.35 * u, 0.6 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionOverDistance: new ConstantValue(6 / u),
            behaviors: [
                along(0.08, 0.5 * u),
                new Noise(new ConstantValue(1.5), new ConstantValue(0.3 * u)),
                new SpeedOverLife(Fx.curve(quarks, 1, 0.6, 0.35, 0.2)),
                new SizeOverLife(Fx.curve(quarks, 0.8, 1.5, 2.1, 2.6)),
                new ColorOverLife(Fx.gradient(quarks, [[0.5, 0.8, 1.1, 0], [0.15, 0.4, 1.0, 0.3], [0.3, 0.12, 0.85, 1]], [[0.4, 0], [0.22, 0.3], [0.06, 0.65], [0, 1]]))
            ],
            material: Fx.materials.glow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const ions = new ParticleSystem({
            duration: 30,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.3, 0.7),
            startSpeed: new IntervalValue(0.8 * u, 3 * u),
            startSize: new IntervalValue(0.08 * u, 0.14 * u),
            emissionOverTime: new ConstantValue(0),
            emissionOverDistance: new ConstantValue(7 / u),
            behaviors: [
                along(0.3, 0.8 * u),
                new Noise(new ConstantValue(4), new ConstantValue(0.5 * u)),
                new SpeedOverLife(Fx.curve(quarks, 1, 0.7, 0.4, 0.2)),
                new ColorOverLife(Fx.gradient(quarks, [[2.2, 2.4, 2.6, 0], [0.6, 1.4, 2.4, 0.35], [0.5, 0.3, 1.8, 1]], [[1, 0], [1, 0.5], [0, 1]]))
            ],
            material: Fx.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.15,
            renderOrder: 1
        });
        const bands = new ParticleSystem({
            duration: 30,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.32),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(0.16 * u),
            emissionOverTime: new ConstantValue(0),
            emissionOverDistance: new ConstantValue(1 / (0.85 * u)),
            behaviors: [
                across,
                new ColorOverLife(Fx.gradient(quarks, [[1.6, 2.0, 2.4, 0], [0.3, 0.8, 2.0, 0.4], [0.3, 0.2, 1.2, 1]], [[0.9, 0], [0.6, 0.4], [0, 1]]))
            ],
            material: Fx.materials.band,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.12,
            renderOrder: 1
        });
        this.heading = new Vector3(0, 0, 0);
        this.drivePoint = this.at.clone();
        const drive = {
            type: "IonWakeDrive",
            initialize() {},
            update(particle) {
                particle.position.copy(self.drivePoint);
                const thrust = self.ended ? 0 : Math.min(1, Math.hypot(self.speed.x, self.speed.z) / (10 * u));
                particle.size.setScalar(particle.startSize.x * thrust * (0.85 + 0.3 * Math.random()));
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const nozzle = new ParticleSystem({
            duration: 1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(60),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(0.9 * u),
            startColor: new ConstantColor(new Vector4(0.45, 0.8, 1.2, 1)),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [drive],
            material: Fx.materials.nozzle,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.renderer = renderer;
        this.systems = [plasma, sheath, bands, ions, core, nozzle];
        this.flowing = [plasma, bands, ions];
        this.ribbons = [sheath, core, nozzle];
        this.nozzle = nozzle;
        for (const system of this.systems) {
            system.emitter.position.copy(this.at);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
    }

    render() {
        const now = performance.now();
        const dt = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.age += dt;
        const holder = this.dicemesh.parent;
        if (!this.ended) {
            this.from.copy(this.at);
            if (holder?.parent) this.at.copy(holder.position);
            if (dt > 0) this.speed.subVectors(this.at, this.from).divideScalar(dt);
            const flat = Math.hypot(this.speed.x, this.speed.z);
            if (flat > 0.5 * this.unit) this.heading.lerp(new Vector3(this.speed.x / flat, 0, this.speed.z / flat), 0.35).normalize();
            this.drivePoint.copy(this.at).addScaledVector(this.heading, -0.55 * this.unit);
            for (const system of this.systems) {
                system.emitter.position.copy(this.at);
                system.emitter.updateMatrixWorld();
            }
            //no event says the die stopped, so we watch it
            const moved = this.from.distanceTo(this.at);
            this.still = moved < 0.004 * this.unit ? this.still + 1 : 0;
            if ((this.still > 12 && this.age > 0.5) || this.age > 10 || !holder?.parent) this.cutEngine();
        }
        if (this.ended && !this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    cutEngine() {
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SpeedOverLife } = this.quarks;
        const Fx = PlayAnimationParticleIonWake;
        this.ended = true;
        for (const system of this.flowing) system.endEmit();
        for (const ribbon of this.ribbons) {
            const particle = ribbon.particles[0];
            if (particle) particle.life = particle.age;
        }
        const u = this.unit;
        const sputter = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.25, 0.6),
            startSpeed: new IntervalValue(1 * u, 3 * u),
            startSize: new IntervalValue(0.08 * u, 0.14 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(14), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SpeedOverLife(Fx.curve(this.quarks, 1, 0.5, 0.25, 0.1)),
                new ColorOverLife(Fx.gradient(this.quarks, [[2.2, 2.4, 2.6, 0], [0.5, 1.2, 2.4, 0.4], [0.4, 0.3, 1.6, 1]], [[1, 0], [1, 0.4], [0, 1]]))
            ],
            material: Fx.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.1,
            renderOrder: 1
        });
        sputter.emitter.position.copy(this.at).addScaledVector(this.heading, -0.5 * u);
        this.box.scene.add(sputter.emitter);
        this.renderer.addSystem(sputter);
        this.systems.push(sputter);
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        this.destroyed = true;
    }
}
