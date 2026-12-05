---
title: Special Effects API
description: API for interacting with the Dice So Nice Special Effects manager, including triggers and custom SFX classes.
---

Developers can interact with the Special Effects manager from Dice So Nice.
It is possible to directly trigger an effect or to add a trigger that can be customized by users.

## Adding a type of trigger
This is useful for systems where basic rolls are made of more than one die. For example, a system based on 3d6 may wish to add a type of trigger that will be activated when the three D6 roll a specific total.

Triggers should be added in the `diceSoNiceReady` [hook](/foundryvtt-dice-so-nice/api/hooks/).

```javascript
/**
 * Add a new type of SFX trigger that can be customized by users.
 * This trigger can then be pulled by a system, a module or a macro
 * @param {String} id : Identifier of the trigger, ex: fate4df
 * @param {String} name : Localized name of the trigger, ex: Fate Roll
 * @param {Array(String|Object)} results : Array of possible results for this trigger, 
 *        ie: ["-3","3","0"]
 *        A result can also be an object with a localized name,
 *        ie: [{id: "hope", name: "With Hope"}]
 * @returns
 */
game.dice3d.addSFXTrigger(id, name, results);
```

### Example
```javascript
game.dice3d.addSFXTrigger('fate4df', 'Fate Roll', [
    '-4','-3','-2','-1','0','1','2','3','4'
]);
```

### Example with named results
When the results are not numbers, you can give each one a localized name. The `name` is what users see in the special effects settings. The `id` is what `options.sfx.result` must match when [activating the trigger](#activating-a-trigger).

```javascript
game.dice3d.addSFXTrigger('duality', 'Duality Dice', [
    { id: 'hope', name: 'With Hope' },
    { id: 'fear', name: 'With Fear' },
    { id: 'critical', name: 'Critical' }
]);
```

## Activating a trigger
To activate a trigger, you have to pass it as options on the targeted DiceTerm in your roll.

```javascript
let r = await new Roll('4df').evaluate();
r.dice[0].options.sfx = { id: 'fate4df', result: r.result };
r.toMessage();
```

This is also how you get an effect on a critical or a success: pass a result of your trigger, like `critical`. Players can then add a line on this result, with a role and a moment.

## Default special effects
Your package can give new players default special effect lines. Players find them in their **Special Effects** settings and can edit or delete them like their own lines.

Register them with `dice3d.addSFXDefaults`:

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXDefaults([
        { diceType: 'd20', onResult: ['20'], specialEffect: 'PlaySoundEpicWin' },
        { mode: 'advanced', formula: 'd20 == 1', specialEffect: 'PlaySoundEpicFail' }
    ]);
});
```

A line has the same fields as a line in the settings:

- **diceType** - a die type (`"d20"`), `"*"` for any die (not `d*`, which is the formula syntax), or the id of a [custom trigger](#adding-a-type-of-trigger).
- **onResult** - the results that play the effect (`["20"]`, `["critical"]`), or `["*"]` for any result.
- **role** (optional) - only the dice of this [role](/foundryvtt-dice-so-nice/api/roles/) (`"fire"`).
- **moment** (optional) - when the effect plays: `"result"` when the die has finished rolling (the default), `"throw"` when it is thrown, `"collide"` each time it hits something. See [Effects while the dice roll](#effects-while-the-dice-roll).
- **specialEffect** - the effect id, see [`getSFXModes()`](#listing-available-special-effects).
- **options** (optional) - the effect options, for example `{ path: 'modules/my-module/sounds/crit.ogg' }` for `PlaySoundCustom`.

For an advanced line, replace `diceType`, `onResult` and `role` with `mode: 'advanced'` and a [formula](/foundryvtt-dice-so-nice/guide/special-effects/#advanced-triggers-formulas). A formula targets a role with a tag, like `d*[fire]`.

:::note[Players who already saved their settings]
Default lines only go to players who never saved their special effects. For a line that plays for the whole table, the GM adds it in their own **Special Effects** settings and ticks **(GM Only) Enable this SFX for all players** in its **Options**.
:::

## Effects while the dice roll

By default, an effect plays when its die has finished rolling. With `moment: 'throw'`, it starts as soon as the die is thrown and can follow it while it rolls, for a trail for example. With `moment: 'collide'`, it plays each time the die hits another die, the table, the edge of the roll area or a [tabletop object](/foundryvtt-dice-so-nice/api/tabletop-objects/) while it rolls.

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXDefaults([
        { mode: 'advanced', formula: 'd*[fire]', moment: 'throw', specialEffect: 'PlayAnimationOutline' },
        { diceType: '*', onResult: ['*'], moment: 'collide', specialEffect: 'PlayAnimationImpact' }
    ]);
});
```

