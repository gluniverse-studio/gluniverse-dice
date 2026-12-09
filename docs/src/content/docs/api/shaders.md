---
title: Custom shaders
description: API for modifying ThreeJS materials and shaders in Dice So Nice dice systems.
---

You can modify any ThreeJS materials and shaders by registering callback functions. One is dedicated to the processing of the material, and one is called before the shader is compiled.

```js
import { DiceSystem } from '../dice-so-nice/api.js';

const myDSNSystem = new DiceSystem(
    'my-dice-system',
    'My Dice System',
    'default',
    'My Name'
);

/**
 * Called when a material is processed for a diceType.
 * Can be used to modify the material.
 * @param {string} diceType - The type of dice. d2, d6, d20, etc.
 * @param {Material} material - The ThreeJS material to be modified.
 * @param {Object} appearance - The player appearance settings for the diceType.
 */
myDSNSystem.registerProcessMaterialCallback(
    (diceType, material, appearance) => {
        //modify the threejs material
    }
);

/**
 * Called before the shader is compiled for a diceType.
 * Can be used to modify the shader fragments.
 * @param {Shader} shader - The ThreeJS shader to be modified.
 * @param {Material} material - The ThreeJS material that this shader is attached to.
 * @param {string} diceType - The type of dice. d2, d6, d20, etc.
 * @param {Object} appearance - The player appearance settings for the diceType.
 */
myDSNSystem.registerBeforeShaderCompileCallback(
    (shader, material, diceType, appearance) => {
        //modify the shader fragments
    }
);

Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSystem(myDSNSystem);
});
```

## Uniforms
Dice So Nice exposes a `time` uniform to facilitate animated shaders creation.

```js
shader.uniforms.time = game.dice3d.uniforms.time;
```

Dice So Nice stops rendering when the dice are at rest. If your shader is animated, call `setAnimated()` on your system to keep it running:

```js
myDSNSystem.setAnimated();
```

If your shader uses a setting, prefer a uniform. Writing the value directly in the shader source means a new shader program is compiled for each different value.

```js
shader.uniforms.glowStrength = { value: appearance.systemSettings.glowStrength / 100 };
```

If the value of a uniform can be different on each die, add it with `addUniform` on your system instead of creating it in your callback. It is already in `shader.uniforms` when your callback is called, and a die can then change it on its own material, see [Values for each die](/foundryvtt-dice-so-nice/api/materials/#values-for-each-die).

```js
myDSNSystem.addUniform('flare', 0);
```

## The numbers of a die
`diceLabel()` tells your shader where the numbers of the die are. It returns 0 on the edge of the numbers, up to 1 inside them, and down to -1 away from them. The values between -1 and 0 are just around the numbers, for a halo for example. The numbers are the labels of the faces, text or images, without their outline.

```js
// a warm tint on the numbers of your dice
myDSNSystem.registerBeforeShaderCompileCallback((shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.6, 0.2), smoothstep(-0.1, 0.1, diceLabel()));'
    );
});
```

`diceLabelOutline()` works the same way, but its 0 is on the outer edge of the outline of the numbers, so it covers the numbers and their outline.

```js
// the outline of the numbers turns red, whatever its color
myDSNSystem.registerBeforeShaderCompileCallback((shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        '#include <map_fragment>\nfloat outlineOnly = smoothstep(-0.1, 0.1, diceLabelOutline()) - smoothstep(-0.1, 0.1, diceLabel());\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.0, 0.0), outlineOnly);'
    );
});
```

You can call them in `main()`, or in a function you add after `#include <common>`. They work with and without Realistic Lighting. On dice using a [3D model](/foundryvtt-dice-so-nice/api/3d-models/), they return -1 everywhere. Every other die has `DICE_LABEL` defined in its shader, if you need an `#ifdef`.

## Materials
The same two callbacks and `setAnimated()` are also available on a [custom material](/foundryvtt-dice-so-nice/api/materials/#custom-shaders). The callbacks of the material are called before the ones of the dice system.

The floor and the rim material of a dice tray can have their own shader too, see [Custom shaders](/foundryvtt-dice-so-nice/api/dice-tray/#custom-shaders).

## Custom Program Cache Key
Should your shader modification in `registerBeforeShaderCompileCallback` need a custom cache logic, `registerProcessMaterialCallback` is a good place to modify the [material.customProgramCacheKey](https://threejs.org/docs/#api/en/materials/Material.customProgramCacheKey) function.
By default, Dice So Nice will use the uncompiled fragmentShader and vertexShader strings as the key.

## Animations
On top of shader animations, Dice So Nice will also call in its render loop the update method of any ThreeJS [AnimationMixer](https://threejs.org/docs/index.html#api/en/animation/AnimationMixer) found on a mesh, a material or the model of a [tabletop object](/foundryvtt-dice-so-nice/api/tabletop-objects/#animation). A mixer on a material doesn't animate a die that has its own material.

Keep in mind that a material can be shared by multiple dice mesh as long as they share the exact same `appearance`, system settings included. To change one die only, give it its [own material](/foundryvtt-dice-so-nice/api/materials/#values-for-each-die).
