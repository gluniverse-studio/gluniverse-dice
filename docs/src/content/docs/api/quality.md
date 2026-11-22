---
title: Display Quality
description: API for changing the display quality of a client while the game runs, without a reload.
---

Players choose the quality of their 3D dice in the **Display** tab of the settings. Your package can change it for the session, for example to lower it on a slow computer, or to raise it while recording a video. Nothing is saved: the settings of the player stay as they are.

## Changing the quality

```js
/**
 * Change the display quality of this client for the session
 * @param {String|Object|null} quality
 * @returns {Promise}
 */
await game.dice3d.setQuality('medium');
await game.dice3d.setQuality({ glow: false });
await game.dice3d.setQuality(null);
```

The `quality` parameter can be:
- the name of an **Image Quality** preset: `"low"`, `"medium"` or `"high"`
- an object with the settings to change, the others keep their value
- `null`, to go back to the settings of the player

The settings are:
- **bumpMapping** is **Realistic Lighting**, true or false
- **shadowQuality** is **Shadows Quality**: `"none"`, `"low"`, `"medium"` or `"high"`
- **glow** is **Glowing Lights**, true or false
- **antialiasing** is **Anti-aliasing**: `"none"`, `"smaa"` or `"msaa"`
- **useHighDPI** is **UHD Resolution Support**, true or false
- **advancedGlass** is **Advanced Translucent Rendering**, true or false
- **persistentDiceOutlines** is **Persistent Dice Outlines**, true or false

Keep in mind that `"low"` turns **Realistic Lighting** off: the dice with a [material registered by a package](/foundryvtt-dice-so-nice/api/materials/#fallback) then show its fallback. `"low"` and `"medium"` also turn **Advanced Translucent Rendering** off, which translucent materials need.

The promise resolves once the 3D dice use the new quality. When dice are rolling, it waits until the roll is finished.

To choose the quality at load, call `setQuality` from the [`diceSoNiceInit` hook](/foundryvtt-dice-so-nice/api/hooks/#dicesoniceinit). The 3D dice then start with it.

:::note
Your quality ends on reload, or when the player saves a quality change in the Display tab.
:::

## Reading the quality

```js
const quality = game.dice3d.getQuality();
// { imageQuality: 'high', bumpMapping: true, shadowQuality: 'high', ..., temporary: false }
```

It returns the settings above, and:
- **imageQuality** is the **Image Quality** of the player's settings. With a quality set by `setQuality`, it is `"low"`, `"medium"` or `"high"` when the settings are the ones of that preset, `"custom"` otherwise
- **temporary** is true while a quality set with `setQuality` is used

When `temporary` turns false after your change, the player chose their own quality.
