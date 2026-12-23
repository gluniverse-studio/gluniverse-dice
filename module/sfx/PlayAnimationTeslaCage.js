import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, LinearFilter, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationTeslaCage extends DiceSFX {
    static id = "PlayAnimationTeslaCage";
    static specialEffectName = "DICESONICE.PlayAnimationTeslaCage";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationTeslaCage.webp";
    static moments = ["result"];

    static planeGeo = null;
    static domeGeo = null;
    static materials = null;
    static live = new Set();
    static DURATION = 1.52;
    static sound = "modules/dice-so-nice/sfx/sounds/teslacage.mp3";
    static MAX_QUADS = 1800;

    static sealVS = /* glsl */`
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static sealFS = /* glsl */`
    uniform sampler2D noiseMap;
    uniform float uTime;
    uniform float uSpin;
    uniform float uShrink;
    uniform vec2 uSeed;
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    //signed distance to a regular hexagon of circumradius R
    float sdHex(vec2 p, float R) {
        const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
        p = abs(p);
        p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
        p -= vec2(clamp(p.x, -k.z * R, k.z * R), R);
        return length(p) * sign(p.y);
    }

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP);
        if (r > 1.0 || uTime > 1.52) discard;

        float t = uTime;
        float env = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(1.24, 1.50, t));
        float collapseFlash = exp(-pow((t - 1.20) / 0.08, 2.0)) * 0.75;

        //turns with the cage so the pylons stay on the corners of the seal
        float cs = cos(-uSpin), sn = sin(-uSpin);
        vec2 q = mat2(cs, -sn, sn, cs) * (vP / max(0.35, uShrink));

        vec3 n = texture2D(noiseMap, q * 1.4 + vec2(t * 1.1, -t * 0.9) + uSeed).rgb;
        float hexR = 0.72;
        float dHex = abs(sdHex(q, hexR * 0.8660254));
        float jitter = (n.r - 0.5) * 0.032;

        float hexLine = exp(-pow((dHex + jitter) / 0.018, 2.0));
        float hexHalo = exp(-pow((dHex + jitter) / 0.065, 2.0)) * 0.34;
        float innerRing = exp(-pow((length(q) - hexR * 0.74 + jitter * 0.6) / 0.012, 2.0)) * 0.55;

        float ang = atan(q.y, q.x);
        float sec = floor((ang + 3.14159265) / 1.04719755 + 0.5) * 1.04719755 - 3.14159265;
        vec2 pylonPos = vec2(cos(sec), sin(sec)) * hexR;
        float dPylon = length(q - pylonPos);
        float pylonGlow = exp(-pow(dPylon / 0.068, 2.0)) * 1.15;
        float pylonCore = exp(-pow(dPylon / 0.026, 2.0)) * 1.25;

        float pulse = 0.80 + 0.20 * sin(t * 48.0 + n.g * 9.0) + collapseFlash;
        vec3 violet = vec3(0.48, 0.24, 1.0);
        vec3 cyan = vec3(0.32, 0.86, 1.0);
        vec3 hotWhite = vec3(0.96, 0.94, 1.0);

        vec3 col = violet * (hexHalo + hexLine * 0.65 + innerRing * 0.75 + pylonGlow * 0.65)
            + cyan * (innerRing * 0.45 + pylonGlow * 0.55)
            + hotWhite * (hexLine * 0.75 + pylonCore);
        col *= env * pulse * 0.76;

        float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 0.92);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static domeVS = /* glsl */`
    varying vec3 vNormalW;
    varying vec3 vViewW;
    varying vec3 vLocal;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vLocal = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
        #include <logdepthbuf_vertex>
    }
`;

    static domeFS = /* glsl */`
    uniform sampler2D noiseMap;
    uniform float uTime;
    uniform float uPulse;
    uniform float uReveal;
    varying vec3 vNormalW;
    varying vec3 vViewW;
    varying vec3 vLocal;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    float hexGrid(vec2 p) {
        p *= vec2(1.0, 1.1547005);
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(p, r) - h;
        vec2 b = mod(p - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        float d = max(abs(g.x), dot(abs(g), normalize(vec2(1.0, 1.7320508))));
        return 0.5 - d;
    }

    void main() {
        #include <logdepthbuf_fragment>
        if (uPulse < 0.004) discard;
        float h = clamp(vLocal.y, 0.0, 1.0);
        if (h > uReveal) discard;
        float leadEdge = exp(-pow((uReveal - h) / 0.08, 2.0)) * step(uReveal, 0.99);

        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewW);
        float fres = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.85);

        float ang = atan(vLocal.z, vLocal.x);
        vec2 gridUv = vec2(ang / 6.2831853 * 12.0, h * 4.5);
        float hd = hexGrid(gridUv);
        float gridLine = smoothstep(0.065, 0.015, hd);

        float n = texture2D(noiseMap, vec2(ang * 0.4 + uTime * 0.8, h * 1.4 - uTime * 1.2)).r;
        float shimmer = 0.55 + 0.45 * sin(h * 18.0 - uTime * 22.0 + n * 5.0);

        //nearly clear in the middle, so the die face stays readable
        float sideVis = 0.08 + 0.92 * fres;
        float intensity = (gridLine * 0.58 * shimmer + fres * 0.36 + leadEdge * 0.95) * sideVis * uPulse;
        vec3 col = mix(vec3(0.45, 0.24, 1.0), vec3(0.38, 0.90, 1.0), fres * 0.65 + leadEdge * 0.5) * intensity;
        col += vec3(0.94, 0.96, 1.0) * leadEdge * 0.60 * uPulse;

        float a = clamp(max(col.r, max(col.g, col.b)), 0.0, 0.44);
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static jagCurve3D(from, through, to, rough, depth, progress = 1.0) {
        const segs = 6;
        let pts = [];
        for (let i = 0; i <= segs; i++) {
            const t = (i / segs) * progress;
            const s = 1 - t;
            pts.push(new Vector3()
                .addScaledVector(from, s * s)
                .addScaledVector(through, 2 * s * t)
                .addScaledVector(to, t * t));
        }
        let amount = rough * from.distanceTo(to) * Math.sqrt(Math.max(0.15, progress));
        const dir = new Vector3(), u1 = new Vector3(), u2 = new Vector3(), up = new Vector3();
        for (let lv = 0; lv < depth; lv++) {
            const next = [pts[0]];
            for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1], b = pts[i];
                const mid = a.clone().add(b).multiplyScalar(0.5);
                dir.subVectors(b, a);
                const len = dir.length();
                if (len > 1e-5) {
                    dir.multiplyScalar(1 / len);
                    up.set(Math.abs(dir.y) < 0.85 ? 0 : 1, Math.abs(dir.y) < 0.85 ? 1 : 0, 0);
                    u1.crossVectors(dir, up).normalize();
                    u2.crossVectors(dir, u1).normalize();
                    mid.addScaledVector(u1, (Math.random() - 0.5) * 2 * amount);
                    mid.addScaledVector(u2, (Math.random() - 0.5) * 2 * amount);
                }
                next.push(mid, b);
            }
            pts = next;
            amount *= 0.54;
        }
        return pts;
    }

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationTeslaCage.sound));
        const load = async (url, srgb = true) => {
            const t = await this.loadAsset(DiceSFXManager.TextureLoader, url);
            if (srgb) t.colorSpace = SRGBColorSpace;
            return t;
        };
        const [core, halo, flash, spark, node, noise] = await Promise.all([
            load("modules/dice-so-nice/sfx/textures/teslacage_core.webp", true),
            load("modules/dice-so-nice/sfx/textures/teslacage_halo.webp", true),
            load("modules/dice-so-nice/sfx/textures/teslacage_flash.webp", true),
            load("modules/dice-so-nice/sfx/textures/teslacage_spark.webp", true),
            load("modules/dice-so-nice/sfx/textures/teslacage_node.webp", true),
            load("modules/dice-so-nice/sfx/textures/blaze_noise.webp", false)
        ]);
        noise.wrapS = noise.wrapT = RepeatWrapping;
        noise.generateMipmaps = false;
        noise.minFilter = LinearFilter;

        this.planeGeo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
        this.domeGeo = new SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);

        const additive = (map, glow, color = 0xffffff) => {
            const mat = new MeshBasicMaterial({ map, color, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
            mat.userData.glow = glow;
            return mat;
        };
        const spriteMat = (map, glow, color) => {
            const mat = new SpriteMaterial({ map, color, transparent: true, blending: AdditiveBlending, depthWrite: false });
            mat.userData.glow = glow;
            return mat;
        };

        this.materials = {
            core: additive(core, true, 0xf6f2ff),
            halo: additive(halo, false, 0x7a45ff),
            cyanHalo: additive(halo, false, 0x4ae0ff),
            flashGlow: additive(flash, true),
            flashPlain: additive(flash, false),
            sparkGlow: additive(spark, true),
            sparkPlain: additive(spark, false),
            pylonNode: spriteMat(node, false, 0x9c7aff),
            apexNodeGlow: spriteMat(flash, true, 0xe8f6ff),
            apexNodePlain: spriteMat(flash, false, 0xd8ecff),
            seal: new ShaderMaterial({
                uniforms: { noiseMap: { value: noise }, uTime: { value: 0 }, uSpin: { value: 0 }, uShrink: { value: 1 }, uSeed: { value: new Vector2() } },
                vertexShader: this.sealVS,
                fragmentShader: this.sealFS,
                transparent: true,
                premultipliedAlpha: true,
                blending: AdditiveBlending,
                depthWrite: false
            }),
            dome: new ShaderMaterial({
                uniforms: { noiseMap: { value: noise }, uTime: { value: 0 }, uPulse: { value: 0 }, uReveal: { value: 0 } },
                vertexShader: this.domeVS,
                fragmentShader: this.domeFS,
                transparent: true,
                premultipliedAlpha: true,
                blending: AdditiveBlending,
                depthWrite: false,
                side: DoubleSide
            })
        };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { CircleEmitter, ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;
        const Fx = PlayAnimationTeslaCage;
        Fx.live.add(this);
        const renderer = await this.particleRenderer();
        const crowded = Fx.live.size > 3;
        const u = 100 * this.computeScale();
        this.u = u;
        this.crowded = crowded;
        const at = this.dicemesh.parent.position;
        this.at = at.clone();
        this.baseR = (crowded ? 1.02 : 1.24) * u;
        this.baseAngle = Math.random() * Math.PI * 2;
        this.spinDir = Math.random() < 0.5 ? 1 : -1;
        this.sides = crowded ? 4 : 6;
        const many = n => Math.max(1, Math.round(crowded ? n * 0.5 : n));

        this.seed = new Vector2(Math.random(), Math.random());
        const sealMat = Fx.materials.seal;
        this.sealMesh = new Mesh(Fx.planeGeo, sealMat);
        this.sealMesh.position.set(at.x, 0.006, at.z);
        this.sealMesh.scale.setScalar(this.baseR / 0.72);
        this.sealMesh.renderOrder = 1;
        this.curSpin = this.baseAngle;
        this.curShrink = 1.0;
        //the effects share one material, and three.js only sends the uniforms of a material again when uniformsNeedUpdate is set
        this.sealMesh.onBeforeRender = () => {
            sealMat.uniforms.uTime.value = this.time;
            sealMat.uniforms.uSpin.value = this.curSpin;
            sealMat.uniforms.uShrink.value = this.curShrink;
            sealMat.uniforms.uSeed.value = this.seed;
            sealMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.sealMesh);

        const domeMat = Fx.materials.dome;
        this.domeMesh = new Mesh(Fx.domeGeo, domeMat);
        this.domeMesh.position.set(at.x, 0.02 * u, at.z);
        this.domeMesh.scale.set(this.baseR * 0.98, 1.56 * u, this.baseR * 0.98);
        this.domeMesh.renderOrder = 2;
        this.domePulse = 0;
        this.domeReveal = 0;
        this.domeMesh.onBeforeRender = () => {
            domeMat.uniforms.uTime.value = this.time;
            domeMat.uniforms.uPulse.value = this.domePulse;
            domeMat.uniforms.uReveal.value = this.domeReveal;
            domeMat.uniformsNeedUpdate = true;
        };
        this.box.scene.add(this.domeMesh);

        const mkGeo = () => {
            const g = new BufferGeometry();
            g.setAttribute("position", new BufferAttribute(new Float32Array(Fx.MAX_QUADS * 6 * 3), 3));
            g.setAttribute("uv", new BufferAttribute(new Float32Array(Fx.MAX_QUADS * 6 * 2), 2));
            g.setDrawRange(0, 0);
            return g;
        };
        this.coreMat = MaterialSpares.take(Fx.materials.core);
        this.haloMat = MaterialSpares.take(Fx.materials.halo);
        this.cyanMat = MaterialSpares.take(Fx.materials.cyanHalo);
        this.coreMat.userData.glow = !crowded;
        this.coreMesh = new Mesh(mkGeo(), this.coreMat);
        this.haloMesh = new Mesh(mkGeo(), this.haloMat);
        this.cyanMesh = new Mesh(mkGeo(), this.cyanMat);
        this.coreMesh.frustumCulled = this.haloMesh.frustumCulled = this.cyanMesh.frustumCulled = false;
        this.haloMesh.renderOrder = 3;
        this.cyanMesh.renderOrder = 4;
        this.coreMesh.renderOrder = 5;
        this.box.scene.add(this.haloMesh, this.cyanMesh, this.coreMesh);

        this.pylonMat = MaterialSpares.take(Fx.materials.pylonNode);
        this.pylons = [];
        for (let i = 0; i < this.sides; i++) {
            const sp = new Sprite(this.pylonMat);
            sp.renderOrder = 5;
            this.box.scene.add(sp);
            this.pylons.push(sp);
        }
        this.apexTemplate = crowded ? Fx.materials.apexNodePlain : Fx.materials.apexNodeGlow;
        this.apexMat = MaterialSpares.take(this.apexTemplate);
        this.apexSprite = new Sprite(this.apexMat);
        this.apexSprite.renderOrder = 6;
        this.box.scene.add(this.apexSprite);

        const spit = {
            type: "TeslaSpit",
            initialize(p) {
                const dx = p.position.x - at.x;
                const dz = p.position.z - at.z;
                const a = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.7;
                const spd = p.startSpeed;
                p.velocity.set(Math.cos(a) * spd, (0.45 + 0.85 * Math.random()) * spd, Math.sin(a) * spd);
            },
            update(p, delta) {
                p.velocity.y -= 13.5 * u * delta;
                p.velocity.multiplyScalar(0.52 ** delta);
                if (p.position.y < 0.04 * u) {
                    p.position.y = 0.04 * u;
                    p.velocity.y = Math.abs(p.velocity.y) * 0.34;
                }
            },
            frameUpdate() {}, reset() {}, clone() { return this; }
        };

        const sparks = new ParticleSystem({
            duration: 1.28,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new CircleEmitter({ radius: this.baseR * 0.92, thickness: 0.3 }),
            startLife: new IntervalValue(0.20, 0.46),
            startSpeed: new IntervalValue(1.9 * u, 4.4 * u),
            startSize: new IntervalValue(0.065 * u, 0.13 * u),
            emissionOverTime: new ConstantValue(many(22)),
            emissionBursts: [
                { time: 0.18, count: new ConstantValue(many(8)), cycle: 1, interval: 0, probability: 1 },
                { time: 1.20, count: new ConstantValue(many(18)), cycle: 1, interval: 0, probability: 1 }
            ],
            behaviors: [
                spit,
                new ColorOverLife(Fx.gradient(quarks, [[1.6, 1.8, 2.2, 0], [0.55, 0.75, 2.0, 0.35], [0.55, 0.25, 1.6, 0.75], [0.3, 0.1, 1.0, 1]], [[1, 0], [0.92, 0.58], [0, 1]]))
            ],
            material: crowded ? Fx.materials.sparkPlain : Fx.materials.sparkGlow,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.048,
            renderOrder: 6
        });

        const apexFlash = new ParticleSystem({
            duration: 1.32,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.22),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue((crowded ? 1.15 : 1.65) * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [
                { time: 0.17, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 },
                { time: 1.20, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }
            ],
            behaviors: [
                new SizeOverLife(Fx.curve(quarks, 0.45, 1.05, 0.85, 0.15)),
                new ColorOverLife(Fx.gradient(quarks, [[1.6, 1.85, 2.2, 0], [0.48, 0.35, 1.7, 1]], [[0.92, 0], [0, 1]]))
            ],
            material: crowded ? Fx.materials.flashPlain : Fx.materials.flashGlow,
            renderMode: RenderMode.BillBoard,
            renderOrder: 7
        });

        this.systems = [sparks, apexFlash];
        this.basePivot = new Object3D();
        this.basePivot.position.set(at.x, 0.10 * u, at.z);
        this.basePivot.rotation.x = -Math.PI / 2;
        this.basePivot.add(sparks.emitter);
        renderer.addSystem(sparks);
        this.box.scene.add(this.basePivot);

        this.apexPivot = new Object3D();
        this.apexPivot.position.set(at.x, 1.66 * u, at.z);
        this.apexPivot.add(apexFlash.emitter);
        renderer.addSystem(apexFlash);
        this.box.scene.add(this.apexPivot);

        this.time = 0;
        this.last = performance.now();
        this.stepTimer = 0;
        this.playSound(PlayAnimationTeslaCage.sound);
        this.surgeSeed = 0;
        this.updatePositions();
        this.redraw();
    }

    cageGeometry() {
        const u = this.u;
        const t = this.time;
        const at = this.at;
        this.curSpin = this.baseAngle + this.spinDir * (t * 0.42);
        const collapse = Math.max(0, Math.min(1, (t - 1.14) / 0.24));
        const breathe = 1.0 + 0.03 * Math.sin(t * 14.0);
        this.curShrink = (1.0 - 0.34 * collapse * collapse) * breathe;

        const Rbase = this.baseR * this.curShrink;
        const Rmid = Rbase * 0.84;
        const Rtop = Rbase * 0.44;
        const yBase = 0.06 * u;
        const yMid = (0.76 - 0.10 * collapse) * u;
        const yTop = (1.50 - 0.24 * collapse) * u;
        const yApex = (1.74 - 0.34 * collapse) * u;

        const basePts = [], midPts = [], topPts = [];
        for (let i = 0; i < this.sides; i++) {
            const a = this.curSpin + (i / this.sides) * Math.PI * 2;
            const c = Math.cos(a), s = Math.sin(a);
            basePts.push(new Vector3(at.x + c * Rbase, yBase, at.z + s * Rbase));
            midPts.push(new Vector3(at.x + c * Rmid, yMid, at.z + s * Rmid));
            const aTop = a + this.spinDir * 0.22;
            topPts.push(new Vector3(at.x + Math.cos(aTop) * Rtop, yTop, at.z + Math.sin(aTop) * Rtop));
        }
        const apex = new Vector3(at.x, yApex, at.z);
        return { basePts, midPts, topPts, apex, collapse };
    }

    updatePositions() {
        const { basePts, apex } = this.cageGeometry();
        const u = this.u;
        const t = this.time;
        const snapUp = Math.min(1, t / 0.18);
        const fade = 1 - Math.max(0, (t - 1.24) / 0.22);
        const pylonVis = Math.min(1, t / 0.05) * fade;
        const apexVis = Math.max(0, Math.min(1, (t - 0.14) / 0.08)) * fade;
        const jitter = 0.85 + 0.15 * Math.sin(t * 62);

        for (let i = 0; i < this.sides; i++) {
            const sp = this.pylons[i];
            sp.position.copy(basePts[i]);
            sp.position.y += 0.06 * u;
            const s = (0.26 + 0.06 * Math.sin(t * 36 + i * 1.4)) * u * pylonVis;
            sp.scale.setScalar(Math.max(0.001, s));
            sp.visible = pylonVis > 0.02;
        }
        this.pylonMat.opacity = Math.min(1, pylonVis * jitter);

        this.apexSprite.position.copy(apex);
        this.apexPivot.position.copy(apex);
        const surge = Math.exp(-Math.pow((t - 1.20) / 0.09, 2)) * 0.6 + Math.exp(-Math.pow((t - 0.18) / 0.08, 2)) * 0.45;
        const apexScale = (0.34 + 0.18 * surge + 0.06 * Math.sin(t * 50)) * u * (this.crowded ? 0.78 : 1.0);
        this.apexSprite.scale.setScalar(Math.max(0.001, apexScale * apexVis));
        this.apexSprite.visible = apexVis > 0.02;
        this.apexMat.opacity = Math.min(1, apexVis * (0.78 + 0.35 * surge));

        this.domeMesh.scale.set(this.baseR * this.curShrink * 0.98, (1.56 - 0.28 * Math.max(0, (t - 1.14) / 0.24)) * u, this.baseR * this.curShrink * 0.98);
        this.domeReveal = snapUp;
    }

    redraw() {
        const u = this.u;
        const t = this.time;
        const { basePts, midPts, topPts, apex } = this.cageGeometry();
        const strokes = [];
        const cyanStrokes = [];

        const upProg = Math.min(1, Math.max(0.08, t / 0.18));

        for (let i = 0; i < this.sides; i++) {
            const pLower = Math.min(1, upProg * 1.9);
            const ctrlLow = basePts[i].clone().lerp(midPts[i], 0.5);
            ctrlLow.x += (midPts[i].x - this.at.x) * 0.14;
            ctrlLow.z += (midPts[i].z - this.at.z) * 0.14;
            const lowArc = PlayAnimationTeslaCage.jagCurve3D(basePts[i], ctrlLow, midPts[i], 0.13, 2, pLower);
            strokes.push({ points: lowArc, width: 1.15 });

            if (upProg > 0.48) {
                const pUpper = Math.min(1, (upProg - 0.48) / 0.52);
                const ctrlUp = topPts[i].clone();
                ctrlUp.y += 0.14 * u;
                const upArc = PlayAnimationTeslaCage.jagCurve3D(midPts[i], ctrlUp, apex, 0.12, 3, pUpper);
                strokes.push({ points: upArc, width: 1.24 });
                cyanStrokes.push({ points: upArc, width: 0.78 });
            }
        }

        if (upProg > 0.52) {
            for (let i = 0; i < this.sides; i++) {
                const a = midPts[i], b = midPts[(i + 1) % this.sides];
                const mid = a.clone().add(b).multiplyScalar(0.5);
                mid.x += (mid.x - this.at.x) * 0.12;
                mid.z += (mid.z - this.at.z) * 0.12;
                const arc = PlayAnimationTeslaCage.jagCurve3D(a, mid, b, 0.14, 2, 1.0);
                strokes.push({ points: arc, width: 0.78 });
            }
        }

        if (upProg > 0.80) {
            for (let i = 0; i < this.sides; i++) {
                const a = topPts[i], b = topPts[(i + 1) % this.sides];
                const mid = a.clone().add(b).multiplyScalar(0.5);
                mid.y += 0.08 * u;
                const arc = PlayAnimationTeslaCage.jagCurve3D(a, mid, b, 0.13, 2, 1.0);
                strokes.push({ points: arc, width: 0.96 });
                cyanStrokes.push({ points: arc, width: 0.78 });
            }

            const diagCount = this.crowded ? 2 : 3;
            const offset = Math.floor(Math.random() * this.sides);
            for (let k = 0; k < diagCount; k++) {
                const i = (offset + k * 2) % this.sides;
                const a = basePts[i], b = midPts[(i + 1) % this.sides];
                const mid = a.clone().add(b).multiplyScalar(0.5);
                mid.x += (mid.x - this.at.x) * 0.10;
                mid.z += (mid.z - this.at.z) * 0.10;
                strokes.push({ points: PlayAnimationTeslaCage.jagCurve3D(a, mid, b, 0.16, 2, 1.0), width: 0.62 });
            }

            const whipCount = this.crowded ? 1 : 2;
            for (let w = 0; w < whipCount; w++) {
                const i = Math.floor(Math.random() * this.sides);
                const from = w === 0 ? apex : midPts[i];
                const ang = Math.random() * Math.PI * 2;
                const rad = (0.18 + Math.random() * 0.25) * u;
                const target = new Vector3(this.at.x + Math.cos(ang) * rad, this.at.y + 0.44 * u, this.at.z + Math.sin(ang) * rad);
                const mid = from.clone().add(target).multiplyScalar(0.5);
                mid.x += (Math.random() - 0.5) * 0.25 * u;
                mid.z += (Math.random() - 0.5) * 0.25 * u;
                const arc = PlayAnimationTeslaCage.jagCurve3D(from, mid, target, 0.20, 2, 1.0);
                strokes.push({ points: arc, width: 0.72 });
                cyanStrokes.push({ points: arc, width: 0.55 });
            }
        }

        this.fill(this.coreMesh, strokes, 0.056 * u);
        this.fill(this.haloMesh, strokes, 0.195 * u);
        this.fill(this.cyanMesh, cyanStrokes, 0.155 * u);
    }

    fill(mesh, strokes, baseW) {
        const pos = mesh.geometry.attributes.position;
        const uv = mesh.geometry.attributes.uv;
        let n = 0;
        const vT = new Vector3(), s1 = new Vector3(), s2 = new Vector3(), up = new Vector3();

        const emitQuad = (a, b, side, wa, wb) => {
            if (n + 6 > PlayAnimationTeslaCage.MAX_QUADS * 6) return;
            pos.setXYZ(n, a.x + side.x * wa, a.y + side.y * wa, a.z + side.z * wa); uv.setXY(n, 0.5, 0); n++;
            pos.setXYZ(n, a.x - side.x * wa, a.y - side.y * wa, a.z - side.z * wa); uv.setXY(n, 0.5, 1); n++;
            pos.setXYZ(n, b.x + side.x * wb, b.y + side.y * wb, b.z + side.z * wb); uv.setXY(n, 0.5, 0); n++;
            pos.setXYZ(n, b.x + side.x * wb, b.y + side.y * wb, b.z + side.z * wb); uv.setXY(n, 0.5, 0); n++;
            pos.setXYZ(n, a.x - side.x * wa, a.y - side.y * wa, a.z - side.z * wa); uv.setXY(n, 0.5, 1); n++;
            pos.setXYZ(n, b.x - side.x * wb, b.y - side.y * wb, b.z - side.z * wb); uv.setXY(n, 0.5, 1); n++;
        };

        for (const st of strokes) {
            const pts = st.points;
            const segCount = pts.length - 1;
            const wBase = baseW * st.width * 0.5;
            for (let i = 1; i < pts.length; i++) {
                const a = pts[i - 1], b = pts[i];
                vT.subVectors(b, a);
                const len = vT.length();
                if (len < 1e-5) continue;
                vT.multiplyScalar(1 / len);
                up.set(Math.abs(vT.y) < 0.85 ? 0 : 1, Math.abs(vT.y) < 0.85 ? 1 : 0, 0);
                s1.crossVectors(vT, up).normalize();
                s2.crossVectors(vT, s1).normalize();
                const fa = (i - 1) / segCount;
                const fb = i / segCount;
                const wa = wBase * (0.72 + 0.28 * Math.sin(fa * Math.PI));
                const wb = wBase * (0.72 + 0.28 * Math.sin(fb * Math.PI));
                emitQuad(a, b, s1, wa, wb);
                emitQuad(a, b, s2, wa, wb);
            }
        }
        pos.needsUpdate = uv.needsUpdate = true;
        mesh.geometry.setDrawRange(0, n);
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.time += delta;
        const t = this.time;

        this.updatePositions();

        this.stepTimer += delta;
        const stepInterval = t < 0.22 ? 0.032 : 0.062;
        if (this.stepTimer >= stepInterval && t < 1.38) {
            this.stepTimer = 0;
            this.surgeSeed = Math.random();
            this.redraw();
        }

        const env = Math.min(1, t / 0.04) * (1 - Math.max(0, (t - 1.24) / 0.16));
        const collapseSurge = Math.exp(-Math.pow((t - 1.20) / 0.07, 2)) * 0.45;
        const strobe = 0.74 + 0.26 * Math.sin(t * 62);
        const level = t > 1.40 ? 0 : Math.max(0, env * (strobe + collapseSurge));

        this.coreMat.opacity = Math.min(level * 1.35, 1);
        this.haloMat.opacity = Math.min(level * 0.90, 1);
        this.cyanMat.opacity = Math.min(level * 0.62, 1);
        this.coreMesh.visible = this.haloMesh.visible = this.cyanMesh.visible = level > 0.01;

        const domeBase = 0.30 + 0.35 * Math.exp(-Math.pow((t - 0.18) / 0.14, 2)) + 0.55 * Math.exp(-Math.pow((t - 1.20) / 0.10, 2)) + (this.surgeSeed > 0.68 ? 0.28 : 0);
        this.domePulse = Math.max(0, env * domeBase * (this.crowded ? 0.55 : 0.85));
        this.domeMesh.visible = this.domePulse > 0.01;
        const DURATION = PlayAnimationTeslaCage.DURATION;
        this.sealMesh.visible = t < DURATION;

        if (t > DURATION && (t > DURATION + 0.6 || this.systems.every(s => !s.emitter.parent || s.particleNum === 0))) {
            this.destroy();
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationTeslaCage.live.delete(this);
        for (const s of this.systems ?? []) s.dispose();
        if (this.basePivot) this.box.scene.remove(this.basePivot);
        if (this.apexPivot) this.box.scene.remove(this.apexPivot);
        if (this.sealMesh) this.box.scene.remove(this.sealMesh);
        if (this.domeMesh) this.box.scene.remove(this.domeMesh);
        for (const m of [this.coreMesh, this.haloMesh, this.cyanMesh]) {
            if (!m) continue;
            this.box.scene.remove(m);
            m.geometry.dispose();
        }
        for (const sp of this.pylons ?? []) this.box.scene.remove(sp);
        if (this.apexSprite) this.box.scene.remove(this.apexSprite);
        const Fx = PlayAnimationTeslaCage;
        MaterialSpares.giveBack(Fx.materials.core, this.coreMat);
        MaterialSpares.giveBack(Fx.materials.halo, this.haloMat);
        MaterialSpares.giveBack(Fx.materials.cyanHalo, this.cyanMat);
        MaterialSpares.giveBack(Fx.materials.pylonNode, this.pylonMat);
        MaterialSpares.giveBack(this.apexTemplate, this.apexMat);
        this.destroyed = true;
    }
}
