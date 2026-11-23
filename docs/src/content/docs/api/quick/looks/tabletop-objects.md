---
title: Put your own 3D objects on the tabletop
description: Add a model to the tabletop, with a collider the dice bounce off.
---

You can put your own 3D objects on the tabletop, like a mascot, a candle or a dice tower. Create a `TabletopObject`, give it a model and a collider, and add it from the `diceSoNiceReady` hook. The dice pass in front of it and behind it, and bounce off its collider.

```javascript
import { TabletopObject } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const mascot = new TabletopObject('my-module.mascot')
        .setModel('modules/my-module/models/mascot.glb')
        .setCollider([{ type: 'cylinder', radius: 1, height: 3 }])
        .setPosition({ x: 0.5, y: 0.75 })
        .setPersistent();

    mascot.on(TabletopObject.OBJECT_EVENT_TYPE.HIT, ({ dice, strength }) => {
        //make it wobble, play a sound...
    });

    dice3d.addTabletopObject(mascot);
});
```

## Hits

The `HIT` event comes when a die hits your object, at the moment the hit is displayed on screen. It has the die (`dice`), the `strength` of the hit from 0 to 1, the point of contact (`position`), and how late the hit is shown in seconds (`delay`).

## Next steps

- The position goes from 0 to 1 between the walls of the roll area: `{ x: 0, y: 0 }` is the top left corner. The model and the collider are measured in dice: 1 is the edge of a d6.
- An object only exists on the client that adds it. Add it on every client, from data they all have (a world setting, a user flag).
- `setPersistent()` keeps your object on screen when no dice are shown.
- With **Glowing Lights**, the emissive color of your meshes glows like the dice. A sprite, points or a line glows when its material has `userData.glow` set.
- A collider is made of boxes, spheres and upright cylinders.
- `setImpactSounds('surface.wood_tray')` makes your object knock when it is hit.
- The first animation of a model file plays in a loop. For an animation of your own, use the `FRAME` event and `setAnimated()`.
- The `CLICK` event comes when a player clicks on your object. With `game.dice3d.getAreaPosition`, you can then move it under the cursor.

## Full documentation

- [Tabletop Objects](/foundryvtt-dice-so-nice/api/tabletop-objects/)
- [Impact sounds](/foundryvtt-dice-so-nice/api/sounds-surfaces-environments/#impact-sounds)
