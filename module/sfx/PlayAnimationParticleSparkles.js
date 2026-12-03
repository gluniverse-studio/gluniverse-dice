import { AdditiveBlending, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, Vector2 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleSparkles extends DiceSFX {
    static id = "PlayAnimationParticleSparkles";
    static specialEffectName = "DICESONICE.PlayAnimationParticleSparkles";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleSparkles.webp";
    static sound = "modules/dice-so-nice/sfx/sounds/sparkles.mp3";
    //seconds
    static duration = 3.5;
    static spread = 0.7;
    //in die sizes, from the die's center
    static reach = 1.0;
    static extent = 2.2;
    //the wind blows to the right and a bit up on the screen
    static wind = [0.86, -0.51];
    static noise = null;
    static geometry = null;
    static materials = null;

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

    static fragmentShader = /* glsl */`
        uniform sampler2D noiseMap;
        uniform float time;
        uniform float glowPass;
        uniform vec2 seed;
        uniform vec2 wind;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        vec3 fire(float h) {
            vec3 c = vec3(0.4, 0.02, 0.0) * smoothstep(0.0, 0.3, h);
            c = mix(c, vec3(1.1, 0.22, 0.01), smoothstep(0.25, 0.55, h));
            c = mix(c, vec3(1.6, 0.75, 0.1), smoothstep(0.5, 0.85, h));
            return mix(c, vec3(2.0, 1.6, 0.8), smoothstep(0.85, 1.2, h));
        }

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            float turn = atan(vP.y, vP.x) / 6.2831853;
            vec3 n = texture2D(noiseMap, vP * 0.2 + seed).rgb;
            float spread = 1.0 - pow(1.0 - clamp(time / SPREAD, 0.0, 1.0), 3.0);
            //distance behind the front of the fire, made uneven by the noise
            float a = 0.3 + REACH * spread - (r + (n.r - 0.5) * 0.7);
            if (a < -0.32 && r > 1.2) discard;
            vec3 m = texture2D(noiseMap, vP * 0.33 + seed.yx * 3.1).rgb;

            //the noise is read around the die, so a full turn has to contain a whole number of tiles
            float f1 = texture2D(noiseMap, vec2(turn * 7.0, r * 0.6 - time * 1.2) + seed.yx).r;
            float f2 = texture2D(noiseMap, vec2(turn * 12.0 + time * 0.15, r * 0.9 - time * 0.8) + seed * 1.7).g;
            float band = smoothstep(-0.22, 0.0, a) * exp(-max(a, 0.0) * 4.0);
            float burning = smoothstep(0.0, 0.04, time) * (1.0 - smoothstep(0.6, 1.5, time));
            float h = band * burning * ((f1 * 0.8 + f2 * 0.4) * 1.8 - 0.7);
            float edge = exp(-a * a / 0.003) * (1.0 - smoothstep(1.0, 2.0, time)) * (0.45 + 0.5 * f1);
            h = max(h, edge * 0.8);

            float dissolve = smoothstep(2.5, 3.45, time) * 1.3;
            float keep = smoothstep(dissolve - 0.25, dissolve, m.r * 0.5 + n.r * 0.5 + dot(vP, wind) * 0.12 + 0.15);
            float crack = 1.0 - smoothstep(0.03, 0.3, texture2D(noiseMap, vP * 0.22 + seed * 2.3).b);
            float flick = 0.75 + 0.25 * texture2D(noiseMap, vP * 0.4 + vec2(0.42, 0.34) * time).g;
            float warm = smoothstep(0.05, 0.3, a) * (1.0 - smoothstep(1.2, 2.3, time)) * (1.0 - 0.4 * smoothstep(0.8, 1.6, r));
            float halo = (1.0 - smoothstep(0.7, 1.15, r)) * 0.3 * (1.0 - smoothstep(1.5, 2.5, time)) * (0.6 + 0.4 * m.r);
            h = max(h, max(crack * warm * (0.35 + 0.3 * m.r), halo) * flick * keep);

            float charred = smoothstep(-0.03, 0.15, a);
            float ash = max(smoothstep(1.7, 2.4, time) * 0.75, smoothstep(0.6, 0.85, n.g) * smoothstep(0.3, 0.8, a));
            vec3 charC = mix(vec3(0.02, 0.014, 0.011), vec3(0.17, 0.16, 0.15) * (0.55 + 0.6 * m.g), ash);
            float charA = charred * (0.9 - 0.15 * smoothstep(1.7, 2.5, time)) * keep;
            float brownA = smoothstep(-0.3, 0.0, a) * (1.0 - charred) * 0.45 * keep;
            float baseA = charA + brownA;
            vec3 base = charC * charA + vec3(0.06, 0.02, 0.005) * brownA;

            h = max(h, 0.0);
            vec3 glow = fire(h);
            float fireA = clamp(h * 1.2, 0.0, 0.8);
            gl_FragColor = vec4(base * (1.0 - fireA) + glow, baseA + fireA * (1.0 - baseA));
            if (glowPass > 0.5) gl_FragColor = vec4(glow * smoothstep(0.6, 1.0, h) * 0.25, 0.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    /**@override init */
    static async init() {
        const Blaze = PlayAnimationParticleSparkles;
        const texture = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const [noise, ember, smoke, flakes, glints] = await Promise.all(["blaze_noise.webp", "blaze_ember.webp", "blaze_smoke.webp", "blaze_flakes.webp", "blaze_stick.webp"].map(texture));
        noise.wrapS = noise.wrapT = RepeatWrapping;
        //the noise is read around the die and with mipmaps we would see a seam where the turn ends
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;
        Blaze.noise = noise;
        Blaze.geometry = new PlaneGeometry(2 * Blaze.extent, 2 * Blaze.extent).rotateX(-Math.PI / 2);
        const additive = (map, glow = true) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        Blaze.materials = { ember: additive(ember), glints: additive(glints), smoke: normal(smoke), flakes: normal(flakes), ground: Blaze.groundMaterial() };
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(Blaze.sound);
        }.bind(this));
    }

    static groundMaterial() {
        const Blaze = PlayAnimationParticleSparkles;
        const material = new ShaderMaterial({
            uniforms: {
                noiseMap: { value: Blaze.noise },
                time: { value: 0 },
                glowPass: { value: 0 },
                seed: { value: new Vector2() },
                wind: { value: new Vector2(...Blaze.wind) }
            },
            defines: { SPREAD: Blaze.spread.toFixed(3), REACH: Blaze.reach.toFixed(3) },
            vertexShader: Blaze.vertexShader,
            fragmentShader: Blaze.fragmentShader,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        material.userData.glow = true;
        return material;
    }

    /**@override play */
    async play() {
        const { ApplyForce, Bezier, CircleEmitter, ColorOverLife, ColorRange, ConstantValue, Gradient, IntervalValue, LimitSpeedOverLife, Noise, ParticleSystem, PiecewiseBezier, PointEmitter, RenderMode, RotationOverLife, SizeOverLife, Vector3, Vector4 } = await import('dice-so-nice-quarks');
        const Blaze = PlayAnimationParticleSparkles;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        const at = this.hit?.position ?? this.dicemesh.parent.position;
        const lift = 0.004;

        const ground = Blaze.materials.ground;
        this.ground = new Mesh(Blaze.geometry, ground);
        this.ground.position.set(at.x, 0.001, at.z);
        this.ground.scale.setScalar(u);
        const bloom = game.dice3d?.uniforms?.globalBloom;
        const seed = new Vector2(Math.random(), Math.random());
        //without realistic lighting there is no glow pass and globalBloom stays at 1
        const realistic = this.box.dicefactory.realisticLighting;
        //the fires share one material, and three.js only sends the uniforms of a material again when uniformsNeedUpdate is set
        this.ground.onBeforeRender = () => {
            ground.uniforms.time.value = this.time;
            ground.uniforms.seed.value = seed;
            ground.uniforms.glowPass.value = realistic && bloom ? bloom.value : 0;
            ground.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.ground);

        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const late = (start, a, b, c, d) => new PiecewiseBezier([[new Bezier(0, 0, 0, 0), 0], [new Bezier(a, b, c, d), start]]);
        const gradient = (colors, alphas) => new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
        const up = new Vector3(0, 1, 0);
        const wind = new Vector3(Blaze.wind[0], 0, Blaze.wind[1]);
        this.fronts = [];
        const ring = (thickness, follow, inner = 0) => {
            const shape = new CircleEmitter({ radius: 0.3 * u, thickness });
            shape.follow = follow;
            shape.inner = inner;
            this.fronts.push(shape);
            return shape;
        };
        const flash = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.4),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(2.6 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SizeOverLife(curve(0.5, 1, 1.1, 1.15)),
                new ColorOverLife(gradient([[1.7, 1, 0.35, 0], [1.2, 0.3, 0.03, 0.5], [0.5, 0.06, 0, 1]], [[0.9, 0], [0.3, 0.4], [0, 1]]))
            ],
            material: Blaze.materials.ember,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const sparks = new ParticleSystem({
            duration: 0.9,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(0, 1),
            startLife: new IntervalValue(0.3, 0.65),
            startSpeed: new IntervalValue(1 * u, 2.6 * u),
            startSize: new IntervalValue(0.035 * u, 0.055 * u),
            emissionOverTime: curve(60, 35, 15, 0),
            emissionBursts: [{ time: 0, count: new ConstantValue(16), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new LimitSpeedOverLife(curve(2.6 * u, 1.6 * u, 0.7 * u, 0.2 * u), 0.2),
                new Noise(new ConstantValue(6), new ConstantValue(0.25 * u)),
                new ColorOverLife(gradient([[3, 2.2, 1, 0], [2.4, 0.8, 0.12, 0.4], [1.2, 0.2, 0.02, 1]], [[1, 0], [1, 0.6], [0, 1]]))
            ],
            material: Blaze.materials.ember,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 3 / u,
            renderOrder: 1
        });
        const embers = new ParticleSystem({
            duration: 1.6,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(1, 0.95),
            startLife: new IntervalValue(0.8, 1.5),
            startSpeed: new IntervalValue(0.05 * u, 0.3 * u),
            startSize: new IntervalValue(0.045 * u, 0.09 * u),
            emissionOverTime: curve(40, 30, 15, 0),
            behaviors: [
                new ApplyForce(up, new ConstantValue(0.8 * u)),
                new ApplyForce(wind, new ConstantValue(0.5 * u)),
                new Noise(new ConstantValue(1.5), new ConstantValue(0.25 * u)),
                new SizeOverLife(curve(0.6, 1, 0.9, 0.4)),
                new ColorOverLife(gradient([[2.6, 1.4, 0.3, 0], [2, 0.5, 0.05, 0.4], [0.9, 0.12, 0.01, 1]], [[0, 0], [1, 0.1], [0.8, 0.7], [0, 1]]))
            ],
            material: Blaze.materials.ember,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const smoke = new ParticleSystem({
            duration: 1.5,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(0.4, 0.85),
            startLife: new IntervalValue(1.1, 1.6),
            startSpeed: new IntervalValue(0.1 * u, 0.3 * u),
            startSize: new IntervalValue(0.6 * u, 0.9 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionOverTime: late(0.1, 6, 12, 10, 4),
            behaviors: [
                new ApplyForce(up, new ConstantValue(0.5 * u)),
                new ApplyForce(wind, new ConstantValue(0.6 * u)),
                new RotationOverLife(new IntervalValue(-0.8, 0.8)),
                new SizeOverLife(curve(0.7, 1.1, 1.4, 1.7)),
                new ColorOverLife(gradient([[0.3, 0.27, 0.25, 0], [0.18, 0.17, 0.17, 1]], [[0, 0], [0.3, 0.25], [0, 1]]))
            ],
            material: Blaze.materials.smoke,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const ashes = new ParticleSystem({
            duration: 3.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: (0.3 + Blaze.reach) * u, thickness: 0.6 }),
            startLife: new IntervalValue(0.4, 0.7),
            startSpeed: new IntervalValue(0, 0.2 * u),
            startSize: new IntervalValue(0.09 * u, 0.17 * u),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startTileIndex: new IntervalValue(0, 4),
            emissionOverTime: late(2.5 / 3.1, 60, 100, 60, 10),
            behaviors: [
                new ApplyForce(up, new ConstantValue(1.2 * u)),
                new ApplyForce(wind, new ConstantValue(2.2 * u)),
                new Noise(new ConstantValue(2), new ConstantValue(0.35 * u)),
                new RotationOverLife(new IntervalValue(-6, 6)),
                new ColorOverLife(gradient([[1.8, 0.55, 0.1, 0], [0.9, 0.2, 0.04, 0.2], [0.26, 0.25, 0.23, 0.45], [0.22, 0.21, 0.2, 1]], [[0, 0], [0.9, 0.1], [0.75, 0.6], [0, 1]]))
            ],
            material: Blaze.materials.flakes,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 1
        });
        const camera = this.box.camera;
        const kick = (size, mass) => (Math.random() * 2 - 1) * size / mass;
        const drift = {
            type: 'BlazeDrift',
            initialize(particle) { particle.mass = 0.3 + 0.7 * Math.random(); },
            update(particle, delta) {
                if (!(delta > 0)) return;
                const { velocity, mass } = particle;
                if (Math.random() < 10 * delta) {
                    velocity.x += kick(0.075 * u, mass);
                    velocity.y += kick(0.038 * u, mass);
                    velocity.z += kick(0.075 * u, mass);
                }
                velocity.y += 0.45 * u / mass * delta;
                velocity.multiplyScalar(0.7 ** delta);
                //the velocity as the camera sees it, to turn the stick along it
                const e = camera.matrixWorldInverse.elements;
                const sx = e[0] * velocity.x + e[4] * velocity.y + e[8] * velocity.z;
                const sy = e[1] * velocity.x + e[5] * velocity.y + e[9] * velocity.z;
                if (sx * sx + sy * sy > 1e-10) {
                    let turn = Math.atan2(sy, sx) - particle.rotation;
                    turn -= Math.round(turn / Math.PI) * Math.PI;
                    particle.rotation += turn * Math.min(1, 6 * delta);
                }
                if (particle.position.y < lift) {
                    particle.position.y = lift;
                    velocity.y = Math.max(velocity.y, 0);
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const glints = new ParticleSystem({
            duration: 0.6,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: ring(0.5, 0.95, 0.75 * u),
            startLife: new IntervalValue(1, 3),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.2 * u, 0.35 * u),
            startColor: new ColorRange(new Vector4(0.6, 0.05, 0.01, 1), new Vector4(1, 0.35, 0.04, 1)),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            emissionOverTime: curve(250, 1300, 700, 100),
            emissionBursts: [{ time: 0.2, count: new IntervalValue(0, 90), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                drift,
                new SizeOverLife(curve(1, 5 / 6, 4 / 6, 0.5)),
                new ColorOverLife(gradient([[1, 1, 1, 0], [0.6, 0.6, 0.6, 1]], [[1, 0], [0, 1]]))
            ],
            material: Blaze.materials.glints,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.systems = [smoke, ashes, flash, glints, sparks, embers];
        this.pivot = new Object3D();
        this.pivot.position.set(at.x, lift, at.z);
        //the engine's circle is in the emitter's xy plane
        this.pivot.rotation.x = -Math.PI / 2;
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.time = 0;
        this.last = performance.now();

        foundry.audio.AudioHelper.play({
            src: Blaze.sound,
            volume: this.volume
        }, false);
    }

    render() {
        const Blaze = PlayAnimationParticleSparkles;
        const now = performance.now();
        //the particle engine never advances more than 0.1s in one update
        //so we do the same for the fire
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        if (t > Blaze.duration && !this.systems.some(system => system.emitter.parent)) {
            this.destroy();
            return;
        }
        this.ground.visible = t < Blaze.duration;
        const spread = 1 - (1 - Math.min(t / Blaze.spread, 1)) ** 3;
        const radius = (0.3 + Blaze.reach * spread) * this.unit;
        for (const shape of this.fronts) {
            shape.radius = radius * shape.follow;
            if (shape.inner) {
                shape.radius = Math.max(shape.radius, shape.inner / 0.8);
                shape.thickness = 1 - shape.inner / shape.radius;
            }
        }
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        this.box.scene.remove(this.pivot, this.ground);
        this.destroyed = true;
    }
}
