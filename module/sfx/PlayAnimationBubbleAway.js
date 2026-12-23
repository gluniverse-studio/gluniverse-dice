import { AdditiveBlending, Color, DoubleSide, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';

export class PlayAnimationBubbleAway extends DiceSFX {
    static id = "PlayAnimationBubbleAway";
    static specialEffectName = "DICESONICE.PlayAnimationBubbleAway";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationBubbleAway.webp";
    static moments = ["disappear"];
    static sound = "modules/dice-so-nice/sfx/sounds/bubbleaway.mp3";
    static planeGeo = null;
    static sphereGeo = null;
    static materials = null;
    static active = 0;
    static aquaTint = new Color(0.45, 0.92, 1.0);
    static popStart = 0.68;
    static popEnd = 0.80;
    static duration = 1.48;

    static rippleVS = /* glsl */`
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            vP = position.xz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `;

    static rippleFS = /* glsl */`
        uniform sampler2D noiseMap;
        uniform float uTime;
        uniform float uSeed;
        varying vec2 vP;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            float r = length(vP);
            if (r > 1.0 || uTime > 1.48) discard;

            float t = uTime;
            vec2 dir = r > 1e-4 ? vP / r : vec2(1.0, 0.0);
            vec3 n = texture2D(noiseMap, vP * 1.15 + vec2(t * 0.12, -t * 0.10) + uSeed).rgb;
            float rEff = r + (n.r - 0.5) * 0.032;

            float haloEnv = smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.45, 0.86, t));
            float haloR = mix(0.36, 0.52, smoothstep(0.0, 0.45, t));
            float haloRing = exp(-pow((rEff - haloR) / 0.055, 2.0)) * haloEnv;
            float poolSoft = smoothstep(haloR + 0.10, haloR * 0.25, rEff) * haloEnv * 0.28;

            float gSum = 0.0;
            {
                float front = 0.24 + 0.56 * t;
                float sigma = 0.065 + 0.06 * t;
                float d = rEff - front;
                float env = exp(-(d * d) / (2.0 * sigma * sigma)) * (1.0 - smoothstep(0.76, 1.0, r));
                float fade = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.72, 1.38, t));
                float ph = 30.0 * (rEff - 0.24 - 0.60 * t) + 1.0;
                gSum += 0.42 * env * fade * sin(ph) * exp(1.12 * (cos(ph) - 1.0));
            }
            if (t > 0.78) {
                float tw = t - 0.78;
                float front = 0.22 + 0.62 * tw;
                float sigma = 0.06 + 0.065 * tw;
                float d = rEff - front;
                float env = exp(-(d * d) / (2.0 * sigma * sigma)) * (1.0 - smoothstep(0.78, 1.0, r));
                float fade = smoothstep(0.0, 0.06, tw) * (1.0 - smoothstep(0.36, 0.68, tw));
                float ph = 34.0 * (rEff - 0.22 - 0.66 * tw) + 1.0;
                gSum += 0.30 * env * fade * sin(ph) * exp(1.1 * (cos(ph) - 1.0));
            }

            vec2 g = gSum * dir;
            g /= 1.0 + 1.2 * length(g);
            vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
            vec3 L = normalize(vec3(-0.35, 1.0, -0.32));
            float relief = dot(N, L) - L.y;
            vec3 H = normalize(L + vec3(0.0, 1.0, 0.0));
            float glint = pow(max(dot(N, H), 0.0), 360.0);

            vec3 magicHalo = vec3(0.24, 0.90, 1.0) * (haloRing * 0.72 + poolSoft * 0.45);
            vec3 waterBright = vec3(0.86, 0.97, 1.0) * (max(relief, 0.0) * 1.15 + glint * 1.45);
            vec3 bright = min(magicHalo + waterBright, vec3(0.88));
            float dark = clamp(max(-relief, 0.0) * 0.80 + poolSoft * 0.42, 0.0, 0.42);

            float alpha = clamp((max(bright.r, max(bright.g, bright.b)) + dark) * 0.92, 0.0, 0.74);
            if (alpha < 0.004) discard;
            vec3 rgb = min(bright * 0.92 + vec3(0.02, 0.14, 0.26) * dark, vec3(alpha));
            gl_FragColor = vec4(rgb, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static bubbleVS = /* glsl */`
        uniform float uTime;
        uniform float uSeed;
        uniform float uWobble;
        varying vec3 vNormalW;
        varying vec3 vViewW;
        varying vec3 vLocal;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
            float w1 = sin(position.x * 3.4 + uTime * 7.2 + uSeed) * cos(position.z * 3.2 - uTime * 5.8);
            float w2 = sin(position.y * 4.0 - uTime * 8.4 + uSeed * 1.5);
            float stretch = 1.0 + uWobble * (0.068 * w1 + 0.042 * w2);
            vec3 p = position * stretch;
            vLocal = normalize(position);
            vec4 wp = modelMatrix * vec4(p, 1.0);
            vec3 nPert = normalize(normal + uWobble * 0.09 * vec3(w1, w2, -w1));
            vNormalW = normalize(mat3(modelMatrix) * nPert);
            vViewW = normalize(cameraPosition - wp.xyz);
            gl_Position = projectionMatrix * viewMatrix * wp;
            #include <logdepthbuf_vertex>
        }
    `;

    static bubbleFS = /* glsl */`
        uniform sampler2D noiseMap;
        uniform float uTime;
        uniform float uSeed;
        uniform float uRupture;
        uniform float uOpacity;
        uniform float uFlash;
        varying vec3 vNormalW;
        varying vec3 vViewW;
        varying vec3 vLocal;
        #include <common>
        #include <logdepthbuf_pars_fragment>

        void main() {
            #include <logdepthbuf_fragment>
            if (uOpacity < 0.005) discard;

            vec3 N = normalize(vNormalW);
            vec3 V = normalize(vViewW);
            float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
            float fres = pow(1.0 - ndv, 2.25);
            float outerRim = pow(1.0 - ndv, 5.2);

            vec3 tearOrigin = normalize(vec3(-0.35, 0.85, -0.35));
            //0 at the center of the tear, 2 at the opposite pole
            float tearDist = 1.0 - dot(normalize(vLocal), tearOrigin);
            float tearFront = uRupture * 2.15;
            float tearNoise = texture2D(noiseMap, vLocal.xz * 1.6 + uSeed).r * 0.14;
            if (uRupture > 0.001 && tearDist + tearNoise < tearFront) discard;
            float tearLip = uRupture > 0.001
                ? exp(-pow((tearDist + tearNoise - tearFront) / 0.12, 2.0)) * 1.45
                : 0.0;

            vec2 sw1 = vLocal.xz * 0.85 + vec2(uTime * 0.28, -uTime * 0.20) + uSeed;
            vec2 sw2 = vLocal.xy * 1.05 + vec2(-uTime * 0.24, uTime * 0.32) - uSeed * 0.6;
            float n1 = texture2D(noiseMap, sw1).r;
            float n2 = texture2D(noiseMap, sw2).g;
            float filmPhase = (1.0 - ndv) * 7.8 + (n1 - n2) * 4.2 + uTime * 1.9;
            vec3 irid = vec3(
                0.54 + 0.44 * cos(filmPhase + 0.6),
                0.78 + 0.22 * cos(filmPhase - 1.2),
                0.94 + 0.06 * cos(filmPhase - 2.6)
            );

            float veins = pow(clamp(1.0 - abs(n1 - n2) * 3.0, 0.0, 1.0), 3.8);

            vec3 L1 = normalize(vec3(-0.46, 0.84, -0.38));
            vec3 H1 = normalize(L1 + V);
            float specSharp = pow(max(dot(N, H1), 0.0), 110.0) * 1.65;
            float specBroad = pow(max(dot(N, H1), 0.0), 18.0) * 0.26;
            vec3 L2 = normalize(vec3(0.42, 0.52, 0.54));
            vec3 H2 = normalize(L2 + V);
            float specBounce = pow(max(dot(N, H2), 0.0), 24.0) * 0.34;

            vec3 baseTint = vec3(0.14, 0.62, 0.88) * (0.08 + 0.22 * fres);
            vec3 rimCol = mix(irid, vec3(0.94, 0.99, 1.0), outerRim * 0.72) * (fres * 1.18 + outerRim * 0.85);
            vec3 magicCol = vec3(0.32, 0.96, 1.0) * (veins * (0.20 + 0.55 * fres) + uFlash * (0.55 * fres + 0.25 * pow(ndv, 4.0)));
            vec3 specCol = vec3(0.96, 1.0, 1.0) * (specSharp + specBroad + specBounce + tearLip * 1.2);

            vec3 col = baseTint + rimCol + magicCol + specCol;

            float alpha = clamp((0.04 + 0.74 * fres + 0.38 * outerRim + 0.18 * veins * (0.3 + 0.7 * fres) + 0.62 * specSharp + 0.16 * specBroad + 0.85 * tearLip + 0.22 * uFlash * fres) * uOpacity, 0.0, 0.96);
            vec3 premul = min(col * alpha, vec3(alpha));
            gl_FragColor = vec4(premul, alpha);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `;

    static PopQueue = class extends ParticleQueue {
        push(pos, vel, sizeMul = 1) {
            super.push({ pos, vel, sizeMul });
        }

        place(p, q) {
            p.position.copy(q.pos);
            p.velocity.copy(q.vel);
            p.startSize.multiplyScalar(q.sizeMul);
            p.size.copy(p.startSize);
        }
    };

    static smooth(a, b, x) {
        const f = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return f * f * (3 - 2 * f);
    }

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => {
            foundry.audio.AudioHelper.preloadSound(this.sound);
        });
        const load = async (name, srgb = true) => {
            const t = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            if (srgb) t.colorSpace = SRGBColorSpace;
            return t;
        };
        const [bubble, droplet, mist, glint, popRing, noise] = await Promise.all([
            load("bubbleaway_bubble.webp", true),
            load("bubbleaway_droplet.webp", true),
            load("bubbleaway_mist.webp", true),
            load("bubbleaway_glint.webp", true),
            load("bubbleaway_popring.webp", true),
            load("blaze_noise.webp", false)
        ]);
        noise.wrapS = noise.wrapT = RepeatWrapping;
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;

        this.planeGeo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
        this.sphereGeo = new SphereGeometry(1, 36, 24);

        const additive = (map, glow) => {
            const m = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            m.userData.glow = glow;
            return m;
        };

        this.materials = {
            satBubble: new MeshBasicMaterial({ map: bubble, transparent: true, blending: NormalBlending, depthWrite: false }),
            droplet: new MeshBasicMaterial({ map: droplet, transparent: true, blending: NormalBlending, depthWrite: false }),
            mist: new MeshBasicMaterial({ map: mist, transparent: true, blending: NormalBlending, depthWrite: false }),
            glintGlow: additive(glint, true),
            glintPlain: additive(glint, false),
            popRingGlow: additive(popRing, true),
            popRingPlain: additive(popRing, false),
            ripple: new ShaderMaterial({
                uniforms: { noiseMap: { value: noise }, uTime: { value: 0 }, uSeed: { value: 0 } },
                vertexShader: this.rippleVS,
                fragmentShader: this.rippleFS,
                transparent: true,
                premultipliedAlpha: true,
                depthWrite: false
            }),
            bubble: new ShaderMaterial({
                uniforms: {
                    noiseMap: { value: noise },
                    uTime: { value: 0 },
                    uSeed: { value: 0 },
                    uWobble: { value: 1 },
                    uRupture: { value: 0 },
                    uOpacity: { value: 1 },
                    uFlash: { value: 0 }
                },
                vertexShader: this.bubbleVS,
                fragmentShader: this.bubbleFS,
                transparent: true,
                premultipliedAlpha: true,
                depthWrite: false,
                side: DoubleSide
            })
        };
    }

    async play() {
        const Bubble = PlayAnimationBubbleAway;
        const mesh = this.dicemesh;
        const holder = mesh?.parent;
        if (!holder) return false;
        Bubble.active++;
        this.counted = true;

        const quarks = await import('dice-so-nice-quarks');
        const { ApplyForce, ColorOverLife, ConstantValue, IntervalValue, Noise, ParticleSystem, RenderMode, SizeOverLife } = quarks;
        const renderer = await this.particleRenderer();
        const crowded = Bubble.active > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        this.crowded = crowded;
        this.holder = holder;
        this.origPos = holder.position.clone();
        this.origScale = mesh.scale.clone();
        this.wasVisible = mesh.visible;
        this.dieMat = mesh.die?.isolateMaterial?.() ?? null;
        if (this.dieMat) this.origColor = this.dieMat.color?.clone() ?? null;

        this.seed = Math.random() * Math.PI * 2;
        this.driftSign = Math.random() < 0.5 ? 1 : -1;
        this.bubbleR = (crowded ? 0.92 : 1.02) * u;

        const ripMat = Bubble.materials.ripple;
        this.rippleMesh = new Mesh(Bubble.planeGeo, ripMat);
        this.rippleMesh.position.set(this.origPos.x, 0.008, this.origPos.z);
        this.rippleMesh.scale.setScalar((crowded ? 1.48 : 1.78) * u);
        this.rippleMesh.renderOrder = 1;
        this.rippleMesh.onBeforeRender = () => {
            ripMat.uniforms.uTime.value = this.time;
            ripMat.uniforms.uSeed.value = this.seed;
            ripMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.rippleMesh);

        const bubMat = Bubble.materials.bubble;
        this.bubbleMesh = new Mesh(Bubble.sphereGeo, bubMat);
        this.bubbleMesh.position.set(this.origPos.x, 0.52 * u, this.origPos.z);
        this.bubbleMesh.scale.setScalar(0.01);
        this.bubbleMesh.renderOrder = 4;
        this.bWobble = 1;
        this.bRupture = 0;
        this.bOpacity = 0;
        this.bFlash = 0;
        this.bubbleMesh.onBeforeRender = () => {
            bubMat.uniforms.uTime.value = this.time;
            bubMat.uniforms.uSeed.value = this.seed;
            bubMat.uniforms.uWobble.value = this.bWobble;
            bubMat.uniforms.uRupture.value = this.bRupture;
            bubMat.uniforms.uOpacity.value = this.bOpacity;
            bubMat.uniforms.uFlash.value = this.bFlash;
            bubMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.bubbleMesh);
        this.box.diceScene.glowHidden.add(this.bubbleMesh);

        this.satQueue = new Bubble.PopQueue();
        const satBubbles = new ParticleSystem({
            duration: 1.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.satQueue,
            startLife: new IntervalValue(0.36, 0.68),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.14 * u, 0.30 * u),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new ApplyForce(new Vector3(0, 1, -0.35), new ConstantValue(1.35 * u)),
                new Noise(new ConstantValue(3.2), new ConstantValue(0.45 * u)),
                new SizeOverLife(Bubble.curve(quarks, 0.35, 1.0, 1.08, 0.15)),
                new ColorOverLife(Bubble.gradient(quarks, [[1, 1, 1, 0], [0.95, 0.99, 1, 1]], [[0, 0], [0.95, 0.14], [0.9, 0.72], [0, 1]]))
            ],
            material: Bubble.materials.satBubble,
            renderMode: RenderMode.BillBoard,
            renderOrder: 5
        });
        this.satQueue.system = satBubbles;

        this.dropQueue = new Bubble.PopQueue();
        const dropGrav = {
            type: "BubbleAwayDropGrav",
            initialize() {},
            update(p, delta) {
                p.velocity.y -= 10.2 * u * delta;
                p.velocity.multiplyScalar(0.58 ** delta);
                if (p.position.y < 0.04 * u) {
                    p.position.y = 0.04 * u;
                    p.velocity.y = Math.abs(p.velocity.y) * 0.22;
                    p.velocity.x *= 0.62;
                    p.velocity.z *= 0.62;
                }
            },
            frameUpdate() {}, reset() {}, clone() { return this; }
        };
        const droplets = new ParticleSystem({
            duration: 1.5,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.dropQueue,
            startLife: new IntervalValue(0.34, 0.70),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.08 * u, 0.21 * u),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                dropGrav,
                new SizeOverLife(Bubble.curve(quarks, 0.75, 1.05, 0.9, 0.2)),
                new ColorOverLife(Bubble.gradient(quarks, [[1, 1, 1, 0], [0.85, 0.98, 1, 0.7], [0.55, 0.92, 1, 1]], [[0, 0], [0.98, 0.08], [0.85, 0.62], [0, 1]]))
            ],
            material: Bubble.materials.droplet,
            renderMode: RenderMode.BillBoard,
            renderOrder: 6
        });
        this.dropQueue.system = droplets;

        this.mistQueue = new Bubble.PopQueue();
        const mistSys = new ParticleSystem({
            duration: 1.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.mistQueue,
            startLife: new IntervalValue(0.24, 0.42),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.30 * u, 0.54 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new SizeOverLife(Bubble.curve(quarks, 0.45, 0.95, 1.22, 1.38)),
                new ColorOverLife(Bubble.gradient(quarks, [[0.85, 0.98, 1, 0], [0.65, 0.92, 1, 1]], [[0, 0], [0.20, 0.14], [0.10, 0.58], [0, 1]]))
            ],
            material: Bubble.materials.mist,
            renderMode: RenderMode.BillBoard,
            renderOrder: 5
        });
        this.mistQueue.system = mistSys;

        this.ringQueue = new Bubble.PopQueue();
        const popRings = new ParticleSystem({
            duration: 1.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.ringQueue,
            startLife: new ConstantValue(0.28),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(this.bubbleR * 2.15),
            startRotation: new IntervalValue(0, Math.PI * 2),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new SizeOverLife(Bubble.curve(quarks, 0.72, 1.02, 1.18, 1.28)),
                new ColorOverLife(Bubble.gradient(quarks, [[0.90, 1.0, 1.0, 0], [0.32, 0.92, 1.0, 0.55], [0.12, 0.55, 0.95, 1]], [[0.85, 0], [0.48, 0.45], [0, 1]]))
            ],
            material: crowded ? Bubble.materials.popRingPlain : Bubble.materials.popRingGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 6
        });
        this.ringQueue.system = popRings;

        this.glintQueue = new Bubble.PopQueue();
        const glints = new ParticleSystem({
            duration: 1.4,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.glintQueue,
            startLife: new IntervalValue(0.24, 0.56),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.11 * u, 0.25 * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new SizeOverLife(Bubble.curve(quarks, 0.2, 1.0, 0.8, 0.0)),
                new ColorOverLife(Bubble.gradient(quarks, [[1.0, 1.0, 1.0, 0], [0.35, 0.96, 1.0, 0.55], [0.14, 0.62, 1.0, 1]], [[0, 0], [0.95, 0.14], [0.7, 0.65], [0, 1]]))
            ],
            material: crowded ? Bubble.materials.glintPlain : Bubble.materials.glintGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 7
        });
        this.glintQueue.system = glints;

        this.systems = [satBubbles, droplets, mistSys, popRings, glints];
        this.pivot = new Object3D();
        for (const s of this.systems) {
            this.pivot.add(s.emitter);
            renderer.addSystem(s);
        }
        this.box.scene.add(this.pivot);

        this.time = 0;
        this.last = performance.now();
        this.playSound(Bubble.sound);
        this.satAcc = 0;
        this.popped = false;
        this.dissolveFlashDone = false;
    }

    triggerPop(center) {
        const u = this.u;
        const R = this.bubbleR;
        const dropCount = this.crowded ? 26 : 48;

        this.ringQueue.push(center.clone(), new Vector3(0, 0.2 * u, 0), 1.0);
        for (let i = 0; i < (this.crowded ? 2 : 3); i++) {
            const a = Math.random() * Math.PI * 2;
            const off = new Vector3(Math.cos(a) * R * 0.25, (Math.random() - 0.5) * R * 0.18, Math.sin(a) * R * 0.25);
            this.mistQueue.push(center.clone().add(off), off.clone().multiplyScalar(0.9), 0.75 + Math.random() * 0.35);
        }

        for (let i = 0; i < dropCount; i++) {
            const phi = (i / dropCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.42;
            const cosT = (Math.random() - 0.35) * 1.1;
            const sinT = Math.sqrt(Math.max(0.08, 1 - Math.min(0.92, cosT * cosT)));
            const dir = new Vector3(Math.cos(phi) * sinT, cosT, Math.sin(phi) * sinT).normalize();
            const spawn = center.clone().addScaledVector(dir, R * (0.74 + Math.random() * 0.28));
            const spd = (0.80 + Math.random() * 2.25) * u;
            const vel = dir.multiplyScalar(spd);
            vel.y += (0.50 + Math.random() * 0.85) * u;
            this.dropQueue.push(spawn, vel, 0.48 + Math.random() * 1.02);
        }

        const glintCount = this.crowded ? 6 : 12;
        for (let i = 0; i < glintCount; i++) {
            const a = (i / glintCount) * Math.PI * 2 + Math.random() * 0.5;
            const rad = R * (0.35 + Math.random() * 0.65);
            const p = center.clone().add(new Vector3(Math.cos(a) * rad, (Math.random() - 0.3) * R * 0.5, Math.sin(a) * rad));
            const v = new Vector3(Math.cos(a) * 0.65 * u, (0.45 + Math.random() * 0.7) * u, Math.sin(a) * 0.65 * u);
            this.glintQueue.push(p, v, 0.75 + Math.random() * 0.65);
        }
    }

    render() {
        const Bubble = PlayAnimationBubbleAway;
        const { popStart, popEnd, duration, smooth } = Bubble;
        const now = performance.now();
        const dt = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += dt;
        const t = this.time;

        if (!this.dicemesh.parent || t >= duration) {
            if (t >= duration && (t >= duration + 0.5 || this.systems.every(s => !s.emitter.parent || s.particleNum === 0))) {
                return this.destroy(true);
            }
            if (!this.dicemesh.parent) return this.destroy(false);
        }

        const u = this.u;
        const rise = smooth(0.06, popStart, t);
        const swell = 1 - Math.pow(1 - Math.min(1, t / 0.24), 3);
        const wobbleAmp = 0.045 * Math.sin(t * 14.0);
        const popT = Math.max(0, (t - popStart) / (popEnd - popStart));

        const bx = this.origPos.x + this.driftSign * 0.16 * u * Math.sin(t * 5.2) * rise;
        const by = this.origPos.y + (0.26 + 0.92 * rise) * u;
        const bz = this.origPos.z - 0.24 * u * rise;
        const center = new Vector3(bx, by, bz);

        if (t < popStart) {
            const dieShrink = smooth(0.14, popStart - 0.05, t);
            const scaleLeft = Math.max(0.001, 1 - dieShrink * dieShrink * (1.6 - 0.6 * dieShrink));
            this.holder.position.set(
                this.origPos.x + (bx - this.origPos.x) * 0.72,
                this.origPos.y + 0.78 * u * rise,
                this.origPos.z + (bz - this.origPos.z) * 0.72
            );
            this.dicemesh.scale.copy(this.origScale).multiplyScalar(scaleLeft);
            if (this.dieMat && this.origColor) {
                this.dieMat.color.copy(this.origColor).lerp(Bubble.aquaTint, dieShrink * 0.65);
            }
            if (scaleLeft <= 0.03) {
                this.dicemesh.visible = false;
                if (!this.dissolveFlashDone) {
                    this.dissolveFlashDone = true;
                    this.glintQueue.push(center.clone(), new Vector3(0, 0.35 * u, 0), 1.45);
                }
            }
        } else {
            this.dicemesh.visible = false;
        }

        if (t < popEnd) {
            this.bubbleMesh.visible = true;
            this.bubbleMesh.position.copy(center);
            const rCur = this.bubbleR * swell * (1 + wobbleAmp + 0.10 * Math.min(1, popT));
            this.bubbleMesh.scale.setScalar(Math.max(0.01, rCur));
            this.bWobble = 1.0 - 0.55 * smooth(0.50, popStart, t);
            this.bRupture = Math.min(1, popT);
            this.bOpacity = Math.min(1, t / 0.10) * (1 - Math.max(0, (popT - 0.72) / 0.28));
            this.bFlash = Math.exp(-Math.pow((t - (popStart - 0.08)) / 0.11, 2));
        } else {
            this.bubbleMesh.visible = false;
        }

        if (dt > 0 && t > 0.04 && t < popStart - 0.04) {
            this.satAcc += dt * (this.crowded ? 14 : 28);
            while (this.satAcc >= 1) {
                this.satAcc -= 1;
                const a = Math.random() * Math.PI * 2;
                const rad = this.bubbleR * (0.62 + Math.random() * 0.55);
                const pos = new Vector3(
                    center.x + Math.cos(a) * rad,
                    Math.max(0.08 * u, center.y + (Math.random() - 0.6) * this.bubbleR * 0.7),
                    center.z + Math.sin(a) * rad
                );
                const vel = new Vector3(Math.cos(a) * 0.35 * u, (0.45 + Math.random() * 0.75) * u, -0.25 * u + Math.sin(a) * 0.35 * u);
                this.satQueue.push(pos, vel, 0.55 + Math.random() * 0.85);
            }
        }

        if (!this.popped && t >= popStart) {
            this.popped = true;
            this.triggerPop(center);
        }

        this.rippleMesh.visible = t < duration;
    }

    destroy(finished = false) {
        if (this.destroyed) return;
        this.destroyed = true;
        if (this.counted) PlayAnimationBubbleAway.active--;
        if (this.holder && this.origPos) this.holder.position.copy(this.origPos);
        if (this.origScale) this.dicemesh.scale.copy(this.origScale);
        if (this.dieMat && this.origColor) this.dieMat.color.copy(this.origColor);
        this.dicemesh.visible = finished ? false : this.wasVisible;
        for (const s of this.systems ?? []) s.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        if (this.rippleMesh) this.box.scene.remove(this.rippleMesh);
        if (this.bubbleMesh) {
            this.box.scene.remove(this.bubbleMesh);
            this.box.diceScene.glowHidden.delete(this.bubbleMesh);
        }
    }
}
