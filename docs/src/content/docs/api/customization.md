---
title: Colors & Themes
description: API for adding custom dice colors, textures, colorsets, and face presets to Dice So Nice.
---

'Dice So Nice' exposes an API for systems and modules to add their own customization.
You can either:
- Customize core FVTT dice
- Create a custom die based on an existing 3D shape
- Import a custom 3D model with animation support

This page describes how to add colors and textures to any already **existing** die.

If you wish to create your own special die (i.e., not numbered faces), please see [Custom Terms](/foundryvtt-dice-so-nice/api/terms/).
If you wish to import your own 3D models, see [Custom 3D Models](/foundryvtt-dice-so-nice/api/3d-models/).

## Key Concepts

Before diving into the API, here is how the customization layers fit together:

- **DicePreset** (faces) - Defines what appears on each face of a die: text labels, images, or icons. A preset is tied to a die type (d6, d20, etc.) and a System.
- **Texture** - A background image drawn on each face behind the label. Textures can use different canvas blending modes.
- **ColorSet** (theme) - A named color scheme that bundles foreground, background, outline, and edge colors together with a default texture, material, ink, and font. Players select these as "Themes" in the settings.
- **System** - A named collection of DicePresets. When a player selects a system, all its presets activate at once. Systems can also include custom shaders, event listeners, and settings UI.
- **Material** - The rendering style of the dice surface (plastic, metal, glass, wood, chrome, stone, velvet, resin, frosted, pristine, iridescent). You can also [add your own](/foundryvtt-dice-so-nice/api/materials/).
- **Ink** - The finish of the numbers (paint, metal, holographic, glowing). You can also [add your own](/foundryvtt-dice-so-nice/api/inks/).

A typical integration registers a System, adds DicePresets to it for each die type, and optionally provides matching ColorSets and Textures.

## What is customizable
- **Colors**: Single color or an array of colors to use at random for every supported element: background, label, outline, and edges.
- **Background texture**: Either a single texture file or an array of random texture files for every dices with a custom-defined blending mode
- **Faces**: Each dice can have custom faces. A face can be a string or an image file. The font and its size can be changed, and any Unicode character is supported (even symbols like emojis)

:::note[Supported image formats]
When a label, bump map, emissive map, or background entry is a file path, DsN supports the following formats: **PNG**, **JPG/JPEG**, **GIF**, and **WebP**. SVG files are not supported. Texture files should be **256x256 pixels**.
:::

## Listening to DiceSoNiceReady hook
Before using the customization API, you must ensure that "Dice So Nice" is ready. Please refer to the [Hooks](/foundryvtt-dice-so-nice/api/hooks/) section.
Your package should also be using es6 modules to be able to import "Dice So Nice" APIs

## Adding a custom model system (aka dice face preset)
See [Dice Systems](/foundryvtt-dice-so-nice/api/dice-systems/).

## Adding a custom DicePreset (dice faces)
A custom DicePreset will override a default dice type when its system is selected in the "Dice So Nice" settings.
Note: the texture files size have to be **256*256 pixels**

