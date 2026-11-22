---
title: Show a picture of a die
description: Get an image of a die in any look, to show it in your own window.
---

`game.dice3d.renderDieImage` draws one die and gives you its picture as a data URL, ready for an `<img>`. The die looks like the dice of the player on the board, and the fields you omit come from the global appearance of the player.

```javascript
const img = document.createElement('img');
const url = await game.dice3d.renderDieImage('d20', { global: { colorset: 'my-colorful-theme' } }, { size: 128 });
img.src = url ?? '';
```

## Next steps

- The look has the shape of a player appearance: a `global` part and optional parts per die type, with `colorset`, `material`, `diceColor`...
- It returns `null` when the player hides the 3D dice.
- The pictures are drawn one at a time and never while dice are rolling, so during a roll the promise waits for its end.

## Full documentation

- [Getting a picture of a die](/foundryvtt-dice-so-nice/api/customization/#getting-a-picture-of-a-die)
