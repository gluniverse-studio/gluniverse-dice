import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, NormalBlending, ShaderMaterial, SRGBColorSpace, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationParticleBrambleBloom extends DiceSFX {
    static id = "PlayAnimationParticleBrambleBloom";
    static specialEffectName = "DICESONICE.PlayAnimationParticleBrambleBloom";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleBrambleBloom.webp";
    static moments = ["result"];
    static soundGrow = "modules/dice-so-nice/sfx/sounds/bramblebloom_grow.mp3";
    static soundBloom = [1, 2, 3].map(i => `modules/dice-so-nice/sfx/sounds/bramblebloom_bloom_${i}.mp3`);
    //seconds
    static grow = 0.9;
    static wither = 2.0;
    static bloomTimes = [0, 0.07, 0.17];
    static gone = 3.0;
    static canePoints = 40;
    static materials = null;
    static cane = null;
    static live = new Set();

    static vertexShader = /* glsl */`
    attribute vec3 cane;
    varying vec3 vCane;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vCane = cane;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    //cane.x: how far along the cane (0 at the root, 1 at the tip), cane.y: when it starts to grow, cane.z: across the cane (-1 to 1), or 2 for a thorn
    static fragmentShader = /* glsl */`
    uniform float time;
    uniform float grow;
    uniform float wither;
    uniform float fade;
    uniform float shadow;
    varying vec3 vCane;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main() {
        #include <logdepthbuf_fragment>
        float p = clamp((time - vCane.y) / grow, 0.0, 1.0);
        float reach = 1.0 - (1.0 - p) * (1.0 - p);
        //it dies back from the tip
        float back = 1.0 - wither * 0.3 - (1.0 - fade) * 0.6;
        if (vCane.x > min(reach, back)) discard;
        bool thorn = vCane.z > 1.5;
        float across = thorn ? 0.0 : vCane.z;
        if (shadow > 0.5) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 0.24 * fade * smoothstep(1.0, 0.4, abs(across)));
            return;
        }
        float shade = 0.6 + 0.4 * (1.0 - across * across) + 0.25 * exp(-pow((across + 0.4) / 0.18, 2.0));
        vec3 wood = vec3(0.045, 0.018, 0.016);
        vec3 cane = vec3(0.085, 0.026, 0.032);
        vec3 shoot = vec3(0.05, 0.07, 0.02);
        vec3 color = mix(wood, cane, smoothstep(0.05, 0.4, vCane.x));
        color = mix(color, shoot, smoothstep(0.25, 0.0, reach - vCane.x) * (1.0 - wither));
        color = mix(color, vec3(0.11, 0.09, 0.09), 0.25 * exp(-pow((across + 0.35) / 0.3, 2.0)));
        if (thorn) color = vec3(0.13, 0.04, 0.03);
        vec3 dry = mix(vec3(0.05, 0.032, 0.02), vec3(0.11, 0.075, 0.042), vCane.x);
        color = mix(color, dry, wither) * shade;
        float alpha = fade * (thorn ? 1.0 : smoothstep(1.0, 0.8, abs(across)));
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static async init() {
        game.audio.pending.push(() => {
            foundry.audio.AudioHelper.preloadSound(this.soundGrow);
            this.soundBloom.forEach(src => foundry.audio.AudioHelper.preloadSound(src));
        });
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [leaf, petal, blossom, shade, bloomshade] = await Promise.all(["bramblebloom_leaf.webp", "bramblebloom_petal.webp", "bramblebloom_blossom.webp", "bramblebloom_shade.webp", "bramblebloom_bloomshade.webp"].map(load));
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = { leaf: normal(leaf), petal: normal(petal), blossom: normal(blossom), shade: normal(shade), bloomshade: normal(bloomshade) };
        this.cane = new ShaderMaterial({
            uniforms: { time: { value: 0 }, grow: { value: this.grow }, wither: { value: 0 }, fade: { value: 1 }, shadow: { value: 0 } },
            vertexShader: this.vertexShader,
            fragmentShader: this.fragmentShader,
            transparent: true,
            depthWrite: false,
            side: DoubleSide
        });
    }

    async play() {
        const Fx = PlayAnimationParticleBrambleBloom;
        Fx.live.add(this);
        const crowded = Fx.live.size > 3;
        const { ColorRange, ConstantValue, IntervalValue, ParticleSystem, RenderMode } = await import('dice-so-nice-quarks');
        const u = 100 * this.computeScale();
        this.u = u;
        const at = this.dicemesh.parent.position.clone();
        at.y = 0;
        this.time = 0;
        this.last = performance.now();
        this.events = [];

        const count = crowded ? 4 : 6;
        const turn = Math.random() * 2 * Math.PI;
        const canes = [];
        for (let i = 0; i < count; i++) {
            const angle = turn + (i + 0.4 * (Math.random() - 0.5)) * 2 * Math.PI / count;
            const sign = Math.random() < 0.5 ? -1 : 1;
            const length = u * (0.62 + 0.3 * Math.random());
            const delay = i * 0.05 + Math.random() * 0.1;
            const wobble = Math.random() * 6;
            let x = at.x + Math.cos(angle) * 0.4 * u, z = at.z + Math.sin(angle) * 0.4 * u;
            let heading = angle + (Math.random() - 0.5) * 0.6;
            const points = [];
            const ds = length / (Fx.canePoints - 1);
            for (let k = 0; k < Fx.canePoints; k++) {
                const s = k / (Fx.canePoints - 1);
                points.push({ x, z, heading, s });
                const bend = (0.55 + 2.2 * s ** 3) / u * sign + Math.sin(wobble + s * 9) * 0.9 / u;
                heading += bend * ds;
                x += Math.cos(heading) * ds;
                z += Math.sin(heading) * ds;
            }
            canes.push({ points, delay, sign, length });
        }
        const geometry = this.caneGeometry(canes, u);
        this.mesh = new Mesh(geometry, MaterialSpares.take(Fx.cane));
        this.mesh.position.y = 0.003;
        this.mesh.renderOrder = 2;
        this.mesh.frustumCulled = false;
        this.uniforms = this.mesh.material.uniforms;
        this.shade = new Mesh(geometry, MaterialSpares.take(Fx.cane));
        const shade = this.shade.material.uniforms;
        for (const name in this.uniforms) if (name !== "shadow") shade[name] = this.uniforms[name];
        shade.shadow.value = 1;
        this.shade.position.set(0.035 * u, 0.002, 0.045 * u);
        this.shade.renderOrder = 1;
        this.shade.frustumCulled = false;
        this.box.scene.add(this.shade);
        this.box.scene.add(this.mesh);

        const queued = (settings) => {
            const shape = new ParticleQueue();
            const system = new ParticleSystem({
                duration: 1,
                looping: true,
                autoDestroy: true,
                worldSpace: true,
                shape,
                startSpeed: new ConstantValue(0),
                emissionOverTime: new ConstantValue(0),
                ...settings
            });
            shape.system = system;
            system.queue = shape;
            return system;
        };
        const effect = this;
        const leafLife = {
            type: "BrambleLeaf",
            initialize(p) {
                p.base = p.startSize.x;
                p.born = effect.time;
                p.fall = Fx.wither + 0.15 + Math.random() * 0.5;
                p.spin = (Math.random() - 0.5) * 4;
                const kind = Math.random();
                const b = 0.85 + 0.3 * Math.random();
                p.tint = kind < 0.14 ? [1.75 * b, 0.85 * b, 0.8 * b] : kind < 0.3 ? [0.8 * b, 0.9 * b, 1.1 * b] : [b, b * (0.95 + 0.1 * Math.random()), b];
                p.dry = [2.4 + 1.2 * Math.random(), 0.8 + 0.3 * Math.random(), 1.0 + 0.6 * Math.random()];
            },
            update(p, delta) {
                const t = effect.time;
                const k = Math.min((t - p.born) / 0.35, 1);
                const open = 1 - (1 - k) ** 3;
                let sx = p.base * open;
                let sy = p.base * (1 - (1 - Math.max(k * 1.25 - 0.25, 0)) ** 2);
                const w = effect.uniforms.wither.value;
                sy *= 1 - 0.4 * w;
                let alpha = 1;
                if (t > p.fall) {
                    const f = Math.min((t - p.fall) / 0.8, 1);
                    p.rotation += p.spin * delta;
                    p.position.x += (p.data.ox * 0.6 + 0.45) * u * delta;
                    p.position.z += (p.data.oz * 0.6 - 0.25) * u * delta;
                    sx *= 1 - 0.3 * f;
                    sy *= 1 - 0.3 * f;
                    alpha = 1 - f * f;
                }
                p.size.set(sx, sy, sx);
                const c = p.tint;
                const a = alpha * effect.uniforms.fade.value;
                p.color.set(c[0] + (p.dry[0] - c[0]) * w, c[1] + (p.dry[1] - c[1]) * w, c[2] + (p.dry[2] - c[2]) * w, a);
                p.data.out = { x: p.position.x, z: p.position.z, sx, sy, rotation: p.rotation, alpha: a };
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const blossomLife = {
            type: "BrambleBlossom",
            initialize(p) { p.base = p.startSize.x; p.born = effect.time; p.close = Fx.wither + 0.1 + Math.random() * 0.3; },
            update(p, delta) {
                const t = effect.time;
                const k = Math.min((t - p.born) / 0.45, 1);
                let s = p.base * (1 - (1 - k) ** 3);
                p.rotation += (1 - k) * 0.8 * delta;
                let alpha = 1;
                const w = effect.uniforms.wither.value;
                if (t > p.close) {
                    const f = Math.min((t - p.close) / 0.45, 1);
                    s *= 1 - 0.55 * f;
                    alpha = 1 - f * f;
                }
                p.size.set(s, s, s);
                p.color.set(1 - 0.35 * w, 1 - 0.45 * w, 1 - 0.6 * w, alpha);
                p.data.out = { x: p.position.x, z: p.position.z, sx: s, sy: s, rotation: p.rotation, alpha };
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const shadowOf = (opacity) => ({
            type: "BrambleShadow",
            initialize() {},
            update(p) {
                const o = p.data?.out;
                if (!o) { p.color.set(0, 0, 0, 0); return; }
                if (o.alpha <= 0 && effect.ended) p.age = p.life;
                p.position.set(o.x + 0.05 * u, 0.0035, o.z + 0.06 * u);
                p.size.set(o.sx * 1.06, o.sy * 1.06, o.sx * 1.06);
                p.rotation = o.rotation;
                p.color.set(0, 0, 0, opacity * o.alpha);
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
        this.leafShade = queued({
            startLife: new ConstantValue(Fx.gone + 1),
            startSize: new ConstantValue(0.28 * u),
            behaviors: [shadowOf(0.42)],
            material: Fx.materials.shade,
            renderMode: RenderMode.HorizontalBillBoard,
            renderOrder: 1.5
        });
        this.bloomShade = queued({
            startLife: new ConstantValue(Fx.gone + 1),
            startSize: new ConstantValue(0.3 * u),
            behaviors: [shadowOf(0.35)],
            material: Fx.materials.bloomshade,
            renderMode: RenderMode.HorizontalBillBoard,
            renderOrder: 3.5
        });
        this.leaves = queued({
            startLife: new ConstantValue(Fx.gone + 1),
            startSize: new IntervalValue(0.25 * u, 0.31 * u),
            behaviors: [leafLife],
            material: Fx.materials.leaf,
            renderMode: RenderMode.HorizontalBillBoard,
            renderOrder: 3
        });
        this.blossoms = queued({
            startLife: new ConstantValue(Fx.gone + 1),
            startSize: new IntervalValue(0.27 * u, 0.33 * u),
            behaviors: [blossomLife],
            material: Fx.materials.blossom,
            renderMode: RenderMode.HorizontalBillBoard,
            renderOrder: 4
        });
        this.petals = queued({
            startLife: new IntervalValue(0.8, 1.2),
            startSize: new IntervalValue(0.09 * u, 0.13 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startColor: new ColorRange(new Vector4(0.95, 0.9, 0.9, 1), new Vector4(1, 0.97, 0.95, 1)),
            behaviors: [{
                type: "BramblePetal",
                initialize(p) { p.spin = (Math.random() - 0.5) * 8; },
                update(p, delta) {
                    p.rotation += p.spin * delta;
                    p.velocity.x += 0.9 * u * delta;
                    p.velocity.z -= 0.5 * u * delta;
                    p.velocity.y -= 1.2 * u * delta;
                    p.velocity.multiplyScalar(0.25 ** delta);
                    if (p.position.y < 0.004) { p.position.y = 0.004; p.velocity.y = 0; }
                    p.color.copy(p.startColor);
                    p.color.w = 1 - (p.age / p.life) ** 2;
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.petal,
            renderMode: RenderMode.BillBoard,
            renderOrder: 5
        });
        this.systems = [this.leaves, this.leafShade, this.blossoms, this.bloomShade, this.petals];

        const reachTime = (cane, s) => cane.delay + Fx.grow * (1 - Math.sqrt(1 - s));
        const flowering = crowded ? 1 : 3;
        for (const [i, cane] of canes.entries()) {
            const marks = crowded ? [0.3, 0.62] : [0.22, 0.45, 0.68];
            for (const [j, s] of marks.entries()) {
                const point = cane.points[Math.round(s * (Fx.canePoints - 1))];
                const side = (j % 2 ? 1 : -1) * cane.sign;
                const stalk = point.heading + side * 0.9;
                const size = 1.05 - 0.35 * s;
                const leaflets = crowded ? [[0, 1]] : [[0, 1], [-0.65, 0.72], [0.65, 0.72]];
                for (const [spread, scale] of leaflets) {
                    const heading = stalk + spread;
                    const half = 0.15 * u * size * scale;
                    const ox = Math.cos(heading), oz = Math.sin(heading);
                    const bx = point.x + Math.cos(stalk) * 0.03 * u, bz = point.z + Math.sin(stalk) * 0.03 * u;
                    this.events.push({ t: reachTime(cane, s) + (scale < 1 ? 0.06 : 0), system: this.leaves, shadow: this.leafShade, point: { x: bx + ox * half, y: 0.004 + 0.0005 * j, z: bz + oz * half, rotation: -heading, scale: size * scale, ox, oz } });
                }
            }
            if (i < flowering) {
                const tip = cane.points[Math.round(0.93 * (Fx.canePoints - 1))];
                const t = Fx.grow + 0.1 + Fx.bloomTimes[i] + Math.random() * 0.02;
                this.events.push({ t, system: this.blossoms, shadow: this.bloomShade, point: { x: tip.x, y: 0.006, z: tip.z, rotation: Math.random() * 6 } });
                if (!crowded) for (let k = 0; k < 6; k++) {
                    const a = Math.random() * 2 * Math.PI;
                    this.events.push({ t: Fx.wither + 0.2 + Math.random() * 0.35, system: this.petals, point: { x: tip.x, y: 0.05 * u, z: tip.z, vx: Math.cos(a) * 1.1 * u, vy: 1.1 * u, vz: Math.sin(a) * 1.1 * u } });
                }
            }
        }
        this.events.sort((a, b) => a.t - b.t);

        const renderer = await this.particleRenderer();
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.playSound(Fx.soundGrow);
    }

    caneGeometry(canes, u) {
        const positions = [], data = [];
        const width = s => u * (0.07 * (1 - 0.8 * s) + 0.012);
        for (const cane of canes) {
            const pts = cane.points;
            for (let k = 0; k < pts.length - 1; k++) {
                const a = pts[k], b = pts[k + 1];
                const wa = width(a.s), wb = width(b.s);
                const na = [-Math.sin(a.heading), Math.cos(a.heading)], nb = [-Math.sin(b.heading), Math.cos(b.heading)];
                const quad = [[a, na, wa, 1], [a, na, wa, -1], [b, nb, wb, 1], [b, nb, wb, 1], [a, na, wa, -1], [b, nb, wb, -1]];
                for (const [p, n, w, side] of quad) {
                    positions.push(p.x + n[0] * w * side / 2, 0, p.z + n[1] * w * side / 2);
                    data.push(p.s, cane.delay, side);
                }
            }
            let side = 1;
            for (let s = 0.08; s < 0.85; s += 0.075 + 0.03 * Math.random()) {
                const p = pts[Math.round(s * (pts.length - 1))];
                const w = width(s) / 2;
                const n = [-Math.sin(p.heading) * side, Math.cos(p.heading) * side];
                const d = [Math.cos(p.heading), Math.sin(p.heading)];
                const len = u * (0.045 - 0.025 * s), foot = u * (0.022 - 0.01 * s);
                const b0 = [p.x + n[0] * w * 0.8 - d[0] * foot, p.z + n[1] * w * 0.8 - d[1] * foot];
                const b1 = [p.x + n[0] * w * 0.8 + d[0] * foot, p.z + n[1] * w * 0.8 + d[1] * foot];
                const tip = [p.x + n[0] * (w + len) - d[0] * len * 0.6, p.z + n[1] * (w + len) - d[1] * len * 0.6];
                for (const q of [b0, b1, tip]) {
                    positions.push(q[0], 0, q[1]);
                    data.push(s, cane.delay, 2);
                }
                side = -side;
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
        geometry.setAttribute("cane", new BufferAttribute(new Float32Array(data), 3));
        return geometry;
    }

    render() {
        const Fx = PlayAnimationParticleBrambleBloom;
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const t = this.time;
        while (this.events.length && this.events[0].t <= t) {
            const event = this.events.shift();
            event.system.queue.push(event.point);
            if (event.system === this.blossoms) this.playSound(Fx.soundBloom);
            event.shadow?.queue.push(event.point);
        }
        this.uniforms.time.value = t;
        this.uniforms.wither.value = Math.min(Math.max((t - Fx.wither) / 0.6, 0), 1);
        this.uniforms.fade.value = 1 - Math.min(Math.max((t - (Fx.gone - 0.5)) / 0.5, 0), 1);
        if (t > Fx.gone && !this.ended) {
            this.ended = true;
            this.mesh.visible = this.shade.visible = false;
            for (const system of this.systems) {
                if (system !== this.petals) for (let i = 0; i < system.particleNum; i++) system.particles[i].life = Math.min(system.particles[i].life, system.particles[i].age);
                system.endEmit();
            }
        }
        //the board stops updating ended systems once no particle is left, so they would never dispose themselves
        if (this.ended && this.systems.every(system => !system.emitter.parent || system.particleNum === 0)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationParticleBrambleBloom.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        if (this.mesh) {
            this.box.scene.remove(this.mesh);
            this.box.scene.remove(this.shade);
            this.mesh.geometry.dispose();
            MaterialSpares.giveBack(PlayAnimationParticleBrambleBloom.cane, this.mesh.material);
            MaterialSpares.giveBack(PlayAnimationParticleBrambleBloom.cane, this.shade.material);
        }
        this.destroyed = true;
    }
}
