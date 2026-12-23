import { Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector2, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationVenomPool extends DiceSFX {
    static id = "PlayAnimationVenomPool";
    static specialEffectName = "DICESONICE.PlayAnimationVenomPool";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationVenomPool.webp";
    static moments = ["result"];
    static sound = "modules/dice-so-nice/sfx/sounds/venompool.mp3";

    static materials = null;
    static live = new Set();
    //how far each die covers the table, in die sizes
    static foot = { d2: 0.55, d4: 0.55, d6: 0.6, d8: 0.62, d10: 0.62, d12: 0.68, d20: 0.72 };
    //seconds
    static DRY = 2.2;
    static STAIN = 2.9;
    static GONE = 3.4;
    //half the size of the square the pool is drawn on, in die sizes
    static EXTENT = 1.6;
    static FINGERS = 4;

    static vertexShader = /* glsl */`
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    //vP is in die sizes, from the die's center. fingers: direction, length and width of the runs of liquid that leave the die
    static fragmentShader = /* glsl */`
    uniform sampler2D noiseMap;
    uniform float time;
    uniform float base;
    uniform float foot;
    uniform float dry;
    uniform float fade;
    uniform vec2 seed;
    uniform vec4 fingers[FINGERS];
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    float smin(float a, float b, float k) {
        float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
        return mix(b, a, h) - k * h * (1.0 - h);
    }

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP);
        //a blurred read of the noise (mip bias): a liquid has smooth edges
        vec3 n = texture2D(noiseMap, vP * 0.2 + seed, 4.0).rgb;
        vec3 m = texture2D(noiseMap, vP * 0.8 + seed.yx * 1.7, 1.5).rgb;
        float d = r - base * (1.0 + (n.r - 0.5) * 0.4);
        //the runs: a tube from under the die to where the liquid has reached, thinner at its tip
        for (int i = 0; i < FINGERS; i++) {
            vec4 f = fingers[i];
            if (f.z <= 0.0) continue;
            vec2 a = f.xy * 0.3;
            vec2 b = f.xy * (0.3 + f.z);
            vec2 ab = b - a;
            float t = clamp(dot(vP - a, ab) / dot(ab, ab), 0.0, 1.0);
            float width = f.w * mix(1.0, 0.6, t) * (1.0 + (n.g - 0.5) * 0.6);
            d = smin(d, length(vP - a - ab * t) - width, 0.16);
        }
        d += (m.r - 0.5) * 0.025;

        //thin parts dry first, holes open where the noise is low, the liquid near the die goes last
        float depth = -d;
        float hold = depth * 1.4 + n.b * 0.3;
        float keep = smoothstep(dry * 1.2 - 0.05, dry * 1.2, hold);
        float aa = fwidth(d) * 1.2;
        float inside = smoothstep(aa, -aa, d);
        float liquid = inside * keep;
        float stained = inside * (1.0 - keep);
        float soak = exp(-pow((d - 0.025) / 0.03, 2.0)) * (1.0 - inside) * (1.0 - dry);
        if (liquid + stained + soak < 0.003) discard;

        //the screen direction the edge faces: lit on the side of the light, darker on the other, like a bead of liquid
        vec2 g = vec2(dFdx(d), dFdy(d));
        vec2 facing = g / max(length(g), 1e-6);
        float lit = dot(facing, normalize(vec2(-0.6, 0.8)));
        float thick = clamp(depth / 0.12, 0.0, 1.0);
        vec3 body = mix(vec3(0.3, 0.55, 0.03), vec3(0.06, 0.24, 0.015), smoothstep(0.0, 1.0, thick));
        vec2 out_ = vP / max(r, 0.001);
        float flow = texture2D(noiseMap, vP * 0.9 - out_ * time * 0.2 + seed, 1.0).g;
        body *= 0.94 + 0.12 * flow;
        float ring = fract((r - foot) * 2.6 - time * 0.9);
        body += vec3(0.12, 0.22, 0.02) * exp(-pow((ring - 0.5) / 0.1, 2.0)) * smoothstep(foot - 0.05, foot + 0.15, r) * thick;
        float bevel = exp(-pow((d + 0.04) / 0.03, 2.0));
        body += vec3(0.55, 0.75, 0.25) * bevel * max(lit, 0.0) * 0.9;
        body *= 1.0 - 0.45 * bevel * max(-lit, 0.0);
        float sheen = smoothstep(0.55, 0.85, texture2D(noiseMap, vP * 0.35 + vec2(-time * 0.04, time * 0.03) + seed.yx, 3.0).b) * thick;
        body += vec3(0.2, 0.28, 0.12) * sheen;
        float eating = exp(-pow((hold - dry * 1.2) / 0.05, 2.0)) * step(0.01, dry) * inside;
        body += vec3(0.6, 0.85, 0.2) * eating * 0.7;

        vec3 stain = mix(vec3(0.025, 0.03, 0.015), vec3(0.06, 0.065, 0.03), m.g);
        float la = liquid * mix(0.62, 0.95, thick);
        float sa = stained * (0.45 + 0.15 * m.b);
        float oa = soak * 0.3;
        float alpha = la + sa * (1.0 - la) + oa * (1.0 - la) * (1.0 - sa);
        vec3 color = (body * la + stain * sa * (1.0 - la) + vec3(0.02, 0.03, 0.0) * oa * (1.0 - la) * (1.0 - sa)) / max(alpha, 0.001);
        gl_FragColor = vec4(color, alpha * fade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [noise, bubble, pop, fume, drop] = await Promise.all([this.loadAsset(DiceSFXManager.TextureLoader, "modules/dice-so-nice/sfx/textures/blaze_noise.webp"), load("venompool_bubble.webp"), load("venompool_pop.webp"), load("venompool_fume.webp"), load("venompool_drop.webp")]);
        noise.wrapS = noise.wrapT = RepeatWrapping;
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = { bubble: normal(bubble), pop: normal(pop), fume: normal(fume), drop: normal(drop) };
        this.geometry = new PlaneGeometry(2 * this.EXTENT, 2 * this.EXTENT).rotateX(-Math.PI / 2);
        this.pool = new ShaderMaterial({
            uniforms: {
                noiseMap: { value: noise }, time: { value: 0 }, base: { value: 0 }, foot: { value: 0.6 }, dry: { value: 0 }, fade: { value: 1 }, seed: { value: new Vector2() },
                fingers: { value: Array.from({ length: this.FINGERS }, () => new Vector4()) }
            },
            defines: { FINGERS: this.FINGERS },
            vertexShader: this.vertexShader,
            fragmentShader: this.fragmentShader,
            transparent: true,
            depthWrite: false
        });
    }

    async play() {
        const { ColorRange, ConstantValue, IntervalValue, ParticleSystem, RenderMode } = await import('dice-so-nice-quarks');
        const Fx = PlayAnimationVenomPool;
        Fx.live.add(this);
        const crowded = Fx.live.size > 3;
        this.crowded = crowded;
        const u = 100 * this.computeScale();
        this.u = u;
        const at = this.dicemesh.parent.position;
        this.center = at.clone();
        this.time = 0;
        this.last = performance.now();
        this.mesh = new Mesh(Fx.geometry, MaterialSpares.take(Fx.pool));
        this.mesh.position.set(at.x, 0.002, at.z);
        this.mesh.scale.setScalar(u);
        this.mesh.renderOrder = 1;
        this.uniforms = this.mesh.material.uniforms;
        this.uniforms.seed.value.set(Math.random(), Math.random());
        this.foot = Fx.foot[this.dicemesh.shape] ?? 0.62;
        this.uniforms.foot.value = this.foot;
        this.box.scene.add(this.mesh);

        const turn = Math.random() * 2 * Math.PI;
        const count = crowded ? 3 : Fx.FINGERS;
        this.runs = [];
        for (let i = 0; i < count; i++) {
            const a = turn + (i + 0.35 * (Math.random() - 0.5)) * 2 * Math.PI / count;
            const main = i === 0;
            this.runs.push({
                x: Math.cos(a), z: Math.sin(a),
                start: main ? 0 : 0.08 + 0.3 * Math.random(),
                reach: this.foot - 0.3 + (main ? 0.45 + 0.1 * Math.random() : 0.22 + 0.15 * Math.random()),
                pace: main ? 0.9 : 0.6 + 0.4 * Math.random(),
                width: main ? 0.2 : 0.13 + 0.06 * Math.random()
            });
        }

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
        this.bubbles = queued({
            startLife: new IntervalValue(0.3, 0.7),
            startSize: new IntervalValue(0.08 * u, 0.18 * u),
            behaviors: [{
                type: "VenomBubble",
                initialize(p) { p.base = p.startSize.x; p.popped = false; },
                update(p, delta) {
                    const k = p.age / p.life;
                    const s = p.base * (0.2 + 0.8 * k ** 0.6) * (1 + 0.05 * Math.sin(p.age * 40));
                    p.size.set(s, s, s);
                    p.color.set(1, 1, 1, Math.min(k * 6, 1) * 0.95);
                    if (p.age + delta >= p.life && !p.popped) {
                        p.popped = true;
                        p.age = p.life;
                        effect.pops.queue.push({ x: p.position.x, y: p.position.y, z: p.position.z, scale: p.base / (0.13 * u) });
                        if (!crowded && Math.random() < 0.4) for (let i = 0; i < 2; i++) {
                            const a = Math.random() * 2 * Math.PI;
                            effect.drops.queue.push({ x: p.position.x, y: p.position.y, z: p.position.z, vx: Math.cos(a) * 0.6 * u, vy: (1.2 + Math.random()) * u, vz: Math.sin(a) * 0.6 * u });
                        }
                    }
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.bubble,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });
        this.pops = queued({
            startLife: new ConstantValue(0.18),
            startSize: new ConstantValue(0.16 * u),
            behaviors: [{
                type: "VenomPop",
                initialize(p) { p.base = p.startSize.x; },
                update(p) {
                    const k = p.age / p.life;
                    const s = p.base * (1 + 1.1 * k);
                    p.size.set(s, s, s);
                    p.color.set(0.75, 0.95, 0.35, 0.9 * (1 - k));
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.pop,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });
        this.drops = queued({
            startLife: new IntervalValue(0.3, 0.45),
            startSize: new IntervalValue(0.04 * u, 0.06 * u),
            behaviors: [{
                type: "VenomDrop",
                initialize() {},
                update(p, delta) {
                    p.velocity.y -= 12 * u * delta;
                    if (p.position.y < 0.004) p.age = p.life;
                    p.color.set(1, 1, 1, 1);
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.drop,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });
        this.fumes = queued({
            startLife: new IntervalValue(1.0, 1.5),
            startSize: new IntervalValue(0.4 * u, 0.65 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startColor: new ColorRange(new Vector4(0.3, 0.36, 0.16, 0.42), new Vector4(0.4, 0.46, 0.22, 0.5)),
            behaviors: [{
                type: "VenomFume",
                initialize(p) { p.base = p.startSize.x; p.spin = (Math.random() - 0.5) * 1.5; },
                update(p, delta) {
                    const k = p.age / p.life;
                    const s = p.base * (0.6 + 1.1 * k);
                    p.size.set(s, s, s);
                    p.rotation += p.spin * delta;
                    p.velocity.multiplyScalar(0.5 ** delta);
                    p.color.copy(p.startColor);
                    p.color.w *= Math.min(k * 4, 1) * (1 - k);
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.fume,
            renderMode: RenderMode.BillBoard,
            renderOrder: 4
        });
        this.systems = [this.bubbles, this.pops, this.drops, this.fumes];
        this.bubbled = 0;
        this.fumed = 0;
        const renderer = await this.particleRenderer();
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.playSound(Fx.sound);
    }

    spread(t) {
        const base = this.foot - 0.12 + 0.32 * (1 - Math.exp(-t / 0.5));
        const runs = this.runs.map(run => t > run.start ? run.reach * (1 - Math.exp(-(t - run.start) * run.pace / 0.45)) : 0);
        return { base, runs };
    }

    spot() {
        const u = this.u;
        const { base, runs } = this.spread(this.time);
        if (Math.random() < 0.65) {
            const a = Math.random() * 2 * Math.PI;
            const r = (this.foot + 0.05 + Math.random() * Math.max(base - this.foot, 0.05)) * u;
            return { x: this.center.x + Math.cos(a) * r, z: this.center.z + Math.sin(a) * r };
        }
        const i = Math.floor(Math.random() * this.runs.length);
        const run = this.runs[i];
        const r = (0.3 + Math.max(runs[i], 0.35) * (0.5 + 0.45 * Math.random())) * u;
        return { x: this.center.x + run.x * r, z: this.center.z + run.z * r };
    }

    render() {
        const Fx = PlayAnimationVenomPool;
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const t = this.time;
        const u = this.u;
        const { base, runs } = this.spread(t);
        this.uniforms.base.value = base;
        for (let i = 0; i < Fx.FINGERS; i++) {
            const run = this.runs[i];
            this.uniforms.fingers.value[i].set(run?.x ?? 0, run?.z ?? 0, run ? runs[i] : 0, run?.width ?? 0);
        }
        this.uniforms.dry.value = Math.min(Math.max((t - Fx.DRY) / 0.7, 0), 1);
        this.uniforms.fade.value = 1 - Math.min(Math.max((t - Fx.STAIN) / (Fx.GONE - Fx.STAIN), 0), 1);
        this.uniforms.time.value = t;
        this.mesh.visible = t < Fx.GONE;
        if (t > 0.15 && t < Fx.DRY + 0.3) {
            this.bubbled += delta * (this.crowded ? 8 : 20);
            while (this.bubbled >= 1) {
                this.bubbled -= 1;
                const p = this.spot();
                this.bubbles.queue.push({ x: p.x, y: 0.03 * u, z: p.z });
            }
            this.fumed += delta * (this.crowded ? 2 : 5);
            while (this.fumed >= 1) {
                this.fumed -= 1;
                const p = this.spot();
                this.fumes.queue.push({ x: p.x, y: 0.15 * u, z: p.z, vx: 0.1 * u, vy: 0.5 * u, vz: -0.08 * u });
            }
        }
        if (t > Fx.GONE && !this.ended) {
            this.ended = true;
            for (const system of this.systems) system.endEmit();
        }
        //the board stops updating ended systems once no particle is left, so they would never dispose themselves
        if (this.ended && this.systems.every(system => !system.emitter.parent || system.particleNum === 0)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationVenomPool.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        if (this.mesh) {
            this.box.scene.remove(this.mesh);
            MaterialSpares.giveBack(PlayAnimationVenomPool.pool, this.mesh.material);
        }
        this.destroyed = true;
    }
}
