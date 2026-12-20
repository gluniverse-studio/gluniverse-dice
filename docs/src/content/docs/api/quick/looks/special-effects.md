---
title: Play effects when a result comes up
description: Add special effect triggers for your rolls, give new players default effects, or write your own effect.
---

Players bind special effects (sounds, glow, explosions...) to dice results in their settings. Your package can add to that in three ways, all from the `diceSoNiceReady` hook.

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    // a trigger for your own results, that players can bind effects to
    dice3d.addSFXTrigger('duality', 'Duality Dice', [
        { id: 'hope', name: 'With Hope' },
        { id: 'fear', name: 'With Fear' }
    ]);

    // default effect lines for new players
    dice3d.addSFXDefaults([
        { diceType: 'd20', onResult: ['20'], specialEffect: 'PlaySoundEpicWin' }
    ]);
});

// then, on a roll, tell which result of the trigger came up
let r = await new Roll('2d12').evaluate();
r.dice[0].options.sfx = { id: 'duality', result: 'hope' };
r.toMessage();
```

## Next steps

- `options.sfx` can also force an effect on a roll, whatever the players' settings.
- `dice3d.getSFXModes()` lists the effect ids.
- Write a new effect by extending `DiceSFX` and registering it with `dice3d.addSFXMode`. An effect that changes its die does it on `this.dicemesh.die.isolateMaterial()`, so the other dice keep their look.
- Give your effect a picture with `static picture = 'modules/my-module/images/my-effect.webp'` on its class: players see it when they pick the effect in their settings. A square picture of 128 px is enough.
- What your effect adds to the scene glows with **Glowing Lights** when its material has `userData.glow` set, see [Making your effect glow](/foundryvtt-dice-so-nice/api/sfx/#making-your-effect-glow).
- An effect can shake or tint all the dice with a class on `game.dice3d.canvas`, the element of the 3D layer, see [Shaking the dice](/foundryvtt-dice-so-nice/api/sfx/#shaking-the-dice).
- An effect can also be played when the die is thrown or each time it hits something, see [Play an effect while a die rolls](/foundryvtt-dice-so-nice/api/quick/looks/effects-in-flight/).
- If your package comes with multiple effects that go together, register a pack with `dice3d.addSFXPack`, see [Adding a pack of special effects](/foundryvtt-dice-so-nice/api/sfx/#adding-a-pack-of-special-effects).

## Full documentation

- [Special Effects API](/foundryvtt-dice-so-nice/api/sfx/)
