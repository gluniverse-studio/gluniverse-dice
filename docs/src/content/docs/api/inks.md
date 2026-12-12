---
title: Number Inks
description: API for adding inks to Dice So Nice, the way the numbers of the dice are drawn, and using them in colorsets and dice presets.
---

An ink is the way the numbers of a die are drawn: paint, metal, holographic, etc. With the `DiceLabelInk` class, your package can add its own, written as a GLSL function. Once registered, players can pick it in the **Ink** list, and you can use its id like any default ink, for example in the `labelInk` attribute of a [colorset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-colorset-theme).

Inks should be registered from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceready).

## Adding a custom ink

```javascript
import { DiceLabelInk } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const pearl = new DiceLabelInk('my-module.pearl', 'Pearl')
        .setShader(`
            void diceInk(inout DiceInk ink, in DiceInkInfo info) {
                ink.roughness = 0.2;
                ink.clearcoat = 1.0;
            }`);
    dice3d.addLabelInk(pearl);
});
```

The constructor takes an id and a name. Prefix the id with your package id to avoid conflicts. The name can be a localization key.

A third argument puts your ink in a group of the list, for example the name of your package: `new DiceLabelInk('my-module.pearl', 'Pearl', 'My Module')`.

`setShader(glsl)` takes the GLSL code of your ink. It must have a `diceInk` function, with the two arguments of the example. Dice So Nice calls it for the numbers of the dice, and what you change never shows outside of them.

`ink` is how the numbers are drawn. It starts with the values of the die, so you only change the ones you want:
- **color** (`vec3`) the color of the numbers
- **metalness** (`float`) from 0 to 1. At 1 the numbers are metal in their color
- **roughness** (`float`) from 0 (polished) to 1 (matte)
- **clearcoat** (`float`) from 0 to 1, a glossy coat on the numbers. It only shows on dice whose material has a `"physical"` base
- **glow** (`float`) how much the numbers glow, see [Glow](#glow)

`info` is what your function can read:
- **label** (`float`) the value of [`diceLabel()`](/foundryvtt-dice-so-nice/api/shaders/#the-numbers-of-a-die): 0 on the edge of the numbers, up to 1 inside them
- **position** (`vec3`) where the pixel is on the die, as a direction from the center of the die
- **normal** (`vec3`) the normal of the surface, in view space
- **view** (`vec3`) the direction of the camera, in view space. `dot(info.normal, info.view)` is 1 when you look straight at the face
- **time** (`float`) the time in seconds, for [animated inks](#animated-inks)

Your function can also call [`diceLabelOutline()`](/foundryvtt-dice-so-nice/api/shaders/#the-numbers-of-a-die) to detect the labels with their outline included.

For example, this is the default `holographic` ink:

```glsl
void diceInk(inout DiceInk ink, in DiceInkInfo info) {
    ink.metalness = 1.0;
    ink.roughness = 0.2;
    float hue = 1.6 * dot(info.normal, info.view) + 0.35 * (info.position.x + info.position.y + info.position.z);
    vec3 holographic = 0.55 + 0.45 * cos(6.2832 * (hue + vec3(0.0, 0.33, 0.67)));
    ink.color = holographic * mix(vec3(1.0), ink.color, 0.35);
}
```

:::note
If the id is already registered, the new ink is not registered. The default inks are registered first, so you can't replace one of them.
:::

## Glow

Call `setGlow()` to make the numbers glow in their color, like the default `glowing` ink. `ink.glow` is then 1 in your function, and you can change it. Without `setGlow()`, your ink can't make the numbers glow.

## Animated inks

Dice So Nice stops rendering when the dice are at rest. If your ink is animated, call `setAnimated()` to keep it running.

```javascript
const ember = new DiceLabelInk('my-module.ember', 'Ember')
    .setGlow()
    .setAnimated()
    .setShader(`
        void diceInk(inout DiceInk ink, in DiceInkInfo info) {
            ink.glow *= 0.6 + 0.4 * sin(info.time * 3.0);
        }`);
```

## Uniforms

Add your own uniforms with `addUniform(name, value)`, and declare them in your GLSL. The value can be a number, a three.js `Color`, `Vector` or `Matrix`, or a texture.

A die can have its own value, like a die whose numbers start to glow on a critical. This works like on a material, see [Values for each die](/foundryvtt-dice-so-nice/api/materials/#values-for-each-die).

```javascript
const spark = new DiceLabelInk('my-module.spark', 'Spark')
    .setGlow()
    .addUniform('mySpark', 0)
    .setShader(`
        uniform float mySpark;
        void diceInk(inout DiceInk ink, in DiceInkInfo info) {
            ink.glow = mySpark;
        }`);

// the numbers of a die of this ink that rolls a 20 glow, the other dice of the roll don't change
Hooks.on('diceSoNiceDiceResult', ({ dice, result }) => {
    if (result !== 20 || !dice.material?.userData.uniforms?.mySpark) return;
    dice.die.isolateMaterial().userData.uniforms.mySpark.value = 1;
});
```

:::caution
A die can have several inks, and they are all in the same shader. Prefix the names of your uniforms and of your other functions to avoid conflicts.
:::

## Settings

An ink can have its own settings. They are added with the same methods as the [System Settings](/foundryvtt-dice-so-nice/api/system-settings/). To read a value in your GLSL, give the setting the `uniform` option, see [Sending a setting to your shader](/foundryvtt-dice-so-nice/api/system-settings/#sending-a-setting-to-your-shader).

In an appearance, the values are in `labelInkSettings`, next to `labelInk`:

```javascript
roll.dice[0].options.appearance = { labelInk: 'my-module.lava', labelInkSettings: { heat: 1.5, tint: '#33ccff', pattern: 'ui/parchment.jpg' } };
```

## After the lighting

(Optional) Your code can also have a `diceInkLight` function. It is called once the numbers are lit, with the color that is about to be drawn. This is useful for numbers that ignore the lights of the scene, for example.

```glsl
void diceInk(inout DiceInk ink, in DiceInkInfo info) {
    ink.color = vec3(0.0, 1.0, 0.0);
}
void diceInkLight(inout vec3 light, in DiceInk ink, in DiceInkInfo info) {
    light = ink.color;
}
```

## Using an ink

The default inks are `paint`, `metal`, `holographic` and `glowing`. Dice without an ink use the one of their material: `metal` on the metal material, `paint` on the others. Put the id of an ink in the `labelInk` attribute of:
- a [colorset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-colorset-theme): players who set an ink of their own use theirs instead
- a [dice preset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-dicepreset-dice-faces): the dice of your system use it, whatever the ink of the player or of the colorset
- the [appearance of a roll](/foundryvtt-dice-so-nice/api/customization/#specifying-a-custom-appearance), or the defaults of a [dice role](/foundryvtt-dice-so-nice/api/roles/#registering-a-role)

The labels of a [dice preset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-dicepreset-dice-faces) that are images take no ink. To make them glow, give the preset its `emissiveMaps` and an `emissive` color.

If the ink of a look is not registered, for example because its package was disabled, the numbers are drawn as if the look had no ink.

## Without Realistic Lighting

The dice use simpler materials: the metalness and the roughness show less, and there is no clearcoat. Numbers that glow still light up in their color, but with no halo around them.
