import { Mesh, MeshStandardMaterial, PlaneGeometry, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationRipples extends DiceSFX {
    static id = "PlayAnimationRipples";
    static specialEffectName = "DICESONICE.PlayAnimationRipples";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationRipples.webp";
    static moments = ["throw", "collide"];
    static sounds = [1, 2, 3, 4, 5, 6, 7, 8].map(i => `modules/dice-so-nice/sfx/sounds/ripples_drop_${i}.mp3`);
    static epoch = 0;
    static geometry = null;
    static material = null;
    static uniforms = null;
    static pond = null;
    static lastHit = new WeakMap();
    static hitSlots = 24;
    static boatSlots = 8;
    static boatNodes = 9;
    static hitLifeMax = 3.8;
    static wakeLife = 2.5;
    static reachMax = 4.9;
    static wakeStep = 0.58;
    static tuning = {
        speedMin: 0.80,
        speedGain: 0.70,
        wakeSpeed: 1.18,
        wakeK: 9.2,
        wakeAmp: 0.040,
        kMax: 9.4,
        kDrop: 2.8,
        sharp: 1.05,
        amp: 0.032,
        relief: 0.94,
        dark: 0.68,
        env: 0.40,
        envDark: 0.22,
        swell: 0.11,
        rough: 0.24,
        glint: 1.40,
        glintPow: 1300
    };

    static fragmentHead = /* glsl */`
    uniform float rrTime;
    uniform float rrUnit;
    uniform vec4 rrHitA[${this.hitSlots}];
    uniform vec4 rrHitB[${this.hitSlots}];
    uniform vec4 rrHitC[${this.hitSlots}];
    uniform vec4 rrBoatNode[${this.boatSlots * this.boatNodes}];
    uniform vec4 rrBoatBox[${this.boatSlots}];
    uniform vec4 rrBoatMeta[${this.boatSlots}];
    uniform vec4 rrRect;
    varying vec3 vRrWorld;

    const float RR_SHARP = ${this.tuning.sharp.toFixed(2)};
    const float RR_WAKE_SPEED = ${this.tuning.wakeSpeed.toFixed(2)};
    const float RR_WAKE_K = ${this.tuning.wakeK.toFixed(2)};
    const float RR_WAKE_LIFE = ${this.wakeLife.toFixed(2)};

    //fallback sky reflection when Realistic Lighting has no environment map
    float rrSkyOf(vec3 r) {
        float window = pow(max(dot(r, normalize(vec3(-0.45, 0.8, -0.4))), 0.0), 10.0);
        return 0.3 + 1.4 * window + 0.5 * (1.0 - r.y);
    }

    vec2 rrSwell(vec2 p, float t) {
        vec2 g = vec2(0.0);
        vec2 d1 = vec2(0.8, 0.6), d2 = vec2(-0.45, 0.89), d3 = vec2(-0.96, -0.28);
        vec2 q = p + 0.12 * vec2(sin(p.y * 2.1 + t * 0.85), sin(p.x * 1.8 - t * 0.72));
        g += 0.020 * cos(dot(d1, q) * 4.8 - t * 1.4) * d1;
        g += 0.015 * cos(dot(d2, q) * 6.8 - t * 1.8 + 1.3) * d2;
        g += 0.010 * cos(dot(d3, q) * 9.5 - t * 2.2 + 4.1) * d3;
        return g;
    }

    void rrWater(vec2 p, out vec2 g, out float lap, out float wet) {
        g = vec2(0.0);
        lap = 0.0;
        wet = 0.0;

        //the wakes, on throw
        for (int b = 0; b < ${this.boatSlots}; b++) {
            vec4 meta = rrBoatMeta[b];
            //meta.x = bow half-width r0, meta.y = node count, meta.z = wake amplitude scale, meta.w = die seed
            int count = int(meta.y + 0.5);
            if (count < 2 || meta.z <= 0.0) continue;
            vec4 box = rrBoatBox[b];
            if (p.x < box.x || p.x > box.z || p.y < box.y || p.y > box.w) continue;

            int base = b * ${this.boatNodes};
            float bestScore = 1e9;
            float bestDist = 1e9;
            float bestAge = 0.0;
            float bestAmp = 0.0;
            float bestPos = 0.0;
            vec2 bestDir = vec2(1.0, 0.0);
            vec2 bestTang = vec2(1.0, 0.0);

            for (int k = 0; k < ${this.boatNodes - 1}; k++) {
                if (k >= count - 1) break;
                vec4 n0 = rrBoatNode[base + k];
                vec4 n1 = rrBoatNode[base + k + 1];
                if (max(n0.w, n1.w) < 0.004) continue;
                if (rrTime - n1.z > RR_WAKE_LIFE) continue;

                vec2 ab = n1.xy - n0.xy;
                float len2 = dot(ab, ab);
                float s = len2 > 1e-5 ? clamp(dot(p - n0.xy, ab) / len2, 0.0, 1.0) : 1.0;
                vec2 q = mix(n0.xy, n1.xy, s);
                float segAge = rrTime - mix(n0.z, n1.z, s);
                if (segAge < 0.0 || segAge > RR_WAKE_LIFE) continue;
                float segAmp = mix(n0.w, n1.w, s);
                if (segAmp < 0.004) continue;

                vec2 d = p - q;
                float dist = length(d);
                //the closest crest wins, a bit in favor of the newer one when a die crosses its own track
                float score = dist + 0.16 * segAge;
                if (score < bestScore) {
                    bestScore = score;
                    bestDist = dist;
                    bestAge = segAge;
                    bestAmp = segAmp;
                    bestPos = float(k) + s;
                    bestDir = dist > 1e-4 ? d / dist : vec2(0.0, 1.0);
                    bestTang = len2 > 1e-5 ? ab / sqrt(len2) : vec2(1.0, 0.0);
                }
            }

            if (bestAmp < 0.004 || bestDist > 3.6) continue;

            //the tail fades, so dropping old nodes on a long throw does not cut the wake
            float tailFade = smoothstep(0.0, 1.4, bestPos);
            float uAge = bestAge / RR_WAKE_LIFE;
            float lifeFade = exp(-bestAge / 1.35) * (1.0 - smoothstep(0.58, 1.0, uAge));
            float r0 = meta.x;

            float distBehind = max(0.0, (float(count - 1) - bestPos) * ${this.wakeStep.toFixed(2)});
            float alongNoise = 0.042 * sin(bestPos * 3.5 + meta.w) + 0.025 * cos(bestPos * 6.1 - bestAge * 2.0);
            float timeSpread = RR_WAKE_SPEED * bestAge * (1.0 - 0.24 * uAge);
            float vSpread = 0.26 * distBehind + 0.42 * bestAge;
            float front = r0 + max(timeSpread, vSpread) + alongNoise;
            float sigma = 0.15 + 0.26 * bestAge + 0.08 * distBehind;
            float dist = bestDist + 0.02;
            float delta = dist - front;
            float env = exp(-(delta * delta) / (2.0 * sigma * sigma));
            env *= 1.0 - smoothstep(front + 0.22 * sigma, front + 1.75 * sigma, dist);

            //calm water right behind the die, so the two arms read as a boat wake
            float bowDot = dot(bestDir, bestTang);
            float isBow = smoothstep(-0.1, 0.65, bowDot) * (1.0 - smoothstep(0.03, 0.18, bestAge));
            float centerCalm = mix(smoothstep(0.16, 0.72, dist / max(front, 0.28)), 1.0, isBow);
            env *= mix(1.0, centerCalm, smoothstep(0.04, 0.20, bestAge));
            if (env < 0.004) continue;

            float behind = max(-delta, 0.0) / max(front, 0.28);
            float k = RR_WAKE_K * (1.0 + 0.36 * behind);
            float phase = k * (dist - front) + 0.65;
            float cs = cos(phase);
            float sn = sin(phase);
            float crest = exp(RR_SHARP * (cs - 1.0));

            float phaseK = k * (dist * 0.76 - bestPos * 0.42 - RR_WAKE_SPEED * 0.75 * bestAge) + meta.w;
            float csK = cos(phaseK);
            float snK = sin(phaseK);
            float crestK = exp(RR_SHARP * (csK - 1.0));
            float featherMask = (1.0 - isBow) * smoothstep(0.06, 0.28, bestAge) * 0.42;
            vec2 kDir = normalize(bestDir * 0.80 - bestTang * 0.60);

            float bowBoost = 1.0 + 0.40 * isBow;
            float spread = 0.50 + 0.52 * dist;
            float amp = meta.z * bestAmp * tailFade * lifeFade * env * bowBoost / spread;

            g += amp * RR_SHARP * k * (sn * crest * bestDir + featherMask * snK * crestK * kDir);
            lap += amp * RR_SHARP * k * k * ((RR_SHARP * sn * sn - cs) * crest + featherMask * (RR_SHARP * snK * snK - csK) * crestK);
            wet += 0.30 * bestAmp * tailFade * lifeFade * (1.0 - smoothstep(0.55 * front, front + 0.24, dist));
        }

        //the splash rings, on hit
        for (int i = 0; i < ${this.hitSlots}; i++) {
            vec4 a = rrHitA[i];
            if (a.w <= 0.0) continue;
            float t = rrTime - a.z;
            if (t <= 0.0) continue;
            vec4 b = rrHitB[i];
            //b.x = wavenumber k0, b.y = wave speed, b.z = die footprint r0, b.w = total life
            if (t > b.w) continue;
            vec4 c = rrHitC[i];
            //c.x = max radial reach, c.y = energy (0..1), c.z = decay tau, c.w = slap orientation angle
            vec2 d = p - a.xy;
            float r = length(d) + 0.02;
            if (r > c.x * 1.18) continue;

            //near the die the rings are not quite round, they get rounder as they grow
            vec2 dir = d / r;
            vec2 tang = vec2(-dir.y, dir.x);
            float ang = atan(d.y, d.x) - c.w;
            float near = exp(-r * 0.55);
            float shapeMix = 0.24 + 0.76 * near;
            float asym = 0.085 * cos(2.0 * ang) + 0.040 * sin(3.0 * ang + c.w * 2.1) + 0.020 * cos(4.0 * ang - c.w * 1.7);
            float dAsym = -0.17 * sin(2.0 * ang) + 0.12 * cos(3.0 * ang + c.w * 2.1) - 0.08 * sin(4.0 * ang - c.w * 1.7);
            float rEff = r * (1.0 + asym * shapeMix);
            if (rEff > c.x) continue;

            float r0 = b.z;
            float speed = b.y;
            float energy = c.y;
            float u = t / b.w;
            float travel = speed * t * (1.0 - 0.18 * u);
            float front = r0 + travel;
            float sigma = (0.18 + 0.15 * energy) + (0.18 + 0.24 * energy) * t;
            float dist = rEff - front;
            float env = exp(-(dist * dist) / (2.0 * sigma * sigma));
            env *= 1.0 - smoothstep(front + 0.25 * sigma, front + 1.85 * sigma, rEff);
            env *= 1.0 - smoothstep(c.x * 0.60, c.x, rEff);
            if (env < 0.004) continue;

            float onset = smoothstep(0.0, 0.035, t);
            float fade = exp(-t / c.z) * (1.0 - smoothstep(0.62, 1.0, u));

            float behind = max(-dist, 0.0) / max(front, 0.35);
            float k = b.x * (1.0 + 0.34 * behind);
            float phase = k * (rEff - r0 - speed * 1.14 * t) + 1.15;
            float cs = cos(phase);
            float sn = sin(phase);
            float crest = exp(RR_SHARP * (cs - 1.0));
            float dirBias = (0.80 + 0.24 * cos(ang)) * (0.90 + 0.10 * sin(2.0 * ang + rEff * 1.2 + c.w * 3.1));

            float spread = 0.56 + (0.78 - 0.34 * energy) * rEff;
            float amp = a.w * dirBias * env * onset * fade / spread;
            vec2 waveDir = normalize(dir * (1.0 + asym * shapeMix) + tang * (dAsym * shapeMix));
            g += amp * RR_SHARP * k * sn * crest * waveDir;
            lap += amp * RR_SHARP * k * k * (RR_SHARP * sn * sn - cs) * crest;

            wet += (0.22 + 0.42 * energy) * fade * onset * (1.0 - smoothstep(0.55 * front, front + 0.25, rEff));
        }

        wet = clamp(wet, 0.0, 1.0);
        g += rrSwell(p, rrTime) * wet * ${this.tuning.swell.toFixed(2)};
        //a soft limit, so overlapping waves do not add up too much
        g /= 1.0 + 1.3 * length(g);
    }
`;

    static async init() {
        game.audio.pending.push(() => this.sounds.forEach(src => foundry.audio.AudioHelper.preloadSound(src)));
        const { hitSlots, boatSlots, boatNodes, tuning } = this;
        this.epoch = performance.now();
        this.geometry = new PlaneGeometry(1, 1);
        this.geometry.rotateX(-Math.PI / 2);
        const hitA = [], hitB = [], hitC = [];
        for (let i = 0; i < hitSlots; i++) {
            hitA.push(new Vector4());
            hitB.push(new Vector4(tuning.kMax, tuning.speedMin, 0.3, 0));
            hitC.push(new Vector4(1.0, 0.5, 0.8, 0));
        }
        const boatNode = [], boatBox = [], boatMeta = [];
        for (let i = 0; i < boatSlots * boatNodes; i++) boatNode.push(new Vector4());
        for (let i = 0; i < boatSlots; i++) {
            boatBox.push(new Vector4(1e6, 1e6, -1e6, -1e6));
            boatMeta.push(new Vector4(0.24, 0, 0, 0));
        }
        this.uniforms = {
            rrTime: { value: 0 },
            rrUnit: { value: 1 },
            rrHitA: { value: hitA },
            rrHitB: { value: hitB },
            rrHitC: { value: hitC },
            rrBoatNode: { value: boatNode },
            rrBoatBox: { value: boatBox },
            rrBoatMeta: { value: boatMeta },
            rrRect: { value: new Vector4() }
        };
        const material = new MeshStandardMaterial({
            color: 0x000000,
            metalness: 1,
            roughness: 0.08,
            transparent: true,
            premultipliedAlpha: true,
            depthWrite: false
        });
        material.customProgramCacheKey = () => "PlayAnimationRipples";
        material.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, this.uniforms);
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\nvarying vec3 vRrWorld;")
                .replace("#include <project_vertex>", "#include <project_vertex>\nvRrWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", "#include <common>\n" + this.fragmentHead)
                .replace("#include <logdepthbuf_fragment>", /* glsl */`#include <logdepthbuf_fragment>
                    vec2 rrP = vRrWorld.xz / rrUnit;
                    vec2 rrG;
                    float rrLap, rrWet;
                    rrWater(rrP, rrG, rrLap, rrWet);
                    vec2 rrEdge = min(rrP - rrRect.xy, rrRect.zw - rrP);
                    float rrFade = smoothstep(0.0, 0.5, min(rrEdge.x, rrEdge.y));
                    rrG *= rrFade;
                    rrLap *= rrFade;
                    if (length(rrG) < 0.0025) discard;
                    vec3 rrN = normalize(vec3(-rrG.x, 1.0, -rrG.y));`)
                .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(rrN, 0.0)).xyz);")
                .replace("#include <opaque_fragment>", /* glsl */`
                    vec3 rrL = normalize(vec3(-0.35, 1.0, -0.3));
                    float rrRelief = dot(rrN, rrL) - rrL.y;
                    vec3 rrH = normalize(rrL + vec3(0.0, 1.0, 0.0));
                    float rrGlint = pow(max(dot(rrN, rrH), 0.0), ${tuning.glintPow.toFixed(1)});
                    float rrFocus = -rrLap * 0.003;
                    vec3 rrUp = vec3(0.0);
                    vec3 rrDown = vec3(0.0);
                    #ifdef USE_ENVMAP
                        vec3 rrFlat = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
                        vec3 rrEnv = getIBLRadiance(geometryViewDir, normal, ${tuning.rough.toFixed(3)}) - getIBLRadiance(geometryViewDir, rrFlat, ${tuning.rough.toFixed(3)});
                        rrEnv = mix(vec3(dot(rrEnv, vec3(0.3, 0.59, 0.11))), rrEnv, 0.10);
                        rrUp = max(rrEnv, 0.0);
                        rrDown = max(-rrEnv, 0.0);
                    #else
                        float rrSky = rrSkyOf(reflect(vec3(0.0, -1.0, 0.0), rrN)) - rrSkyOf(vec3(0.0, 1.0, 0.0));
                        rrUp = vec3(max(rrSky, 0.0));
                        rrDown = vec3(max(-rrSky, 0.0));
                    #endif
                    vec3 rrTint = vec3(0.90, 0.96, 1.0);
                    vec3 rrBright = rrTint * (max(rrRelief, 0.0) * ${tuning.relief.toFixed(2)} + rrGlint * ${tuning.glint.toFixed(2)} + max(rrFocus, 0.0) * 0.18) + rrUp * ${tuning.env.toFixed(2)};
                    rrBright = min(rrBright, vec3(0.36));
                    float rrDark = clamp(max(-rrRelief, 0.0) * ${tuning.dark.toFixed(2)} + max(-rrFocus, 0.0) * 0.18 + dot(rrDown, vec3(0.3, 0.59, 0.11)) * ${tuning.envDark.toFixed(2)}, 0.0, 0.27);
                    float rrAlpha = clamp((max(max(rrBright.r, rrBright.g), rrBright.b) + rrDark) * 0.85, 0.0, 0.45);
                    gl_FragColor = vec4(min(rrBright * 0.85 + vec3(0.0, 0.010, 0.020) * rrDark, vec3(rrAlpha)), rrAlpha);`)
                .replace("#include <premultiplied_alpha_fragment>", "");
        };
        this.material = material;
    }

    static clock() {
        return (performance.now() - this.epoch) / 1000;
    }

    static pondOf(box) {
        const { hitSlots, boatSlots } = this;
        if (this.pond?.scene !== box.scene) {
            this.pond?.mesh.removeFromParent();
            const mesh = new Mesh(this.geometry, this.material);
            mesh.renderOrder = -1;
            mesh.frustumCulled = false;
            this.pond = {
                scene: box.scene,
                mesh,
                hits: new Array(hitSlots).fill(null),
                boats: new Array(boatSlots).fill(null),
                liveHits: 0,
                liveBoats: 0
            };
        }
        return this.pond;
    }

    static layout(pond) {
        const { hitSlots, boatSlots } = this;
        const a = this.uniforms.rrHitA.value;
        const c = this.uniforms.rrHitC.value;
        const bBox = this.uniforms.rrBoatBox.value;
        const bMeta = this.uniforms.rrBoatMeta.value;
        let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
        let any = false;

        for (let i = 0; i < hitSlots; i++) {
            if (!pond.hits[i]) {
                a[i].w = 0;
                continue;
            }
            const pad = c[i].x * 1.18 + 0.5;
            minX = Math.min(minX, a[i].x - pad);
            maxX = Math.max(maxX, a[i].x + pad);
            minZ = Math.min(minZ, a[i].y - pad);
            maxZ = Math.max(maxZ, a[i].y + pad);
            any = true;
        }

        for (let b = 0; b < boatSlots; b++) {
            const boat = pond.boats[b];
            if (!boat || boat.nodes.length < 2) {
                bMeta[b].y = 0;
                bMeta[b].z = 0;
                bBox[b].set(1e6, 1e6, -1e6, -1e6);
                continue;
            }
            minX = Math.min(minX, bBox[b].x);
            maxX = Math.max(maxX, bBox[b].z);
            minZ = Math.min(minZ, bBox[b].y);
            maxZ = Math.max(maxZ, bBox[b].w);
            any = true;
        }

        if (!any) {
            pond.mesh.removeFromParent();
            return;
        }
        const unit = this.uniforms.rrUnit.value;
        this.uniforms.rrRect.value.set(minX, minZ, maxX, maxZ);
        pond.mesh.position.set((minX + maxX) / 2 * unit, unit * 0.004, (minZ + maxZ) / 2 * unit);
        pond.mesh.scale.set((maxX - minX) * unit, 1, (maxZ - minZ) * unit);
        if (!pond.mesh.parent) pond.scene.add(pond.mesh);
    }

    async play() {
        if (this.moment === "throw") return this.playWake();
        return this.playHit();
    }

    playWake() {
        const Fx = PlayAnimationRipples;
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const pond = Fx.pondOf(this.box);
        const unit = this.box.dicefactory.baseScale;
        Fx.uniforms.rrUnit.value = unit;

        let slot = pond.boats.indexOf(null);
        if (slot === -1) {
            let oldest = Infinity;
            pond.boats.forEach((other, i) => {
                const key = other.stopped ? other.lastWetTime : Infinity;
                if (key < oldest) { oldest = key; slot = i; }
            });
            if (slot === -1) return false;
            pond.boats[slot].end();
        }

        this.kind = "wake";
        this.slot = slot;
        this.pond = pond;
        this.unit = unit;
        this.size = 100 * this.computeScale() / this.box.dicefactory.baseScale;
        this.r0 = 0.22 * this.size;
        this.seed = Math.random() * 20;
        this.nodes = [];
        this.prevX = holder.position.x / unit;
        this.prevY = holder.position.y / unit;
        this.prevZ = holder.position.z / unit;
        this.prevT = Fx.clock();
        this.smoothSpeed = 0;
        this.age = 0;
        this.still = 0;
        this.stopped = false;
        this.lastWetTime = this.prevT;

        pond.boats[slot] = this;
        pond.liveBoats++;
        Fx.uniforms.rrTime.value = this.prevT;
    }

    playHit() {
        const Fx = PlayAnimationRipples;
        const { tuning, hitLifeMax, reachMax } = Fx;
        const hit = this.hit;
        if (!hit?.position) return false;
        const unit = this.box.dicefactory.baseScale;
        if (hit.position.y > unit * 0.72) return false;
        const strength = hit.strength ?? 0.5;
        if (strength < 0.18) return false;

        const now = performance.now();
        const prev = Fx.lastHit.get(this.dicemesh);
        const hx = hit.position.x / unit;
        const hz = hit.position.z / unit;
        if (prev) {
            const since = now - prev.time;
            const moved = Math.hypot(hx - prev.x, hz - prev.z);
            if (since < 95) return false;
            if (since < 190 && strength < 0.35) return false;
            if (since < 300 && moved < 0.25 && strength < 0.48) return false;
        }
        Fx.lastHit.set(this.dicemesh, { time: now, x: hx, z: hz });

        const pond = Fx.pondOf(this.box);
        Fx.uniforms.rrUnit.value = unit;

        //strength is sqrt(impactSpeed / 1400) in the physics worker; exponent 1.45 separates gentle taps, bounces, and heavy slams
        const s = Math.min(Math.max((strength - 0.16) / 0.84, 0), 1);
        const energy = Math.pow(s, 1.45);
        const size = 100 * this.computeScale() / this.box.dicefactory.baseScale;
        const sizeRoot = Math.sqrt(size);
        const crowd = Math.min(1, Math.sqrt(7 / (pond.liveHits + 1)));

        const amp = tuning.amp * (0.38 + 0.68 * energy) * sizeRoot * crowd;
        const speed = tuning.speedMin + tuning.speedGain * energy;
        const k0 = (tuning.kMax - tuning.kDrop * energy) / sizeRoot;
        const r0 = 0.30 * size;
        const tau = 0.62 + 1.50 * energy;
        const life = Math.min(hitLifeMax, (1.15 + 2.35 * energy) * (0.90 + 0.10 * sizeRoot));
        const maxReach = Math.min(reachMax, r0 + speed * life * 0.82 + 0.32 + 0.28 * energy);
        const slapAngle = prev && Math.hypot(hx - prev.x, hz - prev.z) > 0.15
            ? Math.atan2(hz - prev.z, hx - prev.x) + (Math.random() - 0.5) * 0.6
            : Math.random() * Math.PI * 2;

        let slot = pond.hits.indexOf(null);
        if (slot === -1) {
            let weakest = Infinity;
            pond.hits.forEach((other, i) => {
                const left = other.amp * Math.exp(-(Fx.clock() - other.start) / other.tau);
                if (left < weakest) {
                    weakest = left;
                    slot = i;
                }
            });
            if (weakest > amp * 0.25) return false;
            pond.hits[slot].end();
        }

        const clockNow = Fx.clock();
        this.kind = "hit";
        this.start = clockNow - 0.02;
        Fx.uniforms.rrTime.value = clockNow;
        this.amp = amp;
        this.tau = tau;
        this.life = life;
        this.slot = slot;
        this.pond = pond;
        pond.hits[slot] = this;
        pond.liveHits++;

        Fx.uniforms.rrHitA.value[slot].set(hx, hz, this.start, this.amp);
        Fx.uniforms.rrHitB.value[slot].set(k0, speed, r0, this.life);
        Fx.uniforms.rrHitC.value[slot].set(maxReach, energy, tau, slapAngle);
        Fx.layout(pond);
        this.playSound(Fx.sounds, 0.35 + 0.65 * energy);
    }

    syncBoat(now) {
        const Fx = PlayAnimationRipples;
        const { boatNodes, wakeLife, wakeStep, tuning } = Fx;
        const pond = this.pond;
        const slot = this.slot;
        const base = slot * boatNodes;
        const nodes = this.nodes;
        const uNodes = Fx.uniforms.rrBoatNode.value;
        const crowd = Math.min(1, Math.sqrt(5 / (pond.liveBoats + 1)));

        let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
        let active = false;
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            uNodes[base + i].set(n.x, n.z, n.t, n.amp);
            if (n.amp > 0.004 && now - n.t < wakeLife) {
                const age = Math.min(wakeLife, Math.max(0.25, now - n.t));
                const distBehind = (nodes.length - 1 - i) * wakeStep;
                const spread = Math.max(tuning.wakeSpeed * age, 0.26 * distBehind + 0.42 * age);
                const pad = this.r0 + spread + 1.45;
                minX = Math.min(minX, n.x - pad);
                maxX = Math.max(maxX, n.x + pad);
                minZ = Math.min(minZ, n.z - pad);
                maxZ = Math.max(maxZ, n.z + pad);
                active = true;
            }
        }
        if (active && nodes.length >= 2) {
            Fx.uniforms.rrBoatBox.value[slot].set(minX, minZ, maxX, maxZ);
            Fx.uniforms.rrBoatMeta.value[slot].set(this.r0, nodes.length, tuning.wakeAmp * Math.sqrt(this.size) * crowd, this.seed);
        } else {
            Fx.uniforms.rrBoatBox.value[slot].set(1e6, 1e6, -1e6, -1e6);
            Fx.uniforms.rrBoatMeta.value[slot].set(this.r0, 0, 0, this.seed);
        }
        Fx.layout(pond);
    }

    renderWake(now) {
        const { boatNodes, wakeLife, wakeStep } = PlayAnimationRipples;
        const dt = Math.min(Math.max(now - this.prevT, 0.001), 0.1);
        this.prevT = now;
        this.age += dt;
        const holder = this.dicemesh.parent;

        if (!this.stopped) {
            if (!holder?.parent || this.age > 10) {
                this.stopped = true;
            } else {
                const u = this.unit;
                const x = holder.position.x / u;
                const y = holder.position.y / u;
                const z = holder.position.z / u;
                const dx = x - this.prevX;
                const dz = z - this.prevZ;
                const moved = Math.hypot(dx, y - this.prevY, dz);
                const flatDist = Math.hypot(dx, dz);
                const instSpeed = flatDist / dt;
                this.smoothSpeed += (instSpeed - this.smoothSpeed) * (1 - Math.exp(-dt / 0.06));
                this.prevX = x;
                this.prevY = y;
                this.prevZ = z;

                const waterTop = 0.78 + 0.14 * this.size;
                const wet = Math.min(1, Math.max(0, (waterTop - y) / 0.28));
                const spd = Math.min(1, Math.max(0, (this.smoothSpeed - 0.30) / 3.4));
                const amp = wet * (0.30 + 0.70 * spd) * (this.smoothSpeed > 0.25 ? 1 : 0);

                if (amp > 0.02 || this.nodes.length > 0) {
                    if (amp > 0.02) this.lastWetTime = now;
                    const head = { x, z, t: now, amp };
                    if (this.nodes.length === 0) {
                        this.nodes.push({ x, z, t: now, amp: 0 }, head);
                    } else {
                        const anchor = this.nodes[this.nodes.length - 2];
                        const segLen = Math.hypot(x - anchor.x, z - anchor.z);
                        if (segLen >= wakeStep) {
                            this.nodes[this.nodes.length - 1] = head;
                            this.nodes.push({ x, z, t: now, amp });
                            if (this.nodes.length > boatNodes) this.nodes.shift();
                        } else {
                            this.nodes[this.nodes.length - 1] = head;
                        }
                    }
                }

                this.still = moved < 0.3 * dt ? this.still + dt : 0;
                if (this.still > 0.2 && this.age > 0.5) {
                    if (this.nodes.length > 0) this.nodes[this.nodes.length - 1].amp = 0;
                    this.stopped = true;
                }
            }
        }

        while (this.nodes.length > 2 && now - this.nodes[1].t > wakeLife) {
            this.nodes.shift();
        }

        this.syncBoat(now);

        if (this.stopped && (this.nodes.length === 0 || now - this.lastWetTime > wakeLife)) {
            this.end();
        }
    }

    render() {
        const time = PlayAnimationRipples.clock();
        PlayAnimationRipples.uniforms.rrTime.value = time;
        if (this.kind === "wake") {
            this.renderWake(time);
            return;
        }
        if (time - this.start > this.life) this.end();
    }

    end() {
        if (this.destroyed) return;
        const pond = this.pond;
        if (this.kind === "wake") {
            if (pond && pond.boats[this.slot] === this) {
                pond.boats[this.slot] = null;
                pond.liveBoats--;
                PlayAnimationRipples.layout(pond);
            }
        } else if (pond && pond.hits[this.slot] === this) {
            pond.hits[this.slot] = null;
            pond.liveHits--;
            PlayAnimationRipples.layout(pond);
        }
        this.destroyed = true;
    }

    destroy() {
        this.end();
    }
}
