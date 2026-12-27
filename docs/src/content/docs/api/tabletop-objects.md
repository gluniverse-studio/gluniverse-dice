---
title: Tabletop Objects
description: API for putting your own 3D objects on the Dice So Nice tabletop, with colliders the dice bounce off and an event when a die hits them.
---

A tabletop object is a 3D object your package puts on the tabletop, next to the dice: a mascot, a candle, a dice tower or the edge of a GM screen. It is rendered with the dice, in the same light, and the dice can pass in front of it or behind it. It can have a collider the dice bounce off, and your code can be told when a die hits it or when a player clicks on it.

Objects should be added from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceready).

## Adding an object

```javascript
import { TabletopObject } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const tower = new TabletopObject('my-module.tower')
        .setModel('modules/my-module/models/tower.glb')
        .setCollider([
            { type: 'box', size: [3, 6, 0.4], position: [0, 3, -1.3] },
            { type: 'box', size: [0.4, 6, 3], position: [-1.3, 3, 0] },
            { type: 'box', size: [0.4, 6, 3], position: [1.3, 3, 0] }
        ])
        .setPosition({ x: 0.8, y: 0.3 })
        .setRotation(Math.PI / 4)
        .setImpactSounds('surface.wood_tray')
        .setPersistent();
    dice3d.addTabletopObject(tower);
});
```

The constructor takes an id. Prefix it with your package id to avoid conflicts. If an object with the same id is already on the tabletop, the new one is not added.

`dice3d.addTabletopObject` returns a Promise, resolved when the model is loaded. Called from the `diceSoNiceInit` hook, before the dice box exists, it is resolved right away and the model is loaded later. To take the object away, call `dice3d.removeTabletopObject(id)`.

You can call the setters at any time, before or after the object is added. Once the object is on the tabletop, changes show right away.

:::note
An object only exists on the client that adds it: Dice So Nice does not send it to the other players. Add your objects on every client, from data they all have, like a world setting or a user flag. Each client computes its own throws, so a die can hit your object on one screen and miss it on another.
:::

## Place and size

`setPosition({ x, y })` places the object in the roll area: `x` goes from 0 on the left wall to 1 on the right wall, `y` from 0 on the top wall to 1 on the bottom wall. The default, `{ x: 0.5, y: 0.5 }`, is the center. `setRotation(angle)` turns the object counterclockwise around the vertical axis, in radians.

The model and the collider are measured in dice: 1 is the edge of a standard d6. `setScale(scale)` makes the whole object bigger or smaller, 1 by default.

With these units, your object keeps its place and its size compared to the dice when the window is resized, when the sidebar is collapsed and when the player changes the size of the dice.

