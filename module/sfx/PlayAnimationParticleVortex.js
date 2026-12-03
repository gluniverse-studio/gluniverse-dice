import { AdditiveBlending, DoubleSide, MeshBasicMaterial, NormalBlending, Object3D } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { DiceSFXManager } from './DiceSFXManager.js';

export class PlayAnimationParticleVortex extends DiceSFX {
    static id = "PlayAnimationParticleVortex";
    static specialEffectName = "DICESONICE.PlayAnimationParticleVortex";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationParticleVortex.webp";
    static materials = null;
    static sound = "modules/dice-so-nice/sfx/sounds/vortex.mp3";

    /**@override init */
    static async init() {
        const texture = name => this.loadAsset(DiceSFXManager.TextureLoader, `modules/dice-so-nice/sfx/textures/${name}`);
        PlayAnimationParticleVortex.materials = {
            smoke: new MeshBasicMaterial({ map: await texture("magic01.webp"), transparent: true, blending: NormalBlending, depthWrite: false }),
            stream: new MeshBasicMaterial({ map: await texture("vortex_streak.webp"), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })
        };
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(PlayAnimationParticleVortex.sound);
        }.bind(this));
    }

    /**@override play */
    async play() {
        const { Bezier, CircleEmitter, ColorOverLife, ConstantValue, Gradient, GravityForce, IntervalValue, LimitSpeedOverLife, OrbitOverLife, ParticleSystem, PiecewiseBezier, PointEmitter, RandomColor, RenderMode, RotationOverLife, SizeOverLife, Vector3, Vector4, WidthOverLength } = await import('dice-so-nice-quarks');
        const renderer = await this.particleRenderer();
        const curve = (a, b, c, d) => new PiecewiseBezier([[new Bezier(a, b, c, d), 0]]);
        const fade = (to, alpha) => new Gradient([[new Vector3(1, 1, 1), 0], [new Vector3(...to), 1]], alpha);
        //a trail keeps one point per update, and the board can update with a delta of 0 or near 0
        const tailTime = { initialize() {}, update(particle, delta) { if (delta > 0) particle.length = Math.min(Math.round(0.23 / delta), 60); }, frameUpdate() {}, reset() {} };
        const smoke = new ParticleSystem({
            duration: 1.4,
            looping: false,
            autoDestroy: true,
            shape: new PointEmitter(),
            startLife: new IntervalValue(1.2, 1.5),
            startSpeed: new ConstantValue(0),
            startSize: new IntervalValue(240, 280),
            startRotation: new IntervalValue(0, 2 * Math.PI),
            startColor: new RandomColor(new Vector4(0.26, 0.06, 0.6, 0.85), new Vector4(0.12, 0.03, 0.36, 0.85)),
            emissionOverTime: new ConstantValue(6),
            behaviors: [
                new RotationOverLife(curve(3, 4, 5.5, 7)),
                new SizeOverLife(curve(1, 0.85, 0.65, 0.45)),
                new ColorOverLife(fade([0.6, 0.5, 0.8], [[0, 0], [1, 0.3], [0, 1]]))
            ],
            material: PlayAnimationParticleVortex.materials.smoke,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        const streams = new ParticleSystem({
            duration: 1.3,
            looping: false,
            autoDestroy: true,
            shape: new CircleEmitter({ radius: 150, thickness: 0.15 }),
            startLife: new IntervalValue(0.75, 0.9),
            startSpeed: new ConstantValue(0),
            startColor: new RandomColor(new Vector4(0.6, 0.13, 0.9, 1), new Vector4(0.36, 0.07, 0.85, 1)),
            emissionOverTime: new ConstantValue(20),
            behaviors: [
                tailTime,
                //the pull grows near the die, so we cap the speed and the streams end before they reach it
                new GravityForce(new Vector3(0, 0, 0), 1.1e7),
                new LimitSpeedOverLife(new ConstantValue(130), 1),
                new OrbitOverLife(curve(2.5, 3.5, 5, 6.5), new Vector3(0, 0, 1)),
                new WidthOverLength(curve(14, 11, 6, 1)),
                new ColorOverLife(fade([0.6, 0.3, 1], [[0, 0], [1, 0.15], [0.9, 0.55], [0, 0.95]]))
            ],
            material: PlayAnimationParticleVortex.materials.stream,
            renderMode: RenderMode.Trail,
            rendererEmitterSettings: { startLength: new ConstantValue(14) },
            renderOrder: 1
        });
        this.systems = [smoke, streams];
        this.pivot = new Object3D();
        //the engine's circle is in the emitter's xy plane
        this.pivot.rotation.x = -Math.PI / 2;
        this.pivot.scale.setScalar(this.computeScale());
        for (const system of this.systems) {
            this.pivot.add(system.emitter);
            renderer.addSystem(system);
        }
        this.followDie();
        this.box.scene.add(this.pivot);

        foundry.audio.AudioHelper.play({
            src: PlayAnimationParticleVortex.sound,
            volume: this.volume
        }, false);
    }

    followDie() {
        this.pivot.position.copy(this.dicemesh.parent.position);
    }

    render() {
        if (this.systems.some(system => system.emitter.parent))
            this.followDie();
        else
            this.destroy();
    }

    destroy() {
        for (const system of this.systems) system.dispose();
        this.box.scene.remove(this.pivot);
        this.destroyed = true;
    }
}