```javascript
/**
 * Register a new dice preset
 * @param {Object} data: The informations on the new dice preset (see below)
 * @param {String} (Optional) shape: should be explicit when using a custom die term.
 *        Supported shapes are d2,d4,d6,d8,d10,d12,d14,d16,d20,d24,d30,
 *        or the name of a custom physics shape registered with addDiceShape
 *        (see "Adding a custom physics shape" below)
 */
dice3d.addDicePreset(data, (shape = null));
```
The `data` parameter has the following attributes:
- **type** should be a registered dice term
- **labels** contains either string (Unicode) or a path to a texture (png, gif, jpg, webp)
- **system** should be a system ID previously registered
- (Optional) **colorset** is the name of a colorset (either a custom one or from the DsN colorset list)
- (Optional) **font** is the name of the font family. This can be a Webfont too. (ex: Arial, monospace, etc). This setting overwrites the colorset font setting
- (Optional) **fontScale** is the scale of the font size (default: 1). This setting overwrite the colorset fontScale setting
- (Optional) **fontOffset** is the vertical offset of the text labels. Useful if your font isn't vertically centered. `0.1` moves the labels down by 10% of their size, `-0.1` moves them up. Default: `0`. This setting overwrites the colorset fontOffset setting
- (Optional) **outlineWidth** is the width of the label outline, as a multiple of the default width: `2` is twice as wide, `0` draws no outline. This setting overwrites the outline width of the colorset and of the player
- (Optional) **labelInk** is the id of the [ink](/foundryvtt-dice-so-nice/api/inks/) of the labels. This setting overwrites the ink of the colorset and of the player
- (Optional) **bumpMaps** is an array of bumpMap textures that should follow the exact same order as labels
- (Optional) **values** is an object with the min and max value on the die
- (Optional) **valueMap** maps each result to the face that shows it (`{ result: face }`, faces counted from 1 in label order), for dice whose values aren't a simple range
- (Optional) **emissiveMaps** is an array of emissive textures that should follow the exact same order as labels
- (Optional) **emissive** is the color of the light (hexa code) emited by the dice. Default: `0x000000` (no light)
- (Optional) **emissiveIntensity** is the strength of that light. Default: `1`
- (Optional) **atlas** a TexturePacker JSON spritesheet containing labels/bumps/emissiveMaps. Can be shared across multiple types for a single spritesheet per dice set.
- (Optional) **backgrounds** an object with `labels`, and optionally `bumpMaps` and `emissiveMaps`: arrays of background textures (one per face, same order as labels), drawn behind the label as a background layer.
- (Optional) **labelScale** scales the label image size (default: 1). Values > 1 make labels larger, < 1 smaller.
- (Optional) **scaleModifier** multiplier for the 3D mesh scale (default: 1). Useful for slightly larger or smaller dice.
### Examples
```javascript
dice3d.addDicePreset({
    type: 'd20',
    labels: [
        '1','2','3','4','5','6','7','8','9','10',
        '11','12','13','14','15','16','17','18','19',
        'systems/archmage/images/nat20.png'
    ],
    bumpMaps: [
        ,,,,,,,,,,,,,,,,,,,'systems/archmage/images/nat20_BUMP.png'
    ],
    system: '13A'
});

dice3d.addDicePreset(
    {
        type: 'da',
        labels: ['', 's', 's', 's\ns', 'a', 's', 's\na', 'a\na'],
        font: 'SWRPG-Symbol-Regular',
        colorset: 'green',
        system: 'swffg'
    },
    'd8'
);

dice3d.addDicePreset({
    type: 'd6',
    labels: ['1', '2', '3', '4', '5', '6'],
    backgrounds: {
        labels: [
            'modules/my-module/img/bg-1.webp',
            'modules/my-module/img/bg-2.webp',
            'modules/my-module/img/bg-3.webp',
            'modules/my-module/img/bg-4.webp',
            'modules/my-module/img/bg-5.webp',
            'modules/my-module/img/bg-6.webp'
        ]
    },
    labelScale: 0.8,
    scaleModifier: 1.1,
    system: 'my-system'
});

dice3d.addDicePreset(
    {
        type: 'df',
        labels: [
            'eye','1','2','3','4','5','6','7','8','9','10','fleur-de-lis'
        ],
        values: { min: 0, max: 11 },
        system: 'qwerty'
    },
    'd12'
);

dice3d.addDicePreset(
    {
        type: 'df',
        atlas: 'modules/dice-so-nice/textures/spectrum-0.json',
        labels: ['df-m.webp', 'df-0.webp', 'df-p.webp'],
        emissiveMaps: ['df-m.webp', 'df-0.webp', 'df-p.webp'],
        emissive: 0xffffff,
        colorset: 'spectrum_default',
        system: 'spectrum'
    },
    'd6'
);
```

### Using Font Awesome icons as labels

Foundry VTT ships with **Font Awesome 7 Pro**. You can use any FA icon as a die face label by setting the `font` property and passing the icon's Unicode character in the `labels` array.

