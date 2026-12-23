import { AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, Vector2, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationAbyss extends DiceSFX {
    static id = "PlayAnimationAbyss";
    static specialEffectName = "DICESONICE.PlayAnimationAbyss";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationAbyss.webp";
    static moments = ["result"];
    static soundOpen = "modules/dice-so-nice/sfx/sounds/abyss_open.mp3";
    static soundClose = "modules/dice-so-nice/sfx/sounds/abyss_close.mp3";
    static materials = null;
    static geometry = null;
    static live = 0;
    //in die sizes
    static radius = 1.0;
    static extent = 1.65;
    //seconds
    static opening = 0.38;
    static closing = 2.45;
    static closed = 2.85;
    static points = 42;
    static sides = 10;

    static smooth(a, b, x) {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    static groundVertex = /* glsl */`
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vP = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static groundFragment = /* glsl */`
        uniform sampler2D noiseMap;
        uniform float time;
        uniform float open;
        uniform vec2 seed;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

        float stars(float turn, float depth, float count, float speed, float density) {
            vec2 s = vec2(turn * count, depth - time * speed);
            vec2 cell = floor(s);
            vec2 f = fract(s) - 0.5;
            float h = hash(cell + seed * 17.0);
            f -= (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.6;
            return step(1.0 - density, h) * smoothstep(0.22, 0.0, length(f)) * (0.5 + 0.5 * hash(cell + 1.3));
        }

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            float turn = atan(vP.y, vP.x) / 6.2831853 + 0.5;
            float a = turn * 6.2831853;
            float R = RADIUS * open;
            float edge = R * (1.0 + 0.08 * sin(3.0 * a + time * 0.85 + seed.x * 6.3) + 0.05 * sin(5.0 * a - time * 1.2 + seed.y * 6.3) + 0.025 * sin(9.0 * a + time * 1.9));
            float d = r - edge;
            float inside = 1.0 - smoothstep(-0.03, 0.015, d);

            float depth = 1.0 / max(r, 0.06);
            float deep = smoothstep(0.0, 0.9, r / max(R, 0.01));
            float s = stars(turn, depth * 1.6, 40.0, 1.1, 0.16) + stars(turn + 0.37, depth * 0.9, 24.0, 0.65, 0.2) * 0.6;
            float spin = time * 0.35 + 0.9 / max(r, 0.15);
            vec2 q = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * vP;
            float swirl = texture2D(noiseMap, q * 0.3 + seed).r;
            vec3 nebula = vec3(0.012, 0.02, 0.03) * smoothstep(0.45, 1.0, swirl);
            vec3 voidColor = (nebula + vec3(0.75, 0.85, 0.8) * s) * deep;
            float wall = smoothstep(-0.22, 0.0, d) * inside;
            float grain = texture2D(noiseMap, vec2(turn * 5.0, r * 1.5) + seed).g;
            voidColor += vec3(0.05, 0.075, 0.045) * wall * wall * (0.5 + grain);

            float flick = 0.6 + 0.4 * texture2D(noiseMap, vec2(turn * 6.0, time * 0.6) + seed * 2.0).b;
            float lip = exp(-d * d / 0.0011) * smoothstep(0.02, 0.15, open) * flick;
            vec3 lipColor = vec3(0.55, 0.95, 0.4) * lip;
            float halo = 0.55 * exp(-max(d, 0.0) / 0.16) * smoothstep(0.0, 0.3, open) * (1.0 - smoothstep(EXTENT - 0.3, EXTENT, r));

            float alpha = clamp(inside * 0.98 + halo * (1.0 - inside) + lip, 0.0, 1.0);
            gl_FragColor = vec4(voidColor * inside + lipColor, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static armVertex = /* glsl */`
        attribute vec3 tang;
        attribute float along;
        varying vec3 vN;
        varying vec3 vT;
        varying vec3 vW;
        varying vec2 vUv;
        varying float vAlong;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vN = normal;
            vT = tang;
            vUv = uv;
            vAlong = along;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
            #include <logdepthbuf_vertex>
        }
    `;

    static armFragment = /* glsl */`
        uniform sampler2D skinMap;
        uniform vec3 center;
        uniform float hole;
        uniform float time;
        varying vec3 vN;
        varying vec3 vT;
        varying vec3 vW;
        varying vec2 vUv;
        varying float vAlong;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            vec3 N = normalize(vN);
            vec3 T = normalize(vT);
            vec3 Bt = cross(N, T);
            vec3 skin = texture2D(skinMap, vUv).rgb;
            vec2 bump = skin.rg * 2.0 - 1.0;
            vec3 n = normalize(N + (T * bump.x + Bt * bump.y) * 1.45);
            float h = skin.b;

            vec3 L = normalize(vec3(-0.45, 1.0, -0.35));
            vec3 V = normalize(cameraPosition - vW);
            float back = clamp(N.y, 0.0, 1.0);
            vec3 belly = vec3(0.24, 0.13, 0.16);
            vec3 hide = vec3(0.042, 0.028, 0.058);
            vec3 albedo = mix(belly, hide, smoothstep(-0.18, 0.58, N.y));
            albedo *= 0.55 + 0.9 * h;
            float ring = smoothstep(0.80, 0.96, sin(vUv.x * 6.2831853 * 2.0));
            albedo += vec3(0.075, 0.055, 0.068) * ring * (1.0 - back * 0.65);

            float diffuse = clamp((dot(n, L) + 0.25) / 1.25, 0.0, 1.0);
            vec3 H = normalize(L + V);
            float spec = pow(max(dot(n, H), 0.0), 75.0) * (0.4 + 0.95 * h);
            float spec2 = pow(max(dot(N, H), 0.0), 18.0) * 0.14;
            float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);

            vec3 col = albedo * (0.18 + 0.95 * diffuse) + vec3(0.85, 0.92, 1.0) * (spec + spec2);
            col += vec3(0.24, 0.55, 0.2) * fres * 0.42;
            float cell = floor(vUv.x * 0.8);
            float hs = fract(sin(cell * 91.7 + floor(vUv.y) * 13.1) * 43758.5453);
            vec2 f = vec2((fract(vUv.x * 0.8) - 0.25 - 0.5 * hs) * 1.6, (fract(vUv.y) - 0.5 + 0.18 * (hs - 0.5)) * 3.0);
            float spot = step(0.45, hs) * smoothstep(0.2, 0.04, length(f)) * (0.6 + 0.6 * fract(hs * 7.3));
            col += vec3(0.2, 0.75, 0.5) * spot * back * (0.28 + 0.26 * sin(time * 1.8 + cell * 1.7)) * smoothstep(0.1, 0.4, vAlong);

            float r = length(vW.xz - center.xz);
            col *= smoothstep(0.2, 0.95, r / max(hole, 1e-4));
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static shadowVertex = /* glsl */`
        uniform float lift;
        uniform float u;
        varying float vH;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            vH = w.y / u;
            w.xz += vec2(0.45, 0.35) * w.y;
            w.y = lift;
            gl_Position = projectionMatrix * viewMatrix * w;
            #include <logdepthbuf_vertex>
        }
    `;

    static shadowFragment = /* glsl */`
        uniform float strength;
        varying float vH;
        #include <common>
        #include <logdepthbuf_pars_fragment>
        void main() {
            #include <logdepthbuf_fragment>
            float a = strength * 0.32 * (1.0 - smoothstep(0.0, 0.65, vH));
            gl_FragColor = vec4(0.0, 0.0, 0.0, a);
        }
    `;

    static async init() {
        game.audio.pending.push(() => {
            foundry.audio.AudioHelper.preloadSound(this.soundOpen);
            foundry.audio.AudioHelper.preloadSound(this.soundClose);
        });
        const [noise, glint, skin, flakes, smoke] = await Promise.all(["blaze_noise.webp", "abyss_glint.webp", "abyss_skin.webp", "blaze_flakes.webp", "blaze_smoke.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        noise.wrapS = noise.wrapT = RepeatWrapping;
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;
        skin.wrapS = skin.wrapT = RepeatWrapping;
        this.geometry = new PlaneGeometry(2 * this.extent, 2 * this.extent).rotateX(-Math.PI / 2);
        const ground = new ShaderMaterial({
            uniforms: { noiseMap: { value: noise }, time: { value: 0 }, open: { value: 0 }, seed: { value: new Vector2() } },
            defines: { RADIUS: this.radius.toFixed(3), EXTENT: this.extent.toFixed(3) },
            vertexShader: this.groundVertex,
            fragmentShader: this.groundFragment,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        const arm = new ShaderMaterial({
            uniforms: { skinMap: { value: skin }, center: { value: new Vector3() }, hole: { value: 1 }, time: { value: 0 } },
            vertexShader: this.armVertex,
            fragmentShader: this.armFragment
        });
        const shadow = new ShaderMaterial({
            uniforms: { lift: { value: 0 }, u: { value: 1 }, strength: { value: 0 } },
            vertexShader: this.shadowVertex,
            fragmentShader: this.shadowFragment,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        const lightGlow = new MeshBasicMaterial({ map: glint, transparent: true, blending: AdditiveBlending, depthWrite: false });
        lightGlow.userData.glow = true;
        const lightPlain = new MeshBasicMaterial({ map: glint, transparent: true, blending: AdditiveBlending, depthWrite: false });
        const debris = new MeshBasicMaterial({ map: flakes, transparent: true, blending: NormalBlending, depthWrite: false });
        const fumes = new MeshBasicMaterial({ map: smoke, transparent: true, blending: NormalBlending, depthWrite: false });
        this.materials = { ground, arm, shadow, lightGlow, lightPlain, debris, fumes };
    }

    async play() {
        const Fx = PlayAnimationAbyss;
        Fx.live++;
        this.counted = true;
        const { Bezier, CircleEmitter, ColorOverLife, ConstantValue, Gradient, IntervalValue, ParticleSystem, PiecewiseBezier, RenderMode, RotationOverLife, SizeOverLife } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        const crowded = Fx.live > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        const at = this.dicemesh.parent.position.clone();
        at.y = 0;
        this.at = at;
        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const gradient = (colors, alphas) => new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
        const lift = 0.01 * u;
        const self = this;
        const less = crowded ? 0.5 : 1;
        const lightMat = crowded ? Fx.materials.lightPlain : Fx.materials.lightGlow;

        this.seed = new Vector2(Math.random(), Math.random());
        this.ground = new Mesh(Fx.geometry, Fx.materials.ground);
        this.ground.position.set(at.x, 0.002 * u, at.z);
        this.ground.scale.setScalar(u);
        this.ground.onBeforeRender = () => {
            const m = Fx.materials.ground;
            m.uniforms.time.value = this.time;
            m.uniforms.open.value = this.open;
            m.uniforms.seed.value = this.seed;
            m.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.ground);

        const count = crowded ? 3 + Math.floor(Math.random() * 2) : 6 + Math.floor(Math.random() * 2);
        const turn = Math.random() * Math.PI * 2;
        const sign = () => Math.random() < 0.5 ? -1 : 1;
        this.arms = [];
        for (let i = 0; i < count; i++) {
            const big = i % 2 === 0;
            const start = 0.08 + (i / count) * 0.28 + 0.10 * Math.random();
            this.arms.push({
                angle: turn + (i + (Math.random() - 0.5) * 0.42) * 2 * Math.PI / count,
                reach: (big ? 0.72 + 0.34 * Math.random() : 0.44 + 0.26 * Math.random()) * u,
                width: (big ? 0.135 + 0.028 * Math.random() : 0.090 + 0.022 * Math.random()) * u,
                bend: sign() * (0.25 + 0.45 * Math.random()),
                curl: sign() * (4.4 + 2.4 * Math.random()),
                sweep: (big ? 0.28 : 0.38) + 0.18 * Math.random(),
                sweepFreq: 1.05 + 0.45 * Math.random(),
                waveSpeed: (big ? 2.2 : 2.75) + 0.55 * Math.random(),
                waveAmp: (big ? 2.6 : 3.1) + 0.5 * Math.random(),
                graspFreq: 1.5 + 0.5 * Math.random(),
                start,
                leave: Fx.closing - 0.55 + 0.20 * Math.random(),
                phase: Math.random() * Math.PI * 2,
                phase2: Math.random() * Math.PI * 2
            });
        }
        const P = Fx.points, S = Fx.sides + 1, per = P * S;
        const vertices = count * per;
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(vertices * 3), 3));
        geometry.setAttribute("normal", new BufferAttribute(new Float32Array(vertices * 3), 3));
        geometry.setAttribute("tang", new BufferAttribute(new Float32Array(vertices * 3), 3));
        geometry.setAttribute("uv", new BufferAttribute(new Float32Array(vertices * 2), 2));
        const along = new Float32Array(vertices);
        const index = [];
        for (let a = 0; a < count; a++) {
            for (let i = 0; i < P; i++) for (let j = 0; j < S; j++) along[a * per + i * S + j] = i / (P - 1);
            for (let i = 0; i < P - 1; i++) {
                for (let j = 0; j < S - 1; j++) {
                    const k = a * per + i * S + j;
                    index.push(k, k + S, k + 1, k + 1, k + S, k + S + 1);
                }
            }
        }
        geometry.setAttribute("along", new BufferAttribute(along, 1));
        geometry.setIndex(index);
        for (const name of ["position", "normal", "tang", "uv"]) geometry.attributes[name].setUsage(DynamicDrawUsage);
        this.tubes = geometry;
        this.path = Array.from({ length: P }, () => [0, 0, 0, 0, 0]);
        this.arm = new Mesh(geometry, Fx.materials.arm);
        this.arm.frustumCulled = false;
        this.arm.onBeforeRender = () => {
            const m = Fx.materials.arm;
            m.uniforms.center.value.copy(at);
            m.uniforms.hole.value = Fx.radius * u * Math.max(this.open, 0.01);
            m.uniforms.time.value = this.time + this.seed.x * 10;
            m.uniformsNeedUpdate = true;
        };
        this.shadow = new Mesh(geometry, Fx.materials.shadow);
        this.shadow.frustumCulled = false;
        this.shadow.renderOrder = 0.5;
        this.shadow.onBeforeRender = () => {
            const m = Fx.materials.shadow;
            m.uniforms.lift.value = 0.004 * u;
            m.uniforms.u.value = u;
            m.uniforms.strength.value = Math.min(this.open * 1.5, 1);
            m.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.shadow, this.arm);

        const pull = {
            type: "AbyssPull",
            initialize(p) { p.floor = lift + Math.random() * 0.15 * u; },
            update(p, delta) {
                if (!(delta > 0)) return;
                const dx = p.position.x - at.x, dz = p.position.z - at.z;
                const r = Math.max(Math.hypot(dx, dz), 1e-6);
                const R = Fx.radius * u * Math.max(self.open, 0.2);
                const fall = 1 - Math.min(r / (Fx.extent * u), 1);
                const inward = (0.3 + 1.8 * fall * fall) * u;
                const around = (0.6 + 1.4 * fall) * u;
                p.velocity.set(-dx / r * inward - dz / r * around, (p.floor - p.position.y) * 4, -dz / r * inward + dx / r * around);
                const gone = Math.min(1, Math.max(0, (r - 0.1 * u) / (0.6 * R)));
                p.color.w *= gone;
                p.size.copy(p.startSize).multiplyScalar(0.4 + 0.6 * gone);
                if (r < 0.1 * u) p.age = p.life;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };

        this.fronts = [];
        const ring = (follow, thickness) => {
            const shape = new CircleEmitter({ radius: 0.1 * u, thickness });
            shape.follow = follow;
            this.fronts.push(shape);
            return shape;
        };
        const debris = new ParticleSystem({
            duration: Fx.closing - 0.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(1.25, 0.35),
            startLife: new IntervalValue(0.7, 1.1),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.06 * u, 0.13 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startTileIndex: new IntervalValue(0, 4),
            emissionOverTime: curve(20 * less, 30 * less, 24 * less, 12 * less),
            behaviors: [
                new RotationOverLife(new IntervalValue(-6, 6)),
                new ColorOverLife(gradient([[0.05, 0.04, 0.05, 0], [0.02, 0.02, 0.02, 1]], [[0, 0], [1, 0.15], [1, 1]])),
                pull
            ],
            material: Fx.materials.debris,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 1
        });
        const lip = new ParticleSystem({
            duration: Fx.closing,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(1, 0.08),
            startLife: new IntervalValue(0.25, 0.5),
            startSpeed: new IntervalValue(0, 0.15 * u),
            startSize: new IntervalValue(0.03 * u, 0.07 * u),
            emissionOverTime: new ConstantValue(40 * less),
            behaviors: [
                new SizeOverLife(curve(0.6, 1, 0.8, 0)),
                new ColorOverLife(gradient([[1.2, 2.2, 0.9, 0], [0.5, 1.3, 0.4, 0.5], [0.1, 0.4, 0.1, 1]], [[0, 0], [1, 0.2], [0, 1]]))
            ],
            material: lightMat,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const sparks = new ParticleSystem({
            duration: Fx.closed + 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: 0.25 * u, thickness: 1 }),
            startLife: new IntervalValue(0.25, 0.5),
            startSpeed: new IntervalValue(0.8 * u, 2 * u),
            startSize: new IntervalValue(0.03 * u, 0.06 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: Fx.closed - 0.05, count: new ConstantValue(Math.round(28 * less)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SizeOverLife(curve(1, 0.8, 0.5, 0)),
                new ColorOverLife(gradient([[1.6, 2.6, 1.2, 0], [0.5, 1.4, 0.4, 0.4], [0.1, 0.3, 0.1, 1]], [[1, 0], [0.8, 0.5], [0, 1]]))
            ],
            material: lightMat,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 1.5 / u,
            renderOrder: 1
        });
        const fumes = new ParticleSystem({
            duration: Fx.closed + 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: 0.3 * u, thickness: 1 }),
            startLife: new IntervalValue(0.7, 1.0),
            startSpeed: new IntervalValue(0.3 * u, 0.7 * u),
            startSize: new IntervalValue(0.45 * u, 0.7 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: Fx.closed - 0.05, count: new ConstantValue(Math.round(10 * less)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new RotationOverLife(new IntervalValue(-1.5, 1.5)),
                new SizeOverLife(curve(0.6, 1.1, 1.3, 1.4)),
                new ColorOverLife(gradient([[0.05, 0.05, 0.06, 0], [0.02, 0.02, 0.03, 1]], [[0.7, 0], [0.4, 0.4], [0, 1]]))
            ],
            material: Fx.materials.fumes,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.systems = [fumes, debris, lip, sparks];
        this.pivot = new Object3D();
        this.pivot.position.set(at.x, lift, at.z);
        this.pivot.rotation.x = -Math.PI / 2;
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.time = 0;
        this.open = 0;
        this.last = performance.now();
        this.shape();
        this.playSound(Fx.soundOpen);
    }

    shape() {
        const Fx = PlayAnimationAbyss;
        const smooth = Fx.smooth;
        const u = this.u, t = this.time, at = this.at;
        const P = Fx.points, S = Fx.sides + 1, per = P * S;
        const pos = this.tubes.attributes.position.array;
        const nor = this.tubes.attributes.normal.array;
        const tan = this.tubes.attributes.tang.array;
        const uv = this.tubes.attributes.uv.array;
        const R = Fx.radius * u * Math.max(this.open, 0.01);
        const path = this.path;

        for (let a = 0; a < this.arms.length; a++) {
            const arm = this.arms[a];
            const out = smooth(arm.start, arm.start + 0.68, t);
            const back = smooth(arm.leave, arm.leave + 0.46, t);
            const shown = out * (1 - back);
            const grasp = 1 + 0.11 * Math.sin(t * arm.graspFreq + arm.phase);
            const root = 0.22 * Fx.radius * u;
            const full = Fx.radius * u - root + arm.reach;
            const length = Math.max(full * shown * grasp, 0.02 * u);
            const step = length / (P - 1);

            let x = at.x + Math.cos(arm.angle) * root;
            let z = at.z + Math.sin(arm.angle) * root;
            const sweepAngle = arm.sweep * Math.sin(t * arm.sweepFreq + arm.phase) * shown;
            let heading = arm.angle + sweepAngle;

            const uncoil = 0.65 + 0.45 * Math.sin(t * 1.45 + arm.phase2) + 1.35 * (1 - out) + 1.15 * back;
            const tipCurl = arm.curl * uncoil;

            for (let i = 0; i < P; i++) {
                const s = i / (P - 1);
                const r = Math.hypot(x - at.x, z - at.z);
                const w = arm.width * (0.07 + 0.93 * Math.pow(1 - s, 0.78)) * (1 + 0.28 * Math.max(0, 1 - s * 3.2));
                const arch = 0.26 * u * Math.exp(-(((r - R) / (0.48 * Fx.radius * u)) ** 2)) * shown;
                const crestLift = 0.14 * u * s * s * (0.5 + 0.5 * Math.sin(s * 4.6 - t * arm.waveSpeed + arm.phase)) * shown;
                const roll = 0.42 * Math.sin(s * 4.4 - t * arm.waveSpeed + arm.phase) * Math.min(1, s * 2.5);

                path[i][0] = x;
                path[i][1] = w * 0.78 + arch + crestLift;
                path[i][2] = z;
                path[i][3] = w;
                path[i][4] = roll;

                const wave1 = arm.waveAmp * Math.sin(s * 5.2 - t * arm.waveSpeed + arm.phase) * smooth(0.05, 0.38, s);
                const wave2 = 0.75 * Math.sin(s * 9.0 - t * (arm.waveSpeed * 1.3) + arm.phase2) * s * s;
                const k = (arm.bend + wave1 + wave2 + tipCurl * s * s * s) / Math.max(full, 1e-6);
                heading += k * step * Math.pow(full / Math.max(length, 1e-6), 0.35);
                x += Math.cos(heading) * step;
                z += Math.sin(heading) * step;
            }

            let fromTip = 0;
            for (let i = P - 1; i >= 0; i--) {
                const p = path[i];
                const q0 = path[Math.max(i - 1, 0)], q1 = path[Math.min(i + 1, P - 1)];
                let tx = q1[0] - q0[0], ty = q1[1] - q0[1], tz = q1[2] - q0[2];
                const tl = Math.hypot(tx, ty, tz) || 1;
                tx /= tl; ty /= tl; tz /= tl;
                let sx = -tz, sz = tx;
                const sl = Math.hypot(sx, sz) || 1;
                sx /= sl; sz /= sl;
                const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;
                if (i < P - 1) fromTip += Math.hypot(path[i + 1][0] - p[0], path[i + 1][2] - p[2]);

                const cr = Math.cos(p[4]), sr = Math.sin(p[4]);
                for (let j = 0; j < S; j++) {
                    const th = j / (S - 1) * Math.PI * 2;
                    const c0 = Math.cos(th), sn0 = Math.sin(th);
                    const c = c0 * cr - sn0 * sr;
                    const sn = c0 * sr + sn0 * cr;
                    const v = a * per + i * S + j;
                    pos[v * 3] = p[0] + (sx * c + ux * sn * 0.78) * p[3];
                    pos[v * 3 + 1] = p[1] + uy * sn * 0.78 * p[3];
                    pos[v * 3 + 2] = p[2] + (sz * c + uz * sn * 0.78) * p[3];
                    const nx = sx * c + ux * sn / 0.78, ny = uy * sn / 0.78, nz = sz * c + uz * sn / 0.78;
                    const nl = Math.hypot(nx, ny, nz) || 1;
                    nor[v * 3] = nx / nl;
                    nor[v * 3 + 1] = ny / nl;
                    nor[v * 3 + 2] = nz / nl;
                    tan[v * 3] = tx;
                    tan[v * 3 + 1] = ty;
                    tan[v * 3 + 2] = tz;
                    uv[v * 2] = fromTip / (0.16 * u);
                    uv[v * 2 + 1] = 2 * j / (S - 1);
                }
            }
        }
        for (const name of ["position", "normal", "tang", "uv"]) this.tubes.attributes[name].needsUpdate = true;
    }

    render() {
        const Fx = PlayAnimationAbyss;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        if (t > Fx.closed && !this.systems.some(system => system.emitter.parent)) {
            this.destroy();
            return;
        }
        if (!this.closeHeard && t >= Fx.closing + 0.15) {
            this.closeHeard = true;
            this.playSound(Fx.soundClose);
        }
        const a = Math.min(t / Fx.opening, 1);
        const opened = 1 - (1 - a) ** 3;
        const c = Math.min(Math.max((t - Fx.closing) / (Fx.closed - Fx.closing), 0), 1);
        this.open = Math.max(0, opened * (1 - c * c * c) * (1 + 0.025 * Math.sin(t * 5.2) + 0.012 * Math.sin(t * 9.1)));
        this.ground.visible = t < Fx.closed;
        this.arm.visible = this.shadow.visible = t < Fx.closing + 0.05;
        if (this.arm.visible) this.shape();
        const radius = Fx.radius * this.u * this.open;
        for (const shape of this.fronts) shape.radius = Math.max(radius * shape.follow, 0.05 * this.u);
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationAbyss.live--;
        this.counted = false;
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot, this.ground, this.arm, this.shadow);
        this.tubes?.dispose();
        this.destroyed = true;
    }
}
