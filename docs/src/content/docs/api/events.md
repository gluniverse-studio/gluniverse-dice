---
title: Events API
description: API for reacting when a die spawns, hits something, finishes rolling, is clicked or leaves the board in Dice So Nice.
---

Dice So Nice will trigger 5 types of events.
- When a dice spawn
- When a die hits another die, the table, the edge of the roll area or a tabletop object
- When a dice finishes rolling
- When a dice is clicked
- When a die leaves the board

They are triggered for the dice thrown for a roll and for persistent dice.

## The dice of your dice system

To register callback events for your own dice, you need to add a listener on your DiceSystem. You only get the events of the dice of your system.

```js
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const myDSNSystem = new DiceSystem(
        'my-dice-system',
        'My Dice System',
        'default',
        'My Name'
    );
    dice3d.addSystem(myDSNSystem);

    myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.SPAWN, (event) => {
        console.log(event.dice);
    });

    myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.COLLIDE, (event) => {
        console.log(event.dice, event.kind, event.strength);
    });

    myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.RESULT, (event) => {
        console.log(event.dice);
    });

    myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.CLICK, (event) => {
        console.log(event.dice);
        console.log(event.position);
    });

    myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.DESPAWN, (event) => {
        console.log(event.dice);
    });
});
```

`event.dice` is the three.js mesh of the die. A click event also has the `position` of the click, and a hit has the fields described in [Hits](#hits).

You can remove a listener by using the `.off` method

```js
myDSNSystem.off(DiceSystem.DICE_EVENT_TYPE.SPAWN, myListenerCallback);
```

## Any die

To react to every die on the board, whatever its dice system, use the hooks. Each hook gets the same event as the dice system of the die.

| Event | Hook |
|-------|------|
| `SPAWN` | `diceSoNiceDiceSpawn` |
| `COLLIDE` | `diceSoNiceDiceCollide` |
| `RESULT` | `diceSoNiceDiceResult` |
| `CLICK` | `diceSoNiceDiceClick` |
| `DESPAWN` | `diceSoNiceDiceDespawn` |

```js
Hooks.on('diceSoNiceDiceResult', (event) => {
    console.log(event.dice);
});
```

## Hits

A `COLLIDE` event is triggered each time a die hits something, while it rolls or when a die on the table is moved or dropped. It has the following attributes:
- **dice** is the die
- **kind** is what the die hit: `"dice"`, `"table"`, `"wall"` (the edge of the roll area) or `"object"` (a [tabletop object](/foundryvtt-dice-so-nice/api/tabletop-objects/))
- **other** is the other die for a hit between two dice, the `TabletopObject` for a hit on a tabletop object, `null` otherwise
- **position** is the contact point in the 3D scene, a three.js `Vector3`
- **strength** is how hard the hit was, from 0 to 1. A hit that sounds loud is a strong hit

```js
Hooks.on('diceSoNiceDiceCollide', ({ dice, kind, other, position, strength }) => {
    if (kind === 'dice' && strength > 0.8)
        console.log('Two dice crashed into each other at', position);
});
```

A hit between two dice calls the hook once, with both dice. A dice system gets one event for each of its dice, with its own die as `dice`.

:::note
Each player's computer simulates its own throw, so the hits are different on each screen. Hits are only computed when someone listens to them: remove your listener with `Hooks.off` or `.off` when you no longer need it.
:::

## Cleaning up when a die leaves

The `DESPAWN` event is triggered once per die: when the dice are cleared, at the end of their fade out, when a persistent die is removed, and when the board is rebuilt (a window resize, a change of display quality). After a rebuild, persistent dice come back as new dice, with a `SPAWN` event. Use `DESPAWN` to forget what you stored for a die:

```js
const hits = new Map();

myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.COLLIDE, ({ dice }) => {
    hits.set(dice.id, (hits.get(dice.id) ?? 0) + 1);
});

myDSNSystem.on(DiceSystem.DICE_EVENT_TYPE.DESPAWN, ({ dice }) => {
    hits.delete(dice.id);
});
```

To play an effect when a die is thrown or when it hits something, you don't need events: an effect line can do it, see [Effects while the dice roll](/foundryvtt-dice-so-nice/api/sfx/#effects-while-the-dice-roll).
