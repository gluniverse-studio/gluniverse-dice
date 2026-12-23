import { AdditiveBlending, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector2, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationFrostBloom extends DiceSFX {
    static id = "PlayAnimationFrostBloom";
    static specialEffectName = "DICESONICE.PlayAnimationFrostBloom";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationFrostBloom.webp";
    static moments = ["result"];
    static sound = "modules/dice-so-nice/sfx/sounds/frostbloom.mp3";
    static geometry = null;
    static materials = null;
    static live = new Set();
    static DURATION = 2.35;

    static vertexShader = /* glsl */`
    varying vec2 vUv;
    varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vUv = uv;
        vLocal = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static fragmentShader = /* glsl */`
    uniform sampler2D frostMap;
    uniform sampler2D noiseMap;
    uniform float time;
    uniform vec2 seed;
    varying vec2 vUv;
    varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vLocal);
        if (r > 1.0) discard;

        vec3 f = texture2D(frostMap, vUv).rgb;
        vec3 n = texture2D(noiseMap, vLocal * 0.45 + seed).rgb;
        vec3 m = texture2D(noiseMap, vLocal * 1.15 + seed.yx).rgb;

        float spread = 1.0 - pow(1.0 - clamp(time / 0.26, 0.0, 1.0), 3.0);
        float front = spread * (0.48 + 0.36 * f.g + 0.16 * n.r);
        float inside = smoothstep(front + 0.04, front - 0.06, r);

        //melts from the outer needles inward
        float melt = clamp((time - 1.35) / 0.92, 0.0, 1.0) * 1.28;
        float hold = (1.0 - r * 0.72) * 0.52 + f.r * 0.30 + n.g * 0.28 + m.b * 0.12;
        float keep = smoothstep(melt - 0.14, melt, hold);
        float wet = smoothstep(melt - 0.42, melt - 0.08, hold) * (1.0 - keep) * inside * (1.0 - smoothstep(0.95, 1.28, melt));

        vec3 iceCol = mix(vec3(0.09, 0.24, 0.48), vec3(0.32, 0.56, 0.82), smoothstep(0.2, 0.8, m.r * 0.55 + n.b * 0.45));
        float baseA = (0.28 + 0.24 * f.g) * (1.0 - smoothstep(0.65, 1.0, r));

        float needles = smoothstep(0.18, 0.78, f.r) * (0.65 + 0.35 * m.g);
        float cracks = smoothstep(0.18, 0.75, f.b);
        float edge = exp(-pow((r - front + 0.025) / 0.032, 2.0)) * inside * (1.0 - smoothstep(0.55, 1.2, time)) * (0.6 + 0.4 * f.g);
        float sheen = pow(max(0.0, sin(dot(vLocal, vec2(0.75, 0.65)) * 3.5 - time * 2.6 + n.b * 2.5)), 9.0) * (1.0 - smoothstep(0.5, 0.95, r));

        vec3 col = iceCol;
        float a = baseA;
        col = mix(col, vec3(0.90, 0.96, 1.0), needles * 0.92);
        a += needles * 0.72 * (1.0 - a);
        col = mix(col, vec3(0.94, 0.98, 1.0), cracks * 0.95);
        a += cracks * 0.55 * (1.0 - a);
        col = mix(col, vec3(0.96, 0.99, 1.0), edge * 0.9);
        a += edge * 0.65 * (1.0 - a);
        col += vec3(0.45, 0.58, 0.72) * sheen;
        a += sheen * 0.32 * (1.0 - a);

        float cover = inside * keep;
        float wetA = wet * 0.22;
        float alpha = cover * a + wetA * (1.0 - cover);
        if (alpha < 0.004) discard;
        vec3 outCol = (col * cover * a + vec3(0.11, 0.16, 0.24) * wetA * (1.0 - cover)) / alpha;
        gl_FragColor = vec4(outCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const load = async (url, srgb = true) => {
            const t = await this.loadAsset(DiceSFXManager.TextureLoader, url);
            if (srgb) t.colorSpace = SRGBColorSpace;
            return t;
        };
        const [frost, shards, glint, smoke, noise] = await Promise.all([
            load("modules/dice-so-nice/sfx/textures/frostbloom_frost.webp", false),
            load("modules/dice-so-nice/sfx/textures/frostbloom_shards.webp", true),
            load("modules/dice-so-nice/sfx/textures/frostbloom_glint.webp", true),
            load("modules/dice-so-nice/sfx/textures/blaze_smoke.webp", true),
            load("modules/dice-so-nice/sfx/textures/blaze_noise.webp", false)
        ]);
        noise.wrapS = noise.wrapT = RepeatWrapping;
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;
        this.geometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        const additive = (map, glow) => {
            const mat = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glow;
            return mat;
        };
        this.materials = {
            shards: normal(shards),
            mist: normal(smoke),
            glintGlow: additive(glint, true),
            glintPlain: additive(glint, false),
            ground: new ShaderMaterial({
                uniforms: {
                    frostMap: { value: frost },
                    noiseMap: { value: noise },
                    time: { value: 0 },
                    seed: { value: new Vector2() }
                },
                vertexShader: this.vertexShader,
                fragmentShader: this.fragmentShader,
                transparent: true,
                depthWrite: false
            })
        };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { CircleEmitter, ColorOverLife, ColorRange, ConstantValue, IntervalValue, ParticleSystem, RenderMode, RotationOverLife, SizeOverLife } = quarks;
        const Fx = PlayAnimationFrostBloom;
        Fx.live.add(this);
        const renderer = await this.particleRenderer();
        const crowded = Fx.live.size > 3;
        const u = 100 * this.computeScale();
        const at = this.dicemesh.parent.position;
        const reach = (crowded ? 1.55 : 2.05) * u;
        const many = n => Math.max(1, Math.round(crowded ? n * 0.5 : n));

        this.seed = new Vector2(Math.random(), Math.random());
        const groundMat = Fx.materials.ground;
        this.ground = new Mesh(Fx.geometry, groundMat);
        this.ground.position.set(at.x, 0.0025, at.z);
        this.ground.rotation.y = Math.random() * Math.PI * 2;
        this.ground.scale.setScalar(reach);
        this.ground.renderOrder = 1;
        //the grounds share one material, and three.js only sends the uniforms of a material again when uniformsNeedUpdate is set
        this.ground.onBeforeRender = () => {
            groundMat.uniforms.time.value = this.time;
            groundMat.uniforms.seed.value = this.seed;
            groundMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.ground);

        const skitter = {
            type: "FrostSkitter",
            initialize(p) {
                const a = Math.random() * Math.PI * 2;
                const spd = p.startSpeed;
                p.velocity.set(Math.cos(a) * spd, (0.45 + 0.55 * Math.random()) * spd * 0.45, Math.sin(a) * spd);
            },
            update(p, delta) {
                p.velocity.y -= 10 * u * delta;
                p.velocity.x *= 0.25 ** delta;
                p.velocity.z *= 0.25 ** delta;
                if (p.position.y < 0.04 * u) {
                    p.position.y = 0.04 * u;
                    p.velocity.y = Math.abs(p.velocity.y) * 0.22;
                }
            },
            frameUpdate() {}, reset() {}, clone() { return this; }
        };

        const shards = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: 0.48 * u, thickness: 0.5 }),
            startLife: new IntervalValue(0.65, 1.15),
            startSpeed: new IntervalValue(1.8 * u, 3.8 * u),
            startSize: new IntervalValue(0.16 * u, 0.30 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startTileIndex: new IntervalValue(0, 4),
            uTileCount: 2,
            vTileCount: 2,
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(many(24)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                skitter,
                new RotationOverLife(new IntervalValue(-7, 7)),
                new SizeOverLife(Fx.curve(quarks, 0.85, 1.0, 0.8, 0.2)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.95, 0.98, 1, 0.6], [0.85, 0.95, 1, 1]], [[0.95, 0], [0.95, 0.55], [0, 1]]))
            ],
            material: Fx.materials.shards,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        const glints = new ParticleSystem({
            duration: 1.25,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: reach * 0.78, thickness: 0.8 }),
            startLife: new IntervalValue(0.32, 0.58),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.22 * u, 0.42 * u),
            startRotation: new IntervalValue(-0.35, 0.35),
            startColor: new ColorRange(new Vector4(0.75, 0.92, 1.35, 1), new Vector4(1.15, 1.28, 1.5, 1)),
            emissionOverTime: new ConstantValue(many(15)),
            emissionBursts: [{ time: 0.08, count: new ConstantValue(many(8)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SizeOverLife(Fx.curve(quarks, 0, 1.0, 0.9, 0)),
                new ColorOverLife(Fx.gradient(quarks, [[1.2, 1.25, 1.4, 0], [0.9, 1.0, 1.2, 1]], [[0, 0], [1, 0.3], [0, 1]]))
            ],
            material: crowded ? Fx.materials.glintPlain : Fx.materials.glintGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 4
        });

        const mist = new ParticleSystem({
            duration: 0.25,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: 0.55 * u, thickness: 0.6 }),
            startLife: new IntervalValue(0.85, 1.35),
            startSpeed: new IntervalValue(0.6 * u, 1.4 * u),
            startSize: new IntervalValue(0.55 * u, 0.95 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            startColor: new ColorRange(new Vector4(0.75, 0.90, 1.0, 1), new Vector4(0.90, 0.97, 1.0, 1)),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(many(8)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new RotationOverLife(new IntervalValue(-0.7, 0.7)),
                new SizeOverLife(Fx.curve(quarks, 0.5, 1.0, 1.35, 1.6)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.85, 0.92, 1, 1]], [[0, 0], [crowded ? 0.14 : 0.24, 0.2], [0, 1]]))
            ],
            material: Fx.materials.mist,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });

        this.systems = [mist, shards, glints];
        this.pivot = new Object3D();
        this.pivot.position.set(at.x, 0.08 * u, at.z);
        this.pivot.rotation.x = -Math.PI / 2;
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationFrostBloom.sound);
    }

    render() {
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.ground.visible = this.time < PlayAnimationFrostBloom.DURATION;
        if (this.time > PlayAnimationFrostBloom.DURATION && this.systems.every(s => !s.emitter.parent || s.particleNum === 0)) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationFrostBloom.live.delete(this);
        for (const s of this.systems ?? []) s.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        if (this.ground) this.box.scene.remove(this.ground);
        this.destroyed = true;
    }
}
