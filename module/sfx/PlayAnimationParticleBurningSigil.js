import { AdditiveBlending, MeshBasicMaterial, NormalBlending, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleBurningSigil extends DiceSFX {
    static id = "PlayAnimationParticleBurningSigil";
    static specialEffectName = "DICESONICE.PlayAnimationParticleBurningSigil";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleBurningSigil.webp";
    static materials = null;
    static burning = [];

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static smooth(x) {
        return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
    }

    static QueueShape = class {
        constructor(stretch = 1) { this.type = "SigilQueue"; this.queue = []; this.system = null; this.stretch = stretch; }
        push(point) { this.queue.push(point); this.system.emissionState.waitEmiting += 1; }
        update() {}
        initialize(p) {
            const q = this.queue.shift();
            if (!q) { p.age = p.life; return; }
            p.position.set(q.x, q.y, q.z);
            p.velocity.set(0, 0, 0);
            p.rotation = q.angle;
            p.startSize.x *= this.stretch;
            p.size.copy(p.startSize);
            p.birth = q.t;
            p.seed = Math.random();
        }
        clone() { return this; }
    };

    static async init() {
        const [ember, char, spark, smoke] = await Promise.all(["sigil_ember.webp", "sigil_char.webp", "sigil_spark.webp", "sigil_smoke.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        const additive = (map, glow) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        PlayAnimationParticleBurningSigil.materials = { line: additive(ember, false), core: additive(ember, true), pen: additive(ember, true), spark: additive(spark, true), flame: additive(spark, false), char: normal(char), smoke: normal(smoke) };
        PlayAnimationParticleBurningSigil.materials.dull = { pen: PlayAnimationParticleBurningSigil.materials.line, spark: PlayAnimationParticleBurningSigil.materials.flame };
    }

    static strokes(U, scale) {
        const outer = 1.8 * U * scale, inner = outer - 0.3 * U, start = Math.random() * Math.PI * 2, turn = Math.random() < 0.5 ? 1 : -1;
        const circle = (radius, from, dir) => Array.from({ length: 97 }, (_, i) => {
            const a = from + dir * (i / 96) * Math.PI * 2;
            return [Math.cos(a) * radius, Math.sin(a) * radius];
        });
        const star = Array.from({ length: 8 }, (_, i) => {
            const a = start + i * 3 * (Math.PI * 2 / 7);
            return [Math.cos(a) * inner * 0.98, Math.sin(a) * inner * 0.98];
        });
        const marks = [];
        for (let i = 0; i < 14; i++) {
            const a = start + (i + 0.5) * (Math.PI * 2 / 14);
            const r0 = inner + 0.06 * U, r1 = outer - 0.06 * U;
            marks.push({ points: [[Math.cos(a) * r0, Math.sin(a) * r0], [Math.cos(a) * r1, Math.sin(a) * r1]], duration: 0.025 });
        }
        return [
            { points: circle(outer, start, turn), duration: 0.42 },
            { points: circle(inner, start + Math.PI, -turn), duration: 0.34 },
            { points: star, duration: 0.6 },
            ...marks
        ];
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ApplyForce, ColorOverLife, ConstantValue, IntervalValue, Noise, ParticleSystem, RenderMode, SizeOverLife } = quarks;
        const S = PlayAnimationParticleBurningSigil;
        const smooth = S.smooth;
        const U = 100 * this.computeScale();
        this.U = U;
        const renderer = await this.particleRenderer();
        const die = this.dicemesh.parent.position;
        this.center = new Vector3(die.x, 0, die.z);
        let nearest = Infinity;
        for (const other of S.burning) nearest = Math.min(nearest, other.distanceTo(this.center));
        const scale = Math.min(1, Math.max(0.6, (nearest - 0.4 * U) / (2 * 1.8 * U)));
        S.burning.push(this.center);
        const glows = S.burning.length <= 3;
        this.time = 0;
        this.last = performance.now();
        this.spacing = 0.07 * U;
        this.drawn = [];

        let at = 0;
        this.strokes = S.strokes(U, scale).map(stroke => {
            const lengths = [0];
            for (let i = 1; i < stroke.points.length; i++) {
                const [x0, z0] = stroke.points[i - 1], [x1, z1] = stroke.points[i];
                lengths.push(lengths[i - 1] + Math.hypot(x1 - x0, z1 - z0));
            }
            const s = { ...stroke, lengths, length: lengths[lengths.length - 1], start: at, done: 0, segment: 1 };
            at += stroke.duration + 0.03;
            return s;
        });
        const T = this.T = { drawn: at, flare: at + 0.2, cool: at + 1.0, end: at + 1.85 };

        const clock = this.clock = { time: 0 };
        const burn = (gain, [r0, g0, b0]) => ({
            type: "SigilBurn",
            initialize(p) { p.base = p.size.clone(); },
            update(p) {
                const t = clock.time;
                const a = t - p.birth;
                const hot = 1 - smooth(a / 0.35);
                const flare = smooth((t - T.flare) / 0.12) * (1 - smooth((t - T.flare - 0.12) / 0.6));
                const flicker = 0.8 + 0.2 * Math.sin(t * 19 + p.seed * 40) * Math.sin(t * 7.3 + p.seed * 13);
                const cool = smooth((t - T.cool - p.seed * 0.45) / 0.5);
                let r = r0 * flicker, g = g0 * flicker, b = b0 * flicker;
                r += hot * 1.1 + flare * 0.9;
                g += hot * 0.8 + flare * 0.28;
                b += hot * 0.4 + flare * 0.04;
                r *= (1 - cool * 0.8) * gain; g *= (1 - cool) * gain; b *= (1 - cool) * gain;
                p.color.set(r, g, b, 1 - smooth((t - T.cool - 0.2 - p.seed * 0.6) / 0.4));
                p.size.copy(p.base).multiplyScalar(1 + hot * 0.6 + flare * 0.5);
                if (t > T.end) p.age = p.life;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
        const scorch = {
            type: "SigilScorch",
            initialize() {},
            update(p) {
                const t = clock.time;
                p.color.set(0.04, 0.022, 0.016, 0.8 * smooth((t - p.birth) / 0.25) * (1 - smooth((t - T.end + 0.4 - p.seed * 0.3) / 0.5)));
                if (t > T.end + 0.2) p.age = p.life;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const queued = (shape, material, size, behaviors, renderOrder) => {
            const system = new ParticleSystem({
                duration: 1,
                looping: true,
                worldSpace: true,
                shape,
                startLife: new ConstantValue(T.end + 2),
                startSpeed: new ConstantValue(0),
                startSize: size,
                emissionOverTime: new ConstantValue(0),
                behaviors,
                material,
                renderMode: RenderMode.HorizontalBillBoard,
                renderOrder
            });
            shape.system = system;
            return system;
        };
        this.lineShape = new S.QueueShape(1.8);
        this.coreShape = new S.QueueShape(3);
        this.charShape = new S.QueueShape(1.8);
        const lines = queued(this.lineShape, S.materials.line, new IntervalValue(0.15 * U, 0.3 * U), [burn(0.42, [0.95, 0.025, 0.01])], 2);
        const cores = queued(this.coreShape, glows ? S.materials.core : S.materials.line, new IntervalValue(0.07 * U, 0.09 * U), [burn(0.4, [1.0, 0.09, 0.02])], 3);
        const chars = queued(this.charShape, S.materials.char, new IntervalValue(0.2 * U, 0.28 * U), [scorch], 1);

        const pen = this.pen = new ParticleSystem({
            duration: 1,
            looping: true,
            worldSpace: true,
            shape: { type: "SigilPen", update() {}, initialize(p) { p.position.set(0, 0, 0); p.velocity.set(0, 0, 0); }, clone() { return this; } },
            startLife: new IntervalValue(0.06, 0.12),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.35 * U, 0.5 * U),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(90),
            behaviors: [new ColorOverLife(S.gradient(quarks, [[1.1, 0.65, 0.3, 0], [0.9, 0.22, 0.05, 1]], [[1, 0], [0, 1]]))],
            material: glows ? S.materials.pen : S.materials.dull.pen,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });
        const gravity = { type: "SigilFall", initialize() {}, update(p, delta) { p.velocity.y -= 22 * U * delta; }, frameUpdate() {}, reset() {}, clone() { return this; } };
        const sparks = this.sparks = new ParticleSystem({
            duration: 1,
            looping: true,
            worldSpace: true,
            shape: { type: "SigilSparks", update() {}, initialize(p) {
                const a = Math.random() * Math.PI * 2, v = (1 + Math.random() * 3) * U;
                p.position.set(0, 0, 0);
                p.velocity.set(Math.cos(a) * v, (1.5 + Math.random() * 3) * U, Math.sin(a) * v);
            }, clone() { return this; } },
            startLife: new IntervalValue(0.25, 0.55),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.05 * U, 0.09 * U),
            emissionOverTime: new ConstantValue(110),
            behaviors: [gravity, new ColorOverLife(S.gradient(quarks, [[1.7, 1.2, 0.6, 0], [1.4, 0.45, 0.08, 0.5], [0.8, 0.1, 0.02, 1]], [[1, 0], [1, 0.6], [0, 1]]))],
            material: glows ? S.materials.spark : S.materials.dull.spark,
            renderMode: RenderMode.StretchedBillBoard,
            rendererEmitterSettings: { speedFactor: 0.12 / U, lengthFactor: 1 },
            renderOrder: 3
        });
        const [x0, z0] = this.strokes[0].points[0];
        for (const system of [pen, sparks]) system.emitter.position.set(this.center.x + x0, 0.08 * U, this.center.z + z0);

        const drawn = this.drawn;
        const fromLines = { type: "SigilLines", update() {}, initialize(p) {
            const q = drawn[Math.floor(Math.random() * drawn.length)];
            if (q) p.position.set(q.x, 0.05 * U, q.z); else p.age = p.life;
            p.velocity.set((Math.random() - 0.5) * 0.6 * U, (0.5 + Math.random()) * U, (Math.random() - 0.5) * 0.6 * U);
        }, clone() { return this; } };
        const embers = this.embers = new ParticleSystem({
            duration: 0.9,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: fromLines,
            startLife: new IntervalValue(0.7, 1.5),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.07 * U, 0.14 * U),
            emissionOverTime: S.curve(quarks, 260, 160, 60, 0),
            emissionBursts: [{ time: 0, count: new ConstantValue(70), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new ApplyForce(new Vector3(0, 1, 0), new ConstantValue(1.5 * U)),
                new Noise(new ConstantValue(2), new ConstantValue(0.6 * U)),
                new SizeOverLife(S.curve(quarks, 1, 0.9, 0.6, 0.2)),
                new ColorOverLife(S.gradient(quarks, [[1.6, 0.9, 0.25, 0], [1.2, 0.25, 0.04, 0.4], [0.6, 0.05, 0.01, 1]], [[1, 0], [0.9, 0.5], [0, 1]]))
            ],
            material: S.materials.spark,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });
        embers.pause();
        const smoke = this.smoke = new ParticleSystem({
            duration: 0.8,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: fromLines,
            startLife: new IntervalValue(1, 1.5),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.5 * U, 0.8 * U),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(50),
            behaviors: [
                new ApplyForce(new Vector3(0, 1, 0), new ConstantValue(0.5 * U)),
                new SizeOverLife(S.curve(quarks, 0.6, 1, 1.3, 1.6)),
                new ColorOverLife(S.gradient(quarks, [[0.08, 0.06, 0.05, 0], [0.12, 0.11, 0.1, 1]], [[0, 0], [0.45, 0.25], [0, 1]]))
            ],
            material: S.materials.smoke,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        smoke.pause();

        const flames = this.flames = new ParticleSystem({
            duration: T.cool,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: fromLines,
            startLife: new IntervalValue(0.2, 0.4),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.14 * U, 0.24 * U),
            emissionOverTime: new ConstantValue(150),
            behaviors: [
                new SizeOverLife(S.curve(quarks, 0.6, 1, 0.7, 0)),
                new ColorOverLife(S.gradient(quarks, [[1.6, 0.6, 0.12, 0], [1, 0.15, 0.02, 1]], [[0, 0], [0.8, 0.2], [0, 1]]))
            ],
            material: S.materials.flame,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.marks = [chars, lines, cores, pen, sparks];
        this.fading = [flames, embers, smoke];
        this.systems = [...this.marks, ...this.fading];
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
    }

    draw(t) {
        const c = this.center, y = 0.012 * this.U;
        let pen = null;
        for (const stroke of this.strokes) {
            if (t < stroke.start || stroke.done >= stroke.length) continue;
            const reach = Math.min(stroke.length, ((t - stroke.start) / stroke.duration) * stroke.length);
            while (stroke.done <= reach) {
                while (stroke.segment < stroke.points.length - 1 && stroke.lengths[stroke.segment] < stroke.done) stroke.segment++;
                const i = stroke.segment;
                const [x0, z0] = stroke.points[i - 1], [x1, z1] = stroke.points[i];
                const f = Math.min(1, (stroke.done - stroke.lengths[i - 1]) / Math.max(1e-9, stroke.lengths[i] - stroke.lengths[i - 1]));
                const point = { x: c.x + x0 + (x1 - x0) * f, y, z: c.z + z0 + (z1 - z0) * f, t, angle: Math.atan2(-(z1 - z0), x1 - x0) };
                this.lineShape.push(point);
                this.coreShape.push({ ...point, y: y * 1.5 });
                this.charShape.push({ ...point, y: y * 0.5 });
                this.drawn.push(point);
                pen = point;
                stroke.done += this.spacing;
            }
            if (reach >= stroke.length) stroke.done = stroke.length + 1;
        }
        return pen;
    }

    render() {
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.clock.time = this.time;
        const T = this.T;
        const pen = this.draw(t);
        if (pen) {
            for (const system of [this.pen, this.sparks]) {
                system.emitter.position.set(pen.x, 0.08 * this.U, pen.z);
                system.emitter.updateMatrixWorld(true);
            }
        }
        if (t > T.drawn && !this.pen.emitEnded) {
            this.pen.endEmit();
            this.sparks.endEmit();
        }
        if (t > T.flare && this.embers.paused) this.embers.play();
        if (t > T.cool && this.smoke.paused) this.smoke.play();
        if (t > T.end + 0.4) {
            for (const system of this.marks) system.dispose();
            this.end();
        }
    }

    end() {
        const burning = PlayAnimationParticleBurningSigil.burning;
        if (burning.includes(this.center)) burning.splice(burning.indexOf(this.center), 1);
        this.destroyed = true;
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        this.end();
    }
}
