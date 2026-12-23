import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, NormalBlending, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationRimeTrail extends DiceSFX {
    static id = "PlayAnimationRimeTrail";
    static specialEffectName = "DICESONICE.PlayAnimationRimeTrail";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationRimeTrail.webp";
    static moments = ["throw", "collide"];
    static sounds = [1, 2, 3, 4].map(i => `modules/dice-so-nice/sfx/sounds/rimetrail_freeze_${i}.mp3`);
    static soundStop = "modules/dice-so-nice/sfx/sounds/rimetrail_stop.mp3";
    static lastHit = new WeakMap();
    static materials = null;
    static live = new Set();
    static MAX_POINTS = 220;
    static DISC_POINTS = 40;

    static vertexShader = /* glsl */`
    attribute vec3 ice;
    varying vec3 vIce;
    varying vec2 vW;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vIce = ice;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vW = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world;
        #include <logdepthbuf_vertex>
    }
`;

    //ice.x: when this part froze, ice.y: across the path (-1 to 1, or 0 to 1 from the middle of the disc), ice.z: how long it stays before it melts
    static fragmentShader = /* glsl */`
    uniform sampler2D frostMap;
    uniform sampler2D noiseMap;
    uniform float time;
    uniform float unit;
    uniform vec2 seed;
    varying vec3 vIce;
    varying vec2 vW;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main() {
        #include <logdepthbuf_fragment>
        float age = time - vIce.x;
        if (age < 0.0) discard;
        vec2 p = vW / unit;
        float across = abs(vIce.y);
        vec3 n = texture2D(noiseMap, p * 0.23 + seed).rgb;
        vec3 m = texture2D(noiseMap, p * 0.71 + seed.yx).rgb;

        float spread = 1.0 - pow(1.0 - clamp(age / 0.3, 0.0, 1.0), 2.0);
        float front = spread * (0.45 + 0.38 * n.r + 0.12 * m.g);
        float inside = smoothstep(front, front - 0.06, across);

        //it melts from its thin edges first, and holes open where the noise is low
        float melt = clamp((age - vIce.z) / 0.7, 0.0, 1.0) * 1.25;
        float hold = (1.0 - across) * 0.55 + n.g * 0.45 + m.b * 0.15;
        float keep = smoothstep(melt - 0.12, melt, hold);
        float wet = smoothstep(melt - 0.45, melt - 0.1, hold) * (1.0 - keep) * smoothstep(front + 0.1, front - 0.1, across) * (1.0 - smoothstep(0.95, 1.25, melt));

        float rim = smoothstep(front - 0.4, front - 0.04, across);
        float f1 = texture2D(frostMap, p * 0.55 + seed).r;
        float f2 = texture2D(frostMap, p * 0.72 + seed.yx + 0.37).g;
        float frost = smoothstep(0.3, 0.8, mix(f1, f2, smoothstep(0.35, 0.65, m.r)));
        float needles = frost * (0.08 + 0.85 * pow(rim, 0.7));
        float crack = smoothstep(0.15, 0.6, texture2D(frostMap, p * 0.42 + seed * 1.7).b) * (1.0 - rim);
        float sheen = pow(max(0.0, sin(dot(p, vec2(0.8, 0.6)) * 2.0 - time * 1.6 + n.b * 3.0)), 10.0) * (1.0 - rim);

        //see-through blue ice, deeper in places so it still reads on a bright map
        vec3 color = mix(vec3(0.1, 0.25, 0.48), vec3(0.32, 0.55, 0.8), smoothstep(0.25, 0.75, m.r * 0.6 + n.b * 0.4));
        float a = 0.2 + 0.14 * (1.0 - m.r);
        color = mix(color, vec3(0.88, 0.95, 1.0), needles);
        a += needles * 0.7 * (1.0 - a);
        color = mix(color, vec3(0.85, 0.94, 1.0), crack * 0.9);
        a += crack * 0.4 * (1.0 - a);
        color += vec3(0.5, 0.6, 0.7) * sheen;
        a += sheen * 0.35 * (1.0 - a);
        float edge = exp(-pow((across - front + 0.03) / 0.025, 2.0)) * (0.5 + 0.5 * frost) * inside;
        color = mix(color, vec3(0.95, 0.98, 1.0), edge * 0.8);
        a += edge * 0.55 * (1.0 - a);

        float cover = inside * keep;
        float wetA = wet * 0.2;
        float alpha = cover * a + wetA * (1.0 - cover);
        if (alpha < 0.004) discard;
        vec3 outColor = (color * cover * a + vec3(0.12, 0.17, 0.24) * wetA * (1.0 - cover)) / alpha;
        gl_FragColor = vec4(outColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static async init() {
        game.audio.pending.push(() => [...this.sounds, this.soundStop].forEach(src => foundry.audio.AudioHelper.preloadSound(src)));
        const load = async (url, color = true) => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, url);
            if (color) texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [flakes, glint, mist, frost, noise] = await Promise.all([
            load("modules/dice-so-nice/sfx/textures/rimetrail_flakes.webp"), load("modules/dice-so-nice/sfx/textures/rimetrail_glint.webp"), load("modules/dice-so-nice/sfx/textures/rimetrail_mist.webp"),
            load("modules/dice-so-nice/sfx/textures/rimetrail_frost.webp", false), load("modules/dice-so-nice/sfx/textures/blaze_noise.webp", false)
        ]);
        frost.wrapS = frost.wrapT = noise.wrapS = noise.wrapT = RepeatWrapping;
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        const glints = new MeshBasicMaterial({ map: glint, transparent: true, blending: AdditiveBlending, depthWrite: false });
        glints.userData.glow = true;
        this.materials = { flakes: normal(flakes), mist: normal(mist), glints };
        this.ice = new ShaderMaterial({
            uniforms: { frostMap: { value: frost }, noiseMap: { value: noise }, time: { value: 0 }, unit: { value: 1 }, seed: { value: new Vector2() } },
            vertexShader: this.vertexShader,
            fragmentShader: this.fragmentShader,
            transparent: true,
            depthWrite: false,
            side: DoubleSide
        });
    }

    playHit() {
        const Fx = PlayAnimationRimeTrail;
        const strength = this.hit?.strength ?? 0.5;
        if (!this.hit?.position || this.hit.position.y > 0.72 * this.box.dicefactory.baseScale || strength < 0.2) return false;
        const now = performance.now();
        if (now - (Fx.lastHit.get(this.dicemesh) ?? -1e9) < 110) return false;
        Fx.lastHit.set(this.dicemesh, now);
        this.playSound(Fx.sounds, 0.4 + 0.6 * strength);
        return false;
    }

    async play() {
        if (this.moment === "collide") return this.playHit();
        const { Bezier, ColorRange, ConstantValue, IntervalValue, ParticleSystem, PiecewiseBezier, RenderMode, SizeOverLife } = await import('dice-so-nice-quarks');
        const Fx = PlayAnimationRimeTrail;
        Fx.live.add(this);
        this.crowded = Fx.live.size > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        this.time = 0;
        this.last = performance.now();
        this.still = 0;
        this.ending = -1;
        this.walked = 0;
        this.pending = [];
        this.previous = this.dicemesh.parent.position.clone();
        this.ground = null;
        this.points = 0;
        this.run = null;

        const material = MaterialSpares.take(Fx.ice);
        material.uniforms.unit.value = u;
        material.uniforms.seed.value.set(Math.random(), Math.random());
        this.uniforms = material.uniforms;
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(Fx.MAX_POINTS * 6 * 3), 3));
        geometry.setAttribute("ice", new BufferAttribute(new Float32Array(Fx.MAX_POINTS * 6 * 3), 3));
        geometry.setDrawRange(0, 0);
        this.sheet = new Mesh(geometry, material);
        this.sheet.frustumCulled = false;
        this.sheet.renderOrder = 1;
        this.box.scene.add(this.sheet);
        this.vertices = 0;

        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const frost = (growTime, fadeTime) => ({
            type: "RimeFrost",
            initialize(p) { p.base = p.startSize.x; },
            update(p) {
                const g = 1 - (1 - Math.min(p.age / growTime, 1)) ** 3;
                const fade = Math.min((p.life - p.age) / fadeTime, 1);
                const s = p.base * g * (0.85 + 0.15 * fade);
                p.size.set(s, s, s);
                p.color.copy(p.startColor);
                p.color.w *= fade;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });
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
        this.flakes = queued({
            startLife: new IntervalValue(1.5, 1.9),
            startSize: new IntervalValue(0.26 * u, 0.48 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startTileIndex: new IntervalValue(0, 4),
            startColor: new ColorRange(new Vector4(0.7, 0.86, 1, 0.95), new Vector4(0.92, 0.97, 1, 1)),
            behaviors: [frost(0.22, 0.55)],
            material: Fx.materials.flakes,
            renderMode: RenderMode.HorizontalBillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 2
        });
        this.glints = queued({
            startLife: new IntervalValue(0.3, 0.55),
            startSize: new IntervalValue(0.2 * u, 0.36 * u),
            startRotation: new IntervalValue(-0.3, 0.3),
            startColor: new ColorRange(new Vector4(0.75, 0.9, 1.3, 1), new Vector4(1.1, 1.2, 1.4, 1)),
            behaviors: [new SizeOverLife(curve(0, 1, 1, 0))],
            material: Fx.materials.glints,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });
        this.mist = queued({
            startLife: new IntervalValue(0.9, 1.3),
            startSize: new IntervalValue(0.45 * u, 0.7 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startColor: new ColorRange(new Vector4(0.78, 0.9, 1, 0.14), new Vector4(0.9, 0.96, 1, 0.22)),
            behaviors: [{
                type: "RimeMist",
                initialize(p) { p.base = p.startSize.x; },
                update(p, delta) {
                    const k = p.age / p.life;
                    const s = p.base * (0.6 + 0.9 * k);
                    p.size.set(s, s, s);
                    p.color.copy(p.startColor);
                    p.color.w *= Math.sin(Math.PI * Math.min(k * 1.4, 1)) * (1 - k);
                    p.velocity.multiplyScalar(0.3 ** delta);
                },
                frameUpdate() {},
                reset() {},
                clone() { return this; }
            }],
            material: Fx.materials.mist,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });
        this.systems = [this.flakes, this.glints, this.mist];
        const renderer = await this.particleRenderer();
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
    }

    lay(x, z, dx, dz) {
        const u = this.u;
        const length = Math.hypot(dx, dz) || 1;
        const half = (this.crowded ? 0.42 : 0.55) * u;
        const nx = -dz / length * half, nz = dx / length * half;
        const point = { lx: x + nx, lz: z + nz, rx: x - nx, rz: z - nz, birth: this.time, life: this.crowded ? 0.9 + 0.25 * Math.random() : 1.5 + 0.35 * Math.random() };
        const previous = this.run;
        this.run = point;
        if (!previous) point.first = true;
        if (!previous || this.points >= PlayAnimationRimeTrail.MAX_POINTS) return;
        this.points++;
        const position = this.sheet.geometry.attributes.position, ice = this.sheet.geometry.attributes.ice;
        const y = 0.002;
        const start = previous.first ? 1.9 : 1;
        const corners = [[previous.lx, previous.lz, -start, previous], [previous.rx, previous.rz, start, previous], [point.lx, point.lz, -1, point], [point.lx, point.lz, -1, point], [previous.rx, previous.rz, start, previous], [point.rx, point.rz, 1, point]];
        const first = this.vertices;
        for (const [cx, cz, side, at] of corners) {
            position.setXYZ(this.vertices, cx, y, cz);
            ice.setXYZ(this.vertices, at.birth, side, at.life);
            this.vertices++;
        }
        this.tip = [first + 2, first + 3, first + 5];
        position.needsUpdate = ice.needsUpdate = true;
        this.sheet.geometry.setDrawRange(0, this.vertices);
    }

    cap() {
        if (this.run && this.tip) {
            const ice = this.sheet.geometry.attributes.ice;
            for (const i of this.tip) ice.setY(i, ice.getY(i) * 1.9);
            ice.needsUpdate = true;
        }
        this.tip = null;
        this.run = null;
    }

    freeze(x, z, scale = 1) {
        const u = this.u;
        this.flakes.queue.push({ x, y: 0.003, z, scale });
        if (Math.random() < 0.5) this.pending.push({ t: this.time + 0.15 + Math.random() * 0.6, x: x + (Math.random() - 0.5) * 0.3 * u, y: 0.05 * u, z: z + (Math.random() - 0.5) * 0.3 * u });
        if (!this.crowded && Math.random() < 0.45) {
            const a = Math.random() * 2 * Math.PI;
            this.mist.queue.push({ x: x + Math.cos(a) * 0.2 * u, y: 0.06 * u, z: z + Math.sin(a) * 0.2 * u, vx: Math.cos(a) * 0.35 * u, vy: 0.18 * u, vz: Math.sin(a) * 0.35 * u });
        }
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        this.uniforms.time.value = this.time;
        const u = this.u;
        const position = this.dicemesh.parent.position;
        if (this.ending < 0) {
            const near = position.y < 1.4 * u;
            const step = (this.crowded ? 0.32 : 0.22) * u;
            if (near) {
                if (!this.ground) {
                    this.ground = new Vector3(position.x, 0, position.z);
                    this.heading = null;
                }
                const dx = position.x - this.ground.x, dz = position.z - this.ground.z;
                const length = Math.hypot(dx, dz);
                if (length > 1e-6) this.heading = [dx / length, dz / length];
                this.walked += length;
                let flake = 0;
                while (this.walked >= step && this.heading) {
                    this.walked -= step;
                    const k = length > 0 ? 1 - this.walked / length : 1;
                    const x = this.ground.x + dx * k, z = this.ground.z + dz * k;
                    if (this.run && this.runHeading && this.runHeading[0] * this.heading[0] + this.runHeading[1] * this.heading[1] < 0.6) this.cap();
                    this.runHeading = this.heading;
                    if (!this.run) this.lay(x - this.heading[0] * step, z - this.heading[1] * step, this.heading[0], this.heading[1]);
                    this.lay(x, z, this.heading[0], this.heading[1]);
                    if ((flake++ + this.points) % (this.crowded ? 2 : 1) === 0) {
                        const side = (Math.random() - 0.5) * 0.7 * u;
                        this.freeze(x - this.heading[1] * side, z + this.heading[0] * side);
                    }
                }
                this.ground.set(position.x, 0, position.z);
            } else {
                this.cap();
                this.ground = null;
                this.run = null;
                this.walked = 0;
            }
            //nothing tells a throw effect that its die stopped, so we count the frames it did not move
            this.still = position.distanceToSquared(this.previous) < (0.002 * u) ** 2 ? this.still + 1 : 0;
            if ((this.still > 12 && this.time > 0.6) || this.time > 12 || this.dicemesh.die?.onBoard === false) this.end();
        } else {
            this.ending += delta;
            if (this.ending > 0.2 && !this.ended) {
                this.ended = true;
                for (const system of this.systems) system.endEmit();
            }
        }
        this.previous.copy(position);
        for (let i = this.pending.length - 1; i >= 0; i--) {
            const g = this.pending[i];
            if (g.t > this.time) continue;
            if (!this.ended) this.glints.queue.push(g);
            this.pending.splice(i, 1);
        }
        //the board stops updating ended systems once no particle is left, so they would never dispose themselves
        if (this.ended && this.time > this.meltEnd && this.systems.every(system => !system.emitter.parent || system.particleNum === 0)) this.destroy();
    }

    end() {
        const DISC_POINTS = PlayAnimationRimeTrail.DISC_POINTS;
        this.ending = 0;
        if (this.dicemesh.die?.onBoard !== false) this.playSound(PlayAnimationRimeTrail.soundStop);
        const u = this.u;
        const at = this.dicemesh.parent.position;
        const life = 1.3;
        const geometry = new BufferGeometry();
        const positions = [], disc = [];
        const radius = 1.15 * u;
        for (let i = 0; i < DISC_POINTS; i++) {
            const a0 = i / DISC_POINTS * 2 * Math.PI, a1 = (i + 1) / DISC_POINTS * 2 * Math.PI;
            positions.push(at.x, 0.0025, at.z, at.x + Math.cos(a0) * radius, 0.0025, at.z + Math.sin(a0) * radius, at.x + Math.cos(a1) * radius, 0.0025, at.z + Math.sin(a1) * radius);
            disc.push(this.time, 0, life, this.time, 1, life, this.time, 1, life);
        }
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
        geometry.setAttribute("ice", new BufferAttribute(new Float32Array(disc), 3));
        this.disc = new Mesh(geometry, this.sheet.material);
        this.disc.frustumCulled = false;
        this.disc.renderOrder = 1;
        this.box.scene.add(this.disc);
        const ice = this.sheet.geometry.attributes.ice;
        for (let i = 0; i < this.vertices; i++) ice.setZ(i, Math.min(ice.getZ(i), this.time + life - ice.getX(i)));
        ice.needsUpdate = true;
        this.meltEnd = this.time + life + 0.75;
        const count = this.crowded ? 4 : 6;
        const turn = Math.random() * 2 * Math.PI;
        for (let i = 0; i < count; i++) {
            const a = turn + i * 2 * Math.PI / count;
            const r = 0.78 * u * (0.9 + 0.25 * Math.random());
            const x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
            this.flakes.queue.push({ x, y: 0.003, z, scale: 1.25 + 0.3 * Math.random(), life: 1.5 + 0.3 * Math.random() });
            this.glints.queue.push({ x: x + (Math.random() - 0.5) * 0.3 * u, y: 0.1 * u, z: z + (Math.random() - 0.5) * 0.3 * u, scale: 1.2 });
        }
        this.pending.length = 0;
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationRimeTrail.live.delete(this);
        for (const system of this.systems ?? []) {
            system.dispose();
            this.box.scene.remove(system.emitter);
        }
        for (const mesh of [this.sheet, this.disc]) {
            if (!mesh) continue;
            this.box.scene.remove(mesh);
            mesh.geometry.dispose();
        }
        if (this.sheet) MaterialSpares.giveBack(PlayAnimationRimeTrail.ice, this.sheet.material);
        this.destroyed = true;
    }
}
