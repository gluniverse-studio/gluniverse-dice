---
title: React when a die spawns, finishes rolling, is clicked or leaves
description: Listen to dice events on your dice system, or on any die with the hooks.
---

Dice So Nice! sends events for the dice of a system: when a die spawns, when it hits something, when it finishes rolling, when it is clicked and when it leaves the board. Add listeners on your `DiceSystem`.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const mySystem = new DiceSystem('my-dice-system', 'My Dice System', 'default', 'My Name');
    dice3d.addSystem(mySystem);

    mySystem.on(DiceSystem.DICE_EVENT_TYPE.RESULT, (event) => {
        console.log(event.dice);
    });
});
```

To react to every die, whatever its dice system, use the hooks instead:

```javascript
Hooks.on('diceSoNiceDiceResult', (event) => {
    console.log(event.dice);
});
```

## Next steps

- The other types are `SPAWN`, `COLLIDE`, `CLICK` and `DESPAWN`, and their hooks `diceSoNiceDiceSpawn`, `diceSoNiceDiceCollide`, `diceSoNiceDiceClick` and `diceSoNiceDiceDespawn`. A click event also has the `position`.
- Remove a listener with `.off`, or `Hooks.off` for a hook.
- `DESPAWN` is triggered once per die: use it to forget what you stored for a die.
- Events are a good place to start the extra animations of a 3D model.

## Full documentation

- [Events API](/foundryvtt-dice-so-nice/api/events/)
