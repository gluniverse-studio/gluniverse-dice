---
title: Dice Systems
description: Register a DiceSystem, give dice roles a default look, limit it to some roles, and preload its presets.
---

Register systems from the [`diceSoNiceReady` hook](/foundryvtt-dice-so-nice/api/hooks/). The faces of each die type are added to a system with [DicePresets](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-dicepreset-dice-faces).

## Adding a custom model system (aka dice face preset)
A system (or "Dice Pack" for players) allows you to store a list of custom dice model and customize it with settings, animations or custom shaders.
```javascript
import { DiceSystem } from '../dice-so-nice/api.js';
/**
 * Register a new system
 * The id is to be used with the addDicePreset method
 * The name can be a localized string
 * (legacy) The third argument is the mode: keep it on "default"
 * The group is a string used to group systems in the list.
 *   Could be the name of the brand or a collection.
 * @param {DiceSystem} mySystem
 */
const mySystem = new DiceSystem(id, name, 'default', group);
dice3d.addSystem(mySystem);
```

Adding a system makes it a choice in the players' dice settings. To make it the look new players start with, use [`setRoleDefaults`](#making-a-system-the-default-for-a-role).

:::note[Legacy]
Older code may pass `"preferred"` as the mode, or as the second argument of `dice3d.addSystem`. It still works, but new code should use `setRoleDefaults`.
:::

### More info
You can do a lot more with "Dice So Nice" systems. Check [Custom shaders](/foundryvtt-dice-so-nice/api/shaders/) and [System settings](/foundryvtt-dice-so-nice/api/system-settings/) to find more.

### Examples
```javascript
const HDSystem = new DiceSystem(
    'trs-housedivided',
    'A House Divided',
    'default',
    'The Rollsmith'
);
dice3d.addSystem(HDSystem);
```

## Making a system the default for a role

Use `setRoleDefaults(roleId)` to make your system the default for a [dice role](/foundryvtt-dice-so-nice/api/roles/). The `basic` role is the look of regular dice: set it to give new players your dice right away.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const pack = new DiceSystem('my-dice', 'My Dice', 'default', 'My Dice Pack');
    // regular dice
    pack.setRoleDefaults('basic');
    // with a matching colorset
    pack.setRoleDefaults('my-role1', { global: { colorset: 'my-dark-theme' } });
    // only the d20 of this role
    pack.setRoleDefaults('my-role2', { d20: {} });
    dice3d.addSystem(pack);
});
```

The second argument is optional. Its `global` slot and die type slots (`d4`, `d20`...) accept `colorset`, `texture`, `material`, `materialSettings`, `font`, `labelInk`, `labelInkSettings`, `labelColor`, `diceColor`, `outlineColor`, `outlineWidth`, `edgeColor`, `textureRelief`, `labelRelief` and `systemSettings`. `textureRelief` and `labelRelief` are `false` for a flat texture or flat numbers. Every slot you give uses your system.

:::note
When two packages set the same field of the same role, the last one wins.
:::

:::note[Players who already saved their settings]
The `basic` look is only a starting point: players who already customized their dice keep their own look, and the GM can set another default in the Dice Roles table.
:::

To set a role's look without a system of your own, like a colorset from a theme module, use [`addRole`](/foundryvtt-dice-so-nice/api/roles/#registering-a-role): `dice3d.addRole({ id: 'basic', defaults: { global: { colorset: 'my-colorful-theme' } } }, { package: 'my-module' })`.

To also give players special effects, see [Adding a pack of special effects](/foundryvtt-dice-so-nice/api/sfx/#adding-a-pack-of-special-effects).

## Limiting a system to some roles

By default a system is listed for every role in the players' dice settings. Two methods change that:

- `includeRoles(...roleIds)`: list the system only for these roles.
- `excludeRoles(...roleIds)`: hide the system from these roles.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const base = new DiceSystem('my-dice', 'My Dice', 'default', 'My Dice Pack');
    base.includeRoles('basic');
    base.setRoleDefaults('basic');

    const variant = new DiceSystem('my-dice-role1', 'My Dice', 'default', 'My Dice Pack');
    variant.includeRoles('my-role1');
    variant.setRoleDefaults('my-role1');

    dice3d.addSystem(base);
    dice3d.addSystem(variant);
    // then add the presets of each system with dice3d.addDicePreset
});
```

