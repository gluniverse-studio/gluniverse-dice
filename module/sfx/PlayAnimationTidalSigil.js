import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, LinearFilter, Mesh, MeshBasicMaterial, NormalBlending, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';

export class PlayAnimationTidalSigil extends DiceSFX {
    static id = "PlayAnimationTidalSigil";
    static specialEffectName = "DICESONICE.PlayAnimationTidalSigil";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationTidalSigil.webp";
    static moments = ["result"];
    static sound = "modules/dice-so-nice/sfx/sounds/tidalsigil.mp3";
    static planeGeo = null;
    static materials = null;
    static live = new Set();
    static DURATION = 2.05;
    static RIBBON_SEGS = 44;

    static groundVS = /* glsl */`
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static groundFS = /* glsl */`
    uniform sampler2D sigilMap;
    uniform sampler2D noiseMap;
    uniform float uTime;
    uniform float uSeed;
    uniform float uCrowd;
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP);
        if (r > 1.0 || uTime > 2.05) discard;

        float t = uTime;
        vec2 dir = r > 1e-4 ? vP / r : vec2(1.0, 0.0);

        float spin = t * 0.24 + uSeed;
        float cs = cos(spin), sn = sin(spin);
        vec2 pRot = mat2(cs, -sn, sn, cs) * vP;

        //the sigil stays inside r = 0.78 so the outer ripple has room
        vec2 sUV = pRot / 0.78 * 0.5 + 0.5;
        vec4 sTex = (sUV.x > 0.0 && sUV.x < 1.0 && sUV.y > 0.0 && sUV.y < 1.0)
            ? texture2D(sigilMap, sUV)
            : vec4(0.0);

        vec3 n1 = texture2D(noiseMap, pRot * 1.15 + vec2(t * 0.14, -t * 0.11) + uSeed).rgb;
        vec3 n2 = texture2D(noiseMap, pRot * 1.65 + vec2(-t * 0.12, t * 0.16) - uSeed * 0.7).rgb;
        float caust = pow(clamp(1.0 - abs(n1.r - n2.g) * 2.6, 0.0, 1.0), 3.2);
        float caustSoft = clamp((n1.b + n2.r) * 0.5, 0.0, 1.0);

        float bloom = smoothstep(0.0, 0.28, t);
        float poolFade = bloom * (1.0 - smoothstep(1.28, 1.92, t));
        float poolMask = smoothstep(0.79, 0.34, r + (n1.r - 0.5) * 0.08) * poolFade;

        float revealR = mix(0.08, 1.05, smoothstep(0.0, 0.36, t));
        float sigilReveal = smoothstep(revealR + 0.08, revealR - 0.12, r / 0.78);
        float sigilFade = sigilReveal * (1.0 - smoothstep(1.18, 1.82, t));
        float pulse = 0.85 + 0.15 * sin(t * 7.5 - r * 9.0) + 0.32 * exp(-pow((t - 0.42) / 0.22, 2.0));
        float waveRun = 0.65 + 0.55 * caust;

        float runeCore = sTex.r * sigilFade * pulse * waveRun;
        float runeGlow = sTex.g * sigilFade * (0.72 + 0.28 * caustSoft);

        //two rings: the opening wave, then the wave when the ribbons break
        float gSum = 0.0;
        {
            float front = 0.22 + 0.54 * t;
            float sigma = 0.065 + 0.06 * t;
            float d = r - front;
            float env = exp(-(d * d) / (2.0 * sigma * sigma)) * (1.0 - smoothstep(0.76, 1.0, r));
            float fade = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.85, 1.65, t));
            float ph = 30.0 * (r - 0.22 - 0.58 * t) + 1.0;
            gSum += 0.36 * env * fade * sin(ph) * exp(1.1 * (cos(ph) - 1.0));
        }
        if (t > 0.72) {
            float tw = t - 0.72;
            float front = 0.26 + 0.56 * tw;
            float sigma = 0.06 + 0.065 * tw;
            float d = r - front;
            float env = exp(-(d * d) / (2.0 * sigma * sigma)) * (1.0 - smoothstep(0.78, 1.0, r));
            float fade = smoothstep(0.0, 0.06, tw) * (1.0 - smoothstep(0.60, 1.25, tw));
            float ph = 32.0 * (r - 0.26 - 0.60 * tw) + 1.1;
            gSum += 0.34 * env * fade * sin(ph) * exp(1.1 * (cos(ph) - 1.0));
        }

        vec2 g = gSum * dir;
        g /= 1.0 + 1.2 * length(g);
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 L = normalize(vec3(-0.35, 1.0, -0.32));
        float relief = dot(N, L) - L.y;
        vec3 H = normalize(L + vec3(0.0, 1.0, 0.0));
        float glint = pow(max(dot(N, H), 0.0), 340.0);

        vec3 poolCol = vec3(0.03, 0.20, 0.40) * poolMask * 0.56;
        vec3 caustCol = vec3(0.18, 0.88, 1.0) * caust * poolMask * 0.52;
        vec3 runeHaloCol = vec3(0.08, 0.68, 0.96) * runeGlow * 0.72;
        vec3 runeLineCol = mix(vec3(0.28, 0.92, 1.0), vec3(0.95, 0.99, 0.96), clamp(runeCore * 0.95, 0.0, 1.0)) * runeCore * 1.24;
        vec3 rippleBright = vec3(0.84, 0.97, 1.0) * (max(relief, 0.0) * 1.05 + glint * 1.35);

        float dark = clamp(max(-relief, 0.0) * 0.75 + poolMask * 0.30, 0.0, 0.44);
        vec3 bright = (caustCol + runeHaloCol + runeLineCol + rippleBright) * uCrowd;

        float lum = max(bright.r, max(bright.g, bright.b));
        float alpha = clamp(lum * 0.92 + dark * 0.85, 0.0, 0.88);
        if (alpha < 0.004) discard;
        vec3 rgb = min(poolCol + bright * 0.92, vec3(alpha));
        gl_FragColor = vec4(rgb, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static ribbonVS = /* glsl */`
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
    }
`;

    static ribbonFS = /* glsl */`
    uniform sampler2D noiseMap;
    uniform float uTime;
    uniform float uAlpha;
    varying vec2 vUv;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        //vUv.x runs along the ribbon (0 at the tail, 1 at the head), vUv.y across it
        float across = abs(vUv.y * 2.0 - 1.0);
        float edgeMask = 1.0 - smoothstep(0.58, 1.0, across);
        float tipMask = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 1.0, vUv.x));
        float shape = edgeMask * tipMask * uAlpha;
        if (shape < 0.005) discard;

        vec2 flow1 = vec2(vUv.x * 2.8 - uTime * 2.2, vUv.y * 1.4);
        vec2 flow2 = vec2(vUv.x * 4.2 - uTime * 3.1, vUv.y * 2.2 + 0.35);
        float n1 = texture2D(noiseMap, flow1).r;
        float n2 = texture2D(noiseMap, flow2).g;
        float caust = pow(clamp(1.0 - abs(n1 - n2) * 2.4, 0.0, 1.0), 2.4);

        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewW);
        float fres = pow(1.0 - abs(dot(N, V)), 1.6);
        vec3 L = normalize(vec3(-0.35, 1.0, -0.3));
        float spec = pow(max(abs(dot(N, normalize(L + V))), 0.0), 28.0);

        float rimLine = smoothstep(0.50, 0.85, across) * edgeMask;
        float headFoam = smoothstep(0.68, 0.94, vUv.x);

        vec3 deepAqua = vec3(0.06, 0.44, 0.78);
        vec3 magicCyan = vec3(0.28, 0.94, 1.0);
        vec3 foamWhite = vec3(0.94, 0.99, 1.0);

        vec3 col = deepAqua * (0.65 + 0.35 * n1)
            + magicCyan * (caust * 0.75 + fres * 0.55 + rimLine * 0.45)
            + foamWhite * (spec * 0.65 + headFoam * 0.55 + rimLine * caust * 0.55);

        float alpha = clamp(shape * (0.48 + 0.36 * fres + 0.30 * caust + 0.28 * rimLine + 0.25 * headFoam), 0.0, 0.90);
        vec3 premul = min(col * alpha, vec3(alpha));
        gl_FragColor = vec4(premul, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static SprayQueue = class extends ParticleQueue {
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
        const load = async (url, srgb = true) => {
            const t = await this.loadAsset(DiceSFXManager.TextureLoader, url);
            if (srgb) t.colorSpace = SRGBColorSpace;
            return t;
        };
        const [sigil, droplet, glint, noise] = await Promise.all([
            load("modules/dice-so-nice/sfx/textures/tidalsigil_sigil.webp", false),
            load("modules/dice-so-nice/sfx/textures/tidalsigil_droplet.webp", true),
            load("modules/dice-so-nice/sfx/textures/tidalsigil_glint.webp", true),
            load("modules/dice-so-nice/sfx/textures/blaze_noise.webp", false)
        ]);
        sigil.generateMipmaps = false;
        sigil.minFilter = LinearFilter;
        noise.wrapS = noise.wrapT = RepeatWrapping;
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;

        this.planeGeo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

        const glintMat = glow => {
            const m = new MeshBasicMaterial({ map: glint, transparent: true, blending: AdditiveBlending, depthWrite: false });
            m.userData.glow = glow;
            return m;
        };

        this.materials = {
            droplet: new MeshBasicMaterial({ map: droplet, transparent: true, blending: NormalBlending, depthWrite: false }),
            glintGlow: glintMat(true),
            glintPlain: glintMat(false),
            ground: new ShaderMaterial({
                uniforms: {
                    sigilMap: { value: sigil },
                    noiseMap: { value: noise },
                    uTime: { value: 0 },
                    uSeed: { value: 0 },
                    uCrowd: { value: 1 }
                },
                vertexShader: this.groundVS,
                fragmentShader: this.groundFS,
                transparent: true,
                premultipliedAlpha: true,
                depthWrite: false
            }),
            ribbon: new ShaderMaterial({
                uniforms: {
                    noiseMap: { value: noise },
                    uTime: { value: 0 },
                    uAlpha: { value: 1 }
                },
                vertexShader: this.ribbonVS,
                fragmentShader: this.ribbonFS,
                transparent: true,
                premultipliedAlpha: true,
                depthWrite: false,
                side: DoubleSide
            })
        };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ApplyForce, ColorOverLife, ConstantValue, IntervalValue, Noise, ParticleSystem, RenderMode, SizeOverLife } = quarks;
        const Fx = PlayAnimationTidalSigil;
        Fx.live.add(this);
        const renderer = await this.particleRenderer();
        const crowded = Fx.live.size > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        this.crowded = crowded;
        const at = this.dicemesh.parent.position;
        this.at = at.clone();
        this.seed = Math.random() * Math.PI * 2;
        this.dirSign = Math.random() < 0.5 ? 1 : -1;

        const groundMat = Fx.materials.ground;
        this.groundMesh = new Mesh(Fx.planeGeo, groundMat);
        this.groundMesh.position.set(at.x, 0.008, at.z);
        this.groundMesh.scale.setScalar((crowded ? 1.52 : 1.92) * u);
        this.groundMesh.renderOrder = 1;
        //the effects share one material, and three.js only sends the uniforms of a material again when uniformsNeedUpdate is set
        this.groundMesh.onBeforeRender = () => {
            groundMat.uniforms.uTime.value = this.time;
            groundMat.uniforms.uSeed.value = this.seed;
            groundMat.uniforms.uCrowd.value = this.crowded ? 0.78 : 1.0;
            groundMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.groundMesh);

        this.ribbonCount = crowded ? 2 : 3;
        const vertsPerRibbon = (Fx.RIBBON_SEGS + 1) * 2;
        const idxPerRibbon = Fx.RIBBON_SEGS * 6;
        const totalVerts = this.ribbonCount * vertsPerRibbon;
        const totalIdx = this.ribbonCount * idxPerRibbon;

        const geo = new BufferGeometry();
        this.ribPos = new BufferAttribute(new Float32Array(totalVerts * 3), 3).setUsage(DynamicDrawUsage);
        this.ribNorm = new BufferAttribute(new Float32Array(totalVerts * 3), 3).setUsage(DynamicDrawUsage);
        this.ribUv = new BufferAttribute(new Float32Array(totalVerts * 2), 2).setUsage(DynamicDrawUsage);
        const indices = new Uint16Array(totalIdx);
        let io = 0;
        for (let r = 0; r < this.ribbonCount; r++) {
            const vo = r * vertsPerRibbon;
            for (let i = 0; i < Fx.RIBBON_SEGS; i++) {
                const a = vo + i * 2, b = a + 1, c = a + 2, d = a + 3;
                indices[io++] = a; indices[io++] = b; indices[io++] = c;
                indices[io++] = b; indices[io++] = d; indices[io++] = c;
            }
        }
        geo.setAttribute("position", this.ribPos);
        geo.setAttribute("normal", this.ribNorm);
        geo.setAttribute("uv", this.ribUv);
        geo.setIndex(new BufferAttribute(indices, 1));

        const ribMat = Fx.materials.ribbon;
        this.ribbonMesh = new Mesh(geo, ribMat);
        this.ribbonMesh.frustumCulled = false;
        this.ribbonMesh.renderOrder = 3;
        this.ribbonMesh.onBeforeRender = () => {
            ribMat.uniforms.uTime.value = this.time;
            ribMat.uniforms.uAlpha.value = this.ribbonAlpha;
            ribMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.ribbonMesh);
        this.ribbonAlpha = 0;

        this.dropQueue = new Fx.SprayQueue();
        const dropGravity = {
            type: "TidalDropGravity",
            initialize() {},
            update(p, delta) {
                p.velocity.y -= 9.5 * u * delta;
                p.velocity.multiplyScalar(0.65 ** delta);
                if (p.position.y < 0.04 * u) {
                    p.position.y = 0.04 * u;
                    p.velocity.y = Math.abs(p.velocity.y) * 0.18;
                    p.velocity.x *= 0.6;
                    p.velocity.z *= 0.6;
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
            startLife: new IntervalValue(0.36, 0.72),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.09 * u, 0.21 * u),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                dropGravity,
                new SizeOverLife(Fx.curve(quarks, 0.65, 1.05, 0.95, 0.25)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.85, 0.98, 1, 0.65], [0.55, 0.92, 1, 1]], [[0, 0], [0.95, 0.10], [0.85, 0.65], [0, 1]]))
            ],
            material: Fx.materials.droplet,
            renderMode: RenderMode.BillBoard,
            renderOrder: 4
        });
        this.dropQueue.system = droplets;

        this.glintQueue = new Fx.SprayQueue();
        const glints = new ParticleSystem({
            duration: 1.6,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: this.glintQueue,
            startLife: new IntervalValue(0.28, 0.62),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.11 * u, 0.23 * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new ApplyForce(new Vector3(0, 1, 0), new ConstantValue(0.75 * u)),
                new Noise(new ConstantValue(2.5), new ConstantValue(0.35 * u)),
                new SizeOverLife(Fx.curve(quarks, 0.2, 1.0, 0.8, 0.0)),
                new ColorOverLife(Fx.gradient(quarks, [[0.9, 1.0, 1.0, 0], [0.25, 0.92, 1.0, 0.55], [0.1, 0.55, 0.95, 1]], [[0, 0], [0.95, 0.18], [0.7, 0.68], [0, 1]]))
            ],
            material: crowded ? Fx.materials.glintPlain : Fx.materials.glintGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 5
        });
        this.glintQueue.system = glints;

        this.systems = [droplets, glints];
        this.pivot = new Object3D();
        for (const s of this.systems) {
            this.pivot.add(s.emitter);
            renderer.addSystem(s);
        }
        this.box.scene.add(this.pivot);

        this.time = 0;
        this.last = performance.now();
        this.sprayAcc = 0;
        this.glintAcc = 0;
        this.burstDone = false;
        this.updateRibbons(0);
        this.playSound(Fx.sound);
    }

    ribbonPoint(k, s, out) {
        const u = this.u;
        const scaleR = this.crowded ? 0.80 : 1.0;
        const phase = this.seed + (k / this.ribbonCount) * Math.PI * 2;
        const angle = phase + this.dirSign * (s * Math.PI * 1.95 + this.time * 1.45);
        const rBase = (1.16 - 0.52 * Math.sin(s * Math.PI * 0.82) + 0.36 * Math.pow(s, 2.2)) * scaleR * u;
        const wobble = 0.055 * u * Math.sin(s * 12.0 - this.time * 7.0 + k * 2.1);
        const r = rBase + wobble;
        const y = this.at.y * 0.12 + (0.04 + 1.38 * Math.pow(s, 0.88) - 0.18 * Math.max(0, s - 0.72)) * u;
        out.set(this.at.x + Math.cos(angle) * r, y, this.at.z + Math.sin(angle) * r);
        return out;
    }

    updateRibbons(dt) {
        const t = this.time;
        const headP = Math.min(1.06, Math.max(0, (t - 0.03) / 0.72));
        const tailP = Math.min(1.06, Math.max(0, (t - 0.36) / 0.92));
        const span = headP - tailP;
        const env = Math.min(1, t / 0.10) * (1 - Math.max(0, (t - 0.96) / 0.38));
        this.ribbonAlpha = span > 0.02 ? Math.max(0, env) : 0;

        if (this.ribbonAlpha <= 0.005) {
            this.ribbonMesh.visible = false;
            return;
        }
        this.ribbonMesh.visible = true;

        const u = this.u;
        const baseW = (this.crowded ? 0.18 : 0.24) * u;
        const p = new Vector3(), pPrev = new Vector3(), pNext = new Vector3();
        const tang = new Vector3(), radial = new Vector3(), side = new Vector3(), norm = new Vector3();
        const vertsPerRibbon = (PlayAnimationTidalSigil.RIBBON_SEGS + 1) * 2;

        for (let k = 0; k < this.ribbonCount; k++) {
            const vo = k * vertsPerRibbon;
            for (let i = 0; i <= PlayAnimationTidalSigil.RIBBON_SEGS; i++) {
                const frac = i / PlayAnimationTidalSigil.RIBBON_SEGS;
                const s = tailP + span * frac;
                const sClamp = Math.max(0, Math.min(1, s));
                this.ribbonPoint(k, sClamp, p);
                this.ribbonPoint(k, Math.max(0, sClamp - 0.015), pPrev);
                this.ribbonPoint(k, Math.min(1, sClamp + 0.015), pNext);
                tang.subVectors(pNext, pPrev).normalize();

                radial.set(p.x - this.at.x, 0.35 * u, p.z - this.at.z).normalize();
                side.crossVectors(tang, radial);
                if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
                side.normalize();
                side.lerp(radial, 0.55).normalize();
                norm.crossVectors(side, tang).normalize();

                const taper = Math.sin(frac * Math.PI) ** 0.85;
                const w = baseW * taper * (0.72 + 0.42 * Math.sin(sClamp * Math.PI));

                const idx0 = vo + i * 2;
                const idx1 = idx0 + 1;
                this.ribPos.setXYZ(idx0, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w);
                this.ribPos.setXYZ(idx1, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
                this.ribNorm.setXYZ(idx0, norm.x, norm.y, norm.z);
                this.ribNorm.setXYZ(idx1, norm.x, norm.y, norm.z);
                this.ribUv.setXY(idx0, frac, 0);
                this.ribUv.setXY(idx1, frac, 1);
            }
        }
        this.ribPos.needsUpdate = true;
        this.ribNorm.needsUpdate = true;
        this.ribUv.needsUpdate = true;

        if (dt > 0 && t > 0.08 && t < 1.15) {
            this.sprayAcc += dt * (this.crowded ? 18 : 38);
            const tipPos = new Vector3(), prevPos = new Vector3(), vel = new Vector3();
            while (this.sprayAcc >= 1) {
                this.sprayAcc -= 1;
                const k = Math.floor(Math.random() * this.ribbonCount);
                const sSample = Math.max(0.05, Math.min(1, headP - Math.random() * Math.min(0.35, span)));
                this.ribbonPoint(k, sSample, tipPos);
                this.ribbonPoint(k, Math.max(0, sSample - 0.02), prevPos);
                vel.subVectors(tipPos, prevPos).normalize().multiplyScalar((1.1 + Math.random() * 1.6) * u);
                vel.x += (tipPos.x - this.at.x) * 0.9 + (Math.random() - 0.5) * 0.9 * u;
                vel.z += (tipPos.z - this.at.z) * 0.9 + (Math.random() - 0.5) * 0.9 * u;
                vel.y += (0.8 + Math.random() * 1.1) * u;
                this.dropQueue.push(tipPos.clone(), vel.clone(), 0.7 + Math.random() * 0.65);
            }
        }

        if (!this.burstDone && t >= 0.74) {
            this.burstDone = true;
            const count = this.crowded ? 12 : 24;
            const pt = new Vector3(), vel = new Vector3();
            for (let i = 0; i < count; i++) {
                const k = i % this.ribbonCount;
                const s = 0.45 + 0.52 * Math.random();
                this.ribbonPoint(k, s, pt);
                const ang = Math.atan2(pt.z - this.at.z, pt.x - this.at.x) + (Math.random() - 0.5) * 0.7;
                const spd = (1.2 + Math.random() * 2.1) * u;
                vel.set(Math.cos(ang) * spd, (1.0 + Math.random() * 1.6) * u, Math.sin(ang) * spd);
                this.dropQueue.push(pt.clone(), vel.clone(), 0.65 + Math.random() * 0.75);
                if (i % 2 === 0) {
                    this.glintQueue.push(pt.clone(), new Vector3((Math.random() - 0.5) * 0.5 * u, 0.5 * u, (Math.random() - 0.5) * 0.5 * u), 0.9 + Math.random() * 0.5);
                }
            }
        }
    }

    render() {
        const now = performance.now();
        const dt = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += dt;
        const t = this.time;

        this.updateRibbons(dt);

        if (dt > 0 && t > 0.08 && t < 1.35) {
            this.glintAcc += dt * (this.crowded ? 9 : 20);
            while (this.glintAcc >= 1) {
                this.glintAcc -= 1;
                const a = Math.random() * Math.PI * 2;
                const rad = (0.45 + Math.random() * 0.95) * (this.crowded ? 0.8 : 1.0) * this.u;
                const pos = new Vector3(this.at.x + Math.cos(a) * rad, 0.08 * this.u + Math.random() * 0.25 * this.u, this.at.z + Math.sin(a) * rad);
                const vel = new Vector3((Math.random() - 0.5) * 0.35 * this.u, (0.35 + Math.random() * 0.55) * this.u, (Math.random() - 0.5) * 0.35 * this.u);
                this.glintQueue.push(pos, vel, 0.7 + Math.random() * 0.6);
            }
        }

        const DURATION = PlayAnimationTidalSigil.DURATION;
        this.groundMesh.visible = t < DURATION;
        if (t > DURATION && (t > DURATION + 0.7 || this.systems.every(s => !s.emitter.parent || s.particleNum === 0))) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationTidalSigil.live.delete(this);
        for (const s of this.systems ?? []) s.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        if (this.groundMesh) this.box.scene.remove(this.groundMesh);
        if (this.ribbonMesh) {
            this.box.scene.remove(this.ribbonMesh);
            this.ribbonMesh.geometry.dispose();
        }
        this.destroyed = true;
    }
}
