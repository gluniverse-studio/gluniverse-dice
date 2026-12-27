---
title: Physics Roll Resolver
description: Throw the dice of a roll in the physics engine before it is evaluated, and use the faces they land on as its results.
---

When the GM allows it, players can replace Foundry's random number generator with the physics engine of Dice So Nice! for their rolls (see the [user guide](/foundryvtt-dice-so-nice/guide/physics-roll-resolver/)). It is a Foundry fulfillment method, written with `game.dice3d.physicsThrow`. Your package can use it too, to roll with the physics engine or to write a fulfillment method of its own.

## Throwing a roll before it is evaluated

```javascript
/**
 * Throw the dice of a roll in the physics engine before it is evaluated, on this client only.
 * The dice are simulated and the faces they land on are read. Nothing is shown.
 *
 * @param {Roll|PoolTerm} roll - A Roll, or a PoolTerm of rolls,
 *        that is not evaluated yet.
 * @returns {DiceThrow} The throw, with results and add(term, count).
 */
const thrown = game.dice3d.physicsThrow(roll);
```

- Nobody sees this throw, and nothing moves on the table. Once the roll is evaluated, its dice are shown like the dice of any roll: by its chat message, or with [`showForRoll`](/foundryvtt-dice-so-nice/api/roll/#using-the-fvtt-roll-class) or [`animateRoll`](/foundryvtt-dice-so-nice/api/roll/#animating-a-roll-without-a-chat-message).
- Only the dice of [fair shapes](/foundryvtt-dice-so-nice/guide/physics-roll-resolver/#dice-that-keep-foundrys-results) are thrown, with the standard shape of their type, whatever their appearance.
- If the roll was already thrown (by your package or by a hand throw of persistent dice), `physicsThrow` returns that throw.
- It works whether the GM enabled **Allow the 3D physics roll resolver** or not. That setting only adds the Dice So Nice! fulfillment method.
- The Dice So Nice! fulfillment method is not used for a roll evaluated with `roll.evaluate({ allowInteractive: false })`, or while `game.dice3d.messageHookDisabled` is set on the client that rolls.

## Reading the faces

`thrown.results` is a promise of a `Map` from each dice term of `roll.dice` to the results its dice landed on, in the order of the term's results. A d100 gives its value, from 1 to 100.

- A term whose shape is not fair has `null`. Foundry decides it.
- A term that was not thrown has `null`, like the d6 of `(1d4)d6`, whose number of dice is not known before the evaluation.
- The values of a term stop at **Max Number of Dice**. The dice over it are not thrown.
- The promise gives `null` when this client throws nothing: 3D dice off or not ready yet, the browser tab hidden, no die of a fair shape in the roll. Foundry then rolls the dice as usual.

Foundry keeps the results a term already has when the roll is evaluated, so put the faces in `term.results` before you evaluate it.

## Throwing more dice

```javascript
/**
 * Throw more dice of a term
 *
 * @param {DiceTerm} term - A dice term of the roll.
 * @param {number} count - How many results (default: 1).
 * @returns {Promise<number[]|null>} The results read, null when none were read.
 */
thrown.add(term, count);
```

A resolver uses it for the results Foundry asks for during the evaluation: an explosion, a reroll, a term whose number of dice was not known. Each call is a throw of its own: the new dice do not meet the earlier ones. It gives `null` for a shape that is not fair and over **Max Number of Dice**.
