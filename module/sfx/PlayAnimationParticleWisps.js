import { AdditiveBlending, MeshBasicMaterial, Object3D, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleWisps extends DiceSFX {
    static id = "PlayAnimationParticleWisps";
    static specialEffectName = "DICESONICE.PlayAnimationParticleWisps";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleWisps.webp";
    static moments = ["throw"];
    static sound = "modules/dice-so-nice/sfx/sounds/wisps.mp3";
    static materials = null;
    static count = 3;
    //linear colors of the lights, one per wisp
    static tints = [[0.45, 1.0, 0.8], [0.4, 0.78, 1.05], [0.72, 1.0, 0.5]];

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const [orb, trail, mote] = await Promise.all(["wisps_orb.webp", "wisps_trail.webp", "wisps_mote.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        const additive = (map, glow) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        this.materials = { orb: additive(orb, true), trail: additive(trail, false), mote: additive(mote, true) };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;
        this.quarks = quarks;
        const Wisps = PlayAnimationParticleWisps;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.u = u;
        this.time = 0;
        this.last = performance.now();
        this.still = 0;
        this.ending = -1;
        this.turn = Math.random() * 2 * Math.PI;
        this.direction = Math.random() < 0.5 ? -1 : 1;
        this.radius = 0;
        this.wisps = Array.from({ length: Wisps.count }, (_, i) => ({ position: this.dicemesh.parent.position.clone(), phase: Math.random() * 6.28, offset: i * 2 * Math.PI / Wisps.count, tint: Wisps.tints[i % Wisps.tints.length] }));
        this.previous = this.dicemesh.parent.position.clone();

        const effect = this;
        const follow = {
            type: "WispFollow",
            next: 0,
            initialize(particle) { particle.wisp = this.next++ % Wisps.count; },
            update(particle) { particle.position.copy(effect.wisps[particle.wisp].position); },
            frameUpdate() {},
            reset() { this.next = 0; },
            clone() { return this; }
        };
        const followHead = { ...follow, next: 0 };
        const tail = {
            type: "WispTail",
            initialize() {},
            update(particle, delta) {
                if (delta > 0) particle.length = Math.min(Math.round(0.42 / delta), 50);
                const [r, g, b] = effect.wisps[particle.wisp].tint;
                const records = particle.previous;
                let i = 0;
                for (const record of records.values()) {
                    const t = 1 - i++ / Math.max(records.length - 1, 1);
                    const fade = (1 - t) ** 1.4;
                    record.size = u * (0.07 + 0.2 * (1 - t) ** 0.7);
                    record.color.set(r * (0.6 + 0.8 * fade), g * (0.6 + 0.8 * fade), b * (0.6 + 0.8 * fade), fade);
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const long = { duration: 0.05, looping: false, autoDestroy: true, worldSpace: true, shape: new PointEmitter(), startSpeed: new ConstantValue(0), emissionOverTime: new ConstantValue(0), renderOrder: 1 };
        this.trails = new ParticleSystem({
            ...long,
            startLife: new ConstantValue(1000),
            startSize: new ConstantValue(0.2 * u),
            emissionBursts: [{ time: 0, count: new ConstantValue(Wisps.count), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [follow, tail],
            material: Wisps.materials.trail,
            renderMode: RenderMode.Trail,
            rendererEmitterSettings: { startLength: new ConstantValue(25) }
        });
        const flicker = {
            type: "WispFlicker",
            initialize() {},
            update(particle) {
                const w = effect.wisps[particle.wisp];
                const [r, g, b] = w.tint;
                const s = effect.headSize * (0.85 + 0.15 * Math.sin(effect.time * 23 + w.phase) * Math.sin(effect.time * 7.1 + w.phase * 2));
                particle.size.set(s, s, s);
                particle.color.set(r * 1.3, g * 1.3, b * 1.3, effect.headAlpha);
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        this.headSize = 0;
        this.headAlpha = 1;
        this.heads = new ParticleSystem({
            ...long,
            startLife: new ConstantValue(1000),
            startSize: new ConstantValue(0.6 * u),
            emissionBursts: [{ time: 0, count: new ConstantValue(Wisps.count), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [followHead, flicker],
            material: Wisps.materials.orb,
            renderMode: RenderMode.BillBoard
        });
        const shed = {
            type: "WispShed",
            initialize(particle) {
                const w = effect.wisps[Math.floor(Math.random() * Wisps.count)];
                particle.startColor.set(...w.tint, 1);
                particle.position.copy(w.position);
                particle.position.x += (Math.random() - 0.5) * 0.15 * u;
                particle.position.z += (Math.random() - 0.5) * 0.15 * u;
                particle.velocity.set((Math.random() - 0.5) * 0.6 * u, 0.3 * u * Math.random(), (Math.random() - 0.5) * 0.6 * u);
            },
            update(particle, delta) { particle.velocity.multiplyScalar(0.3 ** delta); },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        this.motes = new ParticleSystem({
            duration: 1,
            looping: true,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.5, 1.0),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.12 * u, 0.24 * u),
            startRotation: new IntervalValue(0, Math.PI / 2),
            emissionOverTime: new ConstantValue(18 * Wisps.count),
            behaviors: [
                shed,
                new SizeOverLife(Wisps.curve(quarks, 1, 0.9, 0.6, 0)),
                new ColorOverLife(Wisps.gradient(quarks, [[2, 2, 2, 0], [1, 1, 1, 1]], [[1, 0], [0.8, 0.5], [0, 1]]))
            ],
            material: Wisps.materials.mote,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.systems = [this.trails, this.heads, this.motes];
        this.pivot = new Object3D();
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.renderer = renderer;
        this.place(0);
        this.box.scene.add(this.pivot);
    }

    place(delta) {
        const u = this.u;
        const center = this.dicemesh.parent.position;
        let speed = 2 * Math.PI * 1.5;
        let radius = 1.25 * u * Math.min(this.time / 0.3, 1) ** 0.5;
        let lift = 0.12 * u;
        this.headSize = 0.6 * u * Math.min(this.time / 0.2, 1);
        if (this.ending >= 0) {
            const k = Math.min(this.ending / 0.5, 1);
            radius *= 1 - k * k;
            speed *= 1 + 2 * k;
            lift *= 1 - k;
            this.headSize *= 1 - 0.5 * k;
        }
        this.turn += this.direction * speed * delta;
        for (const [i, w] of this.wisps.entries()) {
            const a = this.turn + w.offset + 0.45 * Math.sin(1.7 * this.time + w.phase);
            const r = radius * (1 + 0.2 * Math.sin(2.3 * this.time + w.phase * 1.3));
            w.position.set(center.x + Math.cos(a) * r, center.y + lift * (1 + Math.sin(3 * this.time + i)), center.z + Math.sin(a) * r);
        }
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const position = this.dicemesh.parent.position;
        //nothing tells a throw effect that its die stopped, so we count the frames it did not move
        if (this.ending < 0) {
            this.still = position.distanceToSquared(this.previous) < (0.002 * this.u) ** 2 ? this.still + 1 : 0;
            this.previous.copy(position);
            if ((this.still > 12 && this.time > 0.6) || this.time > 12 || this.dicemesh.die?.onBoard === false) {
                this.ending = 0;
                this.playSound(PlayAnimationParticleWisps.sound);
            }
        } else if (this.ending < 0.5) {
            this.ending += delta;
            if (this.ending >= 0.5) this.pop();
        }
        if (this.ending < 0.5) this.place(delta);
        if (!this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    pop() {
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = this.quarks;
        const Wisps = PlayAnimationParticleWisps;
        const u = this.u;
        const [r, g, b] = Wisps.tints[0];
        for (const system of [this.trails, this.heads]) {
            for (let i = 0; i < system.particleNum; i++) system.particles[i].life = system.particles[i].age;
        }
        this.motes.looping = false;
        this.motes.endEmit();
        const at = this.dicemesh.parent.position;
        const burst = (count, life, size, speed, material, behaviors) => {
            const system = new ParticleSystem({
                duration: 0.05, looping: false, autoDestroy: true, worldSpace: true,
                shape: new PointEmitter(),
                startLife: life, startSpeed: new ConstantValue(0), startSize: size,
                startRotation: new IntervalValue(0, Math.PI / 2),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }],
                behaviors: [{
                    type: "WispPop",
                    initialize(particle) {
                        const a = Math.random() * 2 * Math.PI, s = speed * (0.6 + 0.4 * Math.random());
                        particle.velocity.set(Math.cos(a) * s, 0.2 * s * Math.random(), Math.sin(a) * s);
                    },
                    update(particle, delta) { particle.velocity.multiplyScalar(0.05 ** delta); },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                }, ...behaviors],
                material,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            });
            system.emitter.position.set(at.x, at.y + 0.3 * u, at.z);
            this.pivot.add(system.emitter);
            this.renderer.addSystem(system);
            this.systems.push(system);
        };
        burst(1, new ConstantValue(0.4), new ConstantValue(3 * u), 0, Wisps.materials.orb, [
            new SizeOverLife(Wisps.curve(this.quarks, 0.4, 1, 1.1, 1.2)),
            new ColorOverLife(Wisps.gradient(this.quarks, [[r * 2.2, g * 2.2, b * 2.2, 0], [r, g, b, 1]], [[0.9, 0], [0.4, 0.3], [0, 1]]))
        ]);
        burst(36, new IntervalValue(0.5, 0.9), new IntervalValue(0.15 * u, 0.3 * u), 5 * u, Wisps.materials.mote, [
            new SizeOverLife(Wisps.curve(this.quarks, 1, 0.9, 0.5, 0)),
            new ColorOverLife(Wisps.gradient(this.quarks, [[r * 2.5, g * 2.5, b * 2.5, 0], [r, g, b, 1]], [[1, 0], [0.8, 0.5], [0, 1]]))
        ]);
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