These lists only change what players can pick.

## Animated shaders and impact sounds

If the [shaders](/foundryvtt-dice-so-nice/api/shaders/#uniforms) of your system are animated, call `setAnimated()`. Without it, Dice So Nice stops rendering when the dice are at rest and your animation freezes.

You can also change the sounds of your dice with `setImpactSounds(id)`. The id is the one of a [set of impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds), either a default one or one you registered.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const pack = new DiceSystem('my-dice', 'My Dice', 'default', 'My Dice Pack');
    pack.setAnimated();
    // use the default metal sounds
    pack.setImpactSounds('metal');
    dice3d.addSystem(pack);
    // then add the presets of the system with dice3d.addDicePreset
});
```

## The mesh of your dice

Each dice shape (d6, d20...) has several meshes. Choose the one your dice are drawn on with `setMesh(name)`:

- `legacy`: the original mesh of each shape in Dice So Nice until v6.5.0. Default.
- `chamfered`: same shape as legacy, but better memory management and with edge blending. Recommended over legacy.
- `rounded`: rounded edges and corners.
- The name of your own mesh, see [Adding a custom mesh](/foundryvtt-dice-so-nice/api/customization/#adding-a-custom-mesh).

```javascript
pack.setMesh('rounded');
```

## A picture for the Dice Pack list

Players pick your system in the Dice Pack list of their dice settings. Give it a picture with `setPicture(path)`: players see your dice there at once, even before your 3D models are loaded.

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const pack = new DiceSystem('my-dice', 'My Dice', 'default', 'My Dice Pack');
    pack.setPicture('modules/my-dice/images/picture.webp');
    dice3d.addSystem(pack);
    // then add the presets of the system with dice3d.addDicePreset
});
```

To make the picture, type `game.dice3d.downloadPackPictures('my-dice')` in the console of a world with your pack: it downloads `my-dice.zip`, with `picture.webp` and a picture of each die of your pack, 128 px with a transparent background.

## Effects that come with your dice

A look can bring its own effects, like its own effect on a natural 20. Ship it as a dice system: the system [listens to the events](/foundryvtt-dice-so-nice/api/events/#the-dice-of-your-dice-system) of its own dice and starts what you want. Players get the effect when they pick your dice, without adding a special effect line. It plays on every screen that shows these dice, whatever the special effects settings of the player.

In this example, a natural 20 on one of your d20 shakes the dice, with the CSS of [Shaking the dice](/foundryvtt-dice-so-nice/api/sfx/#shaking-the-dice), and plays a sound:

```javascript
import { DiceSystem } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const pack = new DiceSystem('my-dice', 'My Dice', 'default', 'My Dice Pack');
    dice3d.addSystem(pack);
    // then add the presets of the system with dice3d.addDicePreset

    pack.on(DiceSystem.DICE_EVENT_TYPE.RESULT, ({ type, result }) => {
        if (type !== 'd20' || result !== 20) return;
        const layer = game.dice3d.canvas;
        layer.classList.add('my-module-shake');
        layer.addEventListener('animationend', () => layer.classList.remove('my-module-shake'), { once: true });
        foundry.audio.AudioHelper.play({ src: 'modules/my-module/sounds/crit.ogg' });
    });
});
```

## Preloading Presets

If your system registers internal presets that users may never select in their settings, you can force-preload them to avoid a lag on the first roll that uses them. Call this once after registering your presets from the `diceSoNiceReady` hook.

```javascript
/**
 * Force preload of every dice preset registered under a given system id.
 * Useful for systems that register internal presets users may never select
 * in their settings, avoiding first-roll lag.
 * @param {String} systemId
 * @returns {Promise<void>}
 */
dice3d.preloadPresets(systemId);
```

### Example
```javascript
Hooks.once('diceSoNiceReady', async (dice3d) => {
    // Register your system and presets first...
    dice3d.addSystem(mySystem);
    dice3d.addDicePreset({ type: "d6", labels: [...], system: "my-system" });

    // Then preload them
    await dice3d.preloadPresets("my-system");
});
```
