---
title: Choose where the dice come from
description: Throw the dice of a roll from a place on the table, in a direction and as hard as you want, the same way on every screen.
---

By default, the dice of a roll enter from a random edge of the table. Set the `dice-so-nice.launch` flag on the chat message to choose where they come from, which way they head and how hard they are thrown. Every player sees the dice leave the same way on their own screen.

```javascript
// the dice of every roll come from the lower right of the table, where a creature stands
Hooks.on('preCreateChatMessage', (message) => {
    if (!message.isRoll) return;
    message.updateSource({ 'flags.dice-so-nice.launch': { from: { x: 1, y: 0.8 }, strength: 1.3 } });
});
```

The three fields are optional:
- **from** is where the dice enter the table: `x` goes from 0 (left edge) to 1 (right edge), `y` from 0 (top edge) to 1 (bottom edge). Without it, the dice enter from the edge behind them.
- **direction** is the way they head, in the same units. To aim at a point, pass its difference with `from`. Without it, the dice head from `from` towards the center of the table, or in a direction Dice So Nice! picks when there is no `from`.
- **strength** is how hard they are thrown: 1 is a usual throw. Without it, Dice So Nice! picks one.

```javascript
// a throw made with the mouse: the release point, the direction of the gesture and its speed
let roll = await new Roll('2d6').evaluate();
await roll.toMessage({
    flags: { 'dice-so-nice': { launch: { from: { x: 0.2, y: 0.9 }, direction: { x: 1, y: -1 }, strength: 2 } } }
});
```

:::note
Each screen simulates its own throw: the dice leave from the same place in the same direction, but they don't follow the same path. They always land on the results of the roll.
:::

## Next steps

- Positions are relative to the area where the dice roll, so a launch works with any window size and any rollable area.
- `game.dice3d.getAreaPosition({ x, y })` turns a point of the screen, in CSS pixels, into a position of the area.
- The throwing force each player picked in their settings still applies on their screen.
- With `animateRoll`, put the flag in the message data.

## Full documentation

- [Choosing where the dice come from](/foundryvtt-dice-so-nice/api/roll/#choosing-where-the-dice-come-from)
