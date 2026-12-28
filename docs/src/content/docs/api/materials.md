---
title: Materials
description: API for adding custom dice materials to Dice So Nice, with a fallback, settings, custom shaders and impact sounds.
---

A material is the rendering style of the dice surface: plastic, metal, glass, etc. With the `DiceMaterial` class, your package can add its own to the **Material** list of the players. Once registered, you can also use its id like any default material, for example in the `material` attribute of a [colorset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-colorset-theme).

If you are not sure a material is what you need: a [colorset](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-colorset-theme) selects colors, a texture and an existing material, and a [dice system](/foundryvtt-dice-so-nice/api/dice-systems/) changes the faces. A material is the surface under all of that, and it works with any dice system. The only exception is dice using a [3D model](/foundryvtt-dice-so-nice/api/3d-models/): they keep the materials of their model. For the numbers only, like gold numbers on a plastic die, see [Number Inks](/foundryvtt-dice-so-nice/api/inks/).

Materials should be registered from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceready).

If your code can't import the classes of Dice So Nice from its `api.js` file (not an ES module, or a build tool that can't resolve the path), they are also in `dice3d.exports` inside the `diceSoNiceReady` hook: `DiceSystem`, `DiceMaterial`, `DiceLabelInk`, `DiceSFX`, `TabletopObject`, `TrayModel`, `TraySurface` and `TrayMaterial`.

```javascript
// at the top of your file
import { DiceMaterial } from '../dice-so-nice/api.js';

// or inside the hook
Hooks.once('diceSoNiceReady', (dice3d) => {
    const { DiceMaterial } = dice3d.exports;
});
```

## Adding a custom material

```javascript
import { DiceMaterial } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const copper = new DiceMaterial('my-module.copper', 'Hammered Copper')
        .setBase('standard', { metalness: 1, roughness: 0.35 }, {
            roughnessMap: 'modules/my-module/textures/copper-roughness.webp',
            normalMap: 'modules/my-module/textures/copper-normal.webp'
        })
        .setFallback('metal')
        .setImpactSounds('metal');
    dice3d.addMaterial(copper);
});
```

The constructor takes an id and a name. Prefix the id with your package id to avoid conflicts. The name is displayed in the material list and can be a localization key.

A third argument puts your material in a group of the list, for example the name of your package: `new DiceMaterial('my-module.copper', 'Hammered Copper', 'My Module')`.

`setBase(type, options, images)` sets the three.js material created for the dice:
- **type** is the three.js material to use: `"standard"`, `"physical"`, `"phong"` or `"lambert"`
- **options** are the parameters of this material (`metalness`, `roughness`, `clearcoat`, `transmission`, etc.)
- (Optional) **images** are the paths of the maps to load: `roughnessMap`, `metalnessMap` and `normalMap`

`dice3d.addMaterial` returns a Promise, resolved when the images are loaded. Call `setBase` before it: a material added without a base is never shown, and its id can't be registered again.

You only define the surface of the dice. Dice So Nice still draws the labels, colors, texture, outline and edges selected by the player.

:::note
If the id is already registered, the new material is not registered. The default materials are registered first, so you can't replace one of them.
:::

## Fallback

Custom materials require the **Realistic Lighting** setting. Players who disabled it will see one of the default materials instead: `plastic`, or the one you select with `setFallback(id)`.

If your material is translucent like glass, call `setTranslucent()`. It will then also require the **Advanced Translucent Rendering** setting. With a `"physical"` base, the labels stay opaque like they do on the default glass.

```javascript
import { DiceMaterial } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const crystal = new DiceMaterial('my-module.crystal', 'Crystal')
        .setBase('physical', { metalness: 0, roughness: 0.05, transmission: 1, ior: 1.5, thickness: 0.02 })
        .setTranslucent()
        .setFallback('glass');
    dice3d.addMaterial(crystal);
});
```

Note that the settings and the callbacks of your material are not used when the fallback is displayed. Its impact sounds and its weight are still used.

## Settings

