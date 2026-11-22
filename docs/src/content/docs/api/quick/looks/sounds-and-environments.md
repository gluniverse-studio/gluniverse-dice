---
title: Add dice sounds, table surfaces and lighting
description: Change the impact sounds of your dice, and add table surfaces and lighting environments players can pick.
---

You can change the sounds of your dice with a set of impact sounds: register it with `addImpactSounds`, then give it to your dice system with `setImpactSounds`. You can also add choices to the players' **Table surface for sounds** and **Ambiance** lists. Everything is registered from the `diceSoNiceReady` hook.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addEnvironment({ id: 'my-module.cave', name: 'Cave', src: 'modules/my-module/lighting/cave_1k.hdr' });

    dice3d.addImpactSounds({
        id: 'my-module.wet',
        dice: [{ src: 'modules/my-module/sounds/wet-dice.ogg', start: 0, end: 0.3 }],
        table: [{ src: 'modules/my-module/sounds/splash.ogg' }]
    });
    dice3d.addSurface({ id: 'my-module.puddle', name: 'Puddle', sounds: 'my-module.wet' });

    const wetDice = new DiceSystem('my-wet-dice', 'Wet Dice', 'default', 'My Module');
    wetDice.setImpactSounds('my-module.wet');
    dice3d.addSystem(wetDice);
    dice3d.addDicePreset({ type: 'd6', labels: ['1', '2', '3', '4', '5', '6'], system: 'my-wet-dice' });
});
```

## Next steps

- Register your environments before any `await` in the hook, or they are registered too late.
- Prefix your ids with your package id to avoid conflicts.
- If an audio file contains multiple sounds, use `start` and `end` (in seconds) to select one. Each hit plays a random sound of the list.
- `dice` and `table` are both optional. Omit one to keep the sounds the dice would have without your set.
- A material can have its own sounds too, with `setImpactSounds`.

## Full documentation

- [Sounds, Surfaces and Environments](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/)
- [Dice Systems](/foundryvtt-dice-so-nice/api/dice-systems/#animated-shaders-and-impact-sounds)
