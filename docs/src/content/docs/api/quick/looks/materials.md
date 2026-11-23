---
title: Add a dice material
description: Register a custom material so players can pick it for their dice.
---

A material is the rendering style of the dice surface: plastic, metal, glass, etc. Create a `DiceMaterial`, set its three.js material with `setBase`, and register it from the `diceSoNiceReady` hook. It shows up in the players' material list.

```javascript
import { DiceMaterial } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const copper = new DiceMaterial('my-module.copper', 'Hammered Copper')
        .setBase('standard', { metalness: 1, roughness: 0.35 }, {
            normalMap: 'modules/my-module/textures/hammered-normal.webp'
        })
        .setFallback('metal');
    dice3d.addMaterial(copper);
});
```

## Next steps

- Not sure a material is what you need? The [Materials](/foundryvtt-dice-so-nice/api/materials/) page explains the difference with a colorset and a dice system.
- Prefix the id with your package id to avoid conflicts.
- Players who disabled **Realistic Lighting** see the fallback instead, `plastic` by default.
- A material can have its own settings, custom shaders, impact sounds and weight: `setWeight(7)` makes its dice as heavy as metal dice.
- To change one die only, give it its own material with `dice.die.isolateMaterial()`, and reach your shader with `addUniform`.
- To use your material in a theme, set the `material` attribute of your colorset to its id.

## Full documentation

- [Materials](/foundryvtt-dice-so-nice/api/materials/)
- [Custom shaders](/foundryvtt-dice-so-nice/api/shaders/)
- [Impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds)
