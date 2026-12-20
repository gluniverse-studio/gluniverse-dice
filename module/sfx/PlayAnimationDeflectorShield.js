import { AdditiveBlending, Color, Mesh, MeshBasicMaterial, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationDeflectorShield extends DiceSFX {
    static id = "PlayAnimationDeflectorShield";
    static specialEffectName = "DICESONICE.PlayAnimationDeflectorShield";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationDeflectorShield.webp";
    static moments = ["collide"];
    static geometry = null;
    static shield = null;
    static materials = null;
    static lastHit = new WeakMap();
    static life = 0.5;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static vertexShader = /* glsl */`
    varying vec3 vN;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vN = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static fragmentShader = /* glsl */`
    uniform float time;
    uniform float strength;
    uniform float seed;
    uniform vec3 dir;
    uniform vec3 tint;
    varying vec3 vN;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    vec4 hexCell(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 c = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
        return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + 0.5);
    }

    float cellHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7)) + seed * 17.0) * 43758.5453);
    }

    void main() {
        #include <logdepthbuf_fragment>
        vec3 n = normalize(vN);
        //the camera looks down: the cells are laid on the dome as seen from above, denser toward its edge
        vec2 p = n.xz / (1.0 + max(n.y, 0.05)) * 3.4;
        vec4 h = hexCell(p);
        vec2 g = abs(h.xy);
        float inside = 0.5 - max(dot(g, vec2(0.5, 0.8660254)), g.x);
        float line = 1.0 - smoothstep(0.0, 0.07, inside);
        float cell = cellHash(h.zw);

        float angle = acos(clamp(dot(n, dir), -1.0, 1.0));
        float front = 0.15 + time * 6.0;
        float ring = exp(-pow((angle - front) / 0.22, 2.0)) * (1.0 - smoothstep(0.9, 1.7, front)) * 0.8;
        float spot = exp(-angle * angle / 0.32) * exp(-time * 4.0);
        float rim = pow(1.0 - abs(n.y), 3.0) * exp(-time * 12.0);
        float fade = 1.0 - smoothstep(0.15, 0.5, time);

        float flicker = step(0.5, fract(cell * 7.3 + time * 9.0));
        float spotFill = spot * (0.25 + 0.75 * smoothstep(0.25, 0.85, cell));
        float ringFill = ring * smoothstep(0.55, 0.95, cell) * flicker;
        float level = spot * 2.6 * line + spotFill * 1.4 + ring * (0.8 * line + 0.9 * ringFill) + rim * 0.12 * line;
        level *= fade * (0.7 + 0.9 * strength);
        vec3 c = tint * level + vec3(0.85, 0.95, 1.0) * spot * spot * (line + spotFill) * fade * strength;
        //additive: the alpha follows the brightest channel, or the fading cells would paint the map black
        gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

    static async init() {
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [spark, flare, hex] = await Promise.all(["spark.webp", "deflector_flare.webp", "deflector_hex.webp"].map(load));
        const additive = (map, glows) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glows;
            return material;
        };
        this.materials = { spark: additive(spark, true), flare: additive(flare, true), hex: additive(hex, false) };
        this.geometry = new SphereGeometry(1, 48, 24);
        this.shield = new ShaderMaterial({
            uniforms: {
                time: { value: 0 },
                strength: { value: 1 },
                seed: { value: 0 },
                dir: { value: new Vector3(1, 0, 0) },
                tint: { value: new Color(0.25, 0.7, 1.0) }
            },
            vertexShader: this.vertexShader,
            fragmentShader: this.fragmentShader,
            transparent: true,
            blending: AdditiveBlending,
            premultipliedAlpha: true,
            depthWrite: false
        });
    }

    async play() {
        const Fx = PlayAnimationDeflectorShield;
        const hit = this.hit ?? { kind: "table", strength: 1 };
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const strength = hit.strength ?? 0.5;
        if (strength < 0.2) return false;
        const now = performance.now();
        const since = now - (Fx.lastHit.get(this.dicemesh) ?? -1e9);
        if (since < 110 || (since < 260 && strength < 0.85)) return false;
        Fx.lastHit.set(this.dicemesh, now);

        const u = 100 * this.computeScale();
        const center = holder.position;
        const contact = hit.position ? hit.position.clone() : center.clone();
        const dir = contact.clone().sub(center);
        //on the table the contact is under the die, out of sight from above, so we tilt it toward its side
        if (hit.kind === "table") dir.y *= 0.35;
        if (dir.lengthSq() < 1e-12) dir.set(Math.random() - 0.5, -0.3, Math.random() - 0.5);
        dir.normalize();

        const shield = Fx.shield;
        const seed = Math.random() * 100;
        this.mesh = new Mesh(Fx.geometry, shield);
        //the shields share one material, and three.js only sends the uniforms of a material again when uniformsNeedUpdate is set
        this.mesh.onBeforeRender = () => {
            shield.uniforms.time.value = this.time ?? 0;
            shield.uniforms.strength.value = strength;
            shield.uniforms.seed.value = seed;
            shield.uniforms.dir.value = dir;
            shield.uniformsNeedUpdate = true;
        };
        this.mesh.scale.setScalar(1.12 * u);
        this.mesh.position.copy(center);
        this.mesh.renderOrder = 1;
        this.box.scene.add(this.mesh);

        const out = new Vector3(dir.x, 0, dir.z);
        if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
        out.normalize();
        const spray = {
            type: "DeflectorSpray",
            initialize(particle) {
                const a = Math.random() * 2 * Math.PI;
                const v = new Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(out, 1.1).normalize();
                particle.velocity.copy(v).multiplyScalar(particle.startSpeed);
            },
            update() {},
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, RotationOverLife, SizeOverLife, SpeedOverLife } = quarks;
        const renderer = await this.particleRenderer();
        const sparks = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.25, 0.55),
            startSpeed: new IntervalValue(2.5 * u, 7 * u),
            startSize: new IntervalValue(0.12 * u, 0.2 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(Math.round(10 + 30 * strength)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                spray,
                new SpeedOverLife(Fx.curve(quarks, 1, 0.55, 0.3, 0.15)),
                new ColorOverLife(Fx.gradient(quarks, [[2, 2.4, 2.6, 0], [0.5, 1.4, 2.4, 0.4], [0.2, 0.4, 1.6, 1]], [[1, 0], [1, 0.5], [0, 1]]))
            ],
            material: Fx.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.06,
            renderOrder: 1
        });
        const flash = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.14),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue((0.6 + 0.7 * strength) * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                new SizeOverLife(Fx.curve(quarks, 0.6, 1, 0.9, 0.6)),
                new ColorOverLife(Fx.gradient(quarks, [[0.9, 1.6, 2.4, 0], [0.2, 0.6, 1.6, 1]], [[1, 0], [0, 1]]))
            ],
            material: Fx.materials.flare,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const shards = new ParticleSystem({
            duration: 0.1,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.35, 0.6),
            startSpeed: new IntervalValue(0.8 * u, 2.2 * u),
            startSize: new IntervalValue(0.22 * u, 0.38 * u),
            startRotation: new IntervalValue(0, Math.PI),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(Math.round(3 + 6 * strength)), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                spray,
                new SpeedOverLife(Fx.curve(quarks, 1, 0.5, 0.25, 0.1)),
                new RotationOverLife(new IntervalValue(-4, 4)),
                new SizeOverLife(Fx.curve(quarks, 1, 0.9, 0.7, 0.4)),
                new ColorOverLife(Fx.gradient(quarks, [[0.8, 1.6, 2.2, 0], [0.25, 0.7, 1.4, 0.5], [0.15, 0.4, 1, 1]], [[1, 0], [0.8, 0.5], [0, 1]]))
            ],
            material: Fx.materials.hex,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.systems = [sparks, flash, shards];
        for (const system of this.systems) {
            system.emitter.position.copy(contact);
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
        this.time = 0;
        this.last = performance.now();
    }

    render() {
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const holder = this.dicemesh.parent;
        if (holder) this.mesh.position.copy(holder.position);
        if (this.time > PlayAnimationDeflectorShield.life && !this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        if (this.mesh) this.box.scene.remove(this.mesh);
        this.destroyed = true;
    }
}