To go from the screen to a place in the roll area, use [`game.dice3d.getAreaPosition`](/foundryvtt-dice-so-nice/api/roll/#getting-the-place-of-a-point-of-the-screen-in-the-roll-area) with viewport coordinates in CSS pixels. For the other way, [`game.dice3d.getScreenPosition`](/foundryvtt-dice-so-nice/api/roll/#getting-the-screen-position-of-a-die) takes the model of your object. For example, to show a label of your own above the tower:

```javascript
const { x, y } = game.dice3d.getScreenPosition(tower.model);
myLabel.style.left = `${x}px`;
myLabel.style.top = `${y - 80}px`;
```

## Model

`setModel(model)` takes the path of a glTF file (`.glb` or `.gltf`, Draco compression is supported) or a three.js object you built. The origin of your model is put on the table, at the position of the object.

The meshes of a file cast and receive shadows when the player's **Shadows Quality** is Medium or High. At Low, the dice only get a soft spot under them and tabletop objects get no shadow. For your own meshes, set `castShadow` and `receiveShadow`.

To build a model with code, import three.js from the `libs` folder of Dice So Nice:

```javascript
import { Mesh, CylinderGeometry, MeshStandardMaterial } from '../dice-so-nice/libs/three.module.min.js';
import { TabletopObject } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const wax = new Mesh(new CylinderGeometry(0.5, 0.5, 2), new MeshStandardMaterial({ color: 0xf4e9d0 }));
    wax.position.y = 1;
    wax.castShadow = true;

    const candle = new TabletopObject('my-module.candle')
        .setModel(wax)
        .setCollider([{ type: 'cylinder', radius: 0.5, height: 2 }])
        .setPosition({ x: 0.1, y: 0.8 });
    dice3d.addTabletopObject(candle);
});
```

`object.model` is the three.js object on the tabletop. For a file, it is `null` until the file is loaded.

## Collider

`setCollider(shapes)` gives your object shapes the dice bounce off. A shape is one of:
- `{ type: 'box', size: [x, y, z] }`
- `{ type: 'sphere', radius }`
- `{ type: 'cylinder', radius, height }`, always upright

(Optional) **position** is `[x, y, z]`, the center of the shape relative to the object. Without it, the shape stands on the table in the middle of the object. Like the model, the shapes are measured in dice and follow the rotation and the scale of the object.

Without a collider, your object is only rendered and the dice go through it.

Note that:
- A throw uses the objects as they were when it started. If you move or remove an object while the dice roll, the dice of that throw behave as if it had not changed, and the next throw uses the change. You can wait for the end of a roll with the [`diceSoNiceRollComplete` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesonicerollcomplete).
- Persistent dice resting on or against your object fall when you move or remove it.
- Use a few simple shapes: each one slows down the throws a little.
- Dice come in from the edges of the roll area, or around the point given with [`from`](/foundryvtt-dice-so-nice/api/roll/#choosing-where-the-dice-come-from) in the launch flag. Keep tall objects a bit away from the walls and from that point, or a die may start inside one.

## Persistent objects

By default, your object doesn't keep the 3D layer shown: it is displayed whenever the layer is shown, with the dice of a roll, with persistent dice or with a persistent object. With `setPersistent()`, your object keeps the layer shown when no dice are on the tabletop, like a [persistent die](/foundryvtt-dice-so-nice/guide/persistent-dice/).

## Animation

The first animation of a model file plays in a loop. You can find all its animations in `object.animations`, and the three.js [AnimationMixer](https://threejs.org/docs/index.html#api/en/animation/AnimationMixer) of the model in `object.model.mixer`.

To animate your model with code, listen to the `FRAME` event of your object. It is called before each frame Dice So Nice renders, with `delta`, the time in seconds since the previous frame. With the candle above:

```javascript
candle.on(TabletopObject.OBJECT_EVENT_TYPE.FRAME, ({ object, delta }) => {
    object.model.rotation.y += delta;
});
```

Dice So Nice stops rendering when the dice are at rest. If your object moves on its own, call `setAnimated()`: the board is then rendered every frame while your object is displayed. Call `setAnimated(false)` when your animation is over. The animation of a model file does not need it.

:::note
To animate your object, move its model, not the object itself. A new position, rotation or scale is sent to the physics world, a moved model is not.
:::

## Hits

Listen to the `HIT` event to know when a die hits your object. During a throw, the event comes when the hit is displayed on screen.

```javascript
tower.on(TabletopObject.OBJECT_EVENT_TYPE.HIT, ({ dice, strength, position }) => {
    console.log(dice, strength, position);
});
```

The event has the following attributes:
- **object** is your object
- **dice** is the mesh of the die
- **strength** goes from 0 to 1, like the volume of an impact sound
- **position** is the point of contact in the 3D scene, a three.js `Vector3`
- **delay** is how late the hit is shown, in seconds, like in the [COLLIDE event](/foundryvtt-dice-so-nice/api/events/#hits) of the die: above 1/15 s, the die has already moved away from where it hit

The [`diceSoNiceDiceCollide` hook](/foundryvtt-dice-so-nice/api/events/#hits) also gets these hits, with `kind` set to `"object"` and your object in `other`.

By default, a hit makes no sound. With `setImpactSounds(id)`, your object plays the `table` sounds of a [set of impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds) when it is hit, at the volume of the player. The event comes either way.

You can remove a listener with `.off`.

## Clicks

Listen to the `CLICK` event to know when a player clicks on your object.

```javascript
tower.on(TabletopObject.OBJECT_EVENT_TYPE.CLICK, ({ object, position }) => {
    console.log(object, position);
});
```

The event has your `object` and the `position` of the click in the 3D scene, a three.js `Vector3`, like a [click on a die](/foundryvtt-dice-so-nice/api/events/).

Your object can be clicked when a die could be: the **Rolled dice can be grabbed** world setting is on, the 3D layer is shown and no dice are rolling. Note that:
- Only an object with a `CLICK` listener can be clicked. The clicks on the other objects go through them, to the dice behind or to the game canvas.
- A click on your object is not sent to the game canvas below it.
- When a die is in front of your object, the die gets the click.

Dice So Nice doesn't move your object, but you can do it with the click, your own pointer listeners and [`game.dice3d.getAreaPosition`](/foundryvtt-dice-so-nice/api/roll/#getting-the-place-of-a-point-of-the-screen-in-the-roll-area). This moves the tower under the cursor until the button is released:

```javascript
tower.on(TabletopObject.OBJECT_EVENT_TYPE.CLICK, () => {
    //the dice tray can be in its own browser window
    const view = game.dice3d.getTray()?.window ?? window;
    const move = (event) => {
        const place = game.dice3d.getAreaPosition({ x: event.clientX, y: event.clientY });
        if (place) tower.setPosition(place);
    };
    view.addEventListener('pointermove', move);
    view.addEventListener('pointerup', () => view.removeEventListener('pointermove', move), { once: true });
});
```

## Rendering

- With **Glowing Lights** on, the `emissive` color and the `emissiveMap` of a `MeshStandardMaterial`, `MeshPhysicalMaterial`, `MeshPhongMaterial`, `MeshLambertMaterial` or `MeshToonMaterial` glow like the dice. A mesh with another material does not glow, and it hides the glow of the dice behind it.
- The materials are checked when the model is set: if you give a mesh another material or add a mesh later, call `setModel(object.model)`, which also works for a model file without loading it again. To turn a light on and off, changing its `emissive` color is enough.
- Sprites, points, lines and meshes with another material have no emissive color. To make one glow with its own colors, set `userData.glow` on its material, like the flame below.
- The board uses a logarithmic depth buffer. If you write your own `ShaderMaterial`, include the `logdepthbuf` chunks of three.js, or your mesh is drawn at the wrong depth.

A flame that glows, for the candle of the [Model](#model) section:

```javascript
import { AdditiveBlending, Sprite, SpriteMaterial, TextureLoader } from '../dice-so-nice/libs/three.module.min.js';

const flame = new Sprite(new SpriteMaterial({
    map: new TextureLoader().load('modules/my-module/textures/flame.webp'),
    blending: AdditiveBlending,
    depthWrite: false
}));
flame.material.userData.glow = true;
flame.scale.set(0.5, 0.8, 1);
flame.position.y = 1.4;
wax.add(flame);
```
