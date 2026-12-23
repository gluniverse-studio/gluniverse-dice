import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, NormalBlending, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { ParticleQueue } from './ParticleQueue.js';

export class PlayAnimationParticleZephyr extends DiceSFX {
    static id = "PlayAnimationParticleZephyr";
    static specialEffectName = "DICESONICE.PlayAnimationParticleZephyr";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleZephyr.webp";
    static moments = ["throw"];
    static sound = "modules/dice-so-nice/sfx/sounds/zephyr_gust.mp3";
    static materials = null;
    static live = new Set();
    static rollWind = null;
    static strandSegs = 20;
    static trailMax = 18;
    //linear rgb
    static leafColors = [
        [0.11, 0.21, 0.058],
        [0.16, 0.27, 0.072],
        [0.24, 0.29, 0.082],
        [0.44, 0.28, 0.075],
        [0.36, 0.14, 0.052]
    ];

    static filamentVert = /* glsl */`
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute float aAlpha;
    varying vec2 vUv;
    varying float vAlpha;
    void main() {
        vUv = uv;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static filamentFrag = /* glsl */`
    #include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec2 vUv;
    varying float vAlpha;
    void main() {
        #include <logdepthbuf_fragment>
        float across = exp(-vUv.y * vUv.y * 5.2) * (1.0 - smoothstep(0.62, 1.0, abs(vUv.y)));
        float along = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1.35) * (0.42 + 0.58 * vUv.x);
        float a = across * along * vAlpha;
        if (a < 0.004) discard;
        gl_FragColor = vec4(0.93, 0.97, 0.94, a);
    }
