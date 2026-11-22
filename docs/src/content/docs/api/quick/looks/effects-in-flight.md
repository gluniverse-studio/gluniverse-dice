---
title: Play an effect while a die rolls
description: Start an effect when a die is thrown or each time it hits something, like a trail or sparks.
---

By default, the effect of a line plays when the die has finished rolling. Give a line `moment: 'throw'` to start the effect when the die is thrown, or `moment: 'collide'` to play it each time the die hits something while it rolls. Players see these lines in their settings, like any line.

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXDefaults([
        // an outline on the fire dice, from the moment they are thrown
        { diceType: '*', role: 'fire', onResult: ['*'], moment: 'throw', specialEffect: 'PlayAnimationOutline' },
        // an impact on every hit of a d20
        { diceType: 'd20', onResult: ['*'], moment: 'collide', specialEffect: 'PlayAnimationImpact' }
    ]);
});
```

## Next steps

- For a trail, write your own effect class: in its `render()`, read `this.dicemesh.parent.position` each frame, and set `this.destroyed = true` when it is done.
- When the effect plays on a hit, `this.hit` gives what the die hit, the contact point and how hard: `{ kind, other, position, strength }`.
- `"*"` matches any die in `diceType` and any result in `onResult`. `role` limits the line to the dice of a role.
- These effects don't delay the chat message.

## Full documentation

- [Special Effects API: Effects while the dice roll](/foundryvtt-dice-so-nice/api/sfx/#effects-while-the-dice-roll)
- [Special Effects API: An effect that follows its die](/foundryvtt-dice-so-nice/api/sfx/#an-effect-that-follows-its-die)
