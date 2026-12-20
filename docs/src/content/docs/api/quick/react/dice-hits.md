---
title: React when a die hits something
description: Know when a die hits another die, the table, the edge of the roll area or a tabletop object, where and how hard.
---

The `diceSoNiceDiceCollide` hook is called each time a die hits something, while it rolls or when a die on the table is moved or dropped, whatever its dice system. You get the die, what it hit, the contact point and how hard the hit was.

```javascript
Hooks.on('diceSoNiceDiceCollide', ({ dice, kind, other, position, strength }) => {
    // kind is "dice", "table", "wall" or "object", other is the other die for "dice", the tabletop object for "object"
    if (kind === 'table' && strength > 0.5)
        console.log('A hard landing at', position);
});
```

## Next steps

- A hit between two dice calls the hook once, with both dice.
- `strength` goes from 0 to 1. `position` is in the 3D scene, use `game.dice3d.getScreenPosition(dice)` for the position of the die on screen.
- `delay` is how late the hit is shown, in seconds. If you show something at `position`, skip it when the delay is above 1/15 s, like Dice So Nice does for its own effects.
- For the dice of your own dice system only, listen to `DiceSystem.DICE_EVENT_TYPE.COLLIDE` on it.
- Hits are only computed when someone listens to them: remove your listener with `Hooks.off` when you no longer need it.
- To play an effect on the hits of a throw, an effect class with `static moments = ['collide']` is easier, see [Play an effect while a die rolls](/foundryvtt-dice-so-nice/api/quick/looks/effects-in-flight/).

## Full documentation

- [Events API: Hits](/foundryvtt-dice-so-nice/api/events/#hits)
