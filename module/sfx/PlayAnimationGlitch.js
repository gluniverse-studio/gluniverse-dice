import { AdditiveBlending, Color, Matrix4, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationGlitch extends DiceSFX {
    static id = "PlayAnimationGlitch";
    static specialEffectName = "DICESONICE.PlayAnimationGlitch";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationGlitch.webp";
    static moments = ["result"];
    static materials = null;
    static size = 0.65;
    static tints = [[0.1, 1.5, 1.8], [1.8, 0.1, 1.1], [2, 2, 2]];
    //seconds
    static tear = 1.0;
    static off = 0.28;
    static sound = "modules/dice-so-nice/sfx/sounds/glitch.mp3";

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationGlitch.sound));
        const load = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        const [bars, line] = await Promise.all(["glitch_bars.webp", "glitch_line.webp"].map(load));
        const additive = (map, glow) => {
            const material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
            material.userData.glow = glow;
            return material;
        };
        const ghost = color => new MeshBasicMaterial({ color, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false });
        this.materials = { bars: additive(bars, false), line: additive(line, true), red: ghost(0xff1060), cyan: ghost(0x00e8ff) };
    }

    async play() {
        const { ConstantValue, IntervalValue, ParticleSystem, PointEmitter, RenderMode } = await import('dice-so-nice-quarks');
        const Fx = PlayAnimationGlitch;
        const renderer = await this.particleRenderer();
        this.depth = 100 * this.computeScale();
        const u = Fx.size * this.depth;
        this.u = u;
        const M = Fx.materials;
        const camera = this.box.camera;
        camera.updateMatrixWorld();
        const e = camera.matrixWorld.elements;
        this.right = new Vector3(e[0], e[1], e[2]).normalize();
        this.up = new Vector3(e[4], e[5], e[6]).normalize();
        this.toward = new Vector3(e[8], e[9], e[10]).normalize();
        this.center = this.dicemesh.parent.position.clone();
        const background = this.dicemesh.die?.appearance?.background;
        const color = new Color(Array.isArray(background) ? background[0] : background ?? "#ffffff");
        this.dieTint = [color.r * 1.4 + 0.1, color.g * 1.4 + 0.1, color.b * 1.4 + 0.1];
        this.time = 0;
        this.clock = performance.now();
        this.playSound(PlayAnimationGlitch.sound);
        this.shift = [0, 0];
        this.hold = 0;

        this.ghosts = [];
        this.pivot = new Object3D();
        this.box.scene.add(this.pivot);
        this.dicemesh.updateMatrixWorld(true);
        for (const [i, material] of [M.red, M.cyan].entries()) {
            this.dicemesh.traverse(part => {
                if (!part.isMesh || !part.geometry) return;
                const ghost = new Mesh(part.geometry, material);
                ghost.matrixAutoUpdate = false;
                ghost.renderOrder = 2;
                ghost.lane = i;
                ghost.source = part;
                this.pivot.add(ghost);
                this.ghosts.push(ghost);
            });
        }

        const effect = this;
        const spot = new Vector3();
        const tear = {
            type: "GlitchTear",
            initialize(particle) {
                const k = effect.intensity();
                const x = (Math.random() * 2 - 1) * 1.1 * u, y = (Math.random() * 2 - 1) * 0.9 * u;
                spot.copy(effect.center).addScaledVector(effect.right, x).addScaledVector(effect.up, y).addScaledVector(effect.toward, 1.2 * effect.depth);
                particle.position.copy(spot);
                particle.velocity.set(0, 0, 0);
                const wide = (0.5 + Math.random() * (1 + 1.4 * k)) * u;
                particle.size.set(wide, wide * (0.35 + Math.random() * 0.5), 1);
                particle.tint = Math.random() < 0.35 ? effect.dieTint : Fx.tints[Math.floor(Math.random() * Fx.tints.length)];
                particle.rotation = 0;
            },
            update(particle, delta) {
                if (Math.random() < 15 * delta) particle.position.addScaledVector(effect.right, (Math.random() * 2 - 1) * 0.35 * u);
                const c = particle.tint;
                const a = Math.random() < 0.15 ? 0.2 : 1;
                particle.color.set(c[0] * a, c[1] * a, c[2] * a, a);
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        this.tears = new ParticleSystem({
            duration: Fx.tear,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(0.04, 0.16),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(u),
            startTileIndex: new IntervalValue(0, 4),
            emissionOverTime: new ConstantValue(0),
            behaviors: [tear],
            material: M.bars,
            renderMode: RenderMode.BillBoard,
            uTileCount: 2,
            vTileCount: 2,
            renderOrder: 3
        });

        const collapse = {
            type: "GlitchCollapse",
            initialize(particle) {
                particle.position.copy(effect.center).addScaledVector(effect.toward, 1.2 * effect.depth);
                particle.velocity.set(0, 0, 0);
                particle.rotation = 0;
            },
            update(particle) {
                const t = (effect.time - Fx.tear) / Fx.off;
                if (t < 0) {
                    particle.size.set(0, 0, 1);
                    return;
                }
                const h = t < 0.35 ? 0.9 * (1 - t / 0.35) + 0.12 : 0.12 * (1 - (t - 0.35) / 0.65 * 0.6);
                const w = t < 0.35 ? 3.2 : 3.2 * Math.max(0.04, 1 - (t - 0.35) / 0.5);
                particle.size.set(w * u, h * u, 1);
                const a = t < 0.85 ? 1 : Math.max(0, 1 - (t - 0.85) / 0.15);
                particle.color.set(1.6 * a, 2.2 * a, 2.4 * a, a);
            },
            frameUpdate() {},
            reset() {},
            clone() { return this; }
        };
        this.line = new ParticleSystem({
            duration: 0.05,
            looping: false,
            autoDestroy: true,
            worldSpace: true,
            shape: new PointEmitter(),
            startLife: new ConstantValue(Fx.tear + Fx.off + 0.05),
            startSpeed: new ConstantValue(0),
            startSize: new ConstantValue(0),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(1), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [collapse],
            material: M.line,
            renderMode: RenderMode.BillBoard,
            renderOrder: 3
        });

        this.systems = [this.tears, this.line];
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.placeGhosts();
    }

    intensity() {
        const t = this.time / PlayAnimationGlitch.tear;
        if (t >= 1) return 0;
        return Math.max(Math.exp(-t * 6), 0.35 * (t > 0.3 ? 1 : 0), t > 0.75 ? 1 : 0);
    }

    placeGhosts() {
        const offset = new Matrix4();
        for (const ghost of this.ghosts) {
            const s = this.shift[ghost.lane] * this.u;
            offset.makeTranslation(this.right.x * s, this.right.y * s, this.right.z * s);
            ghost.source.updateMatrixWorld();
            ghost.matrix.multiplyMatrices(offset, ghost.source.matrixWorld);
            ghost.visible = this.time < PlayAnimationGlitch.tear && this.shift[ghost.lane] !== 0;
        }
    }

    render() {
        const Fx = PlayAnimationGlitch;
        const now = performance.now();
        const delta = Math.min((now - this.clock) / 1000, 0.1);
        this.clock = now;
        this.time += delta;
        const k = this.intensity();
        this.hold -= delta;
        if (this.hold <= 0) {
            this.hold = 0.03 + Math.random() * 0.09;
            const calm = Math.random() > 0.3 + 0.6 * k;
            const amount = (0.12 + Math.random() * 0.4) * (0.4 + k);
            this.shift = calm ? [0, 0] : [-amount, amount * (0.5 + Math.random())];
            this.dicemesh.visible = !(k > 0.5 && Math.random() < 0.18);
            this.tears.emissionOverTime.value = calm ? 0 : 60 + 340 * k;
        }
        if (this.time >= Fx.tear) {
            this.dicemesh.visible = true;
            this.tears.emissionOverTime.value = 0;
        }
        this.placeGhosts();
        if (this.time > Fx.tear + Fx.off && !this.systems.some(system => system.emitter.parent)) this.destroy();
    }

    destroy() {
        if (this.destroyed) return;
        this.dicemesh.visible = true;
        for (const system of this.systems ?? []) system.dispose();
        if (this.pivot) this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
