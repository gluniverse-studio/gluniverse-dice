---
title: Show a live die
description: Show a die the player can turn, in your own window.
---

`game.dice3d.createDiePreview` draws a die in an element of your window. The player turns it by dragging it, and it turns slowly on its own until then. The die looks like the dice of the player on the board.

```javascript
const preview = await game.dice3d.createDiePreview(element, 'd20', { global: { colorset: 'my-colorful-theme' } });
await preview?.update('d20', { global: { colorset: 'another-theme' } });
preview?.dispose();
```

## Next steps

- Give the element a width and a height: the die is drawn at its size.
- Call `dispose()` when your window closes.
- It returns `null` when the player hides the 3D dice.

## Full documentation

- [Showing a live die](/foundryvtt-dice-so-nice/api/customization/#showing-a-live-die)
