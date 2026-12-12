---
title: Physics Roll Resolver
description: Throw the 3D dice of a roll before it is evaluated, and use the faces they land on as its results.
---

When the GM allows it, players can replace Foundry's random number generator with the physics engine of Dice So Nice! for their rolls (see the [user guide](/foundryvtt-dice-so-nice/guide/physics-roll-resolver/)). It is a Foundry fulfillment method, written with `game.dice3d.physicsThrow`. Your package can use it too, to roll by throwing the dice or to write a fulfillment method of its own.

## Throwing a roll before it is evaluated

```javascript
/**
 * Throw the 3D dice of a roll before it is evaluated, on this client only.
 * The dice are simulated and the faces they land on are read. Nothing is shown until play() is called.
 *
 * @param {Roll} roll - A Roll that is not evaluated yet.
 * @param {ChatMessage|Object} messageData - Only author (a User or its ID), speaker and the launch flag
 *        (flags["dice-so-nice"].launch) are read (default: the current user, no speaker).
 * @returns {DiceThrow} The throw, with results, add(term, count) and play().
 */
const thrown = game.dice3d.physicsThrow(roll, messageData);
```

- The dice have the appearance they would have in a chat message of this author and speaker, so pass the same message data to `physicsThrow` and to the chat message.
- Only the dice of [fair shapes](/foundryvtt-dice-so-nice/guide/physics-roll-resolver/#dice-that-keep-foundrys-results) are read. The other dice are thrown with them, then turned to the results the roll gives them.
- It fires [`diceSoNiceRollStart`](/foundryvtt-dice-so-nice/api/hooks/#dicesonicerollstart) with a `null` message ID. A listener that sets `context.blind` or swaps the roll (`context.dsnRoll`, another `context.roll`) stops the throw.
- It does not know the chat mode. For a blind roll, do not call `physicsThrow`, or the player who rolls would see the faces.
- Once the roll is evaluated and posted, this client does not throw its dice again and shows the chat message when they have finished rolling. The other clients throw them as usual.
- If the roll was already thrown (by your package or by a hand throw of persistent dice) and its dice were not shown yet, `physicsThrow` returns that throw.
- It works whether the GM enabled **Allow the 3D physics roll resolver** or not. That setting only adds the Dice So Nice! fulfillment method.

## Reading the faces

`thrown.results` is a promise of a `Map` from each dice term of `roll.dice` to the results its dice landed on, in the order of the term's results. A d100 gives its value, from 1 to 100.

- A term whose shape is not fair has `null`. Foundry decides it.
- A term that was not thrown has `null`, like the d6 of `(1d4)d6`, whose number of dice is not known before the evaluation.
- The values of a term stop at **Max Number of Dice**. The dice over it are not thrown.
- The promise gives `null` when this client throws nothing: 3D dice off, the browser tab hidden, the throw stopped by `context.blind` or by a roll swapped by a module, too many rolls waiting to be animated. Foundry then rolls the dice as usual, `play()` gives `false` at once, and the chat message throws its dice on this client as usual.

Foundry keeps the results a term already has when the roll is evaluated, so put the faces in `term.results` before you evaluate it.

## Throwing more dice

```javascript
/**
 * Throw more dice of a term on the same table, while the throw waits for play()
 *
 * @param {DiceTerm} term - A dice term of the roll.
 * @param {number} count - How many results (default: 1).
 * @returns {Promise<number[]|null>} The results read, null when none were read.
 */
thrown.add(term, count);
```

A resolver uses it for the results Foundry asks for during the evaluation: an explosion, a reroll, a term whose number of dice was not known. The new dice are shown after the earlier ones, on the same table. It gives `null` for a shape that is not fair, over **Max Number of Dice**, and after `play()`.

## Showing the dice

```javascript
/**
 * Show the dice, turned to the results of the evaluated roll
 *
 * @returns {Promise<boolean>} Resolved when the dice have finished rolling: true if they were shown, false if not.
 */
thrown.play();
```

- Call it once the roll is evaluated. A die whose result differs from the face it landed on is turned, the results that have no die yet get one, then the dice are shown.
- Calling it again returns the same promise.
- Always call it, even when you did not use the faces or when the evaluation failed. Until then, no other dice are shown on this client.
