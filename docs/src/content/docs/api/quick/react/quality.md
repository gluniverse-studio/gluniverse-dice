---
title: Change the display quality
description: Lower or raise the display quality of a client for the session, without a reload and without changing the player's settings.
---

`game.dice3d.setQuality` changes the display quality of this client until the next reload. Nothing is saved: the settings of the player stay as they are. `game.dice3d.getQuality` reads the quality in use.

This example gives the low quality to the players who turn on a setting of your module, from the start of the game.

```javascript
Hooks.once('diceSoNiceInit', (dice3d) => {
    if (game.settings.get('my-module', 'lightDice')) dice3d.setQuality('low');
});
```

## Next steps

- `setQuality` takes `'low'`, `'medium'` or `'high'`, an object with some settings to change, or `null` to go back to the player's settings.
- Called later in the game, it waits until the dice that are rolling have finished.
- If your module changes the quality on its own, for example when the game runs slowly, check `getQuality().temporary`: it turns false when the player saves a quality of their own, and your module should then leave it alone.
- When `getQuality().automatic` is true, the player selected Automatic: Dice So Nice already lowers the quality when their dice are not smooth.

## Full documentation

- [Display Quality](/foundryvtt-dice-so-nice/api/quality/)
