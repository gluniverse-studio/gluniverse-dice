import { AddEquation, AdditiveBlending, CustomBlending, DoubleSide, Mesh, MeshBasicMaterial, Object3D, OneFactor, PlaneGeometry, RepeatWrapping, ShaderMaterial, SrcAlphaFactor, SRGBColorSpace, Vector3, ZeroFactor } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationSunbreak extends DiceSFX {
    static id = "PlayAnimationSunbreak";
    static specialEffectName = "DICESONICE.PlayAnimationSunbreak";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationSunbreak.webp";
    static moments = ["result"];
    static sound = "modules/dice-so-nice/sfx/sounds/sunbreak.mp3";

    static materials = null;
    static live = new Set();
    //seconds
    static BREAK = 0.46;
    static CLOSE = 1.45;
    static GONE = 2.3;
    static OPEN = 0.45;
    static RAYS_CLOSE = 1.9;
    static RAYS_GONE = 2.5;
    static EXTENT = 1.2;
    //size of the light, in die sizes. The rays keep their own size
    static SIZE = 0.7;
    static SHAFTS = 4;
    static RINGS = 2;
    static sun = new Vector3(-0.68, 1, -0.56).normalize();
    static across = new Vector3(0, 1, 0).cross(this.sun).normalize();
    static upright = new Vector3().crossVectors(this.sun, this.across);

    //the positions are in die sizes
    static lightChunk = /* glsl */`
    uniform sampler2D clouds;
    uniform float time;
    uniform float seed;
    uniform float open;
    uniform float power;
    uniform vec3 shafts[SHAFTS];
    uniform vec3 sun;
    uniform vec3 across;
    uniform vec3 upright;
    uniform float heart;

    vec3 toLight(vec3 p) {
        p.y -= heart;
        float s = dot(p, sun);
        return vec3(vec2(dot(p, across), dot(p, upright)) / (1.0 - 0.07 * clamp(s, -2.0, 10.0)), s);
    }

    float sunlight(vec2 q, float streaks) {
        float edge = texture2D(clouds, q * 0.17 + vec2(seed + time * 0.05, seed * 1.7)).r - 0.5;
        float grain = texture2D(clouds, vec2(q.x * 0.19 + time * 0.045 + seed, q.y * 0.07 - time * 0.03)).g;
        float r = length(q);
        float lit = smoothstep(open, open - 0.7, r + edge * 0.5) * smoothstep(0.0, 0.2, open);
        for (int i = 0; i < SHAFTS; i++) {
            float d = length(q - shafts[i].xy) + edge * 0.12;
            lit += shafts[i].z * smoothstep(0.3, 0.08, d);
        }
        //without realistic lighting the light is added after the gamma and looks much stronger
        #ifdef TONE_MAPPING
        lit *= 0.5;
        #endif
        return min(lit, 2.0) * mix(0.75, 0.3 + 1.4 * grain * grain, streaks);
    }
`;

    static flatVertex = /* glsl */`
    varying vec3 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static groundFragment = /* glsl */`
    uniform float wave;
    uniform float waveLight;
    varying vec3 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP.xz);
        float border = smoothstep(EXTENT, EXTENT * 0.6, r);
        if (border <= 0.0) discard;
        vec3 q = toLight(vP);
        float behind = smoothstep(BODY * 0.58, BODY * 1.25, length(q.xy));
        float full = sunlight(q.xy, 0.35) * behind;
        float light = full * power;

        float ring = exp(-pow((r - wave) / (0.022 + 0.006 * wave), 2.0)) * waveLight * border;

        vec3 c = mix(vec3(1.0, 0.4, 0.1), vec3(1.0, 0.84, 0.55), clamp(full * 1.4, 0.0, 1.0)) * light * 0.34 * border;
        c += mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.84, 0.55), min(ring * 2.0, 1.0)) * ring;
        float bright = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
        if (bright < 0.003) discard;
        gl_FragColor = vec4(c, bright);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static airFragment = /* glsl */`
    uniform vec3 eye;
    uniform float body;
    varying vec3 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        vec3 view = normalize(vP - eye);
        float wide = max(open, 1.0) + 0.25;
        if (abs(dot(vP - vec3(0.0, heart, 0.0), across)) > wide) discard;
        float reach = wide / abs(dot(view, upright));
        float last = min(reach, -vP.y / view.y);
        vec3 o = vP - vec3(0.0, heart, 0.0);
        float b = dot(o, view), c = dot(o, o) - body * body;
        float hit = b * b - c;
        if (hit > 0.0) last = min(last, -b - sqrt(hit));
        float over = 1.0 - 0.82 * smoothstep(0.0, 0.1, hit);
        float first = -reach;
        if (last <= first) discard;
        float size = (last - first) / float(STEPS);
        float sum = 0.0;
        for (int i = 0; i < STEPS; i++) {
            vec3 q = toLight(vP + view * (first + size * (float(i) + 0.5)));
            float below = q.z < 0.0 ? smoothstep(body * 0.75, body * 1.05, length(q.xy)) : 1.0;
            sum += sunlight(q.xy, 1.0) * below * exp(-0.2 * max(q.z, 0.0)) * smoothstep(8.0, 3.5, q.z);
        }
        vec3 q = toLight(vP);
        float dust = texture2D(clouds, vec2(q.x * 0.3 + seed, q.z * 0.16 + time * 0.12)).b;
        float full = sum * size * (0.55 + 0.9 * dust) * 0.25 * over;
        float light = full * power;
        vec3 color = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.84, 0.55), clamp(full * 2.2, 0.0, 1.0)) * light;
        if (light < 0.002) discard;
        gl_FragColor = vec4(color, clamp(color.r, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static dieVertex = /* glsl */`
    uniform vec3 origin;
    uniform float unit;
    varying vec3 vP;
    varying vec3 vN;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = ((modelMatrix * vec4(position, 1.0)).xyz - origin) / unit;
        vN = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
        #ifdef USE_LOGARITHMIC_DEPTH_BUFFER
        //a hair nearer than the die itself
        vFragDepth *= 0.9998;
        #endif
    }
