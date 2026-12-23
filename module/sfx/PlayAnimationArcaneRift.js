import { AdditiveBlending, Color, DoubleSide, FrontSide, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationArcaneRift extends DiceSFX {
    static id = "PlayAnimationArcaneRift";
    static specialEffectName = "DICESONICE.PlayAnimationArcaneRift";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationArcaneRift.webp";
    static moments = ["disappear"];
    static openEnd = 0.28;
    static sinkStart = 0.16;
    static sinkEnd = 0.72;
    static closeEnd = 0.98;
    static extent = 1.45;
    static sound = "modules/dice-so-nice/sfx/sounds/arcanerift.mp3";
    static geometry = null;
    static materials = null;
    static active = 0;
    static riftTint = new Color(0.52, 0.72, 1.0);
    static riftEmissive = new Color(0.32, 0.16, 0.68);
    static up = new Vector3(0, 1, 0);
    static threadColors = [[0.75, 0.3, 1.5], [0.35, 1.25, 0.95]];

    static portalVertexShader = /* glsl */`
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vP = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static portalFragmentShader = /* glsl */`
        uniform float time;
        uniform float aperture;
        uniform float pinch;
        uniform float glowPass;
        uniform float glowGain;
        uniform float seed;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        float wave(float angle, float r, float t) {
            float s1 = sin(angle * 3.0 + r * 6.5 - t * 6.0 + seed * 6.2831);
            float s2 = sin(angle * 5.0 - r * 9.0 - t * 8.5 + seed * 12.566);
            float s3 = sin(angle * 8.0 + r * 4.0 - t * 4.5 + seed * 3.1415);
            return 0.5 + 0.25 * s1 + 0.15 * s2 + 0.10 * s3;
        }

        void main() {
            #include <logdepthbuf_fragment>
            if (aperture < 0.005 && pinch < 0.005) discard;
            float r = length(vP);
            float angle = atan(vP.y, vP.x);
            float R = max(0.02, aperture * 0.96);
            float nr = r / R;
            if (nr > 1.55 && pinch < 0.01) discard;

            float swirl = wave(angle, nr, time);

            float coreMask = 1.0 - smoothstep(0.58, 0.92, nr + (swirl - 0.5) * 0.14);
            float voidAlpha = coreMask * smoothstep(0.0, 0.18, aperture) * 0.93;
            vec3 innerSwirl = vec3(0.18, 0.04, 0.42) * smoothstep(0.32, 0.85, nr) * swirl * coreMask;
            vec3 voidCol = vec3(0.025, 0.008, 0.065) * voidAlpha + innerSwirl * 0.85;

            float lip = exp(-pow((nr - 0.86) / 0.16, 2.0)) * (0.65 + 0.55 * swirl);
            float outerHalo = exp(-pow((nr - 0.96) / 0.26, 2.0)) * 0.38;
            vec3 violetGlow = vec3(0.58, 0.16, 1.15) * lip + vec3(0.34, 0.08, 0.82) * outerHalo;

            float rotA = angle - time * 1.9 + seed * 6.2831;
            float thinRing = exp(-pow((nr - 0.96) / 0.038, 2.0));
            float dashes = smoothstep(0.12, 0.35, sin(rotA * 8.0));
            float ticks = exp(-pow((nr - 1.07) / 0.045, 2.0)) * smoothstep(0.72, 0.92, sin(rotA * 16.0));
            float runeRing = (thinRing * (0.55 + 0.45 * dashes) + ticks * 0.85) * smoothstep(0.12, 0.35, aperture);
            vec3 aquaGlow = vec3(0.45, 1.05, 0.86) * runeRing * 1.15;

            float pinchSpot = exp(-r * r / 0.032) * pinch;
            vec3 pinchCol = vec3(0.75, 1.25, 1.1) * pinchSpot * 1.6;

            vec3 em = (violetGlow + aquaGlow) * smoothstep(0.0, 0.12, aperture) + pinchCol;
            float emA = clamp(max(em.r, max(em.g, em.b)) * 0.85, 0.0, 0.92);
            float outA = voidAlpha + emA * (1.0 - voidAlpha);
            if (outA < 0.004) discard;
            vec3 outC = voidCol * (1.0 - emA * 0.5) + em;

            gl_FragColor = vec4(outC, outA);
            if (glowPass > 0.5) {
                vec3 g = (aquaGlow * 0.35 + pinchCol * 0.55 + violetGlow * 0.12) * glowGain;
                gl_FragColor = vec4(g, 0.0);
            }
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
        return { type: "ArcaneRiftBehavior", initialize, update, frameUpdate() {}, reset() {}, clone() { return this; } };
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationArcaneRift.sound));
        const load = async (name, srgb = false) => {
            const tex = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            if (srgb) tex.colorSpace = SRGBColorSpace;
            return tex;
        };
        const [smoke, streak, mote, orb, glow] = await Promise.all([
            load("magic01.webp"),
            load("vortex_streak.webp"),
            load("wisps_mote.webp", true),
            load("wisps_orb.webp", true),
            load("glow.webp", true)
        ]);
        const additive = (map, glows, doubleSide = false) => {
            const mat = new MeshBasicMaterial({
                map,
                transparent: true,
                blending: AdditiveBlending,
                depthWrite: false,
                side: doubleSide ? DoubleSide : FrontSide
            });
            mat.userData.glow = glows;
            return mat;
        };
        const portal = new ShaderMaterial({
            uniforms: {
                time: { value: 0 },
                aperture: { value: 0 },
                pinch: { value: 0 },
                glowPass: { value: 0 },
                glowGain: { value: 1.0 },
                seed: { value: 0 }
            },
            vertexShader: this.portalVertexShader,
            fragmentShader: this.portalFragmentShader,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        portal.userData.glow = true;

        this.geometry = new PlaneGeometry(2 * this.extent, 2 * this.extent).rotateX(-Math.PI / 2);
        this.materials = {
            portal,
            smoke: new MeshBasicMaterial({ map: smoke, transparent: true, blending: NormalBlending, depthWrite: false }),
            stream: additive(streak, false, true),
            thread: additive(glow, false),
            moteGlow: additive(mote, true),
            motePlain: additive(mote, false),
            orbGlow: additive(orb, true),
            orbPlain: additive(orb, false)
        };
    }

    spinAngle(t) {
        const Rift = PlayAnimationArcaneRift;
        if (t <= Rift.sinkStart) return 0;
        const p = Math.min(1, (t - Rift.sinkStart) / (Rift.sinkEnd - Rift.sinkStart));
        return p * p * Math.PI * 3.0;
    }

    async play() {
        const Rift = PlayAnimationArcaneRift;
        const M = Rift.materials;
        const holder = this.dicemesh?.parent;
        if (!holder) return false;

        //count before awaiting so every die in a simultaneous roll shares the same crowd scaling
        Rift.active++;
        this.counted = true;
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RandomColor, RenderMode, RotationOverLife, SizeOverLife } = quarks;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        this.unit = u;
        const at = holder.position.clone();
        this.startPos = at.clone();
        this.startQuat = holder.quaternion.clone();
        this.startScale = holder.scale.clone();
        this.spinQuat = new Quaternion();
        this.threadAngle = Math.random() * Math.PI * 2;

        const crowded = Rift.active > 3;
        const big = crowded ? 0.86 : 1.0;
        const many = n => Math.max(1, Math.round(crowded ? n * 0.55 : n));
        const moteMat = crowded ? M.motePlain : M.moteGlow;
        const orbMat = crowded ? M.orbPlain : M.orbGlow;

        this.dieMat = this.dicemesh.die?.isolateMaterial?.() ?? null;
        if (this.dieMat) {
            this.origColor = this.dieMat.color?.clone() ?? null;
            this.origEmissive = this.dieMat.emissive?.clone() ?? null;
        }

        const portalMat = M.portal;
        const seed = Math.random();
        const bloom = game.dice3d?.uniforms?.globalBloom;
        const realistic = this.box.dicefactory.realisticLighting;
        this.aperture = 0;
        this.pinch = 0;
        this.portal = new Mesh(Rift.geometry, portalMat);
        this.portal.position.set(at.x, 0.003, at.z);
        this.portal.scale.setScalar(u * big);
        this.portal.onBeforeRender = () => {
            portalMat.uniforms.time.value = this.time;
            portalMat.uniforms.aperture.value = this.aperture;
            portalMat.uniforms.pinch.value = this.pinch;
            portalMat.uniforms.seed.value = seed;
            portalMat.uniforms.glowPass.value = realistic && bloom ? bloom.value : 0;
            portalMat.uniforms.glowGain.value = crowded ? 0.25 : 1.0;
            portalMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.portal);

        const spiralIn = Rift.behavior(
            p => {
                p.r0 = (0.95 + Math.random() * 0.28) * u * big;
                p.a0 = Math.random() * Math.PI * 2;
                p.turn = 3.8 + Math.random() * 1.6;
                p.tint = Math.random() < 0.55 ? [0.68, 0.22, 1.1] : [0.42, 1.0, 0.85];
                p.position.set(at.x + Math.cos(p.a0) * p.r0, 0.05 * u, at.z + Math.sin(p.a0) * p.r0);
                p.velocity.set(0, 0, 0);
            },
            (p, delta) => {
                const k = Math.min(1, p.age / Math.max(0.01, p.life));
                const r = p.r0 * (1 - k) ** 1.3;
                const a = p.a0 + p.turn * k + 1.4 * k * k;
                p.position.set(at.x + Math.cos(a) * r, 0.05 * u * (1 - 0.65 * k), at.z + Math.sin(a) * r);
                if (delta > 0) p.length = Math.min(Math.round(0.18 / delta), 26);
                const [cr, cg, cb] = p.tint;
                const records = p.previous;
                if (records) {
                    let i = 0;
                    const denom = Math.max(records.length - 1, 1);
                    for (const rec of records.values()) {
                        const t = 1 - i++ / denom;
                        const fade = (1 - t) ** 1.4 * Math.sin(Math.min(1, k) * Math.PI);
                        rec.size = u * big * (0.02 + 0.07 * (1 - t) ** 0.8);
                        rec.color.set(cr, cg, cb, Math.max(0, fade));
                    }
                }
            }
        );

        const self = this;
        let threadIdx = 0;
        const unwindSpiral = (jitter, reach) => Rift.behavior(
            p => {
                p.thread = threadIdx++ % 2;
                const spun = self.spinAngle(self.time);
                p.a0 = self.threadAngle - spun + p.thread * Math.PI + (Math.random() - 0.5) * jitter;
                const dieLeft = Math.max(0.18, 1 - Math.max(0, (self.time - Rift.sinkStart) / (Rift.sinkEnd - Rift.sinkStart)) * 0.7);
                p.r0 = (0.34 + 0.1 * Math.random()) * u * big * dieLeft;
                p.reach = reach * u * big * (0.8 + 0.4 * Math.random());
                p.y0 = Math.max(0.08 * u, holder.position.y);
                p.lift = (0.15 + Math.random() * 0.55) * u;
                const [r, g, b] = Rift.threadColors[p.thread];
                p.startColor.set(r, g, b, 1);
                p.position.set(at.x + Math.cos(p.a0) * p.r0, p.y0, at.z + Math.sin(p.a0) * p.r0);
            },
            p => {
                const x = Math.min(1, p.age / Math.max(0.01, p.life));
                const ease = 1 - (1 - x) ** 2;
                const r = p.r0 + p.reach * ease;
                const a = p.a0 - 2.6 * ease;
                p.position.set(at.x + Math.cos(a) * r, p.y0 + p.lift * x, at.z + Math.sin(a) * r);
            }
        );

        const motePop = Rift.behavior(
            p => {
                const a = Math.random() * Math.PI * 2;
                const spd = (1.5 + Math.random() * 2.1) * u * big;
                p.velocity.set(Math.cos(a) * spd, (0.35 + Math.random() * 0.65) * u, Math.sin(a) * spd);
                const [r, g, b] = Rift.threadColors[Math.random() < 0.5 ? 0 : 1];
                p.startColor.set(r, g, b, 1);
            },
            (p, delta) => {
                if (delta > 0) p.velocity.multiplyScalar(0.08 ** delta);
            }
        );

        const smoke = new ParticleSystem({
            duration: 0.40,
            looping: false,
            autoDestroy: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.36, 0.50),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(1.8 * u * big, 2.15 * u * big),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startColor: new RandomColor(new Vector4(0.32, 0.08, 0.72, 0.75), new Vector4(0.16, 0.04, 0.45, 0.75)),
            emissionOverTime: new ConstantValue(many(9)),
            behaviors: [
                new RotationOverLife(Rift.curve(quarks, 4.5, 6, 7.5, 9)),
                new SizeOverLife(Rift.curve(quarks, 0.45, 1.0, 0.65, 0.1)),
                new ColorOverLife(Rift.gradient(quarks, [[1, 1, 1, 0], [0.65, 0.55, 0.95, 1]], [[0, 0], [0.8, 0.25], [0, 1]]))
            ],
            material: M.smoke,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });

        const streams = new ParticleSystem({
            duration: 0.52,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.34, 0.46),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(0.08 * u * big),
            emissionOverTime: new ConstantValue(many(18)),
            behaviors: [spiralIn],
            material: M.stream,
            renderMode: RenderMode.Trail,
            rendererEmitterSettings: { startLength: new ConstantValue(16) },
            renderOrder: 1
        });

        const threadGlows = new ParticleSystem({
            duration: Rift.sinkEnd,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.60, 0.85),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.085 * u * big, 0.13 * u * big),
            emissionOverTime: Rift.curve(quarks, many(38), many(92), many(150), many(165)),
            behaviors: [
                unwindSpiral(0.22, 0.86),
                new ColorOverLife(Rift.gradient(quarks, [[1.6, 1.6, 1.6, 0], [1, 1, 1, 0.5], [0.6, 0.6, 0.6, 1]], [[0, 0], [1, 0.1], [0.7, 0.6], [0, 1]]))
            ],
            material: M.thread,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });

        const threadMotes = new ParticleSystem({
            duration: Rift.sinkEnd,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.60, 0.88),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.14 * u * big, 0.24 * u * big),
            startRotation: new IntervalValue(0, 0.6),
            emissionOverTime: Rift.curve(quarks, many(10), many(18), many(28), many(34)),
            behaviors: [
                unwindSpiral(0.42, 1.02),
                new RotationOverLife(new IntervalValue(-2, 2)),
                new SizeOverLife(Rift.curve(quarks, 0.6, 1, 0.9, 0.35)),
                new ColorOverLife(Rift.gradient(quarks, [[1.8, 1.8, 1.8, 0], [1, 1, 1, 1]], [[0, 0], [1, 0.15], [0.8, 0.6], [0, 1]]))
            ],
            material: moteMat,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });

        const snap = new ParticleSystem({
            duration: Rift.sinkEnd + 0.12,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.28),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(1.5 * u * big),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: Rift.sinkEnd + 0.04, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SizeOverLife(Rift.curve(quarks, 0.3, 1.0, 0.85, 0.2)),
                new ColorOverLife(Rift.gradient(quarks, [[1.1, 2.2, 1.85, 0], [0.45, 0.78, 1.25, 0.5], [0.35, 0.15, 0.8, 1]], [[0.95, 0], [0.45, 0.4], [0, 1]]))
            ],
            material: orbMat,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        const motes = new ParticleSystem({
            duration: Rift.sinkEnd + 0.12,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.4, 0.68),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.13 * u, 0.23 * u),
            startRotation: new IntervalValue(0, Math.PI / 2),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: Rift.sinkEnd + 0.04, count: new ConstantValue(many(20)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                motePop,
                new SizeOverLife(Rift.curve(quarks, 1.0, 0.9, 0.55, 0)),
                new ColorOverLife(Rift.gradient(quarks, [[2.0, 2.0, 2.0, 0], [1, 1, 1, 1]], [[1, 0], [0.85, 0.5], [0, 1]]))
            ],
            material: moteMat,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.pivot = new Object3D();
        this.pivot.position.set(at.x, 0.03 * u, at.z);
        this.pivot.rotation.x = -Math.PI / 2;
        this.pivot.add(smoke.emitter);
        renderer.addSystem(smoke);
        this.box.scene.add(this.pivot);

        //streams writes world positions in initialize(), so its emitter stays at the origin or the trail starts with a stray segment from the emitter
        this.box.scene.add(streams.emitter);
        renderer.addSystem(streams);

        for (const system of [threadGlows, threadMotes, snap, motes]) {
            system.emitter.position.set(at.x, 0.14 * u, at.z);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }

        this.systems = [smoke, streams, threadGlows, threadMotes, snap, motes];
        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationArcaneRift.sound);
    }

    render() {
        const Rift = PlayAnimationArcaneRift;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        const u = this.unit;

        if (t < Rift.openEnd) {
            const p = t / Rift.openEnd;
            this.aperture = 1 - (1 - p) ** 3;
            this.pinch = 0;
        } else if (t < Rift.sinkEnd) {
            this.aperture = 1.0 + 0.03 * Math.sin(t * 22);
            this.pinch = 0;
        } else if (t < Rift.closeEnd) {
            const p = (t - Rift.sinkEnd) / (Rift.closeEnd - Rift.sinkEnd);
            this.aperture = Math.max(0, (1 - p) ** 2.2);
            this.pinch = Math.sin(p * Math.PI);
        } else {
            this.aperture = 0;
            this.pinch = 0;
        }
        this.portal.visible = t < Rift.closeEnd + 0.02;

        const holder = this.dicemesh.parent;
        if (this.dicemesh.visible && holder) {
            if (t < Rift.sinkStart) {
                const p = t / Rift.sinkStart;
                const lift = Math.sin(p * Math.PI * 0.5) * 0.15 * u;
                holder.position.set(this.startPos.x, this.startPos.y + lift, this.startPos.z);
            } else if (t < Rift.sinkEnd) {
                const p = (t - Rift.sinkStart) / (Rift.sinkEnd - Rift.sinkStart);
                const ease = p * p;
                const s = Math.max(0.01, 1 - p ** 2.1);
                const y = (this.startPos.y + 0.15 * u) * (1 - ease) + 0.02 * u * ease;
                holder.position.set(this.startPos.x, y, this.startPos.z);
                holder.scale.set(this.startScale.x * s, this.startScale.y * s, this.startScale.z * s);
                this.spinQuat.setFromAxisAngle(Rift.up, this.spinAngle(t));
                holder.quaternion.copy(this.spinQuat).multiply(this.startQuat);
                if (this.dieMat && this.origColor) {
                    this.dieMat.color.copy(this.origColor).lerp(Rift.riftTint, p * 0.55);
                    if (this.dieMat.emissive && this.origEmissive) {
                        this.dieMat.emissive.copy(this.origEmissive).lerp(Rift.riftEmissive, p * 0.7);
                    }
                }
            } else {
                this.dicemesh.visible = false;
            }
        }

        if (t > Rift.closeEnd && !this.systems.some(system => system.emitter.parent)) {
            this.destroy(true);
        }
    }

    destroy(finished = false) {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationArcaneRift.active--;
        if (!finished) {
            this.dicemesh.visible = true;
            const holder = this.dicemesh.parent;
            if (holder && this.startScale) {
                holder.position.copy(this.startPos);
                holder.quaternion.copy(this.startQuat);
                holder.scale.copy(this.startScale);
            }
            if (this.dieMat && this.origColor) {
                this.dieMat.color.copy(this.origColor);
                if (this.dieMat.emissive && this.origEmissive) this.dieMat.emissive.copy(this.origEmissive);
            }
        }
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        if (this.portal) this.box.scene.remove(this.portal);
        this.destroyed = true;
    }
}
