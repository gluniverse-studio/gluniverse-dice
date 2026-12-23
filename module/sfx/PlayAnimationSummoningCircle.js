import { AdditiveBlending, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationSummoningCircle extends DiceSFX {
    static id = "PlayAnimationSummoningCircle";
    static specialEffectName = "DICESONICE.PlayAnimationSummoningCircle";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationSummoningCircle.webp";
    static moments = ["result"];
    static size = 0.48;
    static duration = 2.45;
    static drawTime = 0.44;
    static flare = 0.58;
    static radius = 2.12;
    static sound = "modules/dice-so-nice/sfx/sounds/summoningcircle.mp3";
    static geometry = null;
    static materials = null;
    static active = 0;

    static vertexShader = /* glsl */`
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vP = uv * 2.0 - 1.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static fragmentShader = /* glsl */`
        uniform sampler2D map;
        uniform float time;
        uniform float start;
        uniform float turn;
        uniform float intensity;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        vec2 spin(vec2 p, float a) {
            float c = cos(a), s = sin(a);
            return vec2(c * p.x - s * p.y, s * p.x + c * p.y) * 0.5 + 0.5;
        }

        //how far a pen going around from the start angle has drawn, 0 to 1 over a turn
        float drawn(float progress, float soft) {
            float a = fract((atan(vP.y, vP.x) - start) * turn / 6.2831853 + 1.0);
            return smoothstep(a - soft, a, progress * (1.0 + soft));
        }

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            if (r > 1.0) discard;
            float ang = atan(vP.y, vP.x);

            vec2 uvR = spin(vP, time * 0.24 * turn);
            vec2 uvG = spin(vP, -time * 0.42 * turn);
            vec2 uvB = spin(vP, time * 0.14 * turn);
            float R = texture2D(map, uvR).r;
            float G = texture2D(map, uvG).g;
            float B = texture2D(map, uvB).b;
            float Rh = texture2D(map, uvR, 2.2).r;
            float Gh = texture2D(map, uvG, 2.2).g;
            float Bh = texture2D(map, uvB, 2.2).b;

            //r: the rings, g: the runes, b: the star and the outer prongs
            float sR = drawn(time / DRAW_TIME, 0.035);
            float sG = drawn((time - 0.10) / DRAW_TIME, 0.14);
            float tB = clamp((time - 0.26) / 0.28, 0.0, 1.0);
            float sB = smoothstep(0.0, 1.0, tB) * smoothstep(r - 0.22, r, tB * 1.25);

            float penProg = clamp(time / DRAW_TIME, 0.0, 1.0);
            float penA = start + turn * penProg * 6.2831853;
            vec2 penPos = vec2(cos(penA), sin(penA)) * 0.925;
            float penOn = smoothstep(0.0, 0.04, time) * (1.0 - smoothstep(DRAW_TIME - 0.04, DRAW_TIME + 0.05, time));
            float stylus = exp(-dot(vP - penPos, vP - penPos) / 0.0045) * penOn;

            float dtFlare = time - FLARE;
            float waveR = 0.25 + max(0.0, dtFlare) * 2.5;
            float shockWave = exp(-pow((r - waveR) / 0.075, 2.0)) * smoothstep(-0.04, 0.02, dtFlare) * exp(-max(0.0, dtFlare) * 4.2);
            float flare = exp(-pow(dtFlare / 0.10, 2.0));

            float pulse = 0.86 + 0.14 * sin(time * 9.5 - r * 7.5);
            float irid = 0.5 + 0.5 * sin(ang * 3.0 - time * 3.2 + r * 4.0);

            float breakup = 0.14 * sin(ang * 9.0 + r * 11.0 - time * 4.5);
            float fade = 1.0 - smoothstep(0.0, 0.42, (time - (DURATION - 0.68)) * 1.35 - (1.0 - r) * 0.28 + breakup);

            float lines = (R * sR + G * sG * 1.08 + B * sB * 1.05) * pulse;
            float halo = (Rh * sR + Gh * sG * 1.25 + Bh * sB * 1.1) * pulse;

            vec3 azure = mix(vec3(0.16, 0.58, 1.48), vec3(0.38, 0.42, 1.52), irid * 0.42);
            vec3 cyanWhite = vec3(1.45, 1.85, 2.25);

            vec3 col = azure * (halo * (0.95 + 2.4 * flare + 1.4 * shockWave) + lines * 1.65);
            col += cyanWhite * lines * lines * (0.95 + 1.9 * flare + 1.4 * shockWave);
            col += mix(azure, cyanWhite, 0.65) * shockWave * (0.48 + 0.6 * lines);
            col += azure * 0.20 * flare * smoothstep(0.95, 0.52, r);
            col += vec3(1.8, 2.2, 2.6) * stylus * 1.4;

            float border = 1.0 - smoothstep(0.96, 1.0, r);
            col *= fade * border * intensity;

            //the alpha follows the brightest channel, or the board would darken the map where the seal fades
            float alpha = clamp(max(col.b, max(col.r, col.g)) * 0.52, 0.0, 1.0);
            if (alpha < 0.003) discard;
            gl_FragColor = vec4(col, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static haloFrag = /* glsl */`
        uniform sampler2D map;
        uniform float time;
        uniform float turn;
        uniform float intensity;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        vec2 spin(vec2 p, float a) {
            float c = cos(a), s = sin(a);
            return vec2(c * p.x - s * p.y, s * p.x + c * p.y) * 0.5 + 0.5;
        }

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            if (r > 0.96 || r < 0.66) discard;
            float dt = time - FLARE;
            if (dt <= 0.0 || dt > 1.15) discard;

            float u = dt / 1.15;
            vec2 uvR = spin(vP, -dt * 0.9 * turn);
            vec2 uvG = spin(vP, dt * 0.65 * turn);
            float R = texture2D(map, uvR).r;
            float G = texture2D(map, uvG).g;
            float bandMask = smoothstep(0.66, 0.72, r) * (1.0 - smoothstep(0.91, 0.96, r));
            float env = smoothstep(0.0, 0.14, u) * (1.0 - smoothstep(0.45, 1.0, u));

            float sig = (R * 0.9 + G * 1.15) * bandMask;
            if (sig < 0.02) discard;

            vec3 col = mix(vec3(0.28, 0.75, 1.65), vec3(1.5, 2.0, 2.5), sig * (1.0 - 0.5 * u)) * sig * env * 1.1 * intensity;
            float alpha = clamp(max(col.b, max(col.r, col.g)) * 0.5, 0.0, 1.0);
            if (alpha < 0.003) discard;
            gl_FragColor = vec4(col, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationSummoningCircle.sound));
        const Circle = PlayAnimationSummoningCircle;
        const [circle, runes, spark, dot] = await Promise.all(["summoningcircle_circle.webp", "summoningcircle_runes.webp", "summoningcircle_spark.webp", "summoningcircle_dot.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        circle.minFilter = LinearMipmapLinearFilter;
        circle.anisotropy = 4;
        runes.colorSpace = SRGBColorSpace;
        spark.colorSpace = SRGBColorSpace;
        dot.colorSpace = SRGBColorSpace;

        Circle.geometry = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
        const additive = (map, glow) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        Circle.materials = {
            circle,
            runes: additive(runes, false),
            sparkGlow: additive(spark, true),
            sparkDull: additive(spark, false),
            dotGlow: additive(dot, true),
            dotDull: additive(dot, false)
        };
        Circle.materials.ground = new ShaderMaterial({
            uniforms: {
                map: { value: circle },
                time: { value: 0 },
                start: { value: 0 },
                turn: { value: 1 },
                intensity: { value: 1 }
            },
            defines: {
                DRAW_TIME: Circle.drawTime.toFixed(3),
                FLARE: Circle.flare.toFixed(3),
                DURATION: Circle.duration.toFixed(3)
            },
            vertexShader: Circle.vertexShader,
            fragmentShader: Circle.fragmentShader,
            transparent: true,
            blending: AdditiveBlending,
            premultipliedAlpha: true,
            depthWrite: false
        });
        Circle.materials.ground.userData.glow = false;
        Circle.materials.halo = new ShaderMaterial({
            uniforms: {
                map: { value: circle },
                time: { value: 0 },
                turn: { value: 1 },
                intensity: { value: 1 }
            },
            defines: { FLARE: Circle.flare.toFixed(3) },
            vertexShader: Circle.vertexShader,
            fragmentShader: Circle.haloFrag,
            transparent: true,
            blending: AdditiveBlending,
            premultipliedAlpha: true,
            depthWrite: false
        });
        Circle.materials.halo.userData.glow = false;
    }

    makeGround(intensity) {
        const mat = MaterialSpares.take(PlayAnimationSummoningCircle.materials.ground);
        mat.uniforms.start.value = Math.random() * 6.2831853;
        mat.uniforms.turn.value = Math.random() < 0.5 ? -1 : 1;
        mat.uniforms.intensity.value = intensity;
        return mat;
    }

    makeHalo(turn, intensity) {
        const mat = MaterialSpares.take(PlayAnimationSummoningCircle.materials.halo);
        mat.uniforms.turn.value = turn;
        mat.uniforms.intensity.value = intensity;
        return mat;
    }

    async play() {
        const Circle = PlayAnimationSummoningCircle;
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const { Bezier, CircleEmitter, ColorOverLife, ConstantValue, Gradient, IntervalValue, ParticleSystem, PiecewiseBezier, PointEmitter, RenderMode, RotationOverLife, SizeOverLife } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();

        const die = 100 * this.computeScale();
        const u = Circle.size * die;
        const R = Circle.radius * u;
        this.die = die;
        this.u = u;
        this.R = R;

        const crowdCount = Circle.active++;
        this.counted = true;
        const crowd = crowdCount < 3 ? 1 : crowdCount < 6 ? 0.62 : 0.45;
        const useGlow = crowdCount < 3;
        const intensity = crowdCount < 4 ? 1.0 : 0.78;
        const burstMul = crowdCount < 4 ? 1.0 : 0.82;

        const at = holder.position;
        this.center = new Vector3(at.x, 0, at.z);

        this.material = this.makeGround(intensity);
        this.turn = this.material.uniforms.turn.value;
        this.start = this.material.uniforms.start.value;
        this.ground = new Mesh(Circle.geometry, this.material);
        this.ground.scale.setScalar(R);
        this.ground.position.set(at.x, 0.004 * die, at.z);
        this.ground.renderOrder = 1;
        this.box.scene.add(this.ground);

        if (crowdCount < 5) {
            this.haloMat = this.makeHalo(this.turn, intensity);
            this.halo = new Mesh(Circle.geometry, this.haloMat);
            this.halo.scale.setScalar(R);
            this.halo.position.set(at.x, 0.05 * die, at.z);
            this.halo.visible = false;
            this.halo.renderOrder = 2;
            this.box.scene.add(this.halo);
        }

        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const late = (start, a, b, c, d) => new PiecewiseBezier([[new Bezier(0, 0, 0, 0), 0], [new Bezier(a, b, c, d), start]]);
        const gradient = (colors, alphas) => new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
        const one = (time, count) => [{ time, count: new ConstantValue(count), cycle: 1, interval: 0, probability: 1 }];
        const azure = [[2.3, 2.6, 3.0, 0], [0.45, 1.15, 2.6, 0.35], [0.35, 0.35, 1.75, 1]];
        const M = Circle.materials;
        const effect = this;

        this.pen = new Object3D();
        const pen = new ParticleSystem({
            duration: Circle.drawTime + 0.03,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.22, 0.45),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.065 * u, 0.115 * u),
            emissionOverTime: new ConstantValue(Math.round(130 * crowd)),
            behaviors: [
                {
                    type: "CirclePenNeedles",
                    initialize(p) {
                        const a = effect.penAngle;
                        const s = (1.4 + 2.8 * Math.random()) * u;
                        const back = -effect.turn;
                        p.velocity.set(
                            Math.cos(a) * 0.5 * s + Math.sin(a) * back * s,
                            (0.4 + 0.9 * Math.random()) * s,
                            -Math.sin(a) * 0.5 * s + Math.cos(a) * back * s
                        );
                    },
                    update(p, delta) { p.velocity.multiplyScalar(Math.pow(0.06, delta)); },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new SizeOverLife(curve(1, 0.85, 0.55, 0.15)),
                new ColorOverLife(gradient(azure, [[1, 0], [1, 0.45], [0, 1]]))
            ],
            material: useGlow ? M.sparkGlow : M.sparkDull,
            renderMode: RenderMode.StretchedBillBoard,
            rendererEmitterSettings: { speedFactor: 1.8 / u, lengthFactor: 1.8 },
            renderOrder: 2
        });
        this.pen.add(pen.emitter);

        this.pivot = new Object3D();
        this.pivot.position.set(at.x, 0.025 * die, at.z);
        this.pivot.rotation.x = -Math.PI / 2;

        const swirlDir = this.turn;
        const runeHelix = {
            type: "CircleRuneHelix",
            initialize(p) {
                p.phase = Math.random() * 20;
                p.baseSize = p.startSize.x;
                p.orbitSpeed = (0.75 + Math.random() * 0.55) * swirlDir;
                p.riseSpeed = (0.55 + Math.random() * 0.55) * die;
            },
            update(p, delta) {
                const rx = p.position.x;
                const ry = p.position.y;
                const dist = Math.hypot(rx, ry) + 1e-5;
                const da = p.orbitSpeed * delta;
                const ca = Math.cos(da), sa = Math.sin(da);
                p.position.x = (rx * ca - ry * sa) * (1 + 0.14 * delta);
                p.position.y = (rx * sa + ry * ca) * (1 + 0.14 * delta);
                p.velocity.set(0, 0, p.riseSpeed * (0.65 + 0.55 * (p.age / p.life)));
                p.phase += delta * 11;
                const frac = Math.min(1, p.age / p.life);
                const env = Math.sin(frac * Math.PI) ** 0.55;
                const shimmer = 0.85 + 0.15 * Math.sin(p.phase);
                p.size.setScalar(p.baseSize * (0.65 + 0.45 * frac) * shimmer * (0.5 + 0.5 * env));
            },
            frameUpdate() {}, reset() {}, clone() { return this; }
        };
        const runes = new ParticleSystem({
            duration: Circle.duration - 0.55,
            looping: false,
            autoDestroy: true,
            shape: new CircleEmitter({ radius: 0.79 * R, thickness: 0.12 }),
            startLife: new IntervalValue(0.85, 1.30),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.32 * u, 0.46 * u),
            startTileIndex: new IntervalValue(0, 16),
            startRotation: new IntervalValue(-0.22, 0.22),
            emissionOverTime: late(Circle.flare / (Circle.duration - 0.55), 22 * crowd, 16 * crowd, 9 * crowd, 0),
            emissionBursts: one(Circle.flare, Math.max(5, Math.round(12 * crowd))),
            behaviors: [
                runeHelix,
                new RotationOverLife(new IntervalValue(-0.55, 0.55)),
                new ColorOverLife(gradient(
                    [[2.8, 3.2, 3.8, 0], [0.95, 1.85, 3.2, 0.35], [0.75, 1.20, 2.8, 0.72], [0.55, 0.85, 2.2, 1]],
                    [[0, 0], [1, 0.14], [0.85, 0.62], [0, 1]]
                ))
            ],
            material: M.runes,
            renderMode: RenderMode.BillBoard,
            uTileCount: 4,
            vTileCount: 4,
            renderOrder: 3
        });

        const burst = new ParticleSystem({
            duration: Circle.flare + 0.08,
            looping: false,
            autoDestroy: true,
            shape: new CircleEmitter({ radius: 0.92 * R, thickness: 0.04 }),
            startLife: new IntervalValue(0.28, 0.58),
            startSpeed: new IntervalValue(1.4 * u * burstMul, 3.2 * u * burstMul),
            startSize: new IntervalValue(0.085 * u, 0.15 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: one(Circle.flare - 0.015, Math.max(20, Math.round(64 * crowd))),
            behaviors: [
                {
                    type: "CircleBurstDrag",
                    initialize() {},
                    update(p, delta) { p.velocity.multiplyScalar(Math.pow(0.05, delta)); },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new SizeOverLife(curve(1, 0.85, 0.55, 0.15)),
                new ColorOverLife(gradient(azure, [[1, 0], [0.95, 0.45], [0, 1]]))
            ],
            material: useGlow ? M.sparkGlow : M.sparkDull,
            renderMode: RenderMode.StretchedBillBoard,
            rendererEmitterSettings: { speedFactor: 1.5 / u, lengthFactor: 1.7 },
            renderOrder: 2
        });

        const motes = new ParticleSystem({
            duration: Circle.duration - 0.5,
            looping: false,
            autoDestroy: true,
            shape: new CircleEmitter({ radius: 0.95 * R, thickness: 0.55 }),
            startLife: new IntervalValue(0.55, 1.05),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.08 * u, 0.16 * u),
            emissionOverTime: late(0.22, 16 * crowd, 34 * crowd, 22 * crowd, 0),
            behaviors: [
                {
                    type: "CircleMoteTwinkle",
                    initialize(p) {
                        p.phase = Math.random() * 20;
                        p.velocity.set(0, 0, (0.45 + Math.random() * 0.65) * die);
                    },
                    update(p, delta) {
                        p.phase += delta * 14;
                        p.size.setScalar(p.startSize.x * (0.55 + 0.45 * Math.sin(p.phase)));
                    },
                    frameUpdate() {}, reset() {}, clone() { return this; }
                },
                new ColorOverLife(gradient(azure, [[0, 0], [1, 0.22], [0, 1]]))
            ],
            material: M.dotDull,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });

        const flash = new ParticleSystem({
            duration: Circle.flare + 0.08,
            looping: false,
            autoDestroy: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.36),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(2.4 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: one(Circle.flare - 0.03, 1),
            behaviors: [
                new SizeOverLife(curve(0.45, 1.0, 1.05, 0.85)),
                new ColorOverLife(gradient([[1.4, 1.85, 2.5, 0], [0.25, 0.62, 1.5, 1]], [[0.65, 0], [0.28, 0.35], [0, 1]]))
            ],
            material: M.dotDull,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });

        this.systems = [pen, runes, burst, motes, flash];
        for (const system of [runes, burst, motes, flash]) this.pivot.add(system.emitter);
        flash.emitter.position.z = 0.55 * die;
        for (const system of this.systems) renderer.addSystem(system);
        this.box.scene.add(this.pivot, this.pen);

        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationSummoningCircle.sound);
        this.movePen();
    }

    //the pen follows the outer ring the shader draws, at 0.925 of the radius
    movePen() {
        const Circle = PlayAnimationSummoningCircle;
        const k = Math.min(this.time / Circle.drawTime, 1);
        this.penAngle = this.start + this.turn * k * 2 * Math.PI;
        const r = 0.925 * this.R;
        this.pen.position.set(
            this.center.x + Math.cos(this.penAngle) * r,
            0.05 * this.u,
            this.center.z - Math.sin(this.penAngle) * r
        );
        this.pen.updateMatrixWorld();
    }

    render() {
        const Circle = PlayAnimationSummoningCircle;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;

        if (this.time > Circle.duration && (!this.systems.some(system => system.emitter.parent) || this.time > Circle.duration + 1.2)) {
            this.destroy();
            return;
        }
        this.material.uniforms.time.value = this.time;
        this.ground.visible = this.time < Circle.duration;

        if (this.halo) {
            const dt = this.time - Circle.flare;
            if (dt > 0 && dt < 1.15) {
                const u = dt / 1.15;
                const ease = 1 - Math.pow(1 - u, 2.2);
                this.halo.visible = true;
                this.halo.position.y = (0.05 + 0.66 * ease) * this.die;
                this.halo.scale.setScalar(this.R * (1 + 0.10 * ease));
                this.haloMat.uniforms.time.value = this.time;
            } else {
                this.halo.visible = false;
            }
        }
        this.movePen();
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationSummoningCircle.active = Math.max(0, PlayAnimationSummoningCircle.active - 1);
        for (const system of this.systems ?? []) system.dispose();
        this.box.scene.remove(this.pivot, this.pen, this.ground);
        if (this.halo) this.box.scene.remove(this.halo);
        MaterialSpares.giveBack(PlayAnimationSummoningCircle.materials.ground, this.material);
        MaterialSpares.giveBack(PlayAnimationSummoningCircle.materials.halo, this.haloMat);
        this.destroyed = true;
    }
}