These effects start right away, without the short delay of the effects played at the end of the roll, and the chat message doesn't wait for them. A hit between two dice that both have the effect plays it once. The Impact effect is placed at the contact point.

On a slow computer, a hit can be shown late. Its effect is skipped when it would start more than 1/15 s after the hit, because the die has already moved away from where it hit. The next hits of the die still play it.

Keep the effects played on hits short: on a big roll, the dice hit things many times.

## Triggering a special effect
You can also pass a fully defined special effect to a roll that will be played regardless of the users' Dice So Nice settings.
We recommend to system developers to add a setting for users to disable these automated effects if they wish to.
Note that some special effects may need additional arguments, like when playing a custom sound.

```javascript
let r = await new Roll('3df').evaluate();
r.dice[0].options.sfx = {
    specialEffect: 'PlaySoundCustom',
    options: { path: 'systems/fate/sounds/fanfare.mp3' }
};
r.toMessage();
```

A forced effect can also have a `moment`, for example `{ specialEffect: 'PlayAnimationOutline', moment: 'throw' }`.

### Playlist Support for PlaySoundCustom

Instead of specifying a file path, you can provide a Foundry playlist ID. A random sound from that playlist will be played each time the effect triggers.

```javascript
let r = await new Roll('3df').evaluate();
r.dice[0].options.sfx = {
    specialEffect: 'PlaySoundCustom',
    options: { playlistId: 'PLAYLIST_ID' }
};
r.toMessage();
```

If both `path` and `playlistId` are provided, the playlist takes priority.

## Listing available special effects
You can retrieve the list of available SFX modes (id -> localized name) from Dice So Nice.

```javascript
const sfxModes = game.dice3d.getSFXModes();
```

## Add a new type of Special Effect

You need a couple of things to create a new type of special effect. First is to make your own Special Effect class by extending the `DiceSFX` class from Dice So Nice.

For this, you need to import it from the `api.js` file in the `dice-so-nice` module folder.

Then, you need to override at least the `init` and `play` methods:

- `static async init()` runs once, before the effect plays for the first time. Load your assets here.
- `static picture` is optional: the path of a square picture of your effect, 128 px is enough. Players see it when they pick an effect in their settings. Without it, your effect gets a plain tile.
- `static group` is optional: the group of your effect in the list, ex: the name of your package. It can be a localization key.
- `static IGNORE_PHOTOSENSITIVE_MODE` is optional. By default, your effect is not played on a screen where Foundry's Photosensitivity Mode is on. Set it to `true` if your effect draws nothing, ex: a sound.
- `async play()` runs for each die that triggers the effect. Return `false` if it shows nothing in the end.
- `render()` is optional. When you add it, it runs every frame until you set `this.destroyed = true`. Dice So Nice! waits for it before hiding the dice, so set it when your effect ends.
- With `this.enableGC = true`, your `destroy()` method is called when the board is cleared. It is for effects without `render()` that still need cleaning.
- `this.volume` is the volume for your sounds. It is already `0` when the sound is muted for this effect or this secret roll.
- `this.moment` is when the effect plays: `"result"`, `"throw"` or `"collide"`.
- `this.hit` is set when the effect plays on a hit: `{ kind, other, position, strength }`, the fields of a [hit](/foundryvtt-dice-so-nice/api/events/#hits).
- `this.moment` and `this.hit` are set before `play()`, they are not set yet in the constructor.
- `this.dicemesh.die` has the `type`, the `result` and the `role` of the die, see [The die object](/foundryvtt-dice-so-nice/api/events/#the-die-object).
- To change how the die looks, change `this.dicemesh.die.isolateMaterial()`, its own copy of its material: the other dice keep their look. Put back what you changed when your effect ends.
- In `render()`, `this.dicemesh.parent.position` is where the die is. It moves every frame while the die rolls.
- `this.box.dicefactory.baseScale` is the edge of a standard d6 in the 3D scene. The dice are bigger in a bigger window or with a bigger dice scale in the player's settings, so size what you add from it.

Please check our [Special Effects classes](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/tree/master/module/sfx?ref_type=heads) to see what is currently possible.

It is also possible to import the ThreeJS library to directly interact with the 3D engine and create whatever you can imagine. Import it from `../dice-so-nice/libs/three.module.min.js`, like in the demo below: it is the copy Dice So Nice renders with.

Finally, you need to register your class to the Dice So Nice module using this API call:

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXMode(PlayMyCustomSFX);
});
```

### An effect that follows its die

This effect drops embers behind its die while it rolls. Use it on a line with `moment: 'throw'`.

```javascript
import { DiceSFX } from '../dice-so-nice/api.js';
import { Mesh, MeshBasicMaterial, SphereGeometry } from '../dice-so-nice/libs/three.module.min.js';

