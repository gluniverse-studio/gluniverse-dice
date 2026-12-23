import { AdditiveBlending, BufferAttribute, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, Quaternion, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleVortex extends DiceSFX {
    static id = "PlayAnimationParticleVortex";
    static specialEffectName = "DICESONICE.PlayAnimationParticleVortex";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleVortex.webp";
    static sound = "modules/dice-so-nice/sfx/sounds/vortex.mp3";
    static materials = null;
    static geometry = null;
    static live = 0;
    //seconds, they follow the gusts of the sound
    static gusts = [0.64, 0.84, 1.0, 1.2];
    static fail = 1.3;
    static gone = 2.12;
    //in die sizes
    static base = 0.62;
    static top = 1.0;
    static tall = 1.4;
    static extent = 1.3;
    static points = 40;

    static smooth(a, b, x) {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    //the same funnel as wall() in the shader
    static wall(out, funnel, angle, h) {
        const r = (this.base + (this.top - this.base) * Math.pow(h, 1.3)) * funnel.wide;
        const lean = funnel.sway * h * h, at = funnel.turn + 1.3 * h;
        return out.set(Math.cos(at) * lean + Math.cos(angle) * r, 0.03 + this.tall * funnel.rise * h, Math.sin(at) * lean + Math.sin(angle) * r);
    }

    static ribbonVertex = /* glsl */`
        attribute vec4 place;
        attribute vec3 look;
        uniform vec4 funnel;
        varying vec2 vRibbon;
        varying vec3 vLook;
        varying float vH;
        varying float vLength;
        varying vec3 vN;
        varying vec3 vT;
        #include <common>
        #include <logdepthbuf_pars_vertex>

        vec3 wall(float a, float h) {
            float r = (BASE + (TOP - BASE) * pow(h, 1.3)) * funnel.x;
            float lean = funnel.y * h * h;
            float at = funnel.z + 1.3 * h;
            return vec3(cos(at) * lean + cos(a) * r, 0.03 + TALL * funnel.w * h, sin(at) * lean + sin(a) * r);
        }

        void main() {
            float s = uv.x;
            float side = uv.y * 2.0 - 1.0;
            float arc = place.z;
            float a = place.x - s * arc;
            float h = clamp(place.y + s * abs(arc) * CLIMB, 0.001, 1.2);
            vec3 p = wall(a, h);
            vec3 T = normalize(wall(a + sign(arc) * 0.04, max(h - 0.04 * CLIMB, 0.0)) - p);
            vec3 up = normalize(wall(a, h + 0.03) - p);
            vec3 N = normalize(cross(T, up)) * sign(arc);
            float twist = 0.75 * sin(s * 3.6 + look.y * 6.3) * TWIST;
            vec3 W = normalize(up * cos(twist) + N * sin(twist));
            float taper = pow(smoothstep(0.0, 0.3, s), 0.7) * pow(1.0 - s, 0.8) * 1.25;
            p += W * side * place.w * taper * MARGIN;
            p.y = max(p.y, 0.02);
            vN = normalize(N * cos(twist) - up * sin(twist));
            vT = T;
            vRibbon = vec2(s, side * MARGIN);
            vLook = look;
            vH = h;
            vLength = abs(arc);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static ribbonFragment = /* glsl */`
        uniform sampler2D noiseMap;
        uniform float time;
        uniform float power;
        uniform float dead;
        varying vec2 vRibbon;
        varying vec3 vLook;
        varying float vH;
        varying float vLength;
        varying vec3 vN;
        varying vec3 vT;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            float s = vRibbon.x;
            float across = abs(vRibbon.y);
            #ifdef HOT
                float core = exp(-across * across * 7.0);
                float along = smoothstep(0.0, 0.1, s) * pow(1.0 - s, 1.5);
                float b = core * along * vLook.x * power * (1.0 - dead);
                vec3 color = mix(vec3(0.55, 0.12, 1.5), vec3(1.9, 1.1, 2.2), core * core * (1.0 - s)) * b;
                float alpha = clamp(b * 0.9, 0.0, 1.0);
            #else
                vec2 fiberUv = vec2(s * vLength * 0.16 + vLook.y * 7.0 + time * 0.12, vRibbon.y * 0.16 + vLook.y * 3.0);
                float fiber = texture2D(noiseMap, fiberUv).r * 0.65 + texture2D(noiseMap, fiberUv * vec2(2.0, 3.5) + 0.4).g * 0.35;
                float torn = mix(0.12, 0.62, smoothstep(0.25, 1.0, s)) + 0.55 * dead + 0.25 * (1.0 - vLook.x);
                float body = smoothstep(torn - 0.08, torn + 0.16, fiber + 0.25 * (1.0 - across));
                body *= 1.0 - smoothstep(0.86, 1.0, across);
                body *= smoothstep(0.01, 0.13, s) * (1.0 - smoothstep(0.8, 1.0, s));

                vec3 N = normalize(vN);
                N *= sign(N.y + 1e-4);
                vec3 L = normalize(vec3(-0.6, 0.62, -0.5));
                float diffuse = clamp(dot(N, L) * 0.75 + 0.3, 0.0, 1.0);
                float th = dot(normalize(vT), normalize(L + vec3(0.0, 1.0, 0.0)));
                float silk = pow(max(1.0 - th * th, 0.0), 14.0) * (0.35 + fiber);
                float depth = mix(0.3, 1.0, smoothstep(0.0, 0.8, vH));

                vec3 deep = vec3(0.045, 0.008, 0.14);
                vec3 violet = mix(vec3(0.27, 0.045, 0.74), vec3(0.5, 0.05, 0.62), vLook.z);
                vec3 color = mix(deep, violet, diffuse * (0.35 + 0.9 * fiber)) * depth;
                color += vec3(0.75, 0.4, 1.0) * silk * 0.5 * depth;
                //the lower edge takes the light of the die
                float rim = exp(-pow((vRibbon.y + 0.86) / 0.16, 2.0));
                color += vec3(1.0, 0.26, 1.15) * rim * (0.35 + 0.65 * fiber) * (0.45 + 0.75 * (1.0 - vH)) * power;
                float grey = dot(color, vec3(0.3, 0.5, 0.2));
                color = mix(color, vec3(grey * 0.75, grey * 0.62, grey * 0.85), 0.8 * dead);

                float shadow = 0.34 * (1.0 - smoothstep(0.75, MARGIN, across)) * smoothstep(0.0, 0.12, s) * (1.0 - smoothstep(0.55, 0.95, s)) * (1.0 - dead);
                float solid = body * 0.94 * vLook.x;
                float alpha = solid + shadow * vLook.x * (1.0 - solid);
                color *= solid;
            #endif
            if (alpha < 0.003) discard;
            gl_FragColor = vec4(color, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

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
        uniform float power;
        uniform float dead;
        uniform float open;
        uniform float turn;
        uniform float gust;
        uniform float seed;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            float R = EXTENT * open;
            if (r > R) discard;
            float k = r / R;
            float a = atan(vP.y, vP.x) * turn / 6.2831853;
            float wind = a + 0.55 * log(max(r, 0.05)) + time * 1.1;
            float arms = texture2D(noiseMap, vec2(wind * 2.0, r * 0.12 + time * 0.25 + seed)).r;
            float fine = texture2D(noiseMap, vec2(wind * 5.0, r * 0.22 + time * 0.4 + seed)).g;
            float smoke = arms * 0.65 + fine * 0.35;
            float edge = 1.0 - smoothstep(0.35, 1.0, k + 0.35 * (0.5 - smoke));
            float alpha = edge * (0.55 + 0.45 * smoothstep(0.35, 0.7, smoke)) * 0.9;
            vec3 color = mix(vec3(0.016, 0.004, 0.05), vec3(0.12, 0.016, 0.32), smoothstep(0.42, 0.85, smoke) * (0.4 + 0.6 * k));
            color = mix(color, vec3(0.03, 0.026, 0.036), dead);

            //light that escapes from under the die, bent by the wind
            float bent = a + 0.12 * r;
            float rays = texture2D(noiseMap, vec2(bent * 3.0 + time * 0.45, seed + time * 0.08)).b * 0.6 + texture2D(noiseMap, vec2(bent * 2.0 - time * 0.2, seed * 2.0 - time * 0.12)).r * 0.4;
            rays = smoothstep(0.42, 0.78, rays);
            float reach = exp(-max(r - 0.55, 0.0) * (4.6 - 1.8 * gust)) * (1.0 - smoothstep(0.5, 0.9, k));
            vec3 light = mix(vec3(0.42, 0.05, 0.95), vec3(1.5, 0.75, 1.7), reach * reach * rays) * reach * (0.12 + 1.25 * rays * (0.6 + 0.6 * smoke)) * power * (1.0 - dead);
            color = color * alpha + light;
            alpha = clamp(max(alpha, max(light.r, light.b) * 0.75), 0.0, 1.0) * (1.0 - smoothstep(0.92, 1.0, k));
            gl_FragColor = vec4(color * (1.0 - smoothstep(0.92, 1.0, k)), alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    /**@override init */
    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const [noise, runes, spark, flakes, smoke] = await Promise.all(["blaze_noise.webp", "summoningcircle_runes.webp", "spark.webp", "blaze_flakes.webp", "blaze_smoke.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        noise.wrapS = noise.wrapT = RepeatWrapping;
        //the angle jumps by a turn on one side of the ground, and mipmaps would draw a line there
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;
        for (const texture of [runes, spark, flakes, smoke]) texture.colorSpace = SRGBColorSpace;

        this.geometry = { ground: new PlaneGeometry(2 * this.extent, 2 * this.extent).rotateX(-Math.PI / 2), rune: new PlaneGeometry(1, 1) };
        const ribbon = defines => new ShaderMaterial({
            uniforms: { noiseMap: { value: noise }, time: { value: 0 }, power: { value: 0 }, dead: { value: 0 }, funnel: { value: new Vector4() } },
            defines: { BASE: this.base.toFixed(3), TOP: this.top.toFixed(3), TALL: this.tall.toFixed(3), CLIMB: "0.1", ...defines },
            vertexShader: this.ribbonVertex,
            fragmentShader: this.ribbonFragment,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false,
            side: DoubleSide
        });
        const silk = ribbon({ MARGIN: "1.35", TWIST: "1.0" });
        const hot = ribbon({ MARGIN: "1.0", TWIST: "0.0", HOT: "" });
        hot.userData.glow = true;
        const ground = new ShaderMaterial({
            uniforms: { noiseMap: { value: noise }, time: { value: 0 }, power: { value: 0 }, dead: { value: 0 }, open: { value: 0 }, turn: { value: 1 }, gust: { value: 0 }, seed: { value: 0 } },
            defines: { EXTENT: this.extent.toFixed(3) },
            vertexShader: this.groundVertex,
            fragmentShader: this.groundFragment,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        const basic = (map, blending, options = {}) => new MeshBasicMaterial({ map, transparent: true, blending, depthWrite: false, ...options });
        const light = basic(spark, AdditiveBlending);
        light.userData.glow = true;
        this.materials = {
            silk, hot, ground, light,
            mote: basic(spark, AdditiveBlending),
            rune: basic(runes, NormalBlending, { side: DoubleSide, alphaTest: 0.35 }),
            debris: basic(flakes, NormalBlending),
            ash: basic(smoke, NormalBlending)
        };
    }

    ribbons(material, count, order, make) {
        const Fx = PlayAnimationParticleVortex;
        const geometry = new InstancedBufferGeometry();
        const uv = new Float32Array(Fx.points * 4), index = [];
        for (let i = 0; i < Fx.points; i++) {
            uv.set([i / (Fx.points - 1), 0, i / (Fx.points - 1), 1], i * 4);
            if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
        }
        geometry.setIndex(index);
        geometry.setAttribute("position", new BufferAttribute(new Float32Array(Fx.points * 6), 3));
        geometry.setAttribute("uv", new BufferAttribute(uv, 2));
        geometry.setAttribute("place", new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage));
        geometry.setAttribute("look", new InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
        geometry.instanceCount = 0;
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        mesh.onBeforeRender = () => {
            const uniforms = material.uniforms;
            uniforms.time.value = this.time;
            uniforms.power.value = this.power;
            uniforms.dead.value = this.dead;
            uniforms.funnel.value.set(this.funnel.wide, this.funnel.sway, this.funnel.turn, this.funnel.rise);
            material.uniformsNeedUpdate = true;
        };
        this.pivot.add(mesh);
        const list = Array.from({ length: count }, (_, i) => ({ angle: Math.random() * 2 * Math.PI, seed: Math.random(), tint: Math.random(), h: 0, ...make(i / count) }));
        return { mesh, list };
    }

    /**@override play */
    async play() {
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const Fx = PlayAnimationParticleVortex;
        const { Bezier, ColorOverLife, ConstantValue, Gradient, IntervalValue, ParticleSystem, PiecewiseBezier, PointEmitter, RenderMode, RotationOverLife, SizeOverLife } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        const crowded = Fx.live++ > 2;
        this.counted = true;
        const less = crowded ? 0.55 : 1;
        const M = Fx.materials;
        const random = (a, b) => a + Math.random() * (b - a);
        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const gradient = (colors, alphas) => new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);

        this.holder = holder;
        this.time = 0;
        this.last = performance.now();
        this.tight = this.dicemesh.shape === "d2" ? 0.05 : 0.65;
        this.spin = Math.random() < 0.5 ? -1 : 1;
        this.seed = Math.random();
        this.funnel = { wide: 1, sway: 0, turn: Math.random() * 2 * Math.PI, rise: 0 };
        this.pivot = new Object3D();
        const u = 100 * this.computeScale() * (crowded ? 0.85 : 1);
        this.pivot.scale.setScalar(u);

        this.ground = new Mesh(Fx.geometry.ground, M.ground);
        this.ground.position.y = 0.01;
        this.ground.onBeforeRender = () => {
            const uniforms = M.ground.uniforms;
            uniforms.time.value = this.time;
            uniforms.power.value = this.power;
            uniforms.dead.value = this.dead;
            uniforms.open.value = this.open;
            uniforms.turn.value = this.spin;
            uniforms.gust.value = this.gust;
            uniforms.seed.value = this.seed;
            M.ground.uniformsNeedUpdate = true;
        };
        this.pivot.add(this.ground);

        this.sheets = [
            this.ribbons(M.silk, Math.round(30 * less), 2, at => ({ start: at * 1.25 - 0.05, life: random(0.75, 1.0), from: random(0.6, 1.02), arc: random(1.3, 2.7), width: random(0.1, 0.22), fast: random(0.85, 1.15) })),
            this.ribbons(M.hot, Math.round(22 * less), 3, at => ({ start: 0.15 + at * 1.2, life: random(0.45, 0.75), from: random(0.5, 1.1), arc: random(0.7, 1.7), width: random(0.035, 0.065), fast: random(1.2, 1.6) }))
        ];

        const point = new Vector3(), ahead = new Vector3();
        const ride = (off, from, fast) => ({
            type: "VortexRide",
            initialize: p => {
                p.angle = Math.random() * 2 * Math.PI;
                p.from = random(...from);
                p.off = random(...off);
                p.fast = random(...fast);
                p.speedModifier = 0;
                p.axis ??= new Vector3();
                p.axis.randomDirection();
                this.carry(p, point, ahead);
            },
            update: (p, delta) => {
                p.angle += this.speed(p.age / p.life) * p.fast * delta;
                this.carry(p, point, ahead);
            },
            frameUpdate() {}, reset() {}, clone() { return this; }
        });
        const tumble = new Quaternion();
        const system = settings => new ParticleSystem({ looping: false, autoDestroy: true, shape: new PointEmitter(), startSpeed: new ConstantValue(0), ...settings });
        const burst = (time, count) => [{ time, count: new ConstantValue(Math.round(count * less)), cycle: 1, interval: 0, probability: 1 }];

        const motes = system({
            duration: 1.45,
            startLife: new IntervalValue(0.5, 0.95),
            startSize: new IntervalValue(0.05, 0.11),
            emissionOverTime: curve(30 * less, 80 * less, 80 * less, 20 * less),
            behaviors: [
                ride([0.8, 1.15], [0.5, 1.15], [1, 1.5]),
                new ColorOverLife(gradient([[1.7, 0.9, 2.2, 0], [1.3, 0.35, 2.0, 0.5], [0.7, 0.1, 1.4, 1]], [[0, 0], [1, 0.2], [1, 0.75], [0, 1]]))
            ],
            material: M.mote,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 1.1 / u,
            renderOrder: 3
        });
        const debris = system({
            duration: 1.4,
            startLife: new IntervalValue(0.7, 1.1),
            startSize: new IntervalValue(0.06, 0.13),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startTileIndex: new IntervalValue(0, 4),
            emissionOverTime: new ConstantValue(34 * less),
            behaviors: [
                ride([0.95, 1.3], [0.6, 1.1], [0.8, 1.1]),
                new RotationOverLife(new IntervalValue(-9, 9)),
                new ColorOverLife(gradient([[0.07, 0.03, 0.13, 0], [0.02, 0.01, 0.04, 1]], [[0, 0], [1, 0.2], [1, 0.85], [0, 1]]))
            ],
            material: M.debris,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 2
        });
        const runes = system({
            duration: 1.1,
            startLife: new IntervalValue(0.95, 1.25),
            startSize: new IntervalValue(0.22, 0.3),
            startTileIndex: new IntervalValue(0, 16),
            emissionOverTime: new ConstantValue(9 * less),
            emissionBursts: burst(0.12, 5),
            behaviors: [
                ride([0.85, 1.05], [0.75, 1.05], [0.75, 0.95]),
                {
                    type: "VortexTumble",
                    initialize(p) { p.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2); },
                    update(p, delta) { p.rotation.premultiply(tumble.setFromAxisAngle(p.axis, delta * (2 + 5 * p.age / p.life))); },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new SizeOverLife(curve(1, 1, 0.8, 0.3)),
                new ColorOverLife(gradient([[1.3, 0.5, 1.6, 0], [0.95, 0.14, 1.4, 0.4], [0.2, 0.03, 0.4, 1]], [[0, 0], [1, 0.12], [1, 0.75], [0, 1]]))
            ],
            material: M.rune,
            renderMode: RenderMode.Mesh,
            instancingGeometry: Fx.geometry.rune,
            uTileCount: 4,
            vTileCount: 4,
            renderOrder: 4
        });
        const ash = system({
            duration: Fx.gone,
            startLife: new IntervalValue(0.5, 0.8),
            startSize: new IntervalValue(0.45, 0.7),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: burst(Fx.gone - 0.34, 14),
            behaviors: [
                {
                    type: "VortexAsh",
                    initialize: p => {
                        const a = Math.random() * 2 * Math.PI, r = random(0.35, 0.6);
                        p.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
                        const out = random(0.5, 1.0), around = this.spin * random(0.4, 0.8);
                        p.velocity.set(Math.cos(a) * out - Math.sin(a) * around, 0, Math.sin(a) * out + Math.cos(a) * around);
                    },
                    update(p, delta) { p.velocity.multiplyScalar(Math.pow(0.12, delta)); },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new RotationOverLife(new IntervalValue(-1.5, 1.5)),
                new SizeOverLife(curve(0.6, 1.1, 1.3, 1.4)),
                new ColorOverLife(gradient([[0.1, 0.07, 0.14, 0], [0.05, 0.04, 0.06, 1]], [[0, 0], [0.55, 0.15], [0.3, 0.5], [0, 1]]))
            ],
            material: M.ash,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const thrown = system({
            duration: Fx.fail + 0.15,
            startLife: new IntervalValue(0.45, 0.85),
            startSize: new IntervalValue(0.07, 0.15),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [...burst(Fx.gusts[0], 16), ...burst(Fx.gusts[1], 20), ...burst(Fx.gusts[3], 10), ...burst(Fx.fail + 0.1, 30)],
            behaviors: [
                {
                    type: "VortexThrown",
                    initialize: p => {
                        const angle = Math.random() * 2 * Math.PI, h = random(0.1, 0.9);
                        Fx.wall(point, this.funnel, angle, h);
                        p.position.copy(point);
                        const out = random(0.4, 1.2), around = this.spin * random(1.5, 2.8);
                        p.velocity.set(Math.cos(angle) * out - Math.sin(angle) * around, random(0.5, 2.5), Math.sin(angle) * out + Math.cos(angle) * around);
                    },
                    update(p, delta) {
                        p.velocity.multiplyScalar(Math.pow(0.16, delta));
                        p.velocity.y -= 9 * delta;
                        if (p.position.y < 0.05 && p.velocity.y < 0) p.velocity.y *= -0.45;
                    },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new SizeOverLife(curve(1, 0.95, 0.7, 0.2)),
                new ColorOverLife(gradient([[1.8, 0.8, 2.0, 0], [1.2, 0.2, 1.6, 0.35], [0.45, 0.05, 0.85, 1]], [[1, 0], [1, 0.6], [0, 1]]))
            ],
            material: crowded ? M.mote : M.light,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 1.6 / u,
            renderOrder: 3
        });
        this.systems = [ash, debris, runes, motes, thrown];
        for (const { emitter } of this.systems) this.pivot.add(emitter);
        this.shape(0);
        for (const system of this.systems) renderer.addSystem(system);
        this.box.scene.add(this.pivot);
        this.playSound(Fx.sound);
    }

    speed(k) {
        return this.spin * (5 + 8 * k * k) * (1 - 0.35 * this.dead);
    }

    carry(p, point, ahead) {
        const Fx = PlayAnimationParticleVortex;
        const k = Math.min(p.age / p.life, 1);
        const h = p.from * (1 - k ** 1.6);
        Fx.wall(point, this.funnel, p.angle, h);
        Fx.wall(ahead, this.funnel, p.angle + this.speed(k) * 0.01, h);
        p.position.set(point.x * p.off, point.y, point.z * p.off);
        p.velocity.copy(ahead).sub(point).multiplyScalar(100);
    }

    shape(delta) {
        const Fx = PlayAnimationParticleVortex;
        const smooth = Fx.smooth, t = this.time;
        this.gust = 0;
        for (const at of Fx.gusts) if (t > at - 0.05) this.gust = Math.max(this.gust, smooth(at - 0.05, at, t) * Math.exp(-(Math.max(t - at, 0)) * 7));
        this.dead = smooth(Fx.fail, Fx.fail + 0.55, t);
        const drained = smooth(Fx.fail + 0.1, Fx.gone, t);
        this.power = smooth(0.1, 0.62, t) * (0.65 + 0.7 * this.gust);
        this.open = smooth(-0.1, 0.55, t) * (1 - 0.95 * smooth(Fx.fail + 0.2, Fx.gone, t));
        const funnel = this.funnel;
        funnel.wide = (1.3 - 0.3 * smooth(0, 0.62, t)) * (1 + 0.07 * this.gust) * (1 - this.tight * drained);
        funnel.rise = (0.35 + 0.65 * smooth(0, 0.62, t)) * (1 - 0.85 * drained);
        funnel.sway = (0.3 + 0.24 * smooth(0.5, Fx.fail + 0.4, t)) * smooth(0, 0.4, t) * (1 - drained);
        funnel.turn += this.spin * (1.6 + 2.2 * this.dead) * delta;

        for (const { mesh, list } of this.sheets) {
            const { place, look } = mesh.geometry.attributes;
            const live = [];
            for (const ribbon of list) {
                const k = (t - ribbon.start) / ribbon.life;
                if (k < 0 || k > 1) continue;
                ribbon.k = k;
                ribbon.angle += this.speed(k) * ribbon.fast * delta;
                ribbon.h = ribbon.from * (1 - k ** 1.5);
                live.push(ribbon);
            }
            live.sort((a, b) => a.h - b.h);
            live.forEach((ribbon, i) => {
                const { k } = ribbon;
                place.setXYZW(i, ribbon.angle, ribbon.h, this.spin * ribbon.arc * (0.5 + 0.5 * smooth(0, 0.35, k)), ribbon.width * (1 - 0.45 * k));
                look.setXYZ(i, smooth(0, 0.22, k) * (1 - smooth(0.78, 1, k)), ribbon.seed, ribbon.tint);
            });
            mesh.geometry.instanceCount = live.length;
            mesh.visible = live.length > 0;
            place.needsUpdate = look.needsUpdate = true;
        }
        this.ground.visible = t < Fx.gone;
        this.pivot.position.set(this.holder.position.x, 0, this.holder.position.z);
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.time += delta;
        this.last = now;
        if (this.time > PlayAnimationParticleVortex.gone && !this.systems.some(system => system.emitter.parent)) this.destroy();
        else this.shape(delta);
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationParticleVortex.live--;
        for (const system of this.systems ?? []) system.dispose();
        for (const { mesh } of this.sheets ?? []) mesh.geometry.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
