---
title: Show a live die
description: Show a die the player can turn, in your own window.
---

`game.dice3d.createDiePreview` draws a die in an element of your window. The player can turn it by dragging it. The die looks like the dice of the player on the board, and the fields your look omits come from the global look of the player.

```javascript
const preview = await game.dice3d.createDiePreview(element, 'd20', { global: { colorset: 'my-colorful-theme' } });
await preview?.update('d20', { global: { colorset: 'another-theme' } });
preview?.dispose();
```

## Next steps

- The die is drawn at the size of the element, so the element needs a width and a height.
- Call `dispose()` when your window is closed.
- It returns `null` when the player hides the 3D dice.

## Full documentation

- [Showing a live die](/foundryvtt-dice-so-nice/api/customization/#showing-a-live-die)
