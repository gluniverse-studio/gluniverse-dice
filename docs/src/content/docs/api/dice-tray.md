---
title: Dice Trays
description: API for adding floors, rim materials, floor designs and 3D models to the dice tray, and for reading where the tray is.
---

Players set up their dice tray in the [**Dice Board** tab](/foundryvtt-dice-so-nice/guide/dice-board/) of their settings. Your package can add its own choices to that tab:
- [Floors](#adding-a-floor), the surface the dice roll on
- [Rim materials](#adding-a-rim-material)
- [Floor designs](#adding-a-floor-design), a symbol in the middle of the floor
- [Tray models](#adding-a-tray-model), the 3D rim around the floor

You can also write a [custom shader](#custom-shaders) for a floor or a rim material, and [read where the tray is](#reading-the-tray) on the screen.

Everything on this page should be added from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceready).

Sizes are in dice on this page: 1 is the edge of a standard d6. This way, a tray keeps its proportions when a player changes the size of their dice.

Textures and pictures can be in any image format supported by browsers (WebP, PNG, JPEG...).

## Adding a floor

Players choose the floor of their tray in the **Surface** list of the Dice Board tab. To add yours to that list, give a `look` to a [table surface](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#table-surfaces).

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSurface({
        id: 'my-module.slate',
        name: 'Slate',
        sounds: 'surface.marble',
        picture: 'modules/my-module/textures/slate.webp',
        look: {
            color: '#3b4046',
            roughness: 0.6,
            metalness: 0,
            maps: {
                color: 'modules/my-module/textures/slate-color.webp',
                normal: 'modules/my-module/textures/slate-normal.webp',
                orm: 'modules/my-module/textures/slate-orm.webp'
            },
            size: [4, 4]
        }
    });
});
```

The `look` parameter has the following attributes:
- **color** is the color of the floor. If you use textures, set it to the average color of your color texture (see Note 1)
- **roughness** and **metalness** are the usual PBR values, from 0 to 1. They are ignored if you have an `orm` texture
- (Optional) **maps** are your textures. They are repeated over the floor, so they must be seamless
  - **color** is the color texture (albedo). `normal` and `orm` are not used without it
  - (Optional) **normal** is the normal map, in the OpenGL format
  - (Optional) **orm** is a single texture with the ambient occlusion in its red channel, the roughness in green and the metalness in blue
- (Optional) **size** is the size of one tile of your textures, as `[width, height]`. Default: `[2, 2]`

(Optional) **picture** is the picture displayed in the Surface list.

Note 1: Players can recolor any floor with **Surface Color**. Their color replaces the colors of your texture, and only its luminance is kept. Your `color` is the reference: a pixel with the luminance of `color` gets exactly the color the player picked.

Note 2: Take the time to tune `size` with dice on the tray, it changes a lot how a texture looks. The Felt of Dice So Nice uses `[3, 3]` and the Marble `[10, 10]`.

## Adding a rim material

Players choose the material of their rim in the **Rim Material** list. Yours is then available on every tray model that can be customized.

```javascript
dice3d.addTrayMaterial({
    id: 'my-module.oak',
    name: 'Oak',
    picture: 'modules/my-module/textures/oak.webp',
    color: '#8a6a45',
    maps: {
        color: 'modules/my-module/textures/oak-color.webp',
        normal: 'modules/my-module/textures/oak-normal.webp',
        orm: 'modules/my-module/textures/oak-orm.webp'
    },
    size: [4, 2]
});
```

The `material` parameter has the following attributes:
- **id** is the id of the material
- **name** is the name displayed in the list. It can be a localization key
- **maps** are your textures, the same three as for a [floor](#adding-a-floor). They are repeated along the rim. The x axis of your textures follows the rim. Their y axis goes across it, from the inner side of the rim (bottom of the texture) to its outer side
- **color** is the average color of your color texture. It is the reference when a player picks a **Rim Color**, as for a floor
- (Optional) **size** is the size of one tile of your textures, as `[along, across]`. Default: `[2, 2]`
- (Optional) **picture** is the picture displayed in the list
- (Optional) **group** is the group of the material in the list, ex: the name of your package

## Adding a floor design

A floor design is a symbol displayed in the middle of the floor, like a logo or a rune. Players choose it in the **Floor Design** list, then give it a color and a material.

```javascript
dice3d.addTrayDesign({ id: 'my-module.sigil', name: 'Sigil', src: 'modules/my-module/textures/sigil.webp' });
```

The `design` parameter has the following attributes:
- **id** is the id of the design
- **name** is the name displayed in the list. It can be a localization key
- **src** is the path of your image. Only its alpha channel is used, as the design takes the **Design Color** of the player
- (Optional) **picture** is the picture displayed in the list, if it should not be the design itself
- (Optional) **group** is the group of the design in the list

The design is displayed in a square, 0.55 times as wide as the shorter side of the floor. An image that is not square keeps its aspect ratio. With **Design Relief**, its opaque parts are engraved in the floor.

A [material](/foundryvtt-dice-so-nice/api/materials/) of your package can also be offered in **Design Material**, see [`setTrayDesign`](/foundryvtt-dice-so-nice/api/materials/#floor-designs).

## Custom shaders

This is useful for an animated floor, or for any effect that textures alone cannot do. Create your floor as a `TraySurface`, or your rim material as a `TrayMaterial`, instead of an object. You then get the three.js shader before it is compiled, like with a [custom material](/foundryvtt-dice-so-nice/api/materials/#custom-shaders) for dice.

```javascript
import { TraySurface } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const water = new TraySurface('my-module.water', 'Water')
        .setImpactSounds('surface.felt')
        .setLook({ color: '#2b6f8f', roughness: 0.1, metalness: 0 })
        .addUniform('waves', 0.5)
        .setAnimated();

    water.registerBeforeShaderCompileCallback((shader, material) => {
        shader.uniforms.time = dice3d.uniforms.time;
        shader.fragmentShader = `
            uniform float time;
            uniform float waves;
            ${shader.fragmentShader}
        `.replace('#include <color_fragment>', `#include <color_fragment>
            diffuseColor.rgb *= 1.0 - waves * step(0.5, fract(gl_FragCoord.x * 0.01 + time));`);
    });

    dice3d.addSurface(water);
});
```

`new TraySurface(id, name, group)` has the following methods:
- `setImpactSounds(soundsId)` sets the `sounds` of the surface
- `setLook(look)` sets its `look`, see [Adding a floor](#adding-a-floor)
- `setPicture(path)` sets the picture displayed in the list

`new TrayMaterial(id, name, group)` has the following methods:
- `setMaps(maps, color, size)` sets the textures of the material, their average color and the size of one tile, see [Adding a rim material](#adding-a-rim-material)
- `setPicture(path)` sets the picture displayed in the list

Both have the same three methods for the shader:
- `registerBeforeShaderCompileCallback(callback)` registers a callback called with `(shader, material)` before the shader is compiled. The material is a three.js `MeshStandardMaterial`
- `addUniform(name, value)` adds a uniform. It is already in `shader.uniforms` when your callback is called, so you only have to declare it in your GLSL. You can change its value at any time with `material.userData.uniforms[name].value`
- `setAnimated()` renders the tray on every frame while it is shown. Without it, your animation freezes when the dice are at rest

Note 1: Dice So Nice also edits this shader after you, for the color picked by the player and for the design relief. It needs `#include <map_fragment>`, `#include <begin_vertex>` and `#include <normal_fragment_maps>` to do so. Add your code around these lines and do not remove them.

Note 2: If your floor has textures, your callback is called once they are loaded, so `USE_MAP` is always defined in your shader.

### The dice in your shader

Your shader can read where the dice are:
- `dice3d.uniforms.trayDice` is an array of 64 `vec4`, one for each die on the tray. `xy` is the position of the die, from the center of the floor. `z` is the height of its center and `w` its radius
- `dice3d.uniforms.trayDiceOpacity` is an array of 64 `float`, 1 until the die fades out
- `dice3d.uniforms.trayDiceCount` is the number of dice on the tray
- `vTrayPosition` is a `varying vec2` with the position of the pixel, in the same unit. You only have to declare it in your fragment shader

To get a position of the 3D scene in the same unit, use `getTrayPosition`:

```javascript
/**
 * Convert a position of the 3D scene to the unit of the tray
 * @param {Vector3} position
 * @returns {Object|null} {x, z, height}: x and z from the center of the floor,
 *          height above the floor. null when there is no tray
 */
dice3d.getTrayPosition(position);
```

## Adding a tray model

A tray model is the 3D rim around the floor. Players choose it in the **Model** list. You can either:
- [Give a cross-section](#a-model-from-a-cross-section) of the rim. This is the easiest way, and your model works with every shape of tray and every rim material
- [Import a 3D file of a whole tray](#a-3d-file-of-a-whole-tray), for a handcrafted tray. It is scaled as a whole when the player resizes the tray
- [Write a builder](#a-builder), to assemble 3D pieces (corners, sides) that follow the size of the tray without being stretched

If you are not sure about which one you should use, start with a cross-section.

```javascript
import { TrayModel } from '../dice-so-nice/api.js';
/**
 * Create a new tray model
 * The id should be prefixed with your package id
 * The name can be a localization key
 * (Optional) The group is a string used to group models in the list.
 *   Could be the name of your package.
 */
const myModel = new TrayModel(id, name, group);
dice3d.addTrayModel(myModel);
```

### A model from a cross-section

You only give the cross-section of the rim (its profile) as a list of 2D points. Dice So Nice extrudes it all around the floor, with the rim material and the color the player picked. This is how the Plain and Half round models of Dice So Nice are made.

```javascript
import { TrayModel } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const ogee = new TrayModel('my-module.ogee', 'Ogee');
    ogee.setSection([[0, 0], [0, 0.8], [0.1, 1], [0.3, 1], [0.4, 0.6], [0.4, 0]]);
    ogee.setImpactSounds('surface.wood_tray');
    dice3d.addTrayModel(ogee);
});
```

Each point is `[x, y]`. `x` goes from the floor toward the outside of the tray, and `y` is the height. The first point is on the floor, where the dice bounce, and the last one is at the bottom of the outer side. This example is a rim 0.4 die wide and 1 die high.

#### Example
The Plain model of Dice So Nice is a flat wall with two small chamfers:
```javascript
plain.setSection([[0, 0], [0, 0.96], [0.04, 1], [0.21, 1], [0.25, 0.96], [0.25, 0]]);
```

### A 3D file of a whole tray

This is for a handcrafted tray, modelled as one piece in your 3D software. The whole file is scaled to fit the tray of the player. When they resize it, your rim grows and shrinks with it and the tray keeps the proportions of your file.

```javascript
const cauldron = new TrayModel('my-module.cauldron', 'Cauldron');
cauldron.setModel('modules/my-module/models/cauldron.glb', { floor: [12, 8] });
cauldron.setRim({ width: 1, height: 1.5 });
cauldron.setShapes(['rect']);
dice3d.addTrayModel(cauldron);
```

- `setModel(url, { floor })` loads a glTF file. `floor` is the size, in your file, of the area the dice roll on, as `[width, height]`. Your file is scaled so that this area fills the floor of the tray
- `setRim({ width, height })` is the size of your rim in your file: how wide it is around the floor, and how high. Dice So Nice needs it to place the tray on the screen and to throw the dice over the rim
- `setShapes(ids)` is the list of the shapes your model is available for, among `rect`, `rounded`, `round`, `hexagon` and `octagon`. Default: all of them

How to model your file:
- The area the dice roll on is centered on the origin, on the y = 0 plane (y up)
- Its width is along the x axis and its height along the z axis. +z is the bottom of the screen
- Leave the floor itself out of your file

Note 1: The first animation of your file is played in a loop. You do not need `setAnimated()`.

Note 2: Players cannot change the rim material and its color on this kind of model.

### A builder

A builder is a function that assembles your model each time the tray is resized. This is for a model made of 3D pieces, like a corner and a side, that should follow the size of the tray without being stretched. The Lights and Bracketed models of Dice So Nice are made this way.

`setBuilder(fn)` sets your function. It is called with the tray, and it returns a three.js object, or a Promise of one.

In this example, the kit has one piece for the corners and one for the sides. The side piece is repeated along each side, and stretched a little so that a whole number of copies fits:

```javascript
import { Group } from '../dice-so-nice/libs/three.module.min.js';
import { TrayModel } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const stoneKit = new TrayModel('my-module.kit', 'Stone kit');
    stoneKit.setRim({ width: 0.25, height: 1 });
    stoneKit.setShapes(['rect']);
    stoneKit.setCustomizable(false);
    stoneKit.setBuilder(async (tray) => {
        const kit = await tray.load('modules/my-module/models/kit.glb');
        const rim = new Group();
        for (const corner of tray.path.corners)
            rim.add(tray.place(kit.getObjectByName('corner').clone(), corner));
        for (const side of tray.path.sides)
            rim.add(tray.repeat(kit.getObjectByName('side'), side));
        return rim;
    });
    dice3d.addTrayModel(stoneKit);
});
```

`setRim` is needed when your model has no cross-section. `setCustomizable(false)` tells players that they cannot change the rim material and its color on your model.

#### Modelling your pieces

Model your pieces in dice, around their own origin. A piece is placed with its x axis along the rim, its z axis toward the floor and its y axis up.
- The path is the inner edge of the rim, where the dice bounce. The outside of the tray is toward -z, so a piece of rim is between z = 0 and z = minus the width of the rim
- The path runs clockwise on the screen. On `rect`, it starts at the top left corner. On `rounded`, it starts where the bottom right curve begins, and on `round` in the middle of the right side
- A corner piece is oriented like the side that starts at this corner. On `rounded`, a corner is the middle of a curve
- `repeat` measures your piece along its x axis to know how many copies fit on a side

#### The tray

The `tray` given to your function has the following attributes:
- **width**, **height**: the size of the floor
- **shape**: the id of its shape
- **unit**: the size of a die in the 3D scene (see Note 1)
- **material**: the rim material and the color the player picked, as a three.js material (see Note 2)
- **floor**: the material of the floor the player picked
- **glow**: whether the glow of the dice (bloom) is rendered. A material with `userData.glow = true` only glows in that case
- **path**: the line the rim follows around the floor

And the following tools:
- `sweep(section, part, { material, uv })` extrudes a cross-section along the whole path, or only along a `part`. It uses `tray.material` unless you give another `material`. The corners are mitred
- `place(object, where)` puts an object at a corner or at any place of the path, oriented along it
- `repeat(piece, side)` repeats a piece along a side
- `load(url)` loads a glTF file once and caches it. It returns the scene of the file, with its animations in `animations`. Clone what you place
- `offset(section, distance)` returns a cross-section moved outward by a distance

The `path` has the following attributes:
- **corners** and **sides**: where it turns, and its straight parts. A round tray has no corner and one side
- **length**: its length
- `at(distance)` returns the place at a distance along the path
- `split({ every, gap })` cuts the path in equal segments of about `every` dice, with a gap of `gap` dice between them. It returns `{ segments, gaps }`

A place is a point of the path with its direction: `{ x, z, dx, dz }`. `x` and `z` are from the center of the floor. The corners are places, and `at` returns one.

A part is a piece of the path: `{ from, length }`. The sides, the segments and the gaps are parts. Its middle is `tray.path.at(part.from + part.length / 2)`.

Note 1: `place` and `repeat` scale your objects to the 3D scene, and `sweep` returns a mesh that is already at that scale. For anything you add without these tools, multiply your sizes by `tray.unit`. Do the same when you move an object after `place`.

Note 2: `tray.material` uses the vertex colors that `sweep` gives. To use it on a mesh of your own, add a `color` attribute to its geometry. Its UVs are in tiles: 1 is one repetition of the textures.

Note 3: On `rounded`, the curves of the corners are not part of any side. To cover them, use the segments of `split` with a `gap` of 0.

Note 4: If your model has both a cross-section and a builder, only the builder is used. Extrude the cross-section yourself with `tray.sweep(section)`. The size of the rim is still read from it.

To use your own texture on a swept mesh, give a `uv` function to `sweep`. It is called for each point with `along`, the distance from the start of the part, and `across`, which goes from 0 at the first point of the cross-section to 1 at the last one. It returns `[u, v]`:

```javascript
rim.add(tray.sweep(section, side, { material, uv: (along, across) => [along / 4, across] }));
```

### Picture, sounds and animation

- `setPicture(path)` or `setIcon(icon)` sets the tile of the model in the list: a square picture, or the classes of a Font Awesome icon
- `setImpactSounds(id)` changes the sounds played when a die hits the rim, with the id of a [set of impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds)
- `setAnimated()` renders the tray on every frame while it is shown. To animate your model with code, listen to its `FRAME` event:

```javascript
model.setAnimated();
model.on(TrayModel.TRAY_EVENT_TYPE.FRAME, ({ object, delta }) => {
    object.getObjectByName('flame').rotation.y += delta;
});
```

The event has the following attributes:
- **object** is what your builder returned
- **tray** is the tray your builder was called with
- **delta** is the time in seconds since the previous frame

Note: Your builder is called again each time the tray is resized or changed, so `object` is not always the same one. Keep your own values in your own variables.

## Reading the tray

If your package displays something on the tray, like an HTML overlay or a visual effect, `game.dice3d.getTray()` tells you where the tray is. It returns `null` when the player has no tray. You can call it from the `diceSoNiceReady` hook.

It returns an object with the following attributes:
- **rect**: `{ left, top, width, height }`, the floor of the tray without its rim, in CSS pixels from the top left corner of its window
- **outerRect**: the same with its rim
- **shape**: the id of its shape
- **appearance**: what the player picked in the Dice Board tab. `model`, `surface`, `rimMaterial` and `design` are ids. `rimMaterial` and `design` can be `"none"`, and `design` is `"custom"` for an image of the player. `null` for a board with no appearance
- **visible**: whether it is shown right now
- **detached**: whether it is in its own browser window
- **window**: the browser window it is in. Use its document for your HTML, so that it follows a detached tray

The [`diceSoNiceTrayChanged` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesonicetraychanged) is called with the same object when the tray is moved, resized or changed. It is not called when a tray set to **Shown while dice roll** shows and hides. Read `visible` from `getTray()` when you need it.
