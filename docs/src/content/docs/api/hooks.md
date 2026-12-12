---
title: Hooks
description: Hooks called by Dice So Nice to help integrate it into your own system or module.
---

There are various hooks called by 'Dice So Nice' to help you integrate it into your own system/module.
## diceSoNiceReady
Called once the module is ready to listen to new rolls and display 3D animations.
* `dice3d`: Main class, instantiated and ready to use.
```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    //...
});
```
## diceSoNiceInit
Called at the start of the module initialization process.
* `dice3d`: Main class, instantiated but not ready yet.
```javascript
Hooks.once('diceSoNiceInit', (dice3d) => {
    //...
});
```
## diceSoNiceMessagePreProcess


Called for every new chat message, and for every update that adds rolls, when DsN decides whether to animate it. Use this hook to force or suppress the 3D animation.

* `messageId`: ID of the message detected by Dice So Nice.
* `interception`: Mutable object `{ willTrigger3DRoll: boolean }`. Flip the boolean to force or suppress the 3D animation.

Fires **before** `diceSoNiceMessageProcessed`.

```js
Hooks.on('diceSoNiceMessagePreProcess', (messageId, interception) => {
    // Suppress 3D animation for this message
    interception.willTrigger3DRoll = false;
});
```

:::tip[Migration from diceSoNiceMessageProcessed]
If your module currently mutates `interception.willTrigger3DRoll` inside a `diceSoNiceMessageProcessed` listener, rename the hook string:

```diff
- Hooks.on('diceSoNiceMessageProcessed', (messageId, interception) => {
+ Hooks.on('diceSoNiceMessagePreProcess', (messageId, interception) => {
      interception.willTrigger3DRoll = false;
  });
```

During the v6 grace period, mutation from `diceSoNiceMessageProcessed` still works but triggers a deprecation warning (since: 6.0.0, until: 7.0.0).
:::

## diceSoNiceMessageProcessed

Called after `diceSoNiceMessagePreProcess`. By the time this hook fires, the `willTrigger3DRoll` value is final.

* `messageId`: ID of the message detected by Dice So Nice.
* `interception`: Object `{ willTrigger3DRoll: boolean }` - the value is now read-only by convention. Use `diceSoNiceMessagePreProcess` if you need to change it.

```js
Hooks.on('diceSoNiceMessageProcessed', (messageId, interception) => {
    if (interception.willTrigger3DRoll) {
        // Wait for the animation to complete before revealing content
        game.dice3d.waitFor3DAnimationByMessageID(messageId);
    }
});
```

:::caution[Deprecation]
Mutating `interception.willTrigger3DRoll` in this hook is deprecated since v6.0.0 and will be removed in v7.0.0. Migrate to `diceSoNiceMessagePreProcess`.
:::
## diceSoNiceRollStart
Called when a 3D roll starts from the hook of the Chat message or when showForRoll is called directly from the API.

A roll started directly from the API is never followed by `diceSoNiceRollComplete`. To know when it ends, wait for the promise returned by [`showForRoll`](/foundryvtt-dice-so-nice/api/roll/#using-the-fvtt-roll-class) or [`animateRoll`](/foundryvtt-dice-so-nice/api/roll/#animating-a-roll-without-a-chat-message).

With `animateRoll`, the hook fires once on each client that shows the dice, and `context.roll` is the whole roll. For a chat roll, it fires once per group of dice thrown together, and `context.roll` only holds the dice of that group.

A roll thrown with [`physicsThrow`](/foundryvtt-dice-so-nice/api/physics-roll-resolver/), like the Dice So Nice! fulfillment method does, fires it once when its dice are thrown, with a `null` message ID. The roll is not evaluated yet, so `context.roll` has no results. Its chat message does not fire it again on that client. If you set `context.blind` or `context.dsnRoll` there, or replace `context.roll`, Foundry's random results are kept. The chat message then fires the hook again and throws its dice as usual.

* `messageId`: ID of the message that triggered the roll, or `null` if the API was called
* `context`: The data needed to show the roll. Any change made to this object will be used in the roll animation.
  * **roll:** An instance of Roll class to show 3D dice animation
  * **user:** The user who made the roll (game.user by default).
  * **users:** List of users or userId who can see the roll, leave it empty if everyone can see. Only used by `showForRoll` with `synchronize`.
  * **blind:** If the roll is blind for the current user
```javascript
Hooks.on('diceSoNiceRollStart', (messageId, context) => {
    //...
});
```
## diceSoNiceRollComplete
Called only when a roll complete after being caught in a Chat message. This hook is therefore not called by using the Roll API. If you need to detect when a Roll is complete while using the Roll class, you can wait for the Promise to resolve.
* `messageId`: ID of the message that triggered the roll.
* `companionIds`: Array of [companion message](/foundryvtt-dice-so-nice/api/companion-messages/) IDs that were revealed with this roll. Empty array if no companions were linked.
```javascript
Hooks.on('diceSoNiceRollComplete', (messageId, companionIds) => {
    //...
});
```
## diceSoNiceTrayChanged
Called when the [dice tray](/foundryvtt-dice-so-nice/api/dice-tray/#reading-the-tray) of this screen is moved, resized, changed, added or removed. While the player drags it, the hook is called on each step. It is not called when a tray set to **Shown while dice roll** shows and hides.
* `tray`: what `game.dice3d.getTray()` returns, `null` when there is no tray
```javascript
Hooks.on('diceSoNiceTrayChanged', (tray) => {
    //...
});
```
## Dice events
Called for every die on the board, whatever its dice system, thrown or persistent. Each hook gets an event object with the die, its type, its result and its role, see the [Events API](/foundryvtt-dice-so-nice/api/events/#any-die).
* `diceSoNiceDiceSpawn`: a die appears on the board.
* `diceSoNiceDiceCollide`: a die hits another die, the table, the edge of the roll area or a tabletop object. See [Hits](/foundryvtt-dice-so-nice/api/events/#hits).
* `diceSoNiceDiceResult`: a die finishes rolling.
* `diceSoNiceDiceClick`: a die is clicked.
* `diceSoNiceDiceDespawn`: a die leaves the board.
* `diceSoNiceDiceFrame`: before each frame Dice So Nice renders, for each die on the board. See [Every frame](/foundryvtt-dice-so-nice/api/events/#every-frame).
```javascript
Hooks.on('diceSoNiceDiceSpawn', (event) => {
    console.log(event.dice);
});
```