class MyEmbers extends DiceSFX {
    static id = 'MyEmbers';
    static specialEffectName = 'My Embers';
    static picture = 'modules/my-module/images/embers.webp';
    static geometry = null;
    static material = null;

    // one geometry and one material for all the embers
    static async init() {
        this.geometry = new SphereGeometry(1);
        this.material = new MeshBasicMaterial({ color: 0xff6600 });
    }

    async play() {
        this.embers = [];
        this.frames = 0;
        this.size = this.box.dicefactory.baseScale / 12;
    }

    render() {
        // one ember every 3 frames, where the die is
        if (this.frames++ % 3 === 0) {
            const ember = new Mesh(MyEmbers.geometry, MyEmbers.material);
            ember.scale.setScalar(this.size);
            ember.position.copy(this.dicemesh.parent.position);
            this.box.scene.add(ember);
            this.embers.push(ember);
        }
        if (this.frames > 120) this.destroy();
    }

    // also called when the dice are cleared
    destroy() {
        for (const ember of this.embers)
            this.box.scene.remove(ember);
        this.destroyed = true;
    }
}

Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXMode(MyEmbers);
    dice3d.addSFXDefaults([{ diceType: '*', role: 'fire', onResult: ['*'], moment: 'throw', specialEffect: 'MyEmbers' }]);
});
```

### Making your effect glow

With **Glowing Lights** on, the meshes, sprites, points and lines your effect adds to the scene don't glow. To make them glow with their own colors, like the particles of the Sparkles and Spiral effects, set `userData.glow` on their material. For the embers above:

```javascript
static async init() {
    this.geometry = new SphereGeometry(1);
    this.material = new MeshBasicMaterial({ color: 0xff6600 });
    this.material.userData.glow = true;
}
```

### Particle effects

Dice So Nice comes with a particle engine, a fork of [three.quarks](https://github.com/Alchemist0823/three.quarks). Import it from `../dice-so-nice/libs/quarks.module.min.js`, next to three.js.

In `play()`, `await this.particleRenderer()` returns the particle renderer of the board. Add your particle systems to it. Dice So Nice updates them on every frame, so you don't need to call `update()`.

This demo throws a burst of sparks from its die. With `autoDestroy`, the system removes itself from the scene after its last particle, and `render()` ends the effect when that happens. Keep `renderOrder: 1`, so the particles are drawn after the dice.

```javascript
import { DiceSFX } from '../dice-so-nice/api.js';
import { AdditiveBlending, MeshBasicMaterial, TextureLoader } from '../dice-so-nice/libs/three.module.min.js';
import { ConstantValue, IntervalValue, ParticleSystem, RenderMode, SizeOverLife, PiecewiseBezier, Bezier, SphereEmitter } from '../dice-so-nice/libs/quarks.module.min.js';

class MySparks extends DiceSFX {
    static id = 'MySparks';
    static specialEffectName = 'My Sparks';
    static material = null;

    static async init() {
        const map = await new TextureLoader().loadAsync('modules/my-module/textures/spark.webp');
        this.material = new MeshBasicMaterial({ map, transparent: true, blending: AdditiveBlending, depthWrite: false });
        this.material.userData.glow = true;
    }