A material can have its own settings, like a dice system. The methods are the same (`addSettingBoolean`, `addSettingColor`, `addSettingRange`, `addSettingSelect`, `addSettingString` and `addSettingFile`), see [System Settings](/foundryvtt-dice-so-nice/api/system-settings/).

Players change them with the cog button next to the **Material** field, in the Appearance tab or in the Dice Editor. The values are saved with their appearance or with their custom die, so they are shared with the other players.

Your callbacks can read the values in `appearance.materialSettings`. To use a value in your shader, give the setting the `uniform` option, see [Sending a setting to your shader](/foundryvtt-dice-so-nice/api/system-settings/#sending-a-setting-to-your-shader).

If the player did not select your material directly (it comes from a colorset or a texture), the default values are used.

## Custom shaders

This is useful when the three.js parameters are not enough, like a surface that glows or moves. `registerProcessMaterialCallback` and `registerBeforeShaderCompileCallback` are also available on a `DiceMaterial`, with the same arguments as on a dice system. See [Custom shaders](/foundryvtt-dice-so-nice/api/shaders/). They are used for every die using your material, whatever its dice system is. If the dice system has callbacks too, the ones of the material are called first.

If your shader is animated, call `setAnimated()`. Without it, Dice So Nice stops rendering when the dice are at rest and your animation freezes.

```javascript
import { DiceMaterial } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const ember = new DiceMaterial('my-module.ember', 'Ember')
        .setBase('standard', { metalness: 0, roughness: 0.6 });
    ember.addSettingRange({ id: 'heat', name: 'Heat', defaultValue: 0.5, min: 0, max: 1, step: 0.1, uniform: 'emberHeat' });

    ember.registerBeforeShaderCompileCallback((shader) => {
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float emberHeat;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.35, 0.0) * emberHeat;');
    });

    dice3d.addMaterial(ember);
});
```

`totalEmissiveRadiance` makes the surface of the die brighter. For a glow around the die when the player has **Glowing Lights** on, call `setGlow()` on your material and add the color to `diceGlow` in your shader, see [Glow](/foundryvtt-dice-so-nice/api/shaders/#glow). Players then get a **Glow** checkbox in the settings of your material, to disable it.

You can find the background color of a die in `material.userData.materialData.background`. When using a theme with multiple randomized backgrounds, `appearance.background` contains the whole list.

:::note
Use a uniform for your settings when you can, like `emberHeat` above. If you write the value directly in the shader source, a new shader program is compiled for each different value.
:::

:::caution
Dice with the same type and appearance share one three.js material. The process callback is called once for all of them, not once per die, so don't keep per-die data on the material. To change one die only, see [Values for each die](#values-for-each-die).
:::

If your process callback sets `depthWrite` to `false`, the dice of your material cast no shadow.

## Values for each die

All the dice of a look share one three.js material, so what you change on it shows on all of them. To change one die only, like a die that flares on a critical, give it its own material with `dice.die.isolateMaterial()`: a copy of the material of its look, with the same shader and the same textures. You get the same copy if you call it again, and Dice So Nice frees it when the die leaves the board.

To reach your shader, add a uniform with `addUniform(name, value)`. Dice So Nice creates it with the three.js material and puts it in `shader.uniforms` before your callback is called, so you only have to declare it in your GLSL. Each copy gets its own value, in `material.userData.uniforms[name].value`.

```javascript
import { DiceMaterial } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const ember = new DiceMaterial('my-module.ember', 'Ember')
        .setBase('standard', { metalness: 0, roughness: 0.7 })
        .addUniform('flare', 0);
    ember.registerBeforeShaderCompileCallback((shader) => {
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float flare;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.4, 0.0) * flare;');
    });
    dice3d.addMaterial(ember);
});

// a die of this material that rolls a 20 flares, the other dice of the roll don't change
Hooks.on('diceSoNiceDiceResult', ({ dice, result }) => {
    if (result !== 20 || !dice.material?.userData.uniforms?.flare) return;
    dice.die.isolateMaterial().userData.uniforms.flare.value = 1;
});
```

The value can be a number, a three.js `Color`, `Vector` or `Matrix`, or a texture. `addUniform` is also available on a [dice system](/foundryvtt-dice-so-nice/api/shaders/#uniforms), for its own dice.

Note 1: Change the values of the copy, not its shader. Adding or removing a map, or changing `transparent`, `defines` or the shader source, compiles a new shader program, and the dice freeze for a moment.

Note 2: Set the value of a look in your process callback, not in your shader callback: the shader callback is called again for the copy of a die, and it would overwrite the value of the die.

Note 3: A die with its own material no longer follows what you change later on the material of its look. What you change on it stays: the Bright and Dark effects start from the values of the die and put them back when they end, and its fade starts from its opacity. On a 3D model die, each material of the model gets its own copy, and the one returned is the material of its glow part, or of its first mesh. That part gets a copy of its own: a change on it doesn't show on the other meshes of the model.

## Material-specific special effects

A material can react to a roll with a custom [special effect](/foundryvtt-dice-so-nice/api/sfx/#add-a-new-type-of-special-effect) of your own. This is useful when you want to craft a special effect that can only be compatible with some materials. Add it with `addReaction`, before `dice3d.addMaterial`. Here the Ember dice of the example above flare when they roll their highest result, without the hook:

```javascript
import { DiceMaterial, DiceSFX } from '../dice-so-nice/api.js';

class MyEmberFlare extends DiceSFX {
    static id = 'MyEmberFlare';

    async play() {
        this.flare = this.dicemesh.die.isolateMaterial().userData.uniforms.flare;
        this.flare.value = 1;
    }

    // the flare fades out in about a second
    render() {
        this.flare.value = Math.max(0, this.flare.value - 1 / 60);
        if (this.flare.value === 0) this.destroyed = true;
    }
}

Hooks.once('diceSoNiceReady', (dice3d) => {
    const ember = new DiceMaterial('my-module.ember', 'Ember')
        .setBase('standard', { metalness: 0, roughness: 0.7 })
        .addUniform('flare', 0)
        .addReaction({ formula: 'd* == max', specialEffect: MyEmberFlare });
    // the same shader callback as above
    dice3d.addMaterial(ember);
});
```

A reaction has the same fields as an advanced line of special effects:
- **formula** is an [advanced formula](/foundryvtt-dice-so-nice/guide/special-effects/#advanced-triggers-formulas), like `d* == max` or `d20 == 1`
- **specialEffect** is your `DiceSFX` class itself, not its id
- (Optional) **moment** is `"result"` (the default), `"throw"` or `"collide"`, see [Setting the moments of your effect](/foundryvtt-dice-so-nice/api/sfx/#setting-the-moments-of-your-effect)
- (Optional) **options** are the options your effect gets

Keep in mind that:
- Your class needs its own static `id`, because reactions and special effects share the same ids. It is not added to the list of special effects of the players.
- Players get a **Material special effects** checkbox in the settings of your material, to disable them.
- The reactions of the dice of other players play when **Show other players' special effects** is on, like their special effects.
- A die that shows the [fallback](#fallback) of your material has no reactions.

## Impact sounds

`setImpactSounds(id)` changes the sounds of the dice using your material. The id is the one of a [set of impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds), either a default one or one you registered. In the first example, the copper uses the same `metal` sounds as the default metal material.

If the dice system has its own impact sounds, they are used instead.

## Floor designs

`setTrayDesign()` offers your material in the **Design Material** list of the [Dice Board tab](/foundryvtt-dice-so-nice/guide/dice-board/), for the design drawn on the floor of a [dice tray](/foundryvtt-dice-so-nice/api/dice-tray/#adding-a-floor-design). The design gets the base of your material and its roughness and metalness maps, not its shaders. Without **Realistic Lighting**, the design is a flat paint.

## Weight

`setWeight(weight)` makes the dice using your material heavier or lighter than plastic dice, 1 by default. The default materials use: metal 7, wood 0.65, glass, resin and frosted 2, stone 1.5.

```javascript
copper.setWeight(7);
```

Like the impact sounds, the weight is the one of the material the die shows, also when the material comes from a colorset, a texture or a Dice Library die. A heavy die pushes the lighter dice it hits. The weight only changes how the dice move, never their results.
