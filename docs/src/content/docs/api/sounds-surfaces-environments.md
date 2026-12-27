---
title: Sounds, Surfaces and Environments
description: API for adding impact sounds, table surfaces and lighting environments to Dice So Nice.
---

Your package can change the sounds of its dice, and add new choices to the **Board collision sounds** and **Ambiance** lists of the players.

Everything on this page should be registered from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceready). Prefix your ids with your package id (`my-module.wet`) to avoid conflicts: if an id is already registered, the new one is not registered.

## Impact sounds

This is useful for dice that should not sound like plastic, like metal, wood or stone dice. A set of impact sounds contains the sounds played when dice hit each other, and the ones played when they hit the table. You first register the set with `addImpactSounds`, then you give it to a dice system or a material with `setImpactSounds`.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addImpactSounds({
        id: 'my-module.wet',
        dice: [
            { src: 'modules/my-module/sounds/wet-dice.ogg', start: 0, end: 0.3 },
            { src: 'modules/my-module/sounds/wet-dice.ogg', start: 0.5, end: 0.8 }
        ],
        table: [{ src: 'modules/my-module/sounds/splash.ogg' }]
    });

    const wetDice = new DiceSystem('my-wet-dice', 'Wet Dice', 'default', 'My Module');
    wetDice.setImpactSounds('my-module.wet');
    dice3d.addSystem(wetDice);
    dice3d.addDicePreset({ type: 'd6', labels: ['1', '2', '3', '4', '5', '6'], system: 'my-wet-dice' });
});
```

The `sounds` parameter has the following attributes:
- **id** is the id of the set
- (Optional) **dice** is an array of sounds, played when two dice hit each other
- (Optional) **table** is an array of sounds, played when a die hits the table

A sound is an object with the path of an audio file (`src`). If your file contains multiple sounds, use `start` and `end` (in seconds) to select one of them. For each hit, a sound is picked at random in the array.

You can also use the default sets: `plastic`, `metal`, `wood` and `coin` for the dice, `surface.felt`, `surface.wood_table`, `surface.wood_tray`, `surface.metal` and `surface.marble` for the table.

### Dice system and material

Both a [dice system](/foundryvtt-dice-so-nice/api/dice-systems/#animated-shaders-and-impact-sounds) and a [material](/foundryvtt-dice-so-nice/api/materials/#impact-sounds) can have impact sounds. If a die has both, the sounds of the dice system are used.

`dice` and `table` are handled separately. If you omit one, the dice keep the sounds they would have without your set. For `table`, this is the surface selected by each player.

## Table surfaces

Players select the surface of their table with the **Board collision sounds** setting. You can add your own to the list:

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addImpactSounds({ id: 'my-module.stone-sounds', table: [{ src: 'modules/my-module/sounds/stone.ogg' }] });
    dice3d.addSurface({ id: 'my-module.stone', name: 'Stone table', sounds: 'my-module.stone-sounds' });
});
```

The `surface` parameter has the following attributes:
- **id** is the id of the surface
- **name** is the name displayed in the list. It can be a localization key
- **sounds** is the id of a set of impact sounds with `table` sounds
- **group** (Optional) is the group of the surface in the list, ex: the name of your package. It can be a localization key

With a `look`, your surface is also a floor of the dice tray, see [Floors](/foundryvtt-dice-so-nice/api/dice-tray/#adding-a-floor).

## Lighting environments

An environment is the HDR image used to light the dice and for their reflections. Players select it in the **Ambiance** list. You can add your own:

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addEnvironment({ id: 'my-module.cave', name: 'Cave', src: 'modules/my-module/lighting/cave_1k.hdr' });
});
```

The `environment` parameter has the following attributes:
- **id** is the id of the environment
- **name** is the name displayed in the list. It can be a localization key
- **src** is the path of an equirectangular `.hdr` file
- **group** (Optional) is the group of the environment in the list, ex: the name of your package. It can be a localization key

:::note
Register your environments directly in the hook, before any `await`. Dice So Nice loads the environment of the player right after the hook, and yours would be registered too late.
:::