    async play() {
        const size = this.box.dicefactory.baseScale;
        this.system = new ParticleSystem({
            duration: 0.2,
            looping: false,
            autoDestroy: true,
            shape: new SphereEmitter({ radius: size / 2 }),
            startLife: new IntervalValue(0.5, 1),
            startSpeed: new IntervalValue(size * 2, size * 4),
            startSize: new IntervalValue(size / 4, size / 2),
            emissionOverTime: new ConstantValue(0),
            emissionBursts: [{ time: 0, count: new ConstantValue(80), cycle: 1, interval: 0, probability: 1 }],
            behaviors: [new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.66, 0.33, 0), 0]]))],
            material: MySparks.material,
            renderMode: RenderMode.BillBoard,
            renderOrder: 1
        });
        this.system.emitter.position.copy(this.dicemesh.parent.position);
        this.box.scene.add(this.system.emitter);
        const renderer = await this.particleRenderer();
        renderer.addSystem(this.system);
    }

    render() {
        if (!this.system.emitter.parent) this.destroyed = true;
    }

    // also called when the dice are cleared
    destroy() {
        this.system.dispose();
        this.destroyed = true;
    }
}
```

The emitter shapes, behaviors and settings of the engine are described in the [three.quarks documentation](https://docs.quarks.art).

### Shaking the dice

An effect can also work on the whole 3D layer, the element `game.dice3d.canvas`. This one shakes the dice for a short moment with a CSS animation, then takes its class off so the layer is back as it was.

```css
/* in the stylesheet of your package */
.my-module-shake {
    animation: my-module-shake 0.4s;
}
@keyframes my-module-shake {
    25% { transform: translate(-6px, 3px); }
    50% { transform: translate(5px, -4px); }
    75% { transform: translate(-3px, -2px); }
}
```

```javascript
import { DiceSFX } from '../dice-so-nice/api.js';

class MyShake extends DiceSFX {
    static id = 'MyShake';
    static specialEffectName = 'My Shake';

    async play() {
        const layer = game.dice3d.canvas;
        layer.classList.add('my-module-shake');
        layer.addEventListener('animationend', () => layer.classList.remove('my-module-shake'), { once: true });
    }
}
```

Your effect can change the classes, the `transform` and the `filter` of the layer. Dice So Nice sets its position, size, `pointer-events`, `z-index`, `display` and `opacity`, see [The element of the 3D layer](/foundryvtt-dice-so-nice/api/roll/#the-element-of-the-3d-layer).

### Playing a video

Below is a demo of a custom Special Effect class that plays a video file on top of the dice triggering the sfx.

```javascript
import { DiceSFX } from '../dice-so-nice/api.js';
import {
    VideoTexture,
    MeshBasicMaterial,
    PlaneGeometry,
    Mesh
} from '../dice-so-nice/libs/three.module.min.js';

/********************************
 * SFX: PlayMyCustomSFX
 *******************************/
class PlayMyCustomSFX extends DiceSFX {
    static id = 'PlayMyCustomSFX';
    static specialEffectName = 'My Custom SFX';
    static videoFile = 'modules/my-module/assets/my-super-video.webm';
    static videoTexture = null;
    static videoMaterial = null;

    constructor(box, dicemesh) {
        super(box, dicemesh);
        this.enableGC = true;
    }

    static async init() {
        const video = document.createElement('video');
        video.src = this.videoFile;
        video.crossOrigin = 'anonymous';
        video.loop = false;
        video.muted = false;
        video.playsInline = true;

        this.videoTexture = new VideoTexture(video);
        this.videoMaterial = new MeshBasicMaterial({
            map: this.videoTexture,
            transparent: true
        });
    }

    async play() {
        const geometry = new PlaneGeometry(720, 1024);

        // Move the geometry's origin to the bottom center
        geometry.translate(-35, 512 - 30, 0);

        this.plane = new Mesh(geometry, PlayMyCustomSFX.videoMaterial);
        let scale = (this.box.dicefactory.baseScale / 100) * 0.3;
        this.plane.scale.set(scale, scale, scale);

        // Lay the plane flat, facing the camera above the table
        this.plane.rotation.x = -Math.PI / 2;

        // Position the plane
        this.plane.position.copy(this.dicemesh.parent.position);

        // Adjust Y position to be just above the dice
        this.plane.position.y += this.dicemesh.geometry.boundingSphere.radius;

        this.box.scene.add(this.plane);
        const video = PlayMyCustomSFX.videoTexture.image;
        video.currentTime = 0;
        video.play();

        // Set up a listener for when the video ends
        video.onended = () => {
            this.destroy();
        };
    }
    destroy() {
        if (this.plane) {
            this.box.scene.remove(this.plane);
            this.plane.geometry.dispose();
        }
        const video = PlayMyCustomSFX.videoTexture.image;
        video.pause();
        video.currentTime = 0;
        this.destroyed = true;
    }
}
```