Two important details:
1. The font name must include **literal double quotes** around it: `'"Font Awesome 7 Pro"'`. This is needed for correct CSS font parsing with multi-word font names. DsN automatically applies the `900` font weight (solid style) when it detects this font.
2. Labels must be the **Unicode character** for the icon, not the CSS class name. You can find the Unicode value on [the Font Awesome icon page](https://fontawesome.com/icons) (look for the Unicode value, e.g. `f005` for the star icon), then use `\uXXXX` in your JavaScript string.

```javascript
dice3d.addDicePreset({
    type: 'd6',
    labels: [
        '\uf54c',  // skull
        '\uf005',  // star
        '\uf06d',  // fire
        '\uf0e7',  // bolt
        '\uf21e',  // heartbeat
        '\uf6cf'   // dice-d20
    ],
    font: '"Font Awesome 7 Pro"',
    fontScale: 0.8,
    system: 'my-system'
});
```

:::note
This only works with Foundry VTT v14+ which bundles Font Awesome 7 Pro. For older Foundry versions, use the matching font family name (e.g. `'"Font Awesome 6 Pro"'`).
:::


[Check the demo pages for more examples](/foundryvtt-dice-so-nice/api/demos/)

## Adding a custom physics shape

:::note
The development of this feature was sponsored by [Metamorphic Digital](https://www.metamorphic-digital.com/). Thank you!
:::

By default, a DicePreset with a custom 3D model inherits the collision shape of its die type: a rhombic dodecahedron model would still tumble and land like the standard d12. `addDiceShape` registers a named collision shape, and a preset can reference it through the `shape` argument of `addDicePreset`. The die then rolls on its own collider, lands flush on its own faces, and reads results from them. If the preset has no `modelFile`, the die is drawn from the shape itself, see [Shapes without a 3D model](#shapes-without-a-3d-model).

```javascript
/**
 * Register a custom physics shape
 * @param {Object} bundle: the fully explicit shape bundle (see below)
 * @returns {Boolean} true if the shape was registered, false if it was rejected
 */
dice3d.addDiceShape(bundle);
```

The `bundle` parameter has the following attributes:
- **name** is the unique shape name. Prefix it with your module or system id (e.g. `mymodule.my_custom_shape`) to avoid collisions
- **type** must be `"ConvexPolyhedron"` for now
- **vertices** is an array of `[x, y, z]` vertex coordinates
- **faces** is an array of faces, each an array of vertex indices wound **counter-clockwise seen from outside** (face normals must point outward)
- (Optional) **skipLastFaceIndex** set to true if each face entry carries a trailing face id that should be ignored (usually false, exist because of DsN historic)
- **faceValues** is the value shown by each face, in face order, read from the **top** face when the die lands. Use `0` for a face without a result. The die must not be able to land on it. Do not use the other values twice
- **rotationCombinations** is the rotation table: for every pair of face values, the Euler angles `[x, y, z]` (in degrees) that rotate one face onto the other, keyed `"low,high"`. Every pair of distinct face values must be covered
- (Optional) **mass**, **inertia**, **scaleModifier** override the physics values inherited from the die type

```javascript
dice3d.addDiceShape({
    name: "mymodule.my_custom_shape",
    type: "ConvexPolyhedron",
    vertices: [[x, y, z], /* ... */],
    faces: [[i0, i1, i2, i3, faceId], /* ... */],
    skipLastFaceIndex: false,
    faceValues: [7, 5, 3, 11, 12, 9, 4, 1, 2, 10, 8, 6],
    rotationCombinations: { "1,2": [x, y, z], /* ... every value pair */ }
});

dice3d.addDicePreset({
    type: "d12",
    modelFile: "modules/mymodule/my_custom_shape.glb",
    system: "mymodule"
}, "mymodule.my_custom_shape");
```

### What is supported

- The shape's `faceValues` must cover every value the die type can produce
- Only **top-read convex polyhedra** are supported.
- **Every rotation in `rotationCombinations` must be a rotational symmetry of the polyhedron.** Dice So Nice applies a single quaternion to the visual mesh to force the rolled result: if a rotation is not a symmetry of the collider, the mesh will visibly clips or floats.

### Shapes without a 3D model

If you do not set a `modelFile`, the die is drawn from the custom shape itself, with flat faces. This is useful if you want a special shape that still uses the appearance selected by the player (colorset, texture, material, font...), like a standard die.

The faces with a value of `0` have no label and use the edge color. All the labels of a die have the same size, based on its smallest face, so they will be small if your shape has a narrow face. The top of the labels points along the Y axis of your shape.

If you don't want flat faces, you can add [your own mesh](#adding-a-custom-mesh) for this shape.

```javascript
dice3d.addDiceShape({
    name: "mymodule.crystal_d8",
    type: "ConvexPolyhedron",
    vertices: [/* ... */],
    faces: [/* ... */],
    faceValues: [1, 2, 3, 4, 8, 7, 6, 5, 0, 0 /* the caps */],
    rotationCombinations: { /* ... */ }
});

dice3d.addDicePreset({
    type: "d8",
    labels: ["1", "2", "3", "4", "5", "6", "7", "8"],
    system: "mymodule"
}, "mymodule.crystal_d8");
```

See also [models with a non-standard physical shape](/foundryvtt-dice-so-nice/api/3d-models/#models-with-a-non-standard-physical-shape).

## Adding a custom mesh

A mesh is used to draw a dice shape. With your own mesh, you can change the edges and the corners of a die and still let your users choose its appearance. The physics of the die are not changed. A shape can have several meshes.

`addDiceMesh` adds a mesh to a shape of Dice So Nice or to a [custom physics shape](#adding-a-custom-physics-shape). You need to provide the geometry and the UVs, and also the layout if you want edge blending. We use a Blender script to create ours.

```javascript
dice3d.addDiceMesh({
    name: "mymodule.sharp",
    shape: "d20",
    position: [/* x, y, z per vertex */],
    normal: [/* x, y, z per vertex */],
    uv: [/* u, v per vertex */],
    index: [/* 3 vertices per triangle */],
    layout: {
        width: 1024,
        height: 1024,
        smooth: true,
        labelFactor: 0.9,
        faces: [
            {
                value: 1,
                frame: [0, 0, 256, 256],
                island: [x, y, /* ... */],
                flat: [x, y, /* ... */],
                seams: [{ face: 4, here: [x, y, /* ... */], there: [x, y, /* ... */] }]
            },
            // ... one per face
        ]
    }
});

pack.setMesh("mymodule.sharp");
```

- **name** is the name to use with [`setMesh`](/foundryvtt-dice-so-nice/api/dice-systems/#the-mesh-of-your-dice). Prefix it with your module or system id. If you have a mesh for multiple shapes, call `addDiceMesh` for each shape with the same name
- **shape** is the shape drawn by this mesh (`d4`, `d6`, `d20`...), or the name of your custom physics shape
- **position** and **normal** use the same units and axes as the `vertices` of the shape
- **uv** goes from 0 to 1. `0, 0` is the top left of the texture
- **index** is **counter-clockwise seen from outside**
- (Optional) **layout** is where each face is on the texture. If you omit it, there is no edge blending and the texture is a grid of 256x256 tiles. The first tile is the edge color, the second one is empty (d2 and d10 don't have this one), then there is one tile for each value. Each line has `ceil(sqrt(tiles))` tiles and the size of the texture is the next power of two. Ex: a d20 has 22 tiles, 5 on each line, and a texture of 2048x2048

All the numbers of the layout are in pixels, from the top left of the texture. An outline is a flat list of points: `[x, y, x, y...]`.

- **width** and **height** are the size of the texture. Use multiples of 8
- (Optional) **smooth** set to true for rounded edges: the edge color fades into the face. By default, it stops at the flat part of the face
- (Optional) **labelFactor** is the size of the labels. Default: `1`
- **faces** is the list of faces:
  - **value** is the value of the face in the `faceValues` of the shape. Omit it for a face without a result
  - **frame** is the `[x, y, width, height]` of the square where the label and the background of the face are drawn, with the top of the label at the top. It can be bigger than the face
  - **island** is the outline of the face, including its rounded or beveled edges
  - (Optional) **flat** is the outline of the flat part of the face. The rest of the island uses the edge color. Default: the whole island
  - (Optional) **seams** is used to blend the texture with the faces next to this one. **face** is the index of the other face in `faces`, **here** is the edge they share, on this island, and **there** is the same edge on the other island. Both need the same points in the same order

Keep at least 16 pixels between two islands horizontally and 32 pixels vertically. If you don't, the color of a face can be visible on the edges of another one.

Our own `chamfered` and `rounded` meshes use the same format. See [chamfered.js](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/blob/master/module/engine/meshes/chamfered.js) and [rounded.js](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/blob/master/module/engine/meshes/rounded.js). In these files, the arrays are encoded in base64 and `uv` goes from 0 to 65535.

If your mesh is for one of our shapes, you should start from `chamfered.js` to have the correct size, axes and face values. Keep the direction of the labels too, especially on a d4 where it changes which number is in each corner.

## Adding a custom texture
A background texture is displayed on every face of a die on top of the dice color.
You can use any blending mode supported by HTMLCanvas2D.
[Full list available here](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Compositing/Example)

You can also set `composite` to `'hueshift'`. Instead of a canvas blend, this applies CSS `hue-rotate`, `saturate`, and `brightness` filters derived from the colorset's background color (converted to HSL). This lets you create multiple color variations of the same colored texture across different colorsets without needing separate image files.
```javascript
/**
 * Add a texture to the list of textures and preload it
 * @param {String} textureID
 * @param {Object} textureData {name,composite,source}
 * @returns {Promise}
 */
dice3d.addTexture(textureID, data);
```
### Examples
```javascript
dice3d.addTexture('13Ared', {
    name: '13th Age Red',
    composite: 'source-over',
    source: 'systems/archmage/images/redTexture.png',
    bump: 'systems/archmage/images/redTexture_bump.png' //can be empty
});
```
Add a `group` to list your textures together, under the name of your package for example: `group: '13th Age'`. It can be a localization key.

[Check the demo pages for more examples](/foundryvtt-dice-so-nice/api/demos/)
## Adding a custom colorset (theme)
A `colorset` defines a complete theme, colors texture, and material
You can create custom colorsets either to give more choices to players in the config menu or to create your own color schemes to use when creating custom dice presets.
```javascript
/**
 * Add a colorset (theme)
 * @param {Object} colorset (see below)
 */
dice3d.addColorset(colorset);
```
Adding a colorset makes it a choice in the players' theme list. To make it the theme new players start with, register it as a `basic` default with [`addRole`](/foundryvtt-dice-so-nice/api/roles/#registering-a-role): `dice3d.addRole({ id: 'basic', defaults: { global: { colorset: 'my-colorset' } } }, { package: 'my-module' })`.

The `colorset` parameter has the following attributes:
- **name** A string ID for the colorset
- **description** Localized string for settings
- **category** Used to group the colorsets in the settings
- **foreground** Colors of the labels
- **background** Colors of the dice
- **outline** Colors of the label outline. Can be 'none'.
- **outlineWidth** (Optional) Width of the label outline, as a multiple of the default width. `2` is twice as wide, `0` draws no outline. Default: `1`
- **edge** Colors of the edges. Can be 'none'.
- **texture** An array of ID, or a single ID of the texture to use if "Theme's texture" is selected in the settings.
If it is a custom texture, make sure to call this function after the Promise from "addTexture" is resolved.
- **material** ID of the material to use if "Theme's material" is selected in the settings.
Supported values are **plastic**, **metal**, **glass**, **wood**, **chrome**, **stone**, **velvet**, **resin**, **frosted**, **pristine** and **iridescent**, or the id of a [custom material](/foundryvtt-dice-so-nice/api/materials/)
- **labelInk** (Optional) ID of the [ink](/foundryvtt-dice-so-nice/api/inks/) of the labels: **paint**, **metal**, **holographic**, **glowing**, or the id of a custom ink. Players who set an ink of their own use theirs instead
- **font** is the name of the font family. This can be a Webfont too. (ex: Arial, monospace, etc)
- **fontScale** is an object with per-die-type font scale values. Default scales when omitted:

```javascript
export const DICE_SCALE = {
    d2: 1,
    d4: 1,
    d6: 1.3,
    d8: 1.1,
    d10: 1,
    d12: 1.1,
    d20: 1,
    d3: 1.3,
    d5: 1,
    df: 2,
    d100: 0.75
};
```
- **fontOffset** (Optional) Vertical offset of the text labels, for all the dice types. Useful if your font isn't vertically centered. `0.1` moves the labels down by 10% of their size, `-0.1` moves them up. Default: `0`. It is ignored if the player selects another font
- **visibility** Set to 'hidden' if you do not want this colorset to be visible in the players' theme list. Useful for internal colorsets.
- **labelComposite** (Optional) Canvas composite mode applied when drawing label images. Default: `'source-over'` (no recoloring). Supported values: `'source-over'`, `'hueshift'`, `'tint'`, `'multiply'`. The driving color is the colorset's **foreground** (label color). Only affects image-based labels, not text labels.
- **backgroundComposite** (Optional) Canvas composite mode applied when drawing per-face background images. Default: `'source-over'`. Same supported values as `labelComposite`. The driving color is the colorset's **background** (dice color).

These two properties let you ship one set of label or background images and register multiple colorsets that produce visually distinct dice through color alone:
- `'hueshift'` applies CSS hue-rotate, saturate, and brightness filters derived from the driving color (same logic as texture hueshift)
- `'tint'` flat-colorizes the image to the driving color, preserving transparency
- `'multiply'` darkens toward the driving color (works best on opaque source images)

- **textureComposite** (Optional) Canvas blend mode for the colorset's own **texture** (the whole-die texture set in `texture`), overriding the blend mode baked into that texture. This lets you reuse a built-in texture, like `skulls`, with a different blend than its default. Default: the texture's own composite. Accepts any canvas `globalCompositeOperation` value (e.g. `'multiply'`, `'soft-light'`, `'overlay'`, `'screen'`), plus `'hueshift'` (the CSS-filter variant described under "Adding a custom texture"). Note this is distinct from `backgroundComposite`, which recolors per-face background label images.

**Note 1:** If you provide an array of texture ID instead of a single ID, a random texture will be used for each face of the dice.
**Note 2:** If you omit some of these attributes, Dice So Nice! will use the player config instead. For example, omitting "material" uses each player's selected material. This lets users customize slightly even with your colorset. To lock down appearance completely, set every attribute.
### Examples
```javascript
dice3d.addColorset({
    name: '13a',
    description: '13th Age Red/Gold',
    category: '13th Age',
    foreground: '#9F8003',
    background: '#9F8',
    texture: '13Ared',
    edge: '#9F8003',
    material: 'chrome',
    font: 'Arial Black',
    fontScale: {
        d6: 1.1,
        df: 2.5
    },
    visibility: 'visible'
});

dice3d.addColorset({
    name: 'rainbow',
    description: 'Rainbow',
    category: 'Colors',
    foreground: [
        '#FF5959',
        '#FFA74F',
        '#FFFF56',
        '#59FF59',
        '#2374FF',
        '#00FFFF',
        '#FF59FF'
    ],
    background: [
        '#900000',
        '#CE3900',
        '#BCBC00',
        '#00B500',
        '#00008E',
        '#008282',
        '#A500A5'
    ],
    outline: 'black',
    texture: 'none',
    material: 'plastic'
});

// Same rune labels, two color variants - no duplicate image assets needed
dice3d.addColorset({
    name: 'fire-runes',
    description: 'Fire Runes',
    category: 'Elemental',
    foreground: '#FF4400',
    background: '#1A0500',
    outline: 'none',
    texture: 'none',
    material: 'metal',
    labelComposite: 'tint'
});

dice3d.addColorset({
    name: 'ice-runes',
    description: 'Ice Runes',
    category: 'Elemental',
    foreground: '#00CCFF',
    background: '#000A1A',
    outline: 'none',
    texture: 'none',
    material: 'metal',
    labelComposite: 'tint'
});
```
[Check the demo pages for more examples](/foundryvtt-dice-so-nice/api/demos/)

## Changing the appearance of dice in a Roll programmatically
This can be useful when you want to distinguish between two dice with similar shapes in a single roll, or if you wish to roll a die of a specific color based on your system rules.

You can either pass a full colorset to a DiceTerm or specify a custom appearance.

To pass the colorset to the Roll object, you can either use the 'flavor' feature from FVTT or modify the Roll object before creating the Chat Message.

Check the list of [available colorset here](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/blob/master/module/DiceColors.js#L214) or [create your own](/foundryvtt-dice-so-nice/api/customization/)

### Using the 'flavor' feature
Just pass the ID of a DsN colorset as a flavor parameter
```javascript
let r = new Roll('1d6[black]+1d6[white]').evaluate().then((roll) => {
    roll.toMessage();
});
```

:::note
The `die:` prefix is reserved for [library die resolution](/foundryvtt-dice-so-nice/guide/dice-library/#rolling-a-library-die-by-name). A flavor like `[die:Fire Oracle]` resolves to a named library die instead of a colorset or role. Avoid naming custom colorsets starting with `die:`.
:::
### Modifying the Roll object
If you prefer keep the flavor feature available for other uses, you can add a new attribute to a DiceTerm or Roll object instead.
```javascript
let r = await new Roll('2d20').evaluate();
r.dice[0].options.appearance = { colorset: 'fire' };
r.dice[1].options.appearance = { colorset: 'ice' };
r.toMessage();

r = await new Roll('3d8').evaluate();
r.options.appearance = { colorset: 'fire' };
r.toMessage();
```

An appearance set on a roll replaces the Dice Library die that the player uses for this type of die.

### Specifying a custom appearance
This is useful if you do not wish to register a new colorset or if you have too many possible variations. You can set or omit any of the following parameters.

**You can either attach the appearance object to the DiceTerm options or the Roll options.**

```javascript
let r = await new Roll('d20').evaluate();
r.dice[0].options.appearance = {
    colorset: 'custom',
    foreground: '#FFFFFF',
    background: '#FF0000',
    outline: '#000000',
    outlineWidth: 2,
    edge: '#000000',
    texture: 'fire',
    material: 'metal',
    labelInk: 'metal',
    font: 'Arial Black',
    system: 'standard'
};
r.toMessage();
```

If the ink has [settings](/foundryvtt-dice-so-nice/api/inks/#settings), their values go in `labelInkSettings`, ex: `labelInkSettings: { heat: 1.5 }`.

## Getting a picture of a die
You can get a picture of a die in any look, for example to show the themes of your package in your own window. The die looks like the dice of the player on the board, on a transparent background.

```js
/**
 * Get a picture of a die, as the dice of this player look on the board
 * @param {String} dieType
 * @param {Object} [appearance]
 * @param {Object} [options]
 * @returns {Promise<String|null>} a data URL, null when the 3D dice are hidden on this client
 */
const url = await game.dice3d.renderDieImage('d20', { global: { colorset: 'fire' } }, { size: 128 });
```

The `appearance` parameter has the shape of a player appearance: a `global` part and optional parts per die type, with the same fields (`colorset`, `labelColor`, `diceColor`, `outlineColor`, `outlineWidth`, `edgeColor`, `texture`, `material`, `labelInk`, `labelInkSettings`, `font`, `system`, `textureRelief`, `labelRelief`...). The fields you omit come from the global look of the player.

To show a die of a Dice Library as the Dice Library window does, give its id and its owner (the id of a user, or `"world"` for the world library), with its dice system and the `custom` colorset:

```js
const look = { [die.dieType]: { libraryDieId: die.id, libraryDieOwner: game.user.id, system: die.baseAppearance.system ?? 'standard', colorset: 'custom' } };
const url = await game.dice3d.renderDieImage(die.dieType, look, { size: 64 });
```

The `options` parameter has the following attributes:
- (Optional) **size** is the width and height of the picture in pixels. Default: `128`. For a sharp picture, use the size on screen times `window.devicePixelRatio`
- (Optional) **face** is the value the die shows. Default: the highest value of the die

Pictures are kept for the session, so asking again for the same picture is instant. Each new picture builds the material of its look and frees it once drawn, so a grid of many different looks builds a material for every picture.

## Showing a live die
You can show a die that the player can turn by dragging it, for example if your module has its own theme editor. The die turns slowly on its own until the player drags it.

```js
/**
 * Show a live die in an element of your own window, as the dice of this player look on the board
 * @param {HTMLElement} container
 * @param {String} dieType
 * @param {Object} [appearance]
 * @param {Object} [options]
 * @returns {Promise<{update: Function, dispose: Function}|null>} null when the 3D dice are hidden on this client
 */
const preview = await game.dice3d.createDiePreview(element, 'd20', { global: { colorset: 'fire' } });
await preview?.update('d12', { global: { colorset: 'ice' } });
preview?.dispose();
```

The die is drawn at the size of the element, so the element needs a width and a height. The `appearance` parameter is the same as for `renderDieImage`.

`update(dieType, appearance)` changes the die or its look. The die keeps the rotation the player gave it. Call `dispose()` when your window is closed, to free the memory used by the die.

The `options` parameter has the following attributes:
- (Optional) **idleSpin** set to false if you do not want the die to turn on its own. Default: `true`. Always disabled for players who use the reduced motion setting of their system

## Dice roles
See [Dice Roles](/foundryvtt-dice-so-nice/api/roles/).

## Preloading Presets
See [Dice Systems](/foundryvtt-dice-so-nice/api/dice-systems/#preloading-presets).

## Show all extra dice by default for new users
If your system makes use of the extra dice types (D3, D5, D7, D14, D16, D24, and D30), you can turn on "Show more dice types" by default, so new players see these dice in their dice settings.
As for other Customization API calls, make this one during the diceSoNiceReady hook.

```javascript
/**
 * Change the default value of the showExtraDice settings
 * @param {Boolean} show
 */
dice3d.showExtraDiceByDefault((show = true));
```