`;

    static dieFragment = /* glsl */`
    varying vec3 vP;
    varying vec3 vN;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        float facing = max(dot(normalize(vN), sun), 0.0);
        float light = facing * facing * sunlight(toLight(vP).xy, 0.6) * power;
        //the alpha multiplies what is drawn there already, so the numbers stay dark on a lit face
        gl_FragColor = vec4(vec3(1.0, 0.7, 0.32) * light * 0.1, 1.0 + light * 0.75);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static ringFragment = /* glsl */`
    uniform float ringLight;
    uniform float turn;
    varying vec3 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP.xy);
        if (r > 1.0) discard;
        float a = atan(vP.y, vP.x) + turn;
        float core = exp(-pow((r - 0.8) / 0.016, 2.0));
        float soft = exp(-abs(r - 0.8) / 0.045) * 0.34;
        float hair = exp(-pow((r - 0.9) / 0.006, 2.0)) * smoothstep(-0.2, 0.9, cos(a * 3.0)) * 0.5;
        float light = (core * (0.65 + 0.35 * cos(a * 2.0)) + soft + hair) * smoothstep(1.0, 0.93, r) * ringLight;
        if (light < 0.003) discard;
        gl_FragColor = vec4(mix(vec3(1.0, 0.6, 0.18), vec3(2.0, 1.65, 1.1), core) * light, clamp(light, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static raysVertex = /* glsl */`
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vP = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static raysFragment = /* glsl */`
    uniform float open;
    uniform float fade;
    uniform float turn;
    uniform float time;
    varying vec2 vP;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    float ray(float a, float count, float sharp) {
        return pow(max(cos(a * count * 0.5), 0.0), sharp);
    }

    void main() {
        #include <logdepthbuf_fragment>
        float r = length(vP);
        float a = atan(vP.y, vP.x) - turn;
        float breathe = 1.0 + 0.05 * sin(time * 3.1);
        float longReach = 1.1 * open * breathe;
        float shortReach = 0.76 * open * (2.0 - breathe);
        float longRay = ray(a, 16.0, 10.0 + 40.0 * r) * smoothstep(longReach, longReach * 0.3, r);
        float shortRay = ray(a + 3.14159265 / 8.0, 16.0, 14.0 + 50.0 * r) * smoothstep(shortReach, shortReach * 0.3, r) * 0.8;
        float rays = max(longRay, shortRay) * smoothstep(0.2, 0.42, r) * 1.6;
        float pool = exp(-r * r / 0.18) * 0.45 * open;
        float ring = exp(-pow((r - 0.8 * open) / 0.02, 2.0)) * 0.5;
        float level = (rays + pool + ring) * fade;
        vec3 gold = vec3(1.0, 0.62, 0.18);
        vec3 white = vec3(1.25, 1.1, 0.85);
        vec3 c = mix(gold, white, clamp(level * 1.2, 0.0, 1.0)) * level;
        //additive: the alpha follows the brightest channel, or the fading edges would paint the map black
        gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static QueueShape = class extends ParticleQueue {
        place(p, q) {
            p.q = q;
            p.life = q.life;
            p.position.copy(q.at);
            p.velocity.copy(q.velocity ?? PlayAnimationSunbreak.still);
            p.startSize.setScalar(q.size);
            p.size.setScalar(0);
        }
    };

    static still = new Vector3();

    static smooth(a, b, x) {
        const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
        return t * t * (3 - 2 * t);
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationSunbreak.sound));
        const load = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const [clouds, mote, spark, glint] = await Promise.all(["sunbreak_clouds.webp", "sunbreak_mote.webp", "spark.webp", "goldstrike_glint.webp"].map(load));
        clouds.wrapS = clouds.wrapT = RepeatWrapping;
        for (const map of [mote, spark, glint]) map.colorSpace = SRGBColorSpace;
        const shining = (map, glow) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        this.geometry = {
            ground: new PlaneGeometry(6.4, 6.4).rotateX(-Math.PI / 2),
            flat: new PlaneGeometry(2, 2),
            rays: new PlaneGeometry(2 * this.EXTENT, 2 * this.EXTENT).rotateX(-Math.PI / 2)
        };
        const { sun, across, upright } = this;
        const air = this.geometry.air = new PlaneGeometry(4, 13);
        const at = air.attributes.position;
        for (let i = 0; i < at.count; i++) {
            const x = at.getX(i), s = at.getY(i) + 1.5;
            at.setXYZ(i, across.x * x + sun.x * s, across.y * x + sun.y * s, across.z * x + sun.z * s);
        }
        const shader = (vertexShader, fragmentShader, uniforms, options) => new ShaderMaterial({
            uniforms: {
                clouds: { value: clouds }, time: { value: 0 }, seed: { value: 0 }, open: { value: 0 }, power: { value: 0 }, heart: { value: 0.5 },
                shafts: { value: Array.from({ length: this.SHAFTS }, () => new Vector3()) },
                sun: { value: sun }, across: { value: across }, upright: { value: upright },
                ...uniforms
            },
            defines: { SHAFTS: this.SHAFTS, STEPS: 7, EXTENT: "3.2", BODY: (0.6 / this.SIZE).toFixed(3) },
            vertexShader,
            fragmentShader: this.lightChunk + fragmentShader,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false,
            ...options
        });
        const rays = new ShaderMaterial({
            uniforms: { open: { value: 0 }, fade: { value: 1 }, turn: { value: 0 }, time: { value: 0 } },
            vertexShader: this.raysVertex,
            fragmentShader: this.raysFragment,
            transparent: true,
            blending: AdditiveBlending,
            premultipliedAlpha: true,
            depthWrite: false
        });
        this.materials = {
            rays,
            motes: shining(mote, true),
            sparks: shining(spark, true),
            glints: shining(glint, true),
            motesDull: shining(mote, false),
            sparksDull: shining(spark, false),
            glintsDull: shining(glint, false),
            ground: shader(this.flatVertex, this.groundFragment, { wave: { value: 0 }, waveLight: { value: 0 } }, {}),
            air: shader(this.flatVertex, this.airFragment, { eye: { value: new Vector3() }, body: { value: 0.6 / this.SIZE } }, { blending: AdditiveBlending, depthTest: false, side: DoubleSide }),
            die: shader(this.dieVertex, this.dieFragment, { origin: { value: new Vector3() }, unit: { value: 1 } }, {
                blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: SrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor
            }),
            ring: shader(this.flatVertex, this.ringFragment, { ringLight: { value: 0 }, turn: { value: 0 } }, { blending: AdditiveBlending, side: DoubleSide })
        };
    }

    lay(name, geometry, order) {
        const material = MaterialSpares.take(PlayAnimationSunbreak.materials[name]);
        Object.assign(material.uniforms, this.light);
        const mesh = new Mesh(geometry, material);
        mesh.renderOrder = order;
        this.taken.push([name, material]);
        return mesh;
    }

    async play() {
        const { ConstantValue, ParticleSystem, RenderMode } = await import('dice-so-nice-quarks');
        const Fx = PlayAnimationSunbreak;
        const renderer = await this.particleRenderer();
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const M = Fx.materials;
        Fx.live.add(this);
        this.crowded = Fx.live.size > 3;
        this.crowd = 0;
        const scale = 100 * this.computeScale();
        const u = this.u = scale * Fx.SIZE;
        this.time = 0;
        const at = this.center = holder.position.clone();
        const heart = at.y / u;

        this.taken = [];
        this.light = {
            clouds: M.ground.uniforms.clouds,
            time: { value: 0 }, seed: { value: Math.random() }, open: { value: 0 }, power: { value: 0 }, heart: { value: heart },
            shafts: { value: Array.from({ length: Fx.SHAFTS }, () => new Vector3()) }
        };
        const first = Math.random() * 2 * Math.PI;
        this.paths = Array.from({ length: Fx.SHAFTS }, (_, i) => ({
            angle: first + (i + Math.random() * 0.5) / Fx.SHAFTS * 2 * Math.PI,
            far: 0.95 + 0.45 * Math.random(),
            start: 0.02 + 0.075 * i
        }));

        this.root = new Object3D();
        this.root.position.set(at.x, 0, at.z);
        this.root.scale.setScalar(u);
        this.ground = this.lay("ground", Fx.geometry.ground, 1);
        this.ground.position.y = 0.004;
        this.air = this.lay("air", Fx.geometry.air, 4);
        this.air.material.uniforms.eye = { value: this.box.camera.position.clone().sub(this.root.position).divideScalar(u) };
        this.root.add(this.ground, this.air);
        this.spin = (Math.random() < 0.5 ? -1 : 1) * 0.35;
        this.turn0 = Math.random() * Math.PI;
        this.rays = new Mesh(Fx.geometry.rays, MaterialSpares.take(M.rays));
        this.taken.push(["rays", this.rays.material]);
        this.rays.renderOrder = 2;
        this.rays.position.set(at.x, 0.006 * scale, at.z);
        this.rays.scale.setScalar(scale);
        this.box.scene.add(this.rays);
        this.rings = Array.from({ length: this.crowded ? 0 : Fx.RINGS }, () => {
            const ring = this.lay("ring", Fx.geometry.flat, 3);
            ring.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), Fx.sun);
            ring.visible = false;
            this.root.add(ring);
            return ring;
        });
        this.box.scene.add(this.root);

        this.lit = [];
        this.dicemesh.traverse(part => {
            if (!part.isMesh || part.isSkinnedMesh || !part.geometry?.attributes?.normal) return;
            const mesh = this.lit.length ? new Mesh(part.geometry, this.lit[0].material) : this.lay("die", part.geometry, 2);
            mesh.renderOrder = 2;
            mesh.matrixAutoUpdate = false;
            mesh.source = part;
            this.lit.push(mesh);
            this.box.scene.add(mesh);
        });
        if (this.lit.length) Object.assign(this.lit[0].material.uniforms, { origin: { value: this.root.position }, unit: { value: u } });

        const system = (name, behavior, options) => {
            const shape = new Fx.QueueShape();
            const particles = new ParticleSystem({
                duration: 1,
                looping: true,
                autoDestroy: true,
                worldSpace: true,
                shape,
                startLife: new ConstantValue(1),
                startSpeed: new ConstantValue(0),
                startSize: new ConstantValue(1),
                emissionOverTime: new ConstantValue(0),
                behaviors: [{ type: "SunParticle", initialize() {}, update: behavior, frameUpdate() {}, reset() {}, clone() { return this; } }],
                material: M[this.crowded ? `${name}Dull` : name],
                renderMode: RenderMode.BillBoard,
                renderOrder: 5,
                ...options
            });
            shape.system = particles;
            particles.queue = shape;
            this.box.scene.add(particles.emitter);
            renderer.addSystem(particles);
            return particles;
        };
        this.motes = system("motes", p => {
            const q = p.q, k = p.age / p.life;
            const angle = q.angle + q.spin * k;
            const wide = q.wide * (1 - 0.3 * k);
            const high = q.high + q.climb * k * (0.5 + 0.5 * k);
            p.position.copy(this.center)
                .addScaledVector(Fx.across, Math.cos(angle) * wide)
                .addScaledVector(Fx.upright, Math.sin(angle) * wide)
                .addScaledVector(Fx.sun, high);
            p.position.y = Math.max(p.position.y, 0.05 * u);
            p.size.setScalar(p.startSize.x * (0.6 + 0.4 * Math.sin(p.age * q.blink + q.angle)));
            const on = Math.min(k * 7, 1) * (1 - k) ** 0.7;
            p.color.set(1.9, 1.3 + 0.3 * q.pale, 0.45 + 0.7 * q.pale, on);
        });
        this.sparks = system("sparks", (p, delta) => {
            const k = p.age / p.life;
            p.velocity.multiplyScalar(0.02 ** delta);
            p.size.setScalar(p.startSize.x);
            p.color.set(2.4, 1.7 - 0.7 * k, 0.8 - 0.6 * k, 1 - k * k);
        }, { renderMode: RenderMode.StretchedBillBoard, speedFactor: 1.6 / u });
        this.glints = system("glints", p => {
            const k = p.age / p.life;
            p.rotation = p.q.angle + k * 0.5;
            p.size.setScalar(p.startSize.x * Math.sin(Math.min(k * 3.2, 1) * Math.PI / 2) * (1 - 0.5 * k));
            p.color.set(1.8, 1.4, 0.8, (1 - k) ** 1.5);
        });
        this.systems = [this.motes, this.sparks, this.glints];
        this.owed = 0;
        this.last = performance.now();
        this.playSound(Fx.sound);
        this.update(0);
        this.updateRays();
    }

    mote(high) {
        const u = this.u;
        this.motes.queue.push({
            at: this.center,
            life: 0.7 + 0.7 * Math.random(),
            size: (0.1 + 0.12 * Math.random() ** 2) * u,
            angle: Math.random() * 2 * Math.PI,
            spin: 1.2 + 2 * Math.random(),
            wide: (0.65 + 0.6 * Math.sqrt(Math.random())) * u,
            high: high * u,
            climb: (1.6 + 2.6 * Math.random()) * u,
            blink: 9 + 9 * Math.random(),
            pale: Math.random()
        });
    }

    breakThrough() {
        const { sun } = PlayAnimationSunbreak;
        const u = this.u;
        for (let i = this.crowded ? 12 : 30; i > 0; i--) this.mote(-0.4 + 0.6 * Math.random());
        for (let i = this.crowded ? 20 : 54; i > 0; i--) {
            const angle = Math.random() * 2 * Math.PI;
            const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
            const speed = (3 + 6 * Math.random()) * u;
            this.sparks.queue.push({
                at: this.center.clone().addScaledVector(out, 0.75 * u),
                velocity: out.multiplyScalar(speed).setY((0.2 + Math.random()) * 0.4 * speed),
                life: 0.35 + 0.4 * Math.random(),
                size: (0.05 + 0.05 * Math.random()) * u
            });
        }
        this.glints.queue.push({ at: this.center.clone().addScaledVector(sun, 1.05 * u), life: 0.42, size: (this.crowded ? 1.4 : 2.8) * u, angle: Math.random() });
    }

    update(delta) {
        const { BREAK, CLOSE, GONE, smooth } = PlayAnimationSunbreak;
        const t = this.time += delta;
        const u = this.u;
        const since = Math.max(t - BREAK, 0);
        const { light } = this;
        this.crowd += (smooth(1, 8, PlayAnimationSunbreak.live.size) - this.crowd) * Math.min(delta * 8, 1);
        const dim = this.dim = 1 - 0.68 * this.crowd;
        const closing = smooth(CLOSE, GONE, t);

        light.time.value = t;
        light.open.value = t < BREAK ? 0 : (1.5 * (1 - Math.exp(-since * 11)) - 0.12 * smooth(0.1, 0.6, since)) * (1 - 0.72 * closing);
        light.power.value = dim * (1 + 0.8 * Math.exp(-since * 5) * smooth(BREAK - 0.05, BREAK + 0.04, t)) * (1 - closing);
        for (const [i, path] of this.paths.entries()) {
            const near = smooth(path.start, BREAK + 0.04, t);
            const away = path.far * (1 - near * near);
            const angle = path.angle + near * 1.1;
            light.shafts.value[i].set(Math.cos(angle) * away, Math.sin(angle) * away, (1 + 0.9 * near) * smooth(path.start, path.start + 0.12, t) * (1 - smooth(0, 0.2, since)));
        }

        const ground = this.ground.material.uniforms;
        ground.wave.value = 0.45 + 2.3 * (1 - Math.exp(-since * 3.4));
        ground.waveLight.value = since > 0 ? 0.7 * Math.exp(-since * 4) * dim : 0;

        for (const [i, ring] of this.rings.entries()) {
            const k = (since - 0.02 - 0.16 * i) / 1.05;
            ring.visible = k > 0 && k < 1;
            if (!ring.visible) continue;
            const eased = 1 - (1 - k) ** 2.2;
            ring.scale.setScalar((0.95 + 0.45 * eased) * (1 - 0.18 * i));
            ring.position.copy(PlayAnimationSunbreak.sun).multiplyScalar(-0.25 + 2.5 * eased);
            ring.position.y += light.heart.value;
            ring.material.uniforms.ringLight.value = smooth(0, 0.22, k) * (1 - k) ** 1.2 * 1.3 * dim;
            ring.material.uniforms.turn.value = (i ? -1 : 1) * k * 0.9;
        }
        for (const mesh of this.lit) {
            mesh.matrix.copy(mesh.source.matrixWorld);
            mesh.visible = this.dicemesh.visible && !!this.dicemesh.parent?.parent;
        }

        if (!this.broken && t >= BREAK) {
            this.broken = true;
            this.breakThrough();
        }
        if (this.broken && t < CLOSE + 0.1) {
            this.owed += delta * (this.crowded ? 14 : 38);
            for (; this.owed >= 1; this.owed--) this.mote(-0.4 + 0.8 * Math.random());
        }
    }

    updateRays() {
        const { OPEN, RAYS_CLOSE, RAYS_GONE } = PlayAnimationSunbreak;
        const t = this.time;
        const k = Math.min(t / OPEN, 1);
        const closing = Math.min(Math.max((t - RAYS_CLOSE) / (RAYS_GONE - RAYS_CLOSE), 0), 1);
        const { open, fade, turn, time } = this.rays.material.uniforms;
        open.value = (1 - (1 - k) ** 3) * (1 - 0.25 * closing);
        fade.value = (1 + 0.6 * Math.exp(-t * 6) * k) * (1 - closing * closing) * (this.crowded ? 0.6 : 1);
        turn.value = this.turn0 + this.spin * t;
        time.value = t;
        this.rays.visible = t < RAYS_GONE;
    }

    render() {
        const now = performance.now();
        const delta = Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        this.update(delta);
        this.updateRays();
        if (this.time > PlayAnimationSunbreak.RAYS_GONE && !this.ended) {
            this.ended = true;
            this.root.visible = false;
            for (const mesh of this.lit) mesh.visible = false;
            for (const system of this.systems) system.endEmit();
        }
        //the board stops updating ended systems once no particle is left, so they would never dispose themselves
        if (this.ended && this.systems.every(system => !system.emitter.parent || system.particleNum === 0)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        const Fx = PlayAnimationSunbreak;
        Fx.live.delete(this);
        for (const system of this.systems ?? []) system.dispose();
        if (this.root) this.box.scene.remove(this.root);
        if (this.rays) this.box.scene.remove(this.rays);
        for (const mesh of this.lit ?? []) this.box.scene.remove(mesh);
        for (const [name, material] of this.taken ?? []) MaterialSpares.giveBack(Fx.materials[name], material);
        this.destroyed = true;
    }
}
