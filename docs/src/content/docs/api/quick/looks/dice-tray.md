---
title: Add floors, rims and models to the dice tray
description: Add a floor, a rim material, a floor design and a 3D model of tray players can pick in the Dice Board tab.
---

Players set up their dice tray in the **Dice Board** tab of their settings. You can add choices to its lists from the `diceSoNiceReady` hook: a floor with `addSurface`, a rim material with `addTrayMaterial`, a floor design with `addTrayDesign`, and a model of tray with a `TrayModel`.

```javascript
import { TrayModel } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const maps = name => ({
        color: `modules/my-module/textures/${name}-color.webp`,
        normal: `modules/my-module/textures/${name}-normal.webp`,
        orm: `modules/my-module/textures/${name}-orm.webp`
    });

    dice3d.addSurface({
        id: 'my-module.slate', name: 'Slate', sounds: 'surface.wood_table',
        look: { color: '#3b4046', roughness: 0.6, metalness: 0, maps: maps('slate'), size: [4, 4] }
    });
    dice3d.addTrayMaterial({ id: 'my-module.oak', name: 'Oak', color: '#8a6a45', maps: maps('oak'), size: [4, 2] });
    dice3d.addTrayDesign({ id: 'my-module.sigil', name: 'Sigil', src: 'modules/my-module/textures/sigil.webp' });

    dice3d.addTrayModel(new TrayModel('my-module.ogee', 'Ogee')
        .setSection([[0, 0], [0, 0.8], [0.1, 1], [0.3, 1], [0.4, 0.6], [0.4, 0]])
        .setImpactSounds('surface.wood_tray'));
});
```

## Next steps

- Lengths are in dice: 1 is the edge of a standard d6. `size` is what one copy of your maps covers.
- The `orm` map contains the occlusion in red, the roughness in green and the metalness in blue.
- A section is the end of the rim, as `[across, up]` points. It is swept around the floor on any shape of tray, in the rim material the player picked.
- For a model of your own, use `setModel` with a glTF file of a whole tray, or `setBuilder` to place the pieces of a kit along the rim.
- For a floor or a rim material with its own shader, register a `TraySurface` or a `TrayMaterial`.
- `game.dice3d.getTray()` tells you where the tray is, and the `diceSoNiceTrayChanged` hook when it changes.

## Full documentation

- [Dice Trays](/foundryvtt-dice-so-nice/api/dice-tray/)
- [Table surfaces](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#table-surfaces)
