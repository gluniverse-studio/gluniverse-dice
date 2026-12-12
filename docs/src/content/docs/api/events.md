---
title: Events API
description: API for reacting when a die spawns, hits something, finishes rolling, is clicked or leaves the board in Dice So Nice, and at each frame.
---

Dice So Nice will trigger 6 types of events.
- When a die spawns
- When a die hits another die, the table, the edge of the roll area or a tabletop object
- When a die finishes rolling
- When a die is clicked
- When a die leaves the board
- Before each frame, for every die on the board, see [Every frame](#every-frame)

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

Every event has the following attributes:
- **dice** is the three.js mesh of the die
- **type** is the die type, ex: `"d20"`
- **result** is the result of the die, ex: `17`. Dice So Nice knows it before the throw, so you already have it when the die spawns. A die thrown by the [physics roll resolver](/foundryvtt-dice-so-nice/api/physics-roll-resolver/) is read before it is shown, so you also have its result when it spawns
- **role** is the [role](/foundryvtt-dice-so-nice/api/roles/) of the die, `"basic"` for a die without a role

A click event also has the `position` of the click, a frame event the `delta`, and a hit has the fields described in [Hits](#hits).

The result is the one of the roll, not the label of a face: a die with symbols gives the number behind the symbol, a fate die gives -1, 0 or 1, and a d4 gives its result whether its numbers are read at the top or at the bottom. Note that:
- A d100 is thrown as two dice. The tens die has the type `"d100"` and the tens digit, the units die has the type `"d10"` and the units digit: a 73 gives 7 and 3, a 100 gives 0 and 0.
- A ghost die, from a roll the player is not allowed to see, has no result: `null`.
- A persistent die has a result while it is thrown and in its `RESULT` event. The rest of the time it is `null`, because on the table it can be moved or knocked over.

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
| `FRAME` | `diceSoNiceDiceFrame` |

```js
Hooks.on('diceSoNiceDiceResult', ({ dice, type, result }) => {
    if (type === 'd20' && result === 20)
        console.log('A natural 20!', dice);
});
```

## The die object

On top of the three.js mesh, each die on the board has a `die` attribute, `event.dice.die`, with what Dice So Nice knows about the die:
- **type**, **result** and **role**, the same as in the events
- **onBoard** is `true` from the `SPAWN` event of the die to its `DESPAWN` event
- **isolateMaterial()** gives the die its own copy of its material, to change this die only. See [Values for each die](/foundryvtt-dice-so-nice/api/materials/#values-for-each-die)
- **appearance** is the look of the die as it was drawn, see below

It is useful where you only have the mesh, like in a [special effect](/foundryvtt-dice-so-nice/api/sfx/#add-a-new-type-of-special-effect): `this.dicemesh.die.result`.

### The look of a die

`appearance` has the fields of the [appearance of a roll](/foundryvtt-dice-so-nice/api/customization/#specifying-a-custom-appearance), with the values used for this die: `colorset`, `system`, `foreground`, `background`, `outline`, `outlineWidth`, `edge`, `texture`, `material`, `labelInk` and `font`. It also has `materialSettings`, the [settings of its material](/foundryvtt-dice-so-nice/api/materials/#settings), and `labelInkSettings`, the [settings of its ink](/foundryvtt-dice-so-nice/api/inks/#settings).

```js
// sparks in the color of the die that rolled a 20
Hooks.on('diceSoNiceDiceResult', ({ dice, result }) => {
    if (result === 20)
        mySparks(dice, dice.die.appearance.background);
});
```

If the theme has several colors, you get the one of this die. A die of the Dice Library also has `libraryDieId` and `libraryDieOwner`, and the colors are the ones of the die, not of its faces. A die using a [3D model](/foundryvtt-dice-so-nice/api/3d-models/) only has `colorset` and `system`.

It returns a copy, changing it does not change the die.

Dice So Nice stops rendering when the dice are at rest. A change you make to a die in an event, or right after it, is shown immediately. A change made later, like after a dialog, from a timer or from another hook, is only shown the next time Dice So Nice renders the board, for example when a die moves.

## Hits

A `COLLIDE` event is triggered each time a die hits something, while it rolls or when a die on the table is moved or dropped. It has the following attributes:
- **dice** is the three.js mesh of the die, with its **type**, **result** and **role** like in every event
- **kind** is what the die hit: `"dice"`, `"table"`, `"wall"` (the edge of the roll area) or `"object"` (a [tabletop object](/foundryvtt-dice-so-nice/api/tabletop-objects/))
- **other** is the other die for a hit between two dice, the `TabletopObject` for a hit on a tabletop object, `null` otherwise
- **position** is the contact point in the 3D scene, a three.js `Vector3`
- **strength** is how hard the hit was, from 0 to 1. A hit that sounds loud is a strong hit
- **delay** is how late the hit is shown, in seconds, ex: `0.017`. On a slow computer, one frame can show several hits at once, some of them late. Dice So Nice skips its own effects for a hit with a delay above 1/15 s, because the die has already moved away from where it hit

```js
Hooks.on('diceSoNiceDiceCollide', ({ dice, kind, other, position, strength }) => {
    if (kind === 'dice' && strength > 0.8)
        console.log('Two dice crashed into each other at', position);
});
```

A hit between two dice calls the hook once, with both dice. A dice system gets one event for each of its dice, with its own die as `dice`.

:::note
Each player's computer simulates its own throw, so the hits are different on each screen. Hits are only computed when someone listens to them, and for a throw it is decided when the dice are thrown: a listener added while the dice roll gets the hits of the next throw. Remove your listener with `Hooks.off` or `.off` when you no longer need it.
:::

## Cleaning up when a die leaves

The `DESPAWN` event is triggered once per die. If you store data for a die, like the hit count in the example below, this is where you delete it. The event is triggered when the dice are cleared, at the end of their fade out, when a persistent die is removed, and when the board is rebuilt (a window resize, a change of display quality). After a rebuild, persistent dice come back as new meshes, with a new `id` and a `SPAWN` event. Their `die` is new too, on the material of their look: if you gave them values of their own, set them again in the `SPAWN` event.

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

## Every frame

The `FRAME` event is triggered for each die on the board, before each frame Dice So Nice renders. Its `delta` is the time in seconds since the last frame event. Here the d20s on the board slowly change color, each one on its own material:

```js
const hues = new Map();

Hooks.on('diceSoNiceDiceFrame', ({ dice, type, delta }) => {
    if (type !== 'd20') return;
    const hue = ((hues.get(dice.id) ?? 0) + delta / 5) % 1;
    hues.set(dice.id, hue);
    dice.die.isolateMaterial().color.setHSL(hue, 0.8, 0.6);
});

Hooks.on('diceSoNiceDiceDespawn', ({ dice }) => hues.delete(dice.id));
```

:::note
Your listener is called for every die at every frame: keep it short, and remove it with `Hooks.off` or `.off` when you no longer need it. Frame events are only triggered while someone listens to them. When the dice are at rest, Dice So Nice can stop rendering and the frames stop too: call `setAnimated()` on your dice system or your material to keep them coming.
:::
