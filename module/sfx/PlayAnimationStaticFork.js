import { AdditiveBlending, BufferAttribute, DoubleSide, BufferGeometry, Mesh, MeshBasicMaterial, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationStaticFork extends DiceSFX {
    static id = "PlayAnimationStaticFork";
    static specialEffectName = "DICESONICE.PlayAnimationStaticFork";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationStaticFork.webp";
    static moments = ["collide"];
    static materials = null;
    static lastHit = new WeakMap();
    static live = new Set();
    static flashes = [[0, 1], [0.07, 0.8], [0.15, 0.62], [0.25, 0.38]];
    static life = 0.45;
    static maxSegments = 400;
    static sounds = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `modules/dice-so-nice/sfx/sounds/staticfork_zap_${i}.mp3`);

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => {
            for (const src of PlayAnimationStaticFork.sounds) foundry.audio.AudioHelper.preloadSound(src);
        });
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [core, halo, flash, spark] = await Promise.all(["staticfork_core.webp", "staticfork_halo.webp", "staticfork_flash.webp", "staticfork_spark.webp"].map(load));
        const additive = (map, glow, color = 0xffffff) => {
            const material = new MeshBasicMaterial({ map, color, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
            material.forceSinglePass = true;
            material.userData.glow = glow;
            return material;
        };
        this.materials = { core: additive(core, true, 0xf4eeff), halo: additive(halo, false, 0x7a45ff), flash: additive(flash, true), spark: additive(spark, true) };
    }

    async play() {
        const Fx = PlayAnimationStaticFork;
        const hit = this.hit;
        const holder = this.dicemesh.parent;
        if (!hit || !holder) return false;
        const strength = hit.strength ?? 0.5;
        if (strength < 0.25) return false;
        const now = performance.now();
        const since = now - (Fx.lastHit.get(this.dicemesh) ?? -1e9);
        if (since < 140 || (since < 320 && strength < 0.8)) return false;
        Fx.lastHit.set(this.dicemesh, now);
        Fx.live.add(this);
        const crowded = Fx.live.size > 5;
        this.playSound(Fx.sounds, 0.4 + 0.6 * strength);

        const u = 100 * this.computeScale();
        this.u = u;
        this.strength = strength;
        const center = holder.position;
        const contact = hit.position ? hit.position.clone() : center.clone();
        this.paths = [];
        const lift = 0.004;
        const other = hit.kind === "dice" ? hit.other?.parent : null;
        if (other) {
            const a = center.clone(), b = other.position.clone();
            const top = Math.max(a.y, b.y) + 0.45 * u;
            a.y = b.y = top - 0.25 * u;
            const side = new Vector3(b.z - a.z, 0, a.x - b.x).normalize().multiplyScalar((Math.random() < 0.5 ? -1 : 1) * 0.35 * u);
            const mid = a.clone().add(b).multiplyScalar(0.5).add(side);
            mid.y = top;
            this.paths.push({ from: a, through: mid, to: b, width: 1, rough: 0.14, depth: 5, branches: crowded ? 0 : 2 });
        }
        let base = Math.random() * 2 * Math.PI, spread = Math.PI;
        if (hit.kind === "wall") {
            base = Math.atan2(center.z - contact.z, center.x - contact.x);
            spread = 0.7 * Math.PI;
        }
        const forks = other ? (crowded ? 0 : 2) : (crowded ? 2 : 3 + (strength > 0.6) + (strength > 0.85));
        const start = new Vector3(contact.x, lift, contact.z);
        for (let i = 0; i < forks; i++) {
            const angle = base + (forks > 1 ? (i / (forks - 1) - 0.5) * 2 * spread * (forks > 2 ? 0.85 : 0.5) : 0) + (Math.random() - 0.5) * 0.5;
            const length = u * (0.55 + 0.45 * Math.random()) * (0.7 + 0.4 * strength) * (other ? 0.6 : 1);
            const to = new Vector3(start.x + Math.cos(angle) * length, lift, start.z + Math.sin(angle) * length);
            this.paths.push({ from: start, to, width: other ? 0.6 : 0.85, rough: 0.2, depth: 5, branches: crowded ? 0 : 1 + (Math.random() < 0.5) });
        }

        const geometry = () => {
            const g = new BufferGeometry();
            g.setAttribute("position", new BufferAttribute(new Float32Array(Fx.maxSegments * 6 * 3), 3));
            g.setAttribute("uv", new BufferAttribute(new Float32Array(Fx.maxSegments * 6 * 2), 2));
            g.setDrawRange(0, 0);
            return g;
        };
        this.coreMaterial = MaterialSpares.take(Fx.materials.core);
        this.haloMaterial = MaterialSpares.take(Fx.materials.halo);
        this.core = new Mesh(geometry(), this.coreMaterial);
        this.halo = new Mesh(geometry(), this.haloMaterial);
        this.core.frustumCulled = this.halo.frustumCulled = false;
        this.halo.renderOrder = 1;
        this.core.renderOrder = 2;
        this.box.scene.add(this.halo, this.core);
        this.flash = 0;
        this.redraw();

        const renderer = await this.particleRenderer();
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;
        const spray = {
            type: "ForkSpray",
            initialize(p) {
                const a = Math.random() * 2 * Math.PI, up = 0.2 + 0.8 * Math.random();
                p.velocity.set(Math.cos(a) * (1 - up * 0.5), up, Math.sin(a) * (1 - up * 0.5)).normalize().multiplyScalar(p.startSpeed);
            },
            update(p, delta) { p.velocity.y -= 18 * u * delta; },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const burst = (count, settings) => new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }],
            renderOrder: 3,
            ...settings
        });
        this.systems = [burst(1, {
            startLife: new ConstantValue(0.16),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue((0.4 + 0.35 * strength) * u),
            startRotation: new IntervalValue(0, Math.PI),
            behaviors: [
                new SizeOverLife(Fx.curve(quarks, 0.7, 1, 0.9, 0.5)),
                new ColorOverLife(Fx.gradient(quarks, [[1.5, 1.3, 2, 0], [0.5, 0.25, 1.4, 1]], [[1, 0], [0, 1]]))
            ],
            material: Fx.materials.flash,
            renderMode: RenderMode.BillBoard
        })];
        if (!crowded) this.systems.push(burst(Math.round(5 + 9 * strength), {
            startLife: new IntervalValue(0.18, 0.38),
            startSpeed: new IntervalValue(2 * u, 4.5 * u),
            startSize: new IntervalValue(0.08 * u, 0.13 * u),
            behaviors: [
                spray,
                new ColorOverLife(Fx.gradient(quarks, [[1.6, 1.5, 2, 0], [0.7, 0.4, 1.6, 0.5], [0.4, 0.15, 1.2, 1]], [[1, 0], [1, 0.6], [0, 1]]))
            ],
            material: Fx.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 1.3 / u
        }));
        for (const system of this.systems) {
            system.emitter.position.copy(other ? contact : start);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.time = 0;
        this.last = performance.now();
    }

    static jag(from, to, through, rough, depth) {
        let points = through ? [from, through, to] : [from, to];
        if (through) {
            const arc = [];
            for (let i = 0; i <= 8; i++) {
                const t = i / 8, s = 1 - t;
                arc.push(new Vector3().addScaledVector(from, s * s).addScaledVector(through, 2 * s * t).addScaledVector(to, t * t));
            }
            points = arc;
        }
        let amount = rough * from.distanceTo(to);
        for (let level = 0; level < depth; level++) {
            const next = [points[0]];
            for (let i = 1; i < points.length; i++) {
                const a = points[i - 1], b = points[i];
                const dx = b.x - a.x, dz = b.z - a.z;
                const length = Math.hypot(dx, dz) || 1;
                const push = (Math.random() - 0.5) * 2 * amount;
                next.push(new Vector3((a.x + b.x) / 2 - dz / length * push, (a.y + b.y) / 2 + (through ? (Math.random() - 0.5) * amount * 0.5 : 0), (a.z + b.z) / 2 + dx / length * push), b);
            }
            points = next;
            amount *= 0.55;
        }
        return points;
    }

    redraw() {
        const Fx = PlayAnimationStaticFork;
        const u = this.u;
        const strokes = [];
        for (const path of this.paths) {
            const main = Fx.jag(path.from, path.to, path.through, path.rough, path.depth);
            strokes.push({ points: main, width: path.width, taper: path.through ? 0.7 : 0.3 });
            for (let b = 0; b < path.branches; b++) {
                const i = Math.floor(main.length * (0.2 + 0.5 * Math.random()));
                const a = main[i], next = main[Math.min(i + 3, main.length - 1)];
                const heading = Math.atan2(next.z - a.z, next.x - a.x) + (Math.random() < 0.5 ? -1 : 1) * (0.4 + 0.5 * Math.random());
                const length = a.distanceTo(path.to) * (0.35 + 0.3 * Math.random());
                const to = new Vector3(a.x + Math.cos(heading) * length, a.y, a.z + Math.sin(heading) * length);
                strokes.push({ points: Fx.jag(a, to, null, 0.25, 4), width: path.width * 0.55, taper: 0.1 });
            }
        }
        this.fill(this.core, strokes, 0.085 * u);
        this.fill(this.halo, strokes, 0.26 * u);
    }

    fill(mesh, strokes, width) {
        const max = PlayAnimationStaticFork.maxSegments;
        const position = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
        let n = 0;
        const corner = (p, side, w, v) => {
            position.setXYZ(n, p.x + side.x * w, p.y, p.z + side.z * w);
            uv.setXY(n, 0.5, v);
            n++;
        };
        for (const stroke of strokes) {
            const points = stroke.points;
            const sides = points.map((p, i) => {
                const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
                const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1;
                return { x: -dz / length, z: dx / length };
            });
            for (let i = 1; i < points.length && n + 6 <= max * 6; i++) {
                const w0 = width * stroke.width * (1 - (1 - stroke.taper) * (i - 1) / (points.length - 1)) / 2;
                const w1 = width * stroke.width * (1 - (1 - stroke.taper) * i / (points.length - 1)) / 2;
                const a = points[i - 1], b = points[i];
                corner(a, sides[i - 1], w0, 0); corner(a, sides[i - 1], -w0, 1); corner(b, sides[i], w1, 0);
                corner(b, sides[i], w1, 0); corner(a, sides[i - 1], -w0, 1); corner(b, sides[i], -w1, 1);
            }
        }
        position.needsUpdate = uv.needsUpdate = true;
        mesh.geometry.setDrawRange(0, n);
    }

    render() {
        const { flashes, life } = PlayAnimationStaticFork;
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const t = this.time;
        let level = 0;
        while (this.flash < flashes.length && t >= flashes[this.flash][0]) {
            if (this.flash > 0) this.redraw();
            this.flash++;
        }
        const [at, peak] = flashes[this.flash - 1];
        level = peak * Math.exp(-(t - at) * 11) * (0.65 + 0.35 * this.strength);
        if (t > life) level = 0;
        this.coreMaterial.opacity = Math.min(level * 1.4, 1);
        this.haloMaterial.opacity = level;
        this.core.visible = this.halo.visible = level > 0.01;
        //the board stops updating ended systems once no particle is left, so they would never dispose themselves
        if (t > life && this.systems.every(system => !system.emitter.parent || system.particleNum === 0)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationStaticFork.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        for (const mesh of [this.core, this.halo]) {
            if (!mesh) continue;
            this.box.scene.remove(mesh);
            mesh.geometry.dispose();
        }
        MaterialSpares.giveBack(PlayAnimationStaticFork.materials.core, this.coreMaterial);
        MaterialSpares.giveBack(PlayAnimationStaticFork.materials.halo, this.haloMaterial);
        this.destroyed = true;
    }
}
