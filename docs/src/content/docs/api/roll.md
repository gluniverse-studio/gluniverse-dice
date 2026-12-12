---
title: Roll API
description: API reference for triggering 3D dice animations programmatically using the Roll class or custom roll systems.
---

> **If you are trying to integrate Dice So Nice! into your system or module, please read the following paragraph carefully. You probably don't need to use the API!**

Once enabled, Dice So Nice! intercepts new chat messages and checks `chatMessage.isRoll` (which returns true when the message's `rolls` array has entries). When a roll is detected, Dice So Nice! hides the chat message and displays a 3D animation using the roll data attached to the message.

This solves the majority of the cases related to the roll visualization when vanilla foundry is used.

**[You can find the documentation for this type of integration here (Recommended)](/foundryvtt-dice-so-nice/api/integration/)**

Customized Systems and Modules, however, may implement differently the way the roll is resolved. Therefore they may not want to rely on a single Chat message being rendered, or they may not even use the `Roll` class entirely, favoring custom random strategies for calculating the result.

In this case, 'Dice so Nice' exposes APIs to trigger the animation and have a notification when finished.

## Animating a roll without a chat message
When a roll never becomes a chat message (a reroll inside an existing chat message, a saving throw stored in the flags of a message...), use `game.dice3d.animateRoll`. It works like `roll.toMessage(messageData, { messageMode })`, but instead of creating a message, it sends the roll to every connected client. Each client then applies the same rules as for a chat roll (secret rolls, ghost dice, hidden NPC rolls, the dice appearance, etc.).
```javascript
/**
 * Animate the 3D dice of a roll without a chat message, on every connected client.
 *
 * @param {Roll} roll - An evaluated Roll.
 * @param {ChatMessage|Object} messageData - A chat message or plain data.
 *        Only author, speaker, whisper, blind and the launch flag are read.
 * @param {Object} options - { messageMode }: a chat message mode
 *        ("public", "gm", "blind", "self"...).
 * @returns {Promise<boolean>} true if the dice were shown on this client.
 */
game.dice3d.animateRoll(roll, messageData, { messageMode });
```
* `author` is the current user by default. Pass a `speaker` so the NPC and character owner settings apply.
* Without `messageMode`, a chat message or data with its own `whisper` or `blind` keeps them. Other data takes the current chat mode of the user, similar to `toMessage`. A `messageMode` is applied on top of them, like core's `applyMode`.
* The promise resolves when the animation ends on this client. `false` only means this client did not show the dice: other clients may still show them.
* A [`dice-so-nice.launch` flag](#choosing-where-the-dice-come-from) in the message data chooses where the dice come from.

```javascript
// a reroll made from a chat message, shown to the users who can see that message
const message = game.messages.get(messageId);
const roll = await new Roll("1d20 + 5").evaluate();
await game.dice3d.animateRoll(roll, message);
```

`animateRoll` fires `diceSoNiceRollStart` with a `null` message ID on each client that shows the dice. It never fires `diceSoNiceRollComplete`: wait for the promise instead.

## Using the FVTT Roll class
If you need more control, use the low-level `game.dice3d.showForRoll` method: you decide who sees what, and every client plays the same animation.
```javascript
/**
 * Show the 3D Dice animation for the Roll made by the User.
 *
 * @param {Roll} roll - Roll instance to animate.
 * @param {User} user - Who made the roll (default: game.user).
 * @param {Boolean} synchronize - Show to other players
 *        (default: false).
 * @param {Array} whisper - Users/IDs who can see the roll,
 *        null for everyone (default: null).
 * @param {Boolean} blind - Blind for current user
 *        (default: false).
 * @param {String} chatMessageID - Chat message this roll
 *        belongs to (default: null).
 * @param {Object} speaker - ChatSpeakerData object. Needed
 *        to hide NPC rolls when GM enables that setting.
 * @param {Object} options - { ghost: false, secret: false }
 * @returns {Promise<boolean>} true if animation displayed.
 */
game.dice3d.showForRoll(
    roll,
    user,
    synchronize,
    whisper,
    blind,
    chatMessageID,
    speaker,
    { ghost: false, secret: false }
);
```
`game.dice3d.showForRoll` returns a promise that resolves when the animation ends. The resolved value is a boolean indicating whether the animation was displayed.

The `synchronize` parameter, when set to true, sends a socket event to start the animation on every client that needs it.

The ChatSpeakerData schema can be [found here](https://foundryvtt.com/api/interfaces/foundry.documents.types.ChatSpeakerData.html).

## Declaring Roll properties with `getDSNProperties`

Systems often hold semantic information about a roll on their own `Roll` subclass rather than on the individual dice terms, sometimes nested inside pools or grouped sub-rolls. `getDSNProperties()` is a declarative hook a Roll class can implement to tell Dice So Nice! where to read those properties, so DsN never has to hardcode system-specific knowledge.

Implement it as a non-static instance method that returns an object. Each key names a property Dice So Nice! understands, and each value is a property path resolved against the roll instance with `foundry.utils.getProperty`.

```javascript
class MyRoll extends Roll {
    getDSNProperties() {
        return {
            role: "options.damageType"
        };
    }
}
```

When Dice So Nice! processes a roll, it walks the roll tree before flattening it, descending into pool terms, function terms and parentheticals. At each roll scope it calls `getDSNProperties()` and resolves every declared path against that scope, then applies the result to the dice that belong to that scope. Because resolution happens per scope, a roll made of several sub-rolls (for example several damage instances of different types) resolves each property to the right dice with no extra bookkeeping on your side.

There is nothing to register. Dice So Nice! discovers the method via `roll.getDSNProperties?.()` at parse time on the rolling client, where your system's classes are always loaded. A class that does not implement it is unaffected and keeps using DsN's default detection.

### Supported properties

| Key | Value | Description |
|-----|-------|-------------|
| `role` | path to a string | The [dice role](/foundryvtt-dice-so-nice/api/roles/) id of the dice in that scope (`"fire"`, `"hope"`...). |

Only `role` is read today. The return value is an object on purpose so the convention can grow: declare only the keys you support, and Dice So Nice! ignores any key it does not yet understand. Returning an unknown key now is harmless and forward-compatible.

### `role`

Resolve the path to the role id Dice So Nice! should use for the roll's dice (for example `"fire"` or `"hope"`). The path is resolved at each roll scope, so a value that lives on a sub-roll lands on that sub-roll's own dice.

Declaring `role` is an opt-out. Once a roll's class declares it, Dice So Nice! stops reading `.options.type` and `options.flavor` fields for that roll's dice entirely, even when the declared path resolves to nothing. Modifier detectors still apply to dice without a role.

It only decides which role id is detected. The GM's Dice Roles table, the player's own role appearance and any defaults registered with `addRole` still decide the final appearance for that id. See [Appearance resolution](/foundryvtt-dice-so-nice/api/roles/#appearance-resolution) for the full resolution chain.

## Using a custom Roll system
If the `Roll` class is not used, you can alternatively call the `game.dice3d.show` method.
```javascript
/**
 * Show the 3D Dice animation based on data configuration made by the User.
 *
 * @param data:  data containing the formula and the result to show in the 3D animation.
 * @param user: the user who made the roll (game.user by default).
 * @param synchronize: if the animation needs to be shown to other players. Default: false
 * @param whisper: list of users or userId who can see the roll,
 *        leave it empty if everyone can see.
 * @param blind if the roll is blind for the current user
 * @returns {Promise<boolean>} when resolved true if the animation was displayed,
 *          false if not.
 */
game.dice3d.show(data, user, synchronize, whisper, blind);
```

Passing a JSON configuration data like so:
d20 (7) + dc (T) + d100 (59)
```javascript
const data = {
    throws: [
        {
            dice: [
                {
                    result: 7,
                    resultLabel: 7,
                    type: 'd20',
                    vectors: [],
                    options: {}
                },
                {
                    result: 0,
                    resultLabel: 'T',
                    type: 'dc',
                    vectors: [],
                    options: {}
                },
                {
                    resultLabel: 50,
                    compositeResult: 59,
                    compositeType: 'd100',
                    result: 5,
                    type: 'd100',
                    vectors: [],
                    options: {}
                },
                {
                    resultLabel: 9,
                    compositeResult: 59,
                    compositeType: 'd100',
                    result: 9,
                    type: 'd10',
                    vectors: [],
                    options: {}
                }
            ]
        }
    ]
};
game.dice3d.show(data).then((displayed) => {
    // do your stuff after the animation
});
```

## Choosing where the dice come from

By default, the dice of a roll enter from a random edge of the table. Set the `dice-so-nice.launch` flag on the chat message to choose where they come from, which way they head and how hard they are thrown.
```javascript
let r = await new Roll('3d6').evaluate();
await r.toMessage({
    flags: {
        'dice-so-nice': {
            launch: {
                from: { x: 0, y: 0.5 },
                direction: { x: 1, y: -0.2 },
                strength: 1.5
            }
        }
    }
});
```

Positions are relative to the area where the dice roll on each screen: `x` goes from 0 (left edge) to 1 (right edge) and `y` from 0 (top edge) to 1 (bottom edge). A direction uses the same units, so to aim at a point, pass its difference with `from`.

Each field is optional:
* Without `from`, the dice enter from the edge behind them.
* Without `direction`, they head from `from` towards the center of the table, or in a direction Dice So Nice! picks when there is no `from`.
* Without `strength`, Dice So Nice! picks one. 1 is a usual throw and 0 drops the dice.

Every player sees the dice of a roll leave the same way, and the throwing force each player picked in their settings still applies on their screen. For rolls your code doesn't make, set the flag from a `preCreateChatMessage` hook, as in the [quick guide](/foundryvtt-dice-so-nice/api/quick/rolls/throw-launch/). With `animateRoll`, put it in the message data. `showForRoll` and `show` don't read it.

:::note
Each screen simulates its own throw: the dice leave from the same place in the same direction, but they don't follow the same path. They always land on the results of the roll.

With the [physics roll resolver](/foundryvtt-dice-so-nice/api/physics-roll-resolver/), the dice of the player who rolls are already thrown when the chat message is created. The launch of the message is only used on the other screens.
:::

## Disabling/Enabling the 3D animation programmatically
In some cases, you may want to prevent 'Dice So Nice!' from displaying a 3D animation when a Roll Chat Message is posted.

### Skip animation for a specific message (recommended)
Set the `dice-so-nice.skip` flag on the chat message at creation time. This is per-message, multiplayer-safe, and requires no hooks or global state.
```javascript
let r = await new Roll('2d6').evaluate();
await ChatMessage.create({
    rolls: [r],
    content: 'This roll will not trigger a 3D animation',
    flags: {
        'dice-so-nice': {
            skip: true
        }
    }
});
```

### Disable the 'Dice So Nice!' hook locally
This disables 3D animation detection for **all** messages on the current client. Use this only when you need to suppress animation globally for a player rather than for a specific message.
```javascript
game.dice3d.messageHookDisabled = true;
```

### Hide a roll
```javascript
Hooks.on('diceSoNiceRollStart', (messageId, context) => {
    //Hide this roll
    context.blind = true;
});
```

Check the [Hooks documentation](/foundryvtt-dice-so-nice/api/hooks/) for more information.

### Rolls resolved by the physics engine
With the [physics roll resolver](/foundryvtt-dice-so-nice/api/physics-roll-resolver/), the player's dice are thrown while the roll is evaluated, before its chat message exists. So the `skip` flag, `diceSoNiceMessagePreProcess` and the `diceSoNiceRollStart` of the chat message only change what the other screens show. If you want Foundry's random results for a roll, use one of these:
* evaluate it with `roll.evaluate({ allowInteractive: false })`
* set `game.dice3d.messageHookDisabled` on the client that rolls
* set `context.blind` in the `diceSoNiceRollStart` fired when the dice are thrown, with a `null` message ID

## Customizing which elements are hidden during a message update

When a roll is added to an existing chat message via `updateChatMessage`, Dice So Nice! hides the new roll elements in the message HTML while the 3D animation plays, then reveals them when it finishes. By default, it targets elements matching the `.dice-roll` CSS selector.

Some systems render their chat messages with a different HTML structure where the roll container uses a different class (e.g. `.dice-result`). You can tell Dice So Nice! which selector to use:

```javascript
Hooks.on("diceSoNiceInit", (dice3d) => {
    dice3d.setMessageUpdateHideSelector(".dice-result");
});
```

The selector must match the elements that wrap individual roll results inside the chat message HTML. It accepts any valid CSS selector string.

:::note
This only affects how rolls added via message updates are hidden and revealed. The initial message hiding (when the message is first created with rolls) always hides the entire message element regardless of this selector.
:::

## Showing a roll result inside another message

Some systems display the result of a roll in a message other than the one carrying the Roll. A summary message listing each participant's saving throw, or a request message ticking off who has rolled, are typical examples. The roll message stays hidden until the dice land, but the other message does not, so the result leaks before the animation ends.

Dice So Nice! handles this with a naming convention: wrap the nested result in an element with a `data-message-id` attribute set to the ID of the roll message.

```html
<li class="target" data-message-id="{{ resultMessageId }}">
    <span class="name">Bob</span>
    <span class="result">17</span>
</li>
```

While the animation for that message plays, Dice So Nice! hides every element with a matching `data-message-id` found inside another chat message, whenever it gets rendered or re-rendered. The element is revealed at the same time as the roll message. If the roll message is deleted mid-animation, the element is revealed too.

## Hiding a dice from a roll animation

:::tip[Skip vs. Hidden]
To suppress the **entire** 3D animation for a message, use the [`dice-so-nice.skip` flag](#skip-animation-for-a-specific-message-recommended) instead. The `hidden` property below hides **individual dice** from the animation while still animating the rest.
:::

### From the Roll object
If you wish to hide one or more dice from a Roll object so they are not displayed by Dice So Nice, you can set the `hidden` property on specific dice results within a DiceTerm.
```javascript
let r = await new Roll('1d20+1d6').evaluate();
//Only show the D6 in DsN
r.dice[0].results[0].hidden = true;
r.toMessage();
```

### From Inline Rolls
Alternatively, if you are using inline rolls, you can add the CSS class `inline-dsn-hidden` to your inline roll element to prevent Dice So Nice from detecting it.

## Detecting the end of a 3D Roll animation for a specific message

```javascript
/**
 * Wait for the end of a 3D animation for a specific message
 * @param {String} messageId
 * @returns {Promise<boolean>}
 */
game.dice3d.waitFor3DAnimationByMessageID(messageId);
```

```javascript
let r = await new Roll('d12').evaluate();
let msg = await r.toMessage();
game.dice3d
    .waitFor3DAnimationByMessageID(msg.id)
    .then(() => console.log('Animation ended'));
```

## Getting the screen position of a die
Projects a die mesh to viewport coordinates, in CSS pixels. Useful to place any DOM element or canvas effect on top of a 3D die. It returns `null` when the 3D canvas is not ready. It takes any three.js object of the 3D scene, so it also works with the model of a [tabletop object](/foundryvtt-dice-so-nice/api/tabletop-objects/), a part of it, or an object added by your special effect.
```js
/**
 * Project a three.js object to screen space
 * @param {Object3D} object - a die mesh, the model of a tabletop object or any object of the 3D scene
 * @returns {{x: Number, y: Number}|null}
 */
game.dice3d.getScreenPosition(dicemesh);
```

## Getting the place of a point of the screen in the roll area
This is the other way around: from viewport coordinates in CSS pixels, like the `clientX` and `clientY` of a pointer event, to a place in the roll area. The place uses the units of the [launch flag](#choosing-where-the-dice-come-from) and of [tabletop objects](/foundryvtt-dice-so-nice/api/tabletop-objects/#place-and-size): `x` goes from 0 (left wall) to 1 (right wall), `y` from 0 (top wall) to 1 (bottom wall). A point outside the walls, like one over the sidebar, gives a value below 0 or above 1. It returns `null` when the 3D canvas is not ready.
```js
/**
 * Get the place of a point of the screen in the roll area
 * @param {{x: Number, y: Number}} point
 * @returns {{x: Number, y: Number}|null}
 */
game.dice3d.getAreaPosition({ x: event.clientX, y: event.clientY });
```

## The element of the 3D layer
`game.dice3d.canvas` is the element that contains the 3D dice, `#dice-box-canvas`, from the `diceSoNiceReady` hook. It is the same element when Dice So Nice rebuilds the dice box, after a window resize or a change of quality, so your classes and styles stay on it.

You can add your own classes, a `transform` or a `filter` to it, for example to shake or tint the dice for an effect (see [the example](/foundryvtt-dice-so-nice/api/sfx/#shaking-the-dice)), and read its rectangle with `getBoundingClientRect()`. Leave its position, size, `pointer-events`, `z-index`, `display`, `opacity` and content to Dice So Nice: it sets them to place, show, hide and fade the dice.

## Accessing the list of Dice Systems
If you need to create your own Dice Settings dialog, you will probably need to access the list of existing (and loaded) systems.
```js
/**
 * Get Loaded Dice Systems
 * return a map of DiceSystem
 * @returns {Map<systemId, DiceSystem>}
 */
game.dice3d.getLoadedDiceSystems();
```
