import { AdditiveBlending, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationCircuitBloom extends DiceSFX {
    static id = "PlayAnimationCircuitBloom";
    static specialEffectName = "DICESONICE.PlayAnimationCircuitBloom";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationCircuitBloom.webp";
    static moments = ["result"];
    static boards = null;
    static geometry = null;
    static materials = null;
    static live = new Set();
    //the width of the board under the die, in die sizes (the traces reach about 0.93 of it)
    static size = 2.4;
    //seconds
    static draw = 0.6;
    static off = 1.7;
    static drain = 0.4;
    static end = this.off + this.drain + 0.05;
    static sound = "modules/dice-so-nice/sfx/sounds/circuitbloom.mp3";

    static vertexShader = /* glsl */`
    varying vec2 vUv;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    //r: the copper, g: how far along the copper from the chip, b: where along its own trace, a: a random number per trace
    static fragmentShader = /* glsl */`
    uniform sampler2D map;
    uniform float time;
    uniform float gain;
    uniform float back;
    varying vec2 vUv;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main() {
        #include <logdepthbuf_fragment>
        vec4 t = texture2D(map, vUv);
        float copper = t.r, g = t.g, f = t.b, rnd = (t.a - 0.5) * 2.0;
        float front = 1.04 * (1.0 - pow(1.0 - clamp(time / ${this.draw.toFixed(3)}, 0.0, 1.0), 2.2));
        float behind = front - g;
        float on = smoothstep(0.0, 0.012, behind);
        float heat = on * exp(-max(behind, 0.0) / 0.07);
        float head = on * exp(-behind * behind / 0.0012);
        float pad = smoothstep(0.86, 0.97, f);
        float padHit = exp(-max(time - (g / 1.04) * ${this.draw.toFixed(3)}, 0.0) * 5.0);
        float speed = 0.9 + 0.9 * rnd;
        float p = fract(time * speed + rnd * 5.3) * 1.5 - 0.25;
        float pulse = step(0.55, rnd) * exp(-(f - p) * (f - p) / 0.004) * smoothstep(${(this.draw * 0.6).toFixed(3)}, ${this.draw.toFixed(3)}, time);
        float drain = clamp((time - ${this.off.toFixed(3)}) / ${this.drain.toFixed(3)}, 0.0, 1.0);
        float limit = 1.06 - 1.12 * drain;
        float alive = smoothstep(limit + 0.02, limit, g);
        float flick = drain > 0.0 ? 0.65 + 0.35 * step(0.35, fract(sin(floor(time * 24.0) * 12.9898 + rnd * 78.233) * 43758.5453)) : 1.0;

        vec3 cyan = vec3(0.04, 0.55, 0.8);
        vec3 hot = vec3(1.5, 1.8, 1.9);
        vec3 magenta = vec3(1.2, 0.12, 0.9);
        vec3 c = mix(cyan, hot, heat) + hot * head * 0.6 + vec3(0.7, 1.4, 1.6) * pulse;
        c = mix(c, magenta * (0.6 + 1.6 * padHit), pad * on);
        vec3 glow = c * copper * on * alive * flick * gain;

        //a dark backing around the copper so the traces read on a bright map
        float blur = texture2D(map, vUv, 3.0).r;
        float backA = back * smoothstep(0.02, 0.25, blur) * on * alive;
        float a = max(backA, clamp(max(glow.r, max(glow.g, glow.b)), 0.0, 1.0));
        gl_FragColor = vec4(glow + vec3(0.0, 0.015, 0.02) * backA, a);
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

    static PadQueue = class extends ParticleQueue {
        push(point, count) {
            for (let i = 0; i < count; i++) super.push(point);
        }

        place(p, q) {
            p.position.copy(q.position);
            const a = Math.random() * Math.PI * 2, v = (0.2 + Math.random() * 0.5) * q.u;
            p.velocity.set(Math.cos(a) * v, (0.6 + Math.random() * 0.8) * q.u, Math.sin(a) * v);
        }
    };

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationCircuitBloom.sound));
        const load = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const json = name => fetch(`modules/dice-so-nice/sfx/textures/${name}`).then(r => r.json());
        const [a, b, spark, padsA, padsB] = await Promise.all([load("circuitbloom_pcba.webp"), load("circuitbloom_pcbb.webp"), load("circuitbloom_spark.webp"), json("circuitbloom_pcba.json"), json("circuitbloom_pcbb.json")]);
        for (const map of [a, b]) map.anisotropy = 4;
        this.boards = [{ map: a, ...padsA }, { map: b, ...padsB }];
        for (const board of this.boards) {
            board.material = new ShaderMaterial({
                uniforms: {
                    map: { value: board.map },
                    time: { value: 0 },
                    gain: { value: 1 },
                    back: { value: 0 }
                },
                vertexShader: this.vertexShader,
                fragmentShader: this.fragmentShader,
                transparent: true,
                premultipliedAlpha: true,
                depthWrite: false
            });
        }
        this.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        this.materials = { spark: new MeshBasicMaterial({ map: spark, transparent: true, blending: AdditiveBlending, depthWrite: false }) };
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, RenderMode, SizeOverLife } = quarks;
        const S = PlayAnimationCircuitBloom;
        const renderer = await this.particleRenderer();
        const u = 100 * this.computeScale();
        const at = this.dicemesh.parent.position;
        this.center = new Vector3(at.x, 0, at.z);
        let nearest = Infinity;
        for (const other of S.live) nearest = Math.min(nearest, other.center.distanceTo(this.center));
        S.live.add(this);
        const many = S.live.size;
        const crowd = Math.min(1, Math.sqrt(3 / many));
        const width = S.size * u * Math.min(1, Math.max(0.7, nearest / (0.75 * S.size * u)));
        const board = S.boards[Math.floor(Math.random() * S.boards.length)];

        const q = this.dicemesh.getWorldQuaternion(this.dicemesh.quaternion.clone());
        let yaw = 0, flat = 2;
        for (const axis of [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]) {
            axis.applyQuaternion(q);
            if (Math.abs(axis.y) < flat) { flat = Math.abs(axis.y); yaw = Math.atan2(-axis.z, axis.x); }
        }
        yaw += Math.floor(Math.random() * 4) * Math.PI / 2;
        const mirror = Math.random() < 0.5 ? -1 : 1;

        const material = MaterialSpares.take(board.material);
        material.uniforms.gain.value = 0.55 + 0.45 * crowd;
        material.uniforms.back.value = 0.35 * crowd;
        this.board = board;
        this.material = material;
        this.ground = new Mesh(S.geometry, material);
        this.ground.position.set(at.x, 0.006 * u, at.z);
        this.ground.rotation.y = yaw;
        this.ground.scale.set(width * mirror, 1, width);
        this.ground.renderOrder = 1;
        this.box.scene.add(this.ground);
        this.ground.updateMatrixWorld(true);

        this.pads = board.pads.map(([x, y, g]) => ({
            position: this.ground.localToWorld(new Vector3(x - 0.5, 0, y - 0.5)).setY(0.03 * u),
            at: (g / 1.04) * S.draw,
            u,
            done: false
        }));
        this.perPad = many > 3 ? 1 : 2;

        this.shape = new S.PadQueue();
        this.sparks = new ParticleSystem({
            duration: 1,
            looping: true,
            worldSpace: true,
            shape: this.shape,
            startLife: new IntervalValue(0.2, 0.4),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.04 * u, 0.08 * u),
            emissionOverTime: new ConstantValue(0),
            behaviors: [
                new SizeOverLife(S.curve(quarks, 1, 0.8, 0.5, 0)),
                new ColorOverLife(S.gradient(quarks, [[1.6, 1.9, 2.0, 0], [0.3, 1.2, 1.6, 0.4], [1.2, 0.15, 1.0, 1]], [[1, 0], [0.8, 0.5], [0, 1]]))
            ],
            material: S.materials.spark,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });
        this.shape.system = this.sparks;
        this.box.scene.add(this.sparks.emitter);
        renderer.addSystem(this.sparks);

        this.time = 0;
        this.clock = performance.now();
        this.playSound(PlayAnimationCircuitBloom.sound);
    }

    render() {
        const now = performance.now();
        this.time += Math.min((now - this.clock) / 1000, 0.1);
        this.clock = now;
        const t = this.time;
        this.material.uniforms.time.value = t;
        for (const pad of this.pads) {
            if (!pad.done && t >= pad.at) {
                pad.done = true;
                this.shape.push(pad, this.perPad);
            }
        }
        if (t > PlayAnimationCircuitBloom.end) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationCircuitBloom.live.delete(this);
        this.sparks?.dispose();
        if (this.ground) {
            this.box.scene.remove(this.ground);
            MaterialSpares.giveBack(this.board.material, this.material);
        }
        this.destroyed = true;
    }
}
