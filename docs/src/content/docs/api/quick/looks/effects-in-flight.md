---
title: Play an effect while a die rolls
description: Start an effect when a die is thrown or each time it hits something, like a trail or sparks.
---

By default, an effect is played when its die has finished rolling. Set `static moments = ['throw']` on your effect class to start it when the die is thrown, or `['collide']` to play it each time the die hits something while it rolls.

```javascript
import { DiceSFX } from '../dice-so-nice/api.js';

class MyWhoosh extends DiceSFX {
    static id = 'MyWhoosh';
    static specialEffectName = 'My Whoosh';
    static IGNORE_PHOTOSENSITIVE_MODE = true;
    static moments = ['throw'];

    async play() {
        foundry.audio.AudioHelper.play({ src: 'modules/my-module/sounds/whoosh.ogg', volume: this.volume }, false);
    }
}

Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addSFXMode(MyWhoosh);
});
```

## Next steps

- A class can have multiple moments, like `['collide', 'result']`. Use `this.moment` to know which one is played.
- When the effect plays on a hit, `this.hit` gives what the die hit, the contact point and how hard: `{ kind, other, position, strength }`.
- For a trail, read `this.dicemesh.parent.position` each frame in the `render()` of your class, and set `this.destroyed = true` when it is done.
- Players can select your effect in their own lines, like any other effect. If you want them to get it without adding a line, add it to a [pack](/foundryvtt-dice-so-nice/api/sfx/#adding-a-pack-of-special-effects).
- These effects don't delay the chat message.

## Full documentation

- [Special Effects API: Setting the moments of your effect](/foundryvtt-dice-so-nice/api/sfx/#setting-the-moments-of-your-effect)
- [Special Effects API: An effect that follows its die](/foundryvtt-dice-so-nice/api/sfx/#an-effect-that-follows-its-die)
