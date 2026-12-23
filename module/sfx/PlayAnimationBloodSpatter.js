import { Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationBloodSpatter extends DiceSFX {
    static id = "PlayAnimationBloodSpatter";
    static specialEffectName = "DICESONICE.PlayAnimationBloodSpatter";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationBloodSpatter.webp";
    static moments = ["throw", "collide"];
    static epoch = 0;
    static geometry = null;
    static spatterMat = null;
    static smearMat = null;
    static dropMat = null;
    static pool = null;
    static lastHit = new WeakMap();
    static lastPos = new WeakMap();
    static activeHits = 0;
    static maxDecals = 64;

    //the decal textures are 2x2 sheets: r is the thickness, g and b the normal, a the mask
    static decalVert = /* glsl */`
    varying vec2 vUv;
    varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
        vLocal = uv * 2.0 - 1.0;
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
    }
`;

    static decalFrag = /* glsl */`
    uniform sampler2D map;
    uniform vec2 tileOffset;
    uniform float age;
    uniform float life;
    uniform float bloomTime;
    uniform float rotCos;
    uniform float rotSin;
    uniform float opacity;
    varying vec2 vUv;
    varying vec2 vLocal;
    #include <common>
    #include <logdepthbuf_pars_fragment>

    void main() {
        #include <logdepthbuf_fragment>
        vec2 atlasUv = tileOffset + vUv * 0.5;
        vec4 tex = texture2D(map, atlasUv);
        if (tex.a < 0.02) discard;

        float r = length(vLocal);
        float reveal = bloomTime > 0.001
            ? smoothstep(r - 0.18, r + 0.02, clamp(age / bloomTime, 0.0, 1.25))
            : smoothstep(0.0, 0.04, age);
        if (reveal < 0.02) discard;

        float u = clamp(age / life, 0.0, 1.0);
        float dry = smoothstep(0.32, 0.88, u);
        float fade = 1.0 - smoothstep(0.68, 1.0, u);
        //thin edges dry before the thick center
        float mask = tex.a * reveal * smoothstep(0.0, 0.35, fade + tex.r * 0.28 * fade);
        float alpha = clamp(mask * opacity * fade, 0.0, 0.94);
        if (alpha < 0.01) discard;

        //the normal turns with the decal, so the light comes from the same side on every decal
        vec2 ln = (tex.gb * 2.0 - 1.0) * 1.45;
        vec2 wn = vec2(ln.x * rotCos - ln.y * rotSin, ln.x * rotSin + ln.y * rotCos);
        vec3 N = normalize(vec3(wn.x, 1.0, wn.y));
        vec3 L = normalize(vec3(-0.62, 0.68, -0.40));
        vec3 V = vec3(0.0, 1.0, 0.0);
        vec3 H = normalize(L + V);

        float diff = 0.72 + 0.28 * max(dot(N, L), 0.0);
        float specTight = pow(max(dot(N, H), 0.0), 96.0) * (1.0 - 0.65 * dry);
        float specRim = pow(max(dot(N, H), 0.0), 28.0) * 0.14 * (1.0 - 0.55 * dry);

        float thick = tex.r;
        vec3 thinBlood = vec3(0.38, 0.014, 0.018);
        vec3 deepBlood = vec3(0.11, 0.003, 0.006);
        vec3 baseCol = mix(thinBlood, deepBlood, smoothstep(0.12, 0.80, thick));
        baseCol *= mix(1.0, 0.65, dry);

        vec3 col = baseCol * diff + vec3(0.95, 0.72, 0.74) * specTight * 0.85 + vec3(0.45, 0.06, 0.08) * specRim;
        gl_FragColor = vec4(col, alpha);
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

    static clock() {
        return (performance.now() - this.epoch) / 1000;
    }

    static makeDecalMat(map) {
        const mat = new ShaderMaterial({
            uniforms: {
                map: { value: map },
                tileOffset: { value: new Vector2(0, 0) },
                age: { value: 0 },
                life: { value: 2.5 },
                bloomTime: { value: 0.08 },
                rotCos: { value: 1 },
                rotSin: { value: 0 },
                opacity: { value: 0.9 }
            },
            vertexShader: this.decalVert,
            fragmentShader: this.decalFrag,
            transparent: true,
            blending: NormalBlending,
            depthWrite: false
        });
        mat.userData.glow = false;
        return mat;
    }

    static async init() {
        this.epoch = performance.now();
        const [spatter, smear, drop] = await Promise.all(["bloodspatter_spatter.webp", "bloodspatter_smear.webp", "bloodspatter_drop.webp"].map(name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`)));
        drop.colorSpace = SRGBColorSpace;
        this.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        this.spatterMat = this.makeDecalMat(spatter);
        this.smearMat = this.makeDecalMat(smear);
        this.dropMat = new MeshBasicMaterial({
            map: drop,
            transparent: true,
            blending: NormalBlending,
            depthWrite: false
        });
        this.dropMat.userData.glow = false;
    }

    static poolOf(box) {
        if (this.pool?.scene !== box.scene) {
            if (this.pool) {
                for (const d of this.pool.decals) d.mesh.removeFromParent();
            }
            this.pool = { scene: box.scene, decals: [], seq: 0 };
        }
        return this.pool;
    }

    static spawnDecal(box, { kind, x, z, y, scaleX, scaleZ, angle, life, bloomTime, opacity }) {
        const pool = this.poolOf(box);
        const now = this.clock();

        for (let i = pool.decals.length - 1; i >= 0; i--) {
            const d = pool.decals[i];
            if (now - d.born >= d.life) {
                d.mesh.removeFromParent();
                pool.decals.splice(i, 1);
            }
        }
        if (pool.decals.length >= this.maxDecals) {
            const oldest = pool.decals.shift();
            oldest.mesh.removeFromParent();
        }

        const mat = kind === "spatter" ? this.spatterMat : this.smearMat;
        const tile = Math.floor(Math.random() * 4);
        const tx = (tile % 2) * 0.5;
        const ty = Math.floor(tile / 2) * 0.5;
        const rotCos = Math.cos(angle);
        const rotSin = Math.sin(angle);
        const entry = {
            born: now,
            life,
            bloomTime,
            opacity,
            tx,
            ty,
            rotCos,
            rotSin,
            mesh: null
        };

        const mesh = new Mesh(this.geometry, mat);
        const layerOffset = (pool.seq++ % 40) * 0.00025;
        mesh.position.set(x, y + layerOffset * (scaleX + scaleZ) * 0.5, z);
        mesh.rotation.y = -angle;
        mesh.scale.set(scaleX, 1, scaleZ);
        mesh.renderOrder = kind === "spatter" ? 1 : 0;
        mesh.onBeforeRender = () => {
            mat.uniforms.tileOffset.value.set(entry.tx, entry.ty);
            mat.uniforms.age.value = Math.max(0, PlayAnimationBloodSpatter.clock() - entry.born);
            mat.uniforms.life.value = entry.life;
            mat.uniforms.bloomTime.value = entry.bloomTime;
            mat.uniforms.rotCos.value = entry.rotCos;
            mat.uniforms.rotSin.value = entry.rotSin;
            mat.uniforms.opacity.value = entry.opacity;
            mat.uniformsNeedUpdate = true;
        };
        entry.mesh = mesh;
        pool.scene.add(mesh);
        pool.decals.push(entry);
        return entry;
    }

    static removeDecal(box, entry) {
        const pool = this.poolOf(box);
        const idx = pool.decals.indexOf(entry);
        if (idx !== -1) pool.decals.splice(idx, 1);
        entry.mesh?.removeFromParent();
    }

    async play() {
        if (this.moment === "throw") return this.playTrail();
        return this.playHit();
    }

    async playTrail() {
        const Fx = PlayAnimationBloodSpatter;
        const holder = this.dicemesh.parent;
        if (!holder) return false;
        const renderer = await this.particleRenderer();
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;

        const u = 100 * this.computeScale();
        const baseU = this.box.dicefactory.baseScale;
        this.kind = "trail";
        this.u = u;
        this.baseU = baseU;
        this.at = holder.position.clone();
        this.from = this.at.clone();
        this.lastStamp = this.at.clone();
        this.speed = new Vector3();
        this.decals = [];
        this.still = 0;
        this.age = 0;
        this.stopped = false;
        this.stoppedAt = 0;
        this.last = performance.now();

        const self = this;
        const floorY = 0.015 * baseU;
        const gravity = 24 * u;
        const castOff = {
            type: "BloodTrailCastOff",
            initialize(p) {
                p.position.lerpVectors(self.from, self.at, Math.random());
                p.position.x += (Math.random() - 0.5) * 0.25 * u;
                p.position.y = Math.max(p.position.y, 0.08 * u);
                p.position.z += (Math.random() - 0.5) * 0.25 * u;
                const spd = Math.hypot(self.speed.x, self.speed.z);
                const dirX = spd > 1e-4 ? self.speed.x / spd : Math.cos(Math.random() * 6.28);
                const dirZ = spd > 1e-4 ? self.speed.z / spd : Math.sin(Math.random() * 6.28);
                const sideX = -dirZ;
                const sideZ = dirX;
                const lat = (Math.random() - 0.5) * 2.2 * u;
                const fwd = (0.15 + Math.random() * 0.35) * spd;
                p.velocity.set(dirX * fwd + sideX * lat, (0.8 + Math.random() * 2.0) * u, dirZ * fwd + sideZ * lat);
            },
            update(p, delta) {
                p.velocity.y -= gravity * delta;
                if (p.position.y <= floorY && p.velocity.y < 0) {
                    p.age = p.life;
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };

        this.droplets = new ParticleSystem({
            duration: 20,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.16, 0.36),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.055 * u, 0.11 * u),
            emissionOverTime: new ConstantValue(0),
            emissionOverDistance: new ConstantValue(2.6 / u),
            behaviors: [
                castOff,
                new SizeOverLife(Fx.curve(quarks, 1.0, 0.9, 0.65, 0.25)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.85, 0.85, 0.85, 1]], [[1, 0], [0.95, 0.7], [0, 1]]))
            ],
            material: Fx.dropMat,
            renderMode: RenderMode.StretchedBillBoard,
            rendererEmitterSettings: { speedFactor: 1.5 / u, lengthFactor: 1.8 },
            renderOrder: 2
        });
        this.droplets.emitter.position.copy(this.at);
        this.box.scene.add(this.droplets.emitter);
        renderer.addSystem(this.droplets);
    }

    async playHit() {
        const Fx = PlayAnimationBloodSpatter;
        const hit = this.hit ?? { kind: "table", strength: 0.85 };
        const holder = this.dicemesh.parent;
        if (!holder) return false;

        const strength = hit.strength ?? 0.5;
        if (strength < 0.22) return false;

        const u = 100 * this.computeScale();
        const baseU = this.box.dicefactory.baseScale;
        const center = holder.position;
        const contact = hit.position ? hit.position.clone() : center.clone();

        const nowMs = performance.now();
        const prev = Fx.lastHit.get(this.dicemesh);
        if (prev) {
            const since = nowMs - prev.time;
            const moved = contact.distanceTo(prev.pos) / u;
            if (since < 95) return false;
            if (since < 190 && strength < 0.46) return false;
            if (since < 290 && moved < 0.26 && strength < 0.56) return false;
        }
        Fx.lastHit.set(this.dicemesh, { time: nowMs, pos: contact.clone() });

        const energy = Math.min(1, Math.max(0, (strength - 0.20) / 0.80));
        const crowdCount = Fx.activeHits++;
        this.counted = true;
        const crowd = crowdCount < 4 ? 1 : crowdCount < 8 ? 0.62 : 0.38;
        const sizeScale = crowdCount < 5 ? 1 : 0.78;

        const lastP = Fx.lastPos.get(this.dicemesh);
        const dir = new Vector3();
        if (lastP && center.distanceTo(lastP) > 0.08 * u) {
            dir.subVectors(center, lastP);
            dir.y = 0;
        } else {
            dir.subVectors(contact, center);
            dir.y = 0;
        }
        if (dir.lengthSq() < 1e-6) {
            const a = Math.random() * Math.PI * 2;
            dir.set(Math.cos(a), 0, Math.sin(a));
        } else {
            dir.normalize();
        }
        const angle = Math.atan2(dir.z, dir.x) + (Math.random() - 0.5) * 0.45;

        this.kind = "hit";
        this.bornAt = Fx.clock();
        this.decals = [];

        if (contact.y < baseU * 1.1) {
            const dSize = (0.95 + 0.95 * energy) * u * sizeScale;
            const life = 2.0 + 0.7 * energy;
            const entry = Fx.spawnDecal(this.box, {
                kind: "spatter",
                x: contact.x + Math.cos(angle) * 0.14 * dSize,
                z: contact.z + Math.sin(angle) * 0.14 * dSize,
                y: 0.004 * baseU,
                scaleX: dSize * (1.06 + Math.random() * 0.14),
                scaleZ: dSize * (0.92 + Math.random() * 0.14),
                angle,
                life,
                bloomTime: 0.07 + 0.04 * energy,
                opacity: (0.82 + 0.14 * energy) * (crowdCount < 6 ? 1 : 0.84)
            });
            this.decals.push(entry);
        }
        const renderer = await this.particleRenderer();
        const quarks = await import('dice-so-nice-quarks');
        const { ColorOverLife, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife } = quarks;
        const dropCount = Math.max(6, Math.round((8 + 18 * energy) * crowd));
        const floorY = 0.015 * baseU;
        const gravity = 26 * u;
        const bias = hit.kind === "table" ? 0.50 : 0.82;
        const splashBallistic = {
            type: "BloodHitDroplets",
            initialize(p) {
                const a = Math.random() * Math.PI * 2;
                const d = new Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(dir, bias).normalize();
                const spd = (1.8 + Math.random() * 4.2) * u * (0.68 + 0.48 * energy) * sizeScale;
                const lift = (1.6 + Math.random() * 3.8) * u * (0.68 + 0.42 * energy);
                p.position.x += (Math.random() - 0.5) * 0.10 * u;
                p.position.y = Math.max(p.position.y, 0.06 * u);
                p.position.z += (Math.random() - 0.5) * 0.10 * u;
                p.velocity.set(d.x * spd, lift, d.z * spd);
            },
            update(p, delta) {
                p.velocity.y -= gravity * delta;
                const drag = Math.pow(0.42, delta);
                p.velocity.x *= drag;
                p.velocity.z *= drag;
                if (p.position.y <= floorY && p.velocity.y < 0) {
                    p.age = p.life;
                }
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };

        this.spray = new ParticleSystem({
            duration: 0.06,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.22, 0.48),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(0.065 * u, 0.135 * u),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(dropCount), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [
                splashBallistic,
                new SizeOverLife(Fx.curve(quarks, 1.0, 0.92, 0.72, 0.3)),
                new ColorOverLife(Fx.gradient(quarks, [[1, 1, 1, 0], [0.85, 0.85, 0.85, 1]], [[1, 0], [0.95, 0.72], [0, 1]]))
            ],
            material: Fx.dropMat,
            renderMode: RenderMode.StretchedBillBoard,
            rendererEmitterSettings: { speedFactor: 1.6 / u, lengthFactor: 1.9 },
            renderOrder: 2
        });
        this.spray.emitter.position.set(contact.x, Math.max(contact.y, 0.05 * baseU), contact.z);
        this.box.scene.add(this.spray.emitter);
        renderer.addSystem(this.spray);
    }

    render() {
        const Fx = PlayAnimationBloodSpatter;
        const now = Fx.clock();

        if (this.kind === "trail") {
            const nowMs = performance.now();
            const dt = Math.min(Math.max((nowMs - this.last) / 1000, 0.001), 0.1);
            this.last = nowMs;
            this.age += dt;
            const holder = this.dicemesh.parent;

            if (!this.stopped) {
                if (!holder?.parent || this.age > 10) {
                    this.stopTrail();
                } else {
                    this.from.copy(this.at);
                    this.at.copy(holder.position);
                    Fx.lastPos.set(this.dicemesh, this.from.clone());
                    this.speed.subVectors(this.at, this.from).divideScalar(dt);

                    const flatDist = Math.hypot(this.at.x - this.from.x, this.at.z - this.from.z);
                    const flatSpeed = flatDist / dt;
                    const u = this.u;
                    const baseU = this.baseU;

                    this.droplets.emitter.position.copy(this.at);
                    this.droplets.emitter.updateMatrixWorld();

                    const nearTable = this.at.y < 0.86 * u;
                    const distFromLast = Math.hypot(this.at.x - this.lastStamp.x, this.at.z - this.lastStamp.z);
                    if (nearTable && flatSpeed > 0.35 * u && distFromLast >= 0.30 * u) {
                        const dx = this.at.x - this.lastStamp.x;
                        const dz = this.at.z - this.lastStamp.z;
                        const angle = Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.20;
                        const spdNorm = Math.min(1, flatSpeed / (10 * u));
                        const sideX = -Math.sin(angle);
                        const sideZ = Math.cos(angle);
                        const jit = (Math.random() - 0.5) * 0.12 * u;
                        const mx = (this.at.x + this.lastStamp.x) * 0.5 + sideX * jit;
                        const mz = (this.at.z + this.lastStamp.z) * 0.5 + sideZ * jit;
                        const poolCount = Fx.poolOf(this.box).decals.length;
                        const crowdOp = poolCount < 28 ? 1 : 0.76;
                        const smearLen = Math.max(0.60 * u, Math.min(1.22 * u, distFromLast * 1.65));
                        const smearWid = (0.40 + 0.22 * (1 - spdNorm) + Math.random() * 0.12) * u;
                        const entry = Fx.spawnDecal(this.box, {
                            kind: "smear",
                            x: mx,
                            z: mz,
                            y: 0.003 * baseU,
                            scaleX: smearLen,
                            scaleZ: smearWid,
                            angle,
                            life: 1.9 + Math.random() * 0.45,
                            bloomTime: 0.04,
                            opacity: (0.70 + 0.22 * (1 - spdNorm * 0.35)) * crowdOp
                        });
                        this.decals.push(entry);
                        this.lastStamp.copy(this.at);
                    }

                    this.still = this.speed.length() < 0.3 * u ? this.still + dt : 0;
                    if (this.still > 0.2 && this.age > 0.45) this.stopTrail();
                }
            }

            for (let i = this.decals.length - 1; i >= 0; i--) {
                const d = this.decals[i];
                if (now - d.born >= d.life) {
                    Fx.removeDecal(this.box, d);
                    this.decals.splice(i, 1);
                }
            }

            if (this.stopped && this.decals.length === 0 && (!this.droplets.emitter.parent || now - this.stoppedAt > 0.6)) {
                this.destroy();
            }
            return;
        }

        for (let i = this.decals.length - 1; i >= 0; i--) {
            const d = this.decals[i];
            if (now - d.born >= d.life) {
                Fx.removeDecal(this.box, d);
                this.decals.splice(i, 1);
            }
        }
        if (this.decals.length === 0 && (!this.spray?.emitter.parent || now - this.bornAt > 0.85)) {
            this.destroy();
        }
    }

    stopTrail() {
        if (this.stopped) return;
        this.stopped = true;
        this.stoppedAt = PlayAnimationBloodSpatter.clock();
        this.droplets?.endEmit();
    }

    destroy() {
        if (this.destroyed) return;
        if (this.counted) PlayAnimationBloodSpatter.activeHits = Math.max(0, PlayAnimationBloodSpatter.activeHits - 1);
        for (const d of this.decals ?? []) PlayAnimationBloodSpatter.removeDecal(this.box, d);
        this.decals = [];
        this.droplets?.dispose();
        this.spray?.dispose();
        this.destroyed = true;
    }
}
