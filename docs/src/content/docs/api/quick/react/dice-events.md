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
Hooks.on('diceSoNiceDiceResult', ({ dice, type, result, role }) => {
    console.log(dice, type, result, role);
});
```

## Next steps

- Every event has the die (`dice`), its `type` (`"d20"`), its `result` and its `role`. The result is known before the throw: you already have it when the die spawns. A persistent die only has one while it is thrown.
- The other types are `SPAWN`, `COLLIDE`, `CLICK`, `DESPAWN` and `FRAME`, and their hooks `diceSoNiceDiceSpawn`, `diceSoNiceDiceCollide`, `diceSoNiceDiceClick`, `diceSoNiceDiceDespawn` and `diceSoNiceDiceFrame`. A click event also has the `position`, a frame event the `delta`.
- The mesh has the same fields in `dice.die`, and `dice.die.isolateMaterial()` to change this die only.
- Remove a listener with `.off`, or `Hooks.off` for a hook.
- `DESPAWN` comes once per die: use it to drop what you keep for a die.
- Events are a good place to start the extra animations of a 3D model.

## Full documentation

- [Events API](/foundryvtt-dice-so-nice/api/events/)
