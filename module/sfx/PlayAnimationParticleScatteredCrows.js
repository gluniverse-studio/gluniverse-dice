import { MeshBasicMaterial, NormalBlending, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleScatteredCrows extends DiceSFX {
    static id = "PlayAnimationParticleScatteredCrows";
    static specialEffectName = "DICESONICE.PlayAnimationParticleScatteredCrows";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleScatteredCrows.webp";
    static moments = ["result"];
    static sounds = [1, 2, 3].map(i => `modules/dice-so-nice/sfx/sounds/scatteredcrows_${i}.mp3`);
    static materials = null;
    static ink = [0.02, 0.018, 0.025];
    static playing = 0;

    static async init() {
        game.audio.pending.push(() => this.sounds.forEach(src => foundry.audio.AudioHelper.preloadSound(src)));
        const [crow, feather] = await Promise.all(["scatteredcrows_crow.webp", "scatteredcrows_feather.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        PlayAnimationParticleScatteredCrows.materials = { crow: normal(crow), shadow: normal(crow), feather: normal(feather) };
    }

    async play() {
        const { ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode } = await import('dice-so-nice-quarks');
        const C = PlayAnimationParticleScatteredCrows;
        const INK = C.ink;
        const U = 100 * this.computeScale();
        const renderer = await this.particleRenderer();
        const die = this.dicemesh.parent.position.clone();
        const camera = this.box.camera;
        const screenAngle = velocity => {
            const e = camera.matrixWorldInverse.elements;
            const sx = e[0] * velocity.x + e[4] * velocity.y + e[8] * velocity.z;
            const sy = e[1] * velocity.x + e[5] * velocity.y + e[9] * velocity.z;
            return sx * sx + sy * sy > 1e-12 ? Math.atan2(-sx, sy) : null;
        };

        C.playing++;
        this.counted = true;
        const count = Math.max(4, Math.round((10 + Math.random() * 4) * Math.pow(0.72, C.playing - 1)));
        const first = Math.ceil(count / 2);
        const start = Math.random() * Math.PI * 2;
        const turn = Math.random() < 0.5 ? -1 : 1;
        const birds = [];
        let next = 0;

        const flight = {
            type: "CrowFlight",
            initialize(p) {
                const i = next++;
                const outer = i >= first;
                const k = outer ? i - first : i;
                const n = outer ? count - first : first;
                p.index = i;
                p.angle = start + ((k + (outer ? 0.5 : 0)) / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
                p.radius = 0.15 * U;
                p.spin = turn * (outer ? 2.2 + Math.random() * 0.6 : 2.8 + Math.random() * 0.7);
                p.out = (outer ? 1.35 + Math.random() * 0.3 : 0.9 + Math.random() * 0.25) * U;
                p.circle = 0.6 + Math.random() * 0.4;
                p.height = (outer ? 0.5 : 0.3) * U;
                p.climb = (0.8 + Math.random() * 0.7) * U;
                p.flap = 3.6 + Math.random() * 1.4;
                p.phase = Math.random() * 8;
                p.base = p.size.x * (outer ? 1 : 0.88);
                p.last = new Vector3(die.x + Math.cos(p.angle) * p.radius, die.y + p.height, die.z + Math.sin(p.angle) * p.radius);
                p.position.copy(p.last);
                p.velocity.set(0, 0, 0);
                p.speedModifier = 0;
                p.rotation = 0;
                p.color.set(INK[0], INK[1], INK[2], 0);
                birds[i] = p;
            },
            update(p, delta) {
                if (!(delta > 0)) return;
                const t = p.age;
                if (t < p.circle) {
                    p.angle += p.spin * delta;
                    p.radius += (p.out - p.radius) * Math.min(1, delta * 4);
                    p.position.set(die.x + Math.cos(p.angle) * p.radius, die.y + p.height, die.z + Math.sin(p.angle) * p.radius);
                } else {
                    if (!p.free) {
                        p.free = true;
                        p.heading = Math.atan2(p.position.z - p.last.z, p.position.x - p.last.x);
                        p.speed = Math.hypot(p.position.x - p.last.x, p.position.z - p.last.z) / delta;
                    }
                    const outward = Math.atan2(p.position.z - die.z, p.position.x - die.x);
                    let d = outward - p.heading;
                    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
                    p.heading += d * Math.min(1, delta * 2.5);
                    p.speed += (60 * U - p.speed) * Math.min(1, delta * 6);
                    p.position.x += Math.cos(p.heading) * p.speed * delta;
                    p.position.z += Math.sin(p.heading) * p.speed * delta;
                }
                p.height += p.climb * delta * (t < p.circle ? 0.6 : 1.4);
                p.position.y = die.y + p.height;
                p.velocity.subVectors(p.position, p.last).divideScalar(delta);
                p.last.copy(p.position);
                const target = screenAngle(p.velocity);
                if (target !== null) {
                    let r = target - p.rotation;
                    r -= Math.round(r / (Math.PI * 2)) * Math.PI * 2;
                    p.rotation += r * Math.min(1, 12 * delta);
                }
                const gliding = p.free && Math.sin(t * 5 + p.phase) > 0.55;
                p.uvTile = gliding ? 0 : Math.floor(t * p.flap * 8 + p.phase) % 8;
                const grow = Math.min(1, 0.3 + t * 4);
                p.size.set(p.base * grow, p.base * grow, p.base * grow);
                p.fade = Math.min(1, t * 10) * (1 - Math.max(0, (t - p.life + 0.45) / 0.45));
                p.color.set(INK[0], INK[1], INK[2], p.fade);
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const life = 2.0;
        const crows = new ParticleSystem({
            duration: 0.3,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(life - 0.2, life + 0.2),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.8 * U, 1.05 * U),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [
                { time: 0, count: new ConstantValue(first), cycle: 1, interval: 0, probability: 1 },
                { time: 0.12, count: new ConstantValue(count - first), cycle: 1, interval: 0, probability: 1 }
            ],
            behaviors: [flight],
            material: C.materials.crow,
            renderMode: RenderMode.BillBoard,
            uTileCount: 4,
            vTileCount: 2,
            renderOrder: 3
        });

        let nextShadow = 0;
        const follow = {
            type: "CrowShadow",
            initialize(p) {
                p.index = nextShadow++;
                p.color.set(0, 0, 0, 0);
            },
            update(p) {
                const bird = birds[p.index];
                if (!bird || bird.age >= bird.life) { p.color.w = 0; return; }
                const h = bird.position.y;
                p.position.set(bird.position.x + 0.25 * h, 0.006 * U, bird.position.z + 0.35 * h);
                const v = bird.velocity;
                if (v.x * v.x + v.z * v.z > 1e-12) p.rotation = Math.atan2(-v.x, -v.z);
                p.uvTile = bird.uvTile;
                p.size.copy(bird.size);
                p.color.set(0, 0, 0, 0.16 * (bird.fade ?? 0) / (1 + h / (2 * U)));
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const shadows = new ParticleSystem({
            duration: 0.2,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(life + 0.45),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(U),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [follow],
            material: C.materials.shadow,
            renderMode: RenderMode.HorizontalBillBoard,
            uTileCount: 4,
            vTileCount: 2,
            renderOrder: 1
        });

        const flutter = {
            type: "CrowFeather",
            initialize(p) {
                p.spin = 6 + Math.random() * 6;
                p.twist = (Math.random() - 0.5) * 5;
                p.phase = Math.random() * 6;
                p.base = p.size.x;
                p.color.set(INK[0], INK[1], INK[2], 1);
                const a = Math.random() * Math.PI * 2, v = (0.8 + Math.random() * 1.6) * U;
                p.velocity.set(Math.cos(a) * v, (1.5 + Math.random() * 2) * U, Math.sin(a) * v);
            },
            update(p, delta) {
                if (!(delta > 0)) return;
                p.velocity.multiplyScalar(Math.pow(0.1, delta));
                p.velocity.y -= 2.5 * U * delta;
                if (p.position.y < 0.01 * U) {
                    p.position.y = 0.01 * U;
                    p.velocity.set(0, 0, 0);
                } else {
                    p.size.x = p.base * (0.25 + 0.75 * Math.abs(Math.cos(p.age * p.spin + p.phase)));
                    p.rotation += p.twist * delta;
                    p.velocity.x += Math.cos(p.age * 4 + p.phase) * 1.5 * U * delta;
                    p.velocity.z += Math.sin(p.age * 3 + p.phase) * 1.5 * U * delta;
                }
                p.color.set(INK[0], INK[1], INK[2], 1 - Math.max(0, (p.age - p.life + 0.5) / 0.5));
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const feathers = new ParticleSystem({
            duration: 0.3,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(1.6, 2.2),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.2 * U, 0.3 * U),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [
                { time: 0.03, count: new ConstantValue(Math.max(2, Math.round(first * 0.8))), cycle: 1, interval: 0, probability: 1 },
                { time: 0.15, count: new ConstantValue(Math.max(1, Math.round((count - first) * 0.6))), cycle: 1, interval: 0, probability: 1 }
            ],
            behaviors: [flutter],
            material: C.materials.feather,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });
        feathers.emitter.position.set(die.x, die.y + 0.3 * U, die.z);

        this.systems = [shadows, feathers, crows];
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.playSound(C.sounds);
    }

    render() {
        if (this.systems.every(system => !system.emitter.parent)) this.end();
    }

    end() {
        if (this.counted) PlayAnimationParticleScatteredCrows.playing--;
        this.counted = false;
        this.destroyed = true;
    }

    destroy() {
        for (const system of this.systems ?? []) system.dispose();
        this.end();
    }
}
