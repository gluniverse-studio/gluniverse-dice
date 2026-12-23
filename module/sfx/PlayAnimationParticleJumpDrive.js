import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleJumpDrive extends DiceSFX {
    static id = "PlayAnimationParticleJumpDrive";
    static specialEffectName = "DICESONICE.PlayAnimationParticleJumpDrive";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleJumpDrive.webp";
    static moments = ["disappear"];
    static chargeTime = 0.29;
    static jumpEnd = 0.42;
    static boltStart = 0.27;
    static boltDuration = 0.34;
    static sound = "modules/dice-so-nice/sfx/sounds/jumpdrive.mp3";
    static materials = null;
    static boltGeometry = null;
    static boltMaterial = null;
    static active = 0;
    static chargeEmissive = new Color(0.14, 0.72, 1.45);
    static chargeColor = new Color(0.32, 0.58, 0.92);

    static boltVertexShader = /* glsl */`
        varying vec2 vUv;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static boltFragmentShader = /* glsl */`
        uniform float progress;
        uniform float seed;
        varying vec2 vUv;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            if (progress <= 0.0 || progress >= 1.0) discard;
            //u: 0 at the tail behind the die, 1 at the tip; v: 0 in the middle, 1 at the sides
            float u = vUv.x;
            float v = abs(vUv.y * 2.0 - 1.0);

            float lead = smoothstep(0.0, 0.26, progress) * 0.92;
            float trail = smoothstep(0.14, 0.96, progress) * 0.92;
            float pinch = mix(1.0, 0.10, smoothstep(0.20, 1.0, progress));

            //fade before the quad edges (u = 0 and u = 1) so no hard polygon edge shows
            float edgeSafe = smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.84, 1.0, u));
            float body = smoothstep(trail - 0.08, trail + 0.14, u) * (1.0 - smoothstep(lead - 0.10, lead + 0.04, u)) * edgeSafe;
            float taper = smoothstep(0.0, 0.32, u) * (1.0 - smoothstep(0.58, 0.96, u) * 0.78);
            float halfW = max(0.015, taper * pinch);

            float core = exp(-pow(v / (halfW * 0.18), 2.0));
            float rails = exp(-pow((v - halfW * 0.36) / (halfW * 0.14), 2.0)) * 0.85;
            float sheath = exp(-pow(v / (halfW * 0.75), 2.0)) * (0.85 + 0.15 * sin(v * 18.0 + seed * 12.0 - progress * 28.0));
            float headFlash = exp(-pow((u - lead + 0.04) / 0.12, 2.0)) * exp(-pow(v / (halfW * 0.34), 2.0));

            float fade = (1.0 - smoothstep(0.52, 1.0, progress)) * smoothstep(0.0, 0.06, progress);
            vec3 coreCol = vec3(1.9, 2.2, 2.5) * (core * 1.25 + headFlash * 1.45);
            vec3 cyanCol = vec3(0.22, 0.85, 1.85) * (rails + sheath * 0.65);
            vec3 violetCol = vec3(0.42, 0.18, 1.35) * sheath * 0.42 * (1.0 - u * 0.6);
            vec3 c = (coreCol + cyanCol + violetCol) * body * fade;

            //the board is see-through: the alpha follows the brightest channel so the edges never darken the map
            float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
            if (a < 0.004) discard;
            gl_FragColor = vec4(c, a);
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

    static behavior(initialize, update = () => {}) {
        return { type: "JumpDriveBehavior", initialize, update, frameUpdate() {}, reset() {}, clone() { return this; } };
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationParticleJumpDrive.sound));
        const load = async name => {
            const tex = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            tex.colorSpace = SRGBColorSpace;
            return tex;
        };
        const [glow, spark, flare, ring, star] = await Promise.all([
            load("glow.webp"),
            load("spark.webp"),
            load("deflector_flare.webp"),
            load("supernova_ring.webp"),
            load("supernova_star.webp")
        ]);
        const additive = (map, glows) => {
            const mat = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glows;
            return mat;
        };
        this.materials = {
            glow: additive(glow, false),
            coreGlow: additive(glow, true),
            sparkGlow: additive(spark, true),
            sparkPlain: additive(spark, false),
            flareGlow: additive(flare, true),
            flarePlain: additive(flare, false),
            ring: additive(ring, false),
            starGlow: additive(star, true),
            starPlain: additive(star, false)
        };
        this.boltGeometry = new PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateX(-Math.PI / 2);
        this.boltMaterial = new ShaderMaterial({
            uniforms: {
                progress: { value: 0 },
                seed: { value: 0 }
            },
            vertexShader: this.boltVertexShader,
            fragmentShader: this.boltFragmentShader,
            transparent: true,
            blending: AdditiveBlending,
            premultipliedAlpha: true,
            depthWrite: false
        });
        this.boltMaterial.userData.glow = false;
    }

    async play() {
        const Jump = PlayAnimationParticleJumpDrive;
        const M = Jump.materials;
        const T = Jump.chargeTime;
        const holder = this.dicemesh.parent;
        if (!holder) return false;

        const quarks = await import('dice-so-nice-quarks');
        const { CircleEmitter, ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RandomColor, RenderMode, SizeOverLife, SpeedOverLife } = quarks;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        const at = holder.position.clone();
        this.startPos = at.clone();
        this.startScale = holder.scale.clone();

        const crowd = Jump.active++;
        this.counted = true;
        const big = crowd < 3 ? 1.0 : 0.82;
        const many = n => Math.max(1, Math.round(crowd < 3 ? n : n * 0.55));
        const sparkMat = crowd < 3 ? M.sparkGlow : M.sparkPlain;
        const flareMat = crowd < 3 ? M.flareGlow : M.flarePlain;
        const starMat = crowd < 3 ? M.starGlow : M.starPlain;
        const coreMat = crowd < 3 ? M.coreGlow : M.glow;

        const baseAngle = -0.56 + (Math.random() - 0.5) * 0.1;
        this.heading = new Vector3(Math.cos(baseAngle), 0, Math.sin(baseAngle));
        this.side = new Vector3(-this.heading.z, 0, this.heading.x);

        this.dieMat = this.dicemesh.die?.isolateMaterial() ?? null;
        if (this.dieMat) {
            this.origColor = this.dieMat.color?.clone() ?? null;
            this.origEmissive = this.dieMat.emissive?.clone() ?? null;
        }

        const boltMat = Jump.boltMaterial;
        const boltSeed = Math.random();
        this.boltProgress = 0;
        this.bolt = new Mesh(Jump.boltGeometry, boltMat);
        this.bolt.position.set(at.x - this.heading.x * 0.35 * u, at.y + 0.18 * u, at.z - this.heading.z * 0.35 * u);
        this.bolt.rotation.y = -baseAngle;
        this.bolt.scale.set(3.2 * u * big, 1, 0.62 * u * big);
        this.bolt.renderOrder = 2;
        this.bolt.visible = false;
        this.bolt.onBeforeRender = () => {
            boltMat.uniforms.progress.value = this.boltProgress;
            boltMat.uniforms.seed.value = boltSeed;
            boltMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.bolt);

        const once = (time, count) => [{ time, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }];
        const heading = this.heading;
        const side = this.side;

        const infall = Jump.behavior((particle, system) => {
            particle.life = Math.max(0.05, T - system.emissionState.time);
            particle.velocity.copy(particle.position).multiplyScalar(-1 / particle.life);
        });

        const jet = Jump.behavior(particle => {
            const spread = (Math.random() * 2 - 1) * 0.24;
            const c = Math.cos(spread), s = Math.sin(spread);
            const dx = heading.x * c - heading.z * s;
            const dz = heading.x * s + heading.z * c;
            const spd = (3.8 + Math.random() * 5.2) * u * big;
            particle.position.set(
                at.x + heading.x * (Math.random() * 0.5 - 0.15) * u + side.x * (Math.random() - 0.5) * 0.35 * u,
                at.y + 0.18 * u + (Math.random() - 0.5) * 0.2 * u,
                at.z + heading.z * (Math.random() * 0.5 - 0.15) * u + side.z * (Math.random() - 0.5) * 0.35 * u
            );
            particle.velocity.set(dx * spd, (Math.random() - 0.3) * 0.4 * u, dz * spd);
        });

        const wakeStars = Jump.behavior(particle => {
            const along = (Math.random() * 2.1 - 0.15) * u * big;
            const across = (Math.random() - 0.5) * 0.72 * u * big;
            particle.position.set(
                at.x + heading.x * along + side.x * across,
                at.y + 0.18 * u + (Math.random() - 0.5) * 0.25 * u,
                at.z + heading.z * along + side.z * across
            );
            const drift = (0.25 + Math.random() * 0.65) * u;
            particle.velocity.set(heading.x * drift, 0.12 * u * Math.random(), heading.z * drift);
            particle.phase = Math.random() * 20;
        }, (particle, delta) => {
            particle.phase += delta * 15;
            particle.size.setScalar(particle.startSize.x * (0.55 + 0.45 * Math.sin(particle.phase)) * Math.min(1, 3 * (1 - particle.age / particle.life)));
        });

        const localSystems = [
            new ParticleSystem({
                duration: T - 0.04,
                looping: false,
                autoDestroy: true,
                shape: new CircleEmitter({ radius: 1.5 * u * big, thickness: 0.3 }),
                startLife: new ConstantValue(T),
                startSpeed: new ConstantValue(0),
                startSize: new IntervalValue(0.12 * u, 0.19 * u),
                emissionOverTime: new ConstantValue(many(180)),
                behaviors: [
                    infall,
                    new ColorOverLife(Jump.gradient(quarks, [[0.45, 1.1, 2.3, 0], [2.2, 2.4, 2.6, 1]], [[0, 0], [1, 0.4], [1, 1]]))
                ],
                material: sparkMat,
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.14,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: 0.08,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(T + 0.04),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(1.35 * u * big),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: once(0, 1),
                behaviors: [
                    new SizeOverLife(Jump.curve(quarks, 0.15, 0.45, 0.85, 1.0)),
                    new ColorOverLife(Jump.gradient(quarks, [[0.3, 0.7, 1.5, 0], [1.6, 1.9, 2.2, 1]], [[0, 0], [0.85, 0.85], [0, 1]]))
                ],
                material: coreMat,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(0.24),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(2.3 * u * big),
                startRotation: new ConstantValue(0),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: once(T, 1),
                behaviors: [
                    new SizeOverLife(Jump.curve(quarks, 0.55, 1.0, 0.72, 0.15)),
                    new ColorOverLife(Jump.gradient(quarks, [[2.2, 2.4, 2.6, 0], [0.45, 1.2, 2.2, 0.45], [0.3, 0.25, 1.4, 1]], [[1, 0], [0.75, 0.35], [0, 1]]))
                ],
                material: flareMat,
                renderMode: RenderMode.BillBoard,
                renderOrder: 2
            }),
            new ParticleSystem({
                duration: T + 0.05,
                looping: false,
                autoDestroy: true,
                shape: new PointEmitter(),
                startLife: new ConstantValue(0.42),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(2.25 * u * big),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: once(T, 1),
                behaviors: [
                    new SizeOverLife(Jump.curve(quarks, 0.12, 0.72, 0.94, 1.0)),
                    new ColorOverLife(Jump.gradient(quarks, [[1.8, 2.2, 2.5, 0], [0.35, 0.95, 2.1, 0.42], [0.45, 0.2, 1.4, 1]], [[0.95, 0], [0.6, 0.42], [0, 1]]))
                ],
                material: M.ring,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            })
        ];

        const worldSystems = [
            new ParticleSystem({
                duration: T + 0.06,
                looping: false,
                autoDestroy: true,
                worldSpace: true,
                shape: new PointEmitter(),
                startLife: new IntervalValue(0.28, 0.52),
                startSpeed: new ConstantValue(0),
                startSize: new IntervalValue(0.08 * u, 0.14 * u),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: once(T + 0.01, many(28)),
                behaviors: [
                    jet,
                    new SpeedOverLife(Jump.curve(quarks, 1.0, 0.45, 0.18, 0.06)),
                    new ColorOverLife(Jump.gradient(quarks, [[2.3, 2.4, 2.6, 0], [0.45, 1.3, 2.4, 0.4], [0.45, 0.25, 1.6, 1]], [[1, 0], [0.9, 0.5], [0, 1]]))
                ],
                material: sparkMat,
                renderMode: RenderMode.StretchedBillBoard,
                speedFactor: 0.06,
                renderOrder: 1
            }),
            new ParticleSystem({
                duration: T + 0.12,
                looping: false,
                autoDestroy: true,
                worldSpace: true,
                shape: new PointEmitter(),
                startLife: new IntervalValue(0.48, 0.76),
                startSpeed: new ConstantValue(0),
                startSize: new IntervalValue(0.16 * u, 0.30 * u),
                startColor: new RandomColor(new Vector4(0.8, 0.95, 1.3, 1), new Vector4(0.6, 0.55, 1.2, 1)),
                startRotation: new IntervalValue(0, 0.6),
                emissionOverTime: new ConstantValue(0),
                emissionBursts: once(T + 0.04, many(14)),
                behaviors: [
                    wakeStars,
                    new SpeedOverLife(Jump.curve(quarks, 1.0, 0.5, 0.2, 0.05))
                ],
                material: starMat,
                renderMode: RenderMode.BillBoard,
                renderOrder: 1
            })
        ];

        this.pivot = new Object3D();
        this.pivot.rotation.x = -Math.PI / 2;
        this.pivot.position.set(at.x, at.y + 0.22 * u, at.z);
        for (const system of localSystems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);

        for (const system of worldSystems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.systems = [...localSystems, ...worldSystems];
        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationParticleJumpDrive.sound);
    }

    render() {
        const Jump = PlayAnimationParticleJumpDrive;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        const u = this.unit;

        const holder = this.dicemesh.parent;
        if (this.dicemesh.visible && holder) {
            if (t < Jump.chargeTime) {
                const c = t / Jump.chargeTime;
                const jitter = Math.sin(t * 95) * 0.025 * u * c;
                holder.position.set(
                    this.startPos.x + this.side.x * jitter,
                    this.startPos.y + 0.12 * u * c * c,
                    this.startPos.z + this.side.z * jitter
                );
                if (this.dieMat && this.origColor) {
                    this.dieMat.color.copy(this.origColor).lerp(Jump.chargeColor, c * 0.32);
                    if (this.dieMat.emissive && this.origEmissive) {
                        this.dieMat.emissive.copy(this.origEmissive).lerp(Jump.chargeEmissive, c * c * 0.65);
                    }
                }
            } else if (t < Jump.jumpEnd) {
                const p = (t - Jump.chargeTime) / (Jump.jumpEnd - Jump.chargeTime);
                const dash = p * p * p * 0.9 * u;
                const s = Math.max(0.01, (1 - p) * (1 - p));
                holder.position.set(
                    this.startPos.x + this.heading.x * dash,
                    this.startPos.y + 0.12 * u + 0.1 * u * p,
                    this.startPos.z + this.heading.z * dash
                );
                holder.scale.set(this.startScale.x * s, this.startScale.y * s, this.startScale.z * s);
            } else {
                this.dicemesh.visible = false;
            }
        }

        const bp = (t - Jump.boltStart) / Jump.boltDuration;
        this.boltProgress = bp;
        this.bolt.visible = bp > 0 && bp < 1;

        if (t > Jump.boltStart + Jump.boltDuration && !this.systems.some(system => system.emitter.parent)) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationParticleJumpDrive.active--;
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        if (this.bolt) this.box.scene.remove(this.bolt);
        this.destroyed = true;
    }
}
