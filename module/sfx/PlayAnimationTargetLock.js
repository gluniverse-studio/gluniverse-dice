import { AdditiveBlending, Color, Group, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3, Vector4 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';
import { MaterialSpares } from './MaterialSpares.js';

export class PlayAnimationTargetLock extends DiceSFX {
    static id = "PlayAnimationTargetLock";
    static specialEffectName = "DICESONICE.PlayAnimationTargetLock";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationTargetLock.webp";
    static sound = "modules/dice-so-nice/sfx/sounds/targetlock.mp3";
    static textures = null;
    static materials = null;
    static plane = null;
    static color = new Color(1, 0.22, 0.08);
    //seconds
    static close = 0.42;
    static hold = 1.75;
    static leave = 0.35;

    static curve({ Bezier, PiecewiseBezier }, a, b, c, d) {
        return new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
    }

    static gradient({ Gradient }, colors, alphas) {
        return new Gradient(colors.map(([r, g, b, t]) => [new Vector3(r, g, b), t]), alphas);
    }

    static pings({ ConstantValue }, times) {
        return times.map(time => ({ time, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }));
    }

    static clamp01(x) {
        return Math.min(1, Math.max(0, x));
    }

    static easeOut(x) {
        return 1 - (1 - PlayAnimationTargetLock.clamp01(x)) ** 3;
    }

    static snap(x) {
        x = PlayAnimationTargetLock.clamp01(x);
        const c = 2.2;
        return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const load = async name => {
            const texture = await this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
            texture.colorSpace = SRGBColorSpace;
            return texture;
        };
        const [bracket, reticle, ring, spark] = await Promise.all(["targetlock_bracket.webp", "targetlock_reticle.webp", "targetlock_ring.webp", "spark.webp"].map(load));
        this.textures = { bracket, reticle };
        const additive = (map, glows) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glows;
            return material;
        };
        this.materials = { ring: additive(ring, false), spark: additive(spark, true) };
        this.materials.hud = new MeshBasicMaterial({ color: this.color.clone().multiplyScalar(1.4), transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false });
        this.plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    }

    //fades go through the opacity because a dark color with a full alpha would paint the map black
    hudMaterial(map, glows) {
        const material = MaterialSpares.take(PlayAnimationTargetLock.materials.hud);
        material.map = map;
        material.opacity = 0;
        material.userData.glow = glows;
        this.ownMaterials.push(material);
        return material;
    }

    async play() {
        const quarks = await import('dice-so-nice-quarks');
        const { CircleEmitter, ColorOverLife, ConstantColor, ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode, SizeOverLife, SpeedOverLife } = quarks;
        const Fx = PlayAnimationTargetLock;
        const baseU = 100 * this.computeScale();
        const u = baseU * 0.62;
        this.unit = u;
        const at = this.dicemesh.parent.position;
        this.ownMaterials = [];

        this.hud = new Group();
        this.hud.position.set(at.x, at.y + 0.9 * baseU, at.z);
        this.hud.renderOrder = 2;
        this.frame = new Group();
        this.brackets = [0, 1, 2, 3].map(i => {
            const corner = new Group();
            corner.rotation.y = -i * Math.PI / 2;
            const mesh = new Mesh(Fx.plane, this.hudMaterial(Fx.textures.bracket, true));
            mesh.scale.setScalar(0.85 * u);
            mesh.renderOrder = 2;
            corner.add(mesh);
            this.frame.add(corner);
            return { corner, mesh };
        });
        this.reticle = new Mesh(Fx.plane, this.hudMaterial(Fx.textures.reticle, false));
        this.reticle.renderOrder = 2;
        this.hud.add(this.frame, this.reticle);
        this.box.scene.add(this.hud);

        const renderer = await this.particleRenderer();
        const L = Fx.close;
        const ping = new ParticleSystem({
            duration: L + 0.9,
            looping: false,
            autoDestroy: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(0.6),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(4.6 * u),
            startColor: new ConstantColor(new Vector4(1, 0.3, 0.1, 1)),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: Fx.pings(quarks, [L, L + 0.45]),
            behaviors: [
                new SizeOverLife(Fx.curve(quarks, 0.25, 0.7, 0.9, 1)),
                new ColorOverLife(Fx.gradient(quarks, [[1.4, 1.4, 1.4, 0], [1, 1, 1, 1]], [[0.8, 0], [0.3, 0.5], [0, 1]]))
            ],
            material: Fx.materials.ring,
            renderMode: RenderMode.BillBoard,
            renderOrder: 2
        });
        const sparks = new ParticleSystem({
            duration: L + 0.1,
            looping: false,
            autoDestroy: true,
            shape: new CircleEmitter({ radius: 1.25 * u, thickness: 0 }),
            startLife: new IntervalValue(0.2, 0.45),
            startSpeed: new IntervalValue(1.5 * u, 4 * u),
            startSize: new IntervalValue(0.1 * u, 0.18 * u),
            startColor: new ConstantColor(new Vector4(1, 0.45, 0.2, 1)),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: Fx.pings(quarks, [L]).map(burst => ({ ...burst, count: new ConstantValue(28) })),
            behaviors: [
                new SpeedOverLife(Fx.curve(quarks, 1, 0.5, 0.25, 0.1)),
                new ColorOverLife(Fx.gradient(quarks, [[2, 2, 2, 0], [1, 1, 1, 1]], [[1, 0], [0, 1]]))
            ],
            material: Fx.materials.spark,
            renderMode: RenderMode.StretchedBillBoard,
            speedFactor: 0.05,
            renderOrder: 2
        });
        this.systems = [ping, sparks];
        this.pivot = new Group();
        this.pivot.rotation.x = -Math.PI / 2;
        this.pivot.position.copy(this.hud.position);
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.box.scene.add(this.pivot);
        this.time = 0;
        this.last = performance.now();
        this.playSound(PlayAnimationTargetLock.sound);
        this.render();
    }

    render() {
        const Fx = PlayAnimationTargetLock;
        const now = performance.now();
        this.time += Math.min((now - this.last) / 1000, 0.1);
        this.last = now;
        const t = this.time;
        const u = this.unit;
        const end = Fx.hold + Fx.leave;
        if (t > end) {
            this.hud.visible = false;
            if (!this.systems.some(system => system.emitter.parent)) this.destroy();
            return;
        }

        const closing = Fx.snap(t / Fx.close);
        const leaving = Fx.easeOut((t - Fx.hold) / Fx.leave);
        const distance = (3.4 - 2.45 * closing + 0.9 * leaving) * u;
        this.frame.rotation.y = (1 - Fx.easeOut(t / Fx.close)) * Math.PI * 0.6;
        for (const { mesh } of this.brackets) mesh.position.set(-distance * 0.5 - 0.2 * u, 0, -distance * 0.5 - 0.2 * u);

        const locked = t >= Fx.close;
        const blink = locked && t < Fx.close + 0.36 ? (Math.floor((t - Fx.close) / 0.06) % 2 ? 0.2 : 1) : 1;
        const fadeIn = Fx.clamp01(t / 0.12);
        const fadeOut = 1 - leaving;
        const level = fadeIn * fadeOut * blink * (locked ? 1 : 0.75);
        const glows = t < Fx.close + 0.4;
        for (const { mesh } of this.brackets) {
            mesh.material.opacity = Math.min(1, level);
            mesh.material.userData.glow = glows;
        }

        const shown = Fx.easeOut((t - Fx.close + 0.05) / 0.25);
        this.reticle.scale.setScalar((2.6 + 1.6 * (1 - shown) + 0.8 * leaving) * u);
        this.reticle.rotation.y = -t * 0.8;
        this.reticle.material.opacity = shown * fadeOut * (0.8 + 0.2 * Math.sin(t * 25));
    }

    destroy() {
        if (this.destroyed) return;
        for (const system of this.systems ?? []) system.dispose();
        if (this.hud) this.box.scene.remove(this.hud);
        if (this.pivot) this.box.scene.remove(this.pivot);
        for (const material of this.ownMaterials ?? []) MaterialSpares.giveBack(PlayAnimationTargetLock.materials.hud, material);
        this.destroyed = true;
    }
}