`;

    static QueueShape = class extends ParticleQueue {
        place(p, q) {
            if (q.size !== undefined) p.startSize.setScalar(q.size);
            if (q.tile !== undefined) p.uvTile = q.tile;
            if (q.color) p.startColor.set(q.color[0], q.color[1], q.color[2], q.color[3] ?? 1);
            super.place(p, q);
        }
    };

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const load = async name => {
            const tex = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            tex.colorSpace = SRGBColorSpace;
            return tex;
        };
        const [leaves, seed, dust] = await Promise.all(["zephyr_leaves.webp", "zephyr_seed.webp", "zephyr_dust.webp"].map(load));
        const normal = map => new MeshBasicMaterial({ map, transparent: true, blending: NormalBlending, depthWrite: false });
        const filament = new ShaderMaterial({
            vertexShader: this.filamentVert,
            fragmentShader: this.filamentFrag,
            transparent: true,
            blending: NormalBlending,
            depthWrite: false,
            side: DoubleSide
        });
        this.materials = {
            leaves: normal(leaves),
            seed: normal(seed),
            dust: normal(dust),
            filament
        };
    }

    static getRollWind() {
        const now = performance.now();
        if (!this.rollWind || this.live.size === 0 || now - this.rollWind.born > 600) {
            const a = Math.random() * Math.PI * 2;
            this.rollWind = {
                born: now,
                spin: Math.random() < 0.5 ? 1 : -1,
                breezeX: Math.cos(a) * 0.42,
                breezeZ: Math.sin(a) * 0.42
            };
        }
        return this.rollWind;
    }

    async play() {
        const Fx = PlayAnimationParticleZephyr;
        const wind = Fx.getRollWind();
        if (!wind.heard) {
            wind.heard = true;
            this.playSound(Fx.sound);
        }
        Fx.live.add(this);
        const { ConstantValue, IntervalValue, Noise, ParticleSystem, RenderMode } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        const crowded = Fx.live.size > 3;
        this.crowded = crowded;
        this.spinSign = wind.spin;
        this.breezeX = wind.breezeX;
        this.breezeZ = wind.breezeZ;

        const u = 100 * this.computeScale();
        this.u = u;

        this.raw = this.dicemesh.parent.position.clone();
        this.prevRaw = this.raw.clone();
        this.vel = new Vector3();
        this.prevVel = new Vector3();
        this.smoothSpeed = 0;
        this.age = 0;
        this.still = 0;
        this.ending = false;
        this.endAge = 0;
        this.ended = false;
        this.bounceCooldown = 0;
        this.launchBursted = false;
        this.leafAcc = 0;
        this.seedAcc = 0;
        this.dustAcc = 0;
        this.clock = performance.now();

        this.trail = [];
        for (let i = 0; i < Fx.trailMax; i++) {
            this.trail.push({ t: 0, x: this.raw.x, y: this.raw.y, z: this.raw.z });
        }
        this.trailHead = 0;

        this.initFilaments(crowded ? 3 : 6);

        const queued = settings => {
            const shape = new Fx.QueueShape();
            const system = new ParticleSystem({
                duration: 1,
                looping: true,
                autoDestroy: true,
                worldSpace: true,
                shape,
                startSpeed: new ConstantValue(0),
                emissionOverTime: new ConstantValue(0),
                ...settings
            });
            shape.system = system;
            system.queue = shape;
            return system;
        };

        const self = this;

        const leafFlight = {
            type: "ZephyrLeaf",
            initialize(p) {
                p.base = p.startSize.x;
                p.spin = (Math.random() - 0.5) * 9.0;
                p.flutterFreq = 5.0 + Math.random() * 4.2;
                p.flutterPhase = Math.random() * Math.PI * 2;
                p.bank = (p.data?.swirl ?? self.spinSign) * (2.2 + Math.random() * 1.5);
                p.orbitDur = p.data?.orbitDur ?? (0.22 + Math.random() * 0.22);
                p.landed = false;
            },
            update(p, delta) {
                const k = Math.min(1, p.age / Math.max(0.01, p.life));
                if (!p.landed) {
                    if (!self.ending && p.age < p.orbitDur) {
                        const dx = self.raw.x - p.position.x;
                        const dz = self.raw.z - p.position.z;
                        const dist = Math.hypot(dx, dz);
                        if (dist > 0.15 * u && dist < 2.2 * u) {
                            const inv = 1 / dist;
                            const rx = dx * inv, rz = dz * inv;
                            const tx = -rz * self.spinSign;
                            const tz = rx * self.spinSign;
                            const radialErr = (dist - 0.85 * u) / u;
                            const pull = Math.min(1, Math.max(-0.5, radialErr)) * 4.5 * u;
                            p.velocity.x += (rx * pull + tx * 3.2 * u) * delta;
                            p.velocity.z += (rz * pull + tz * 3.2 * u) * delta;
                        }
                    }

                    const vx = p.velocity.x, vz = p.velocity.z;
                    const swirl = p.bank * (1 - k * 0.65) * delta;
                    p.velocity.x += (-vz * swirl) + (self.breezeX * u + Math.cos(p.age * p.flutterFreq + p.flutterPhase) * 0.55 * u) * delta;
                    p.velocity.z += (vx * swirl) + (self.breezeZ * u + Math.sin(p.age * p.flutterFreq + p.flutterPhase) * 0.55 * u) * delta;
                    p.velocity.multiplyScalar(0.28 ** delta);

                    const airSpd = Math.hypot(p.velocity.x, p.velocity.z);
                    const lift = Math.min(airSpd / (2.1 * u), 1) * 0.98 * u;
                    p.velocity.y += (lift - 1.32 * u) * delta;
                    p.rotation += p.spin * (0.3 + 0.7 * Math.min(airSpd / (1.8 * u), 1)) * delta;

                    if (p.position.y <= 0.006 * u && p.velocity.y < 0) {
                        p.position.y = 0.006 * u;
                        p.velocity.set(p.velocity.x * 0.14, 0, p.velocity.z * 0.14);
                        p.landed = true;
                    }
                } else {
                    p.velocity.multiplyScalar(0.04 ** delta);
                }

                const flip = p.landed ? 1.0 : (0.46 + 0.54 * Math.abs(Math.cos(p.age * p.flutterFreq + p.flutterPhase)));
                const pop = Math.min(1, k / 0.09);
                p.size.set(p.base * pop, p.base * pop * flip, p.base * pop);

                p.color.copy(p.startColor);
                const fadeOut = k > 0.68 ? 1 - ((k - 0.68) / 0.32) ** 1.4 : 1;
                p.color.w = pop * fadeOut;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };

        const drift = (grow, drag, fadeIn, swirlRate) => ({
            type: "ZephyrDrift",
            initialize(p) {
                p.base = p.startSize.x;
                p.spin = (Math.random() - 0.5) * 2.4;
                p.swirl = (p.data?.swirl ?? self.spinSign) * swirlRate;
            },
            update(p, delta) {
                const k = Math.min(1, p.age / Math.max(0.01, p.life));
                const s = p.base * (1 + grow * k);
                p.size.set(s, s, s);
                if (p.swirl) {
                    const vx = p.velocity.x, vz = p.velocity.z;
                    p.velocity.x += (-vz * p.swirl + self.breezeX * 0.5 * u) * delta;
                    p.velocity.z += (vx * p.swirl + self.breezeZ * 0.5 * u) * delta;
                }
                p.velocity.multiplyScalar(drag ** delta);
                if (p.position.y < 0.01 * u) p.position.y = 0.01 * u;
                p.rotation += p.spin * delta;
                p.color.copy(p.startColor);
                p.color.w *= Math.min(k / fadeIn, 1) * (1 - k) ** 1.25;
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        });

        this.leaves = queued({
            startLife: new IntervalValue(0.95, 1.45),
            startSize: new IntervalValue(0.24 * u, 0.37 * u),
            uTileCount: 2,
            vTileCount: 2,
            behaviors: [leafFlight],
            material: Fx.materials.leaves,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.seeds = queued({
            startLife: new IntervalValue(0.75, 1.25),
            startSize: new IntervalValue(0.055 * u, 0.095 * u),
            behaviors: [
                drift(0.15, 0.34, 0.12, 1.6),
                new Noise(new ConstantValue(2.6), new ConstantValue(0.62 * u))
            ],
            material: Fx.materials.seed,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.dust = queued({
            startLife: new IntervalValue(0.50, 0.85),
            startSize: new IntervalValue(0.32 * u, 0.54 * u),
            startRotation: new IntervalValue(0, Math.PI * 2),
            behaviors: [
                drift(1.5, 0.34, 0.16, 1.4),
                new Noise(new ConstantValue(1.8), new ConstantValue(0.28 * u))
            ],
            material: Fx.materials.dust,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });

        this.systems = [this.dust, this.leaves, this.seeds];
        for (const system of this.systems) {
            this.box.scene.add(system.emitter);
            renderer.addSystem(system);
        }
    }

    initFilaments(count) {
        const { strandSegs } = PlayAnimationParticleZephyr;
        this.strandCount = count;
        this.strands = [];
        for (let i = 0; i < count; i++) {
            const s = this.makeStrand(i / count);
            s.age = Math.random() * s.life;
            this.strands.push(s);
        }

        const vertsPerStrand = (strandSegs + 1) * 2;
        const totalVerts = count * vertsPerStrand;
        const positions = new Float32Array(totalVerts * 3);
        const uvs = new Float32Array(totalVerts * 2);
        const alphas = new Float32Array(totalVerts);
        const indices = [];

        for (let s = 0; s < count; s++) {
            const baseV = s * vertsPerStrand;
            for (let i = 0; i <= strandSegs; i++) {
                const t = i / strandSegs;
                const v0 = baseV + i * 2;
                uvs[v0 * 2] = t;
                uvs[v0 * 2 + 1] = -1;
                uvs[(v0 + 1) * 2] = t;
                uvs[(v0 + 1) * 2 + 1] = 1;
                if (i < strandSegs) {
                    indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
                }
            }
        }

        const geo = new BufferGeometry();
        const posAttr = new BufferAttribute(positions, 3);
        posAttr.setUsage(DynamicDrawUsage);
        const alphaAttr = new BufferAttribute(alphas, 1);
        alphaAttr.setUsage(DynamicDrawUsage);
        geo.setAttribute("position", posAttr);
        geo.setAttribute("uv", new BufferAttribute(uvs, 2));
        geo.setAttribute("aAlpha", alphaAttr);
        geo.setIndex(indices);

        this.filGeo = geo;
        this.filPos = positions;
        this.filAlpha = alphas;
        this.filMesh = new Mesh(geo, PlayAnimationParticleZephyr.materials.filament);
        this.filMesh.frustumCulled = false;
        this.filMesh.renderOrder = 2;
        this.box.scene.add(this.filMesh);
    }

    makeStrand(seedOffset = Math.random()) {
        return {
            age: 0,
            life: 0.40 + Math.random() * 0.24,
            angle0: seedOffset * Math.PI * 2 + (Math.random() - 0.5) * 0.8,
            omega: (4.6 + Math.random() * 2.2) * this.spinSign,
            arc: (1.75 + Math.random() * 0.85) * this.spinSign,
            rStart: 0.64 + Math.random() * 0.34,
            rEnd: 1.12 + Math.random() * 0.46,
            yStart: 0.16 + Math.random() * 0.28,
            yEnd: 0.48 + Math.random() * 0.44,
            width: 0.030 + Math.random() * 0.022,
            wobbleFreq: 1.8 + Math.random() * 1.2,
            wobblePhase: Math.random() * Math.PI * 2,
            lag: 0.075 + Math.random() * 0.045
        };
    }

    sampleTrail(lagSec, out) {
        const target = this.age - lagSec;
        const n = this.trail.length;
        let newer = this.trail[this.trailHead];
        if (target >= newer.t) {
            out.set(newer.x, newer.y, newer.z);
            return out;
        }
        for (let step = 1; step < n; step++) {
            const idx = (this.trailHead - step + n) % n;
            const older = this.trail[idx];
            if (older.t <= target) {
                const span = newer.t - older.t;
                const f = span > 1e-5 ? (target - older.t) / span : 1;
                out.set(
                    older.x + (newer.x - older.x) * f,
                    older.y + (newer.y - older.y) * f,
                    older.z + (newer.z - older.z) * f
                );
                return out;
            }
            newer = older;
        }
        out.set(newer.x, newer.y, newer.z);
        return out;
    }

    updateFilaments(dt, strength) {
        if (!this.filMesh) return;
        const { strandSegs } = PlayAnimationParticleZephyr;
        const u = this.u;
        const pos = this.filPos;
        const alp = this.filAlpha;
        const vertsPerStrand = (strandSegs + 1) * 2;
        const baseAlpha = this.crowded ? 0.13 : 0.24;
        const unwind = this.ending ? Math.min(1, (this.age - this.endAge) / 0.45) : 0;
        const unwindFade = 1 - unwind;
        const energy = this.ending ? unwindFade * 0.45 : Math.min(1, strength * 1.35);
        const center = new Vector3();
        const pts = this.filPoints ??= Array.from({ length: strandSegs + 1 }, () => new Vector3());

        if (this.ending && unwind >= 1) {
            this.filMesh.visible = false;
            return;
        }

        for (let s = 0; s < this.strandCount; s++) {
            let st = this.strands[s];
            st.age += dt;
            if (st.age >= st.life) {
                if (this.ending) {
                    const baseV = s * vertsPerStrand;
                    for (let i = 0; i < vertsPerStrand; i++) alp[baseV + i] = 0;
                    continue;
                }
                st = this.makeStrand();
                this.strands[s] = st;
            }

            const lifeK = st.age / st.life;
            const fade = Math.sin(lifeK * Math.PI) ** 1.25 * baseAlpha * energy;
            const headAngle = st.angle0 + st.omega * st.age;
            const expand = 1 + unwind * 0.65;
            const rBase = (st.rStart + (st.rEnd - st.rStart) * lifeK) * expand * (0.94 + 0.18 * strength);
            const yBase = st.yStart + (st.yEnd - st.yStart) * lifeK;
            const maxLag = (0.34 * rBase * u) / Math.max(this.smoothSpeed, 0.5 * u);
            const effLag = Math.min(st.lag, maxLag);

            for (let i = 0; i <= strandSegs; i++) {
                const f = i / strandSegs;
                const lag = (1 - f) * effLag;
                this.sampleTrail(lag, center);
                const ang = headAngle - (1 - f) * st.arc;
                const wave = 1 + 0.09 * Math.sin(f * st.wobbleFreq * Math.PI + st.wobblePhase);
                const r = rBase * (0.90 + 0.16 * f) * wave * u;
                const y = Math.max(0.06 * u, Math.min(center.y, 0.75 * u) * 0.45 + (yBase * (0.65 + 0.45 * f)) * u);
                pts[i].set(center.x + Math.cos(ang) * r, y, center.z + Math.sin(ang) * r);
            }

            const halfW = st.width * u * (0.75 + 0.35 * strength);
            const baseV = s * vertsPerStrand;
            for (let i = 0; i <= strandSegs; i++) {
                const prev = pts[Math.max(0, i - 1)];
                const next = pts[Math.min(strandSegs, i + 1)];
                const tx = next.x - prev.x;
                const tz = next.z - prev.z;
                const tl = Math.hypot(tx, tz) || 1;
                const nx = (-tz / tl) * halfW;
                const nz = (tx / tl) * halfW;
                const ny = 0.28 * halfW;

                const p = pts[i];
                const v0 = baseV + i * 2;
                const o0 = v0 * 3;
                pos[o0] = p.x - nx;
                pos[o0 + 1] = p.y - ny;
                pos[o0 + 2] = p.z - nz;
                pos[o0 + 3] = p.x + nx;
                pos[o0 + 4] = p.y + ny;
                pos[o0 + 5] = p.z + nz;
                alp[v0] = fade;
                alp[v0 + 1] = fade;
            }
        }

        this.filGeo.attributes.position.needsUpdate = true;
        this.filGeo.attributes.aAlpha.needsUpdate = true;
    }

    spawnLeaf(x, y, z, vx, vy, vz, swirl, orbitDur) {
        const u = this.u;
        const { leafColors } = PlayAnimationParticleZephyr;
        const pal = leafColors[Math.floor(Math.random() * leafColors.length)];
        const jitter = 0.86 + Math.random() * 0.28;
        this.leaves.queue.push({
            x, y, z, vx, vy, vz,
            size: (0.24 + Math.random() * 0.14) * u,
            life: 0.95 + Math.random() * 0.50,
            rotation: Math.random() * Math.PI * 2,
            tile: Math.floor(Math.random() * 4),
            color: [pal[0] * jitter, pal[1] * jitter, pal[2] * jitter, 1],
            swirl,
            orbitDur
        });
    }

    spawnSeed(x, y, z, vx, vy, vz) {
        const u = this.u;
        this.seeds.queue.push({
            x, y, z, vx, vy, vz,
            size: (0.055 + Math.random() * 0.040) * u,
            life: 0.75 + Math.random() * 0.50,
            color: [0.95, 0.97, 0.90, this.crowded ? 0.45 : 0.74],
            swirl: this.spinSign
        });
    }

    bounceScatter(count) {
        const u = this.u;
        const at = this.raw;
        for (let i = 0; i < count; i++) {
            const a = Math.random() * Math.PI * 2;
            const tang = a + this.spinSign * 1.25;
            const spd = (1.6 + Math.random() * 1.4) * u;
            const r = (0.45 + Math.random() * 0.35) * u;
            this.spawnLeaf(
                at.x + Math.cos(a) * r,
                Math.min(at.y, 0.8 * u) * 0.45 + (0.14 + Math.random() * 0.24) * u,
                at.z + Math.sin(a) * r,
                Math.cos(tang) * spd,
                (0.45 + Math.random() * 0.65) * u,
                Math.sin(tang) * spd,
                this.spinSign,
                0.08
            );
        }
    }

    render() {
        const now = performance.now();
        const dt = Math.min((now - this.clock) / 1000, 0.1);
        this.clock = now;
        this.age += dt;
        if (this.bounceCooldown > 0) this.bounceCooldown -= dt;
        const u = this.u;
        const holder = this.dicemesh.parent;

        if (!this.ending) {
            this.prevRaw.copy(this.raw);
            if (holder?.parent) this.raw.copy(holder.position);

            this.trailHead = (this.trailHead + 1) % PlayAnimationParticleZephyr.trailMax;
            this.trail[this.trailHead].t = this.age;
            this.trail[this.trailHead].x = this.raw.x;
            this.trail[this.trailHead].y = this.raw.y;
            this.trail[this.trailHead].z = this.raw.z;

            const dx = this.raw.x - this.prevRaw.x;
            const dz = this.raw.z - this.prevRaw.z;
            const flatDist = Math.hypot(dx, dz);
            const moved3d = this.raw.distanceTo(this.prevRaw);
            const instSpeed = dt > 1e-4 ? flatDist / dt : 0;

            this.prevVel.copy(this.vel);
            if (dt > 1e-4) this.vel.set(dx / dt, 0, dz / dt);

            const dv = Math.hypot(this.vel.x - this.prevVel.x, this.vel.z - this.prevVel.z);
            if (this.age > 0.15 && this.bounceCooldown <= 0 && dv > 5.5 * u && this.smoothSpeed > 2.2 * u) {
                this.bounceCooldown = 0.28;
                this.bounceScatter(this.crowded ? 2 : 4);
            }

            this.smoothSpeed += (instSpeed - this.smoothSpeed) * (1 - Math.exp(-dt / 0.08));
            const strength = Math.min(this.smoothSpeed / (5.8 * u), 1);

            if (!this.launchBursted && this.smoothSpeed > 1.4 * u) {
                this.launchBursted = true;
                this.bounceScatter(this.crowded ? 2 : 4);
            }

            this.updateFilaments(dt, strength);

            if (strength > 0.07) {
                const spin = this.spinSign;

                this.leafAcc += dt * strength * (this.crowded ? 12 : 28);
                while (this.leafAcc >= 1) {
                    this.leafAcc -= 1;
                    const a = Math.random() * Math.PI * 2;
                    const r = (0.42 + Math.random() * 0.48) * u;
                    const tang = a + spin * (1.28 + Math.random() * 0.28);
                    const orbSpd = (1.6 + Math.random() * 1.4) * u + this.smoothSpeed * 0.28;
                    this.spawnLeaf(
                        this.raw.x + Math.cos(a) * r,
                        Math.min(this.raw.y, 0.8 * u) * 0.42 + (0.10 + Math.random() * 0.28) * u,
                        this.raw.z + Math.sin(a) * r,
                        Math.cos(tang) * orbSpd + this.vel.x * 0.22,
                        (0.42 + Math.random() * 0.72) * u,
                        Math.sin(tang) * orbSpd + this.vel.z * 0.22,
                        spin,
                        0.24 + Math.random() * 0.22
                    );
                }

                this.seedAcc += dt * strength * (this.crowded ? 10 : 24);
                while (this.seedAcc >= 1) {
                    this.seedAcc -= 1;
                    const a = Math.random() * Math.PI * 2;
                    const r = (0.35 + Math.random() * 0.65) * u;
                    const tang = a + spin * 1.35;
                    const spd = (1.5 + Math.random() * 1.3) * u + this.smoothSpeed * 0.25;
                    this.spawnSeed(
                        this.raw.x + Math.cos(a) * r,
                        (0.14 + Math.random() * 0.60) * u,
                        this.raw.z + Math.sin(a) * r,
                        Math.cos(tang) * spd + this.vel.x * 0.18,
                        (0.32 + Math.random() * 0.52) * u,
                        Math.sin(tang) * spd + this.vel.z * 0.18
                    );
                }

                if (this.raw.y < 1.15 * u) {
                    this.dustAcc += dt * strength * (this.crowded ? 5 : 13);
                    while (this.dustAcc >= 1) {
                        this.dustAcc -= 1;
                        const a = Math.random() * Math.PI * 2;
                        const r = (0.30 + Math.random() * 0.45) * u;
                        const tang = a + spin * 1.3;
                        const spd = (0.9 + Math.random() * 0.9) * u;
                        this.dust.queue.push({
                            x: this.raw.x + Math.cos(a) * r,
                            y: 0.08 * u,
                            z: this.raw.z + Math.sin(a) * r,
                            vx: Math.cos(tang) * spd + this.vel.x * 0.15,
                            vy: 0.16 * u,
                            vz: Math.sin(tang) * spd + this.vel.z * 0.15,
                            size: (0.32 + Math.random() * 0.22) * u,
                            life: 0.50 + Math.random() * 0.35,
                            rotation: Math.random() * Math.PI * 2,
                            color: [0.78, 0.75, 0.68, this.crowded ? 0.12 : 0.20],
                            swirl: spin
                        });
                    }
                }
            }

            this.still = moved3d < 0.3 * u * dt ? this.still + dt : 0;
            if ((this.still > 0.2 && this.age > 0.5) || this.age > 10 || !holder?.parent) {
                this.dyingGust();
            }
        } else {
            this.updateFilaments(dt, 0);
        }

        if (this.ending && !this.ended && this.age - this.endAge > 0.14) {
            this.ended = true;
            for (const sys of this.systems) sys.endEmit();
        }
        if (this.ended && !this.filMesh?.visible && this.systems.every(s => !s.emitter.parent || s.particleNum === 0)) {
            this.destroy();
        }
    }

    dyingGust() {
        this.ending = true;
        this.endAge = this.age;
        const u = this.u;
        const at = this.raw;
        const sign = this.spinSign;
        const count = this.crowded ? 4 : 11;
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + Math.random() * 0.45;
            const tang = a + sign * 1.15;
            const spd = (1.35 + Math.random() * 1.1) * u;
            this.spawnLeaf(
                at.x + Math.cos(a) * 0.44 * u,
                (0.20 + Math.random() * 0.28) * u,
                at.z + Math.sin(a) * 0.44 * u,
                Math.cos(tang) * spd,
                (0.35 + Math.random() * 0.48) * u,
                Math.sin(tang) * spd,
                sign,
                0
            );
            if (!this.crowded && i % 2 === 0) {
                this.spawnSeed(
                    at.x + Math.cos(a) * 0.48 * u,
                    (0.18 + Math.random() * 0.30) * u,
                    at.z + Math.sin(a) * 0.48 * u,
                    Math.cos(tang) * spd * 1.15,
                    (0.25 + Math.random() * 0.35) * u,
                    Math.sin(tang) * spd * 1.15
                );
            }
        }
    }

    destroy() {
        if (this.destroyed) return;
        PlayAnimationParticleZephyr.live.delete(this);
        if (this.filMesh) {
            this.filMesh.removeFromParent();
            this.filMesh = null;
        }
        if (this.filGeo) {
            this.filGeo.dispose();
            this.filGeo = null;
        }
        for (const system of this.systems ?? []) system.dispose();
        this.destroyed = true;
    }
}
