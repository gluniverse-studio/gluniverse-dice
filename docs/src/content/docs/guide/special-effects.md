---
title: Special Effects
description: Add animations, sounds, and macros triggered by specific dice results.
---

Special Effects (SFX) let you attach reactions to your dice. When a die matches your trigger condition, Dice So Nice plays an animation, a sound, or runs a macro.

Open the **3D Dice Settings** dialog and go to the **Special Effects** tab. There are two ways to add effects:

- [Effects packs](#effects-packs) - Sets of effects that go together. This is the fastest way to start.
- [My special effects](#my-special-effects) - Your own list, where you select each die, result and effect.

You can use both. When multiple effects match the same die, they are all played.

![Special Effects tab, with an effects pack and a list of special effects](../../../assets/special-effects-tab.webp)

The **Show other players' special effects** checkbox controls whether SFX from other players, and the special effects of their dice materials, play on your screen.

With Foundry's **Photosensitivity Mode** on, animations, confetti and effects added by modules don't play on your screen. Sounds and macros still play.

## Effects Packs

Click **Add a pack** and pick one, then click **Save**. You can add more than one pack.

![The list of effects packs](../../../assets/special-effects-packs.webp)

Click a pack to customize it:

- Uncheck an effect to disable it.
- Click the dice of an effect to select the dice types and the [roles](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles) it plays on.
- **Options** - Mute the sounds of the pack. The GM can also enable the pack for all players.
- **Try** - Roll some dice with this pack only.
- **Reset** - Remove your changes.

Game systems and modules can add their own packs, and some of them are enabled by default. Remove the ones you don't want.

Some dice materials also have their own special effects. When your dice use one, it is displayed below the packs. Click it to open the settings of the material, where you can disable its effects.

## My Special Effects

Click **+** to add an effect, or click an existing one to change it.

- **Dice** - The dice types that can trigger the effect. You can limit it to some [dice roles](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles), like a damage type or a special die of your game system. Some systems and modules also add their own triggers, for example on the total of a specific roll.
- **On result** - The results that trigger the effect.
- **When** - [When the effect is played](#moments). Most effects are made for a specific moment, so you can only select it for a custom sound or a macro.
- **Special effect** - The effect to play.

![The list of special effects](../../../assets/special-effects-list.webp)

**Options** opens the settings of the effect, like the file of a custom sound. This is also where the GM can enable the effect for all players.

**Try** rolls a die with the effect, so you can see it before you save.

Your game system or a dice module may add default effects to your list. Edit or delete them like any other.

### Results

**Any result** matches every result. **Highest face** and **Lowest face** work with any dice type: 20 on a d20, 6 on a d6. To pick specific faces, select only one dice type.

You can also use the modifiers of the roll:

| Trigger | Matches |
|---------|---------|
| **Keep Highest / Advantage** | The kept die in a kh/advantage roll |
| **Keep Lowest / Disadvantage** | The kept die in a kl/disadvantage roll |
| **Drop Highest** | The non-dropped dice in a dh roll |
| **Drop Lowest** | The non-dropped dice in a dl roll |
| **Counting Success** | Dice that count as a success (cs modifier) |
| **Counting Failure** | Dice that count as a failure (cf modifier) |
| **Exploded** | Dice that triggered an explosion |
| **Rerolled** | Dice that were rerolled |

Selecting multiple values works as OR: the effect triggers if any of the selected conditions match. Use a [formula](#advanced-triggers-formulas) if you need to combine conditions.

### Moments

- **On throw** - As soon as the die appears, while it rolls.
- **On hit** - Each time the die hits another die, the table, the edge of the roll area or an object a module put on the tabletop.
- **On landing** - When the die finishes rolling.
- **On disappear** - When the dice are hidden after the roll.

On a big roll, the dice hit things many times, so pick a short sound for **On hit**.

## Advanced Triggers (Formulas)

Click **Use a formula** to replace **Dice** and **On result** with a formula. If the formula is invalid, a red error icon appears inside the input. Hover over it for details.

### Per-die Matching

Match individual dice by result. Omit the count to match each die independently.

```
d20 == 20
d20 == 1,20
d6 >= 5
```

### Aggregate Matching

Prefix with a die count to match the sum of a specific term.

```
2d6 >= 10
4d6kh >= 15
*d6 > 20
```

### Roll Total

Match against the total of the entire roll.

```
total >= 30
total == 100
```

### Count Keywords

Count dice with a specific flag: `success`, `failure`, `discarded`, `rerolled`, `exploded`.

```
success(d6cs=3) > 2
failure(d10cf<3)
exploded(d6) >= 3
rerolled(d20)
discarded(2d20kh)
```

Use `!` to negate (match dice without the flag):

```
!discarded(2d20kh)
!discarded(4d6dl)
```

Without an operator, the effect triggers on each matching die. With an operator, it checks the count and triggers on all matching dice only if the condition is met.

### Count of Matching Dice

Use `count(...)` to fire when at least N dice in a specific term satisfy a per-die condition. Useful for "two of three d20s rolled a 20" cases that the keywords above can't express without a roll-side modifier.

```
count(3d20 == 20) >= 2
count(3d20 == 1,20) >= 2
count(*d20 == 20) >= 2
count(4d6 >= 5) > 2
count(3d20kh == 20) >= 1
```

The inner expression must include a dice count (`3d20`) or wildcard (`*d20`) and a comparison. Matching is term-scoped: `count(3d20 == 20) >= 2` only fires on a `3d20` term, not on a `2d20` or `4d20` term. Use `*d20` to match any pool size.

The effect plays only on the dice that pass the inner condition. In a `3d20` roll of [20, 20, 5], only the two 20s receive the effect.

### Dice Roles

Add a role tag in brackets right after the faces to match only dice carrying that [dice role](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles) (a damage type, a special system die...). Untagged terms match every role, as before. The tag goes before any modifier and also works inside `count(...)` and the count keywords. Unknown role ids are rejected by the formula validator; hover the formula input for the list of available roles.

```
d12[hope] == 12
d12[fear] == 1
d6[fire] >= 5
success(d6[hope]cs=3) > 2
count(2d12[hope] == 12) >= 1
```

### Any Faces, Max and Min

Use `*` as the faces to match a die of any size, and the keywords `max` / `min` to compare against the extreme values of the die (its number of faces and 1). On an aggregate term, `max` and `min` are the extreme totals of the term.

```
d* == max
d*[hope] == max
d20 == min,max
2d6 == max
```

`max` and `min` are not accepted after `total`.

### Modifiers

Formulas can include Foundry dice modifiers: `kh`, `kl`, `dh`, `dl`, `cs`, `cf`. Modifiers can include a comparison: `cs=3`, `cf<3`, `kh>=5`. DnD 5e `adv`/`dis` modifiers are recognized automatically.

### Operators

`==` (supports comma-separated values), `>=`, `<=`, `>`, `<`.

### Quick Reference

| Formula | Matches |
|---------|---------|
| `d20 == 20` | Natural 20 on any d20 |
| `d20 == 1,20` | Natural 1 or 20 |
| `2d6 >= 10` | 2d6 term totaling 10+ |
| `total >= 30` | Entire roll totaling 30+ |
| `!discarded(2d20kh)` | The kept die on advantage |
| `success(d6cs=3) > 2` | More than 2 successes |
| `exploded(d6) >= 3` | 3+ dice exploded |
| `d20kh == 20` | Nat 20 on a keep-highest d20 |
| `count(3d20 == 20) >= 2` | 2+ of three d20s show a 20 |
| `d12[hope] == 12` | A Hope die showing a 12 |
| `d* == max` | Any die showing its highest face |
| `d*[fear] == min` | Any Fear die showing a 1 |

## Effects

### Macro

Executes a Foundry macro when the trigger fires. The macro receives a context object:

| Property | Description |
|----------|-------------|
| `messageId` | The chat message ID for this roll |
| `roll` | The Foundry Roll object |
| `dsnDie` | The triggering die (`type`, `result`, `options`) |
| `dicemesh` | The Three.js mesh of the triggering die |
| `playSFX(sfxId)` | Trigger another visual effect on the same die |
| `moment` | When the effect plays: `"throw"` (**On throw**), `"collide"` (**On hit**), `"result"` (**On landing**) or `"disappear"` (**On disappear**) |
| `hit` | For **On hit**: what the die hit (`kind` is `"dice"`, `"table"`, `"wall"` or `"object"`, `other` is the other die or the object a module put on the tabletop), the contact point (`position`) and how hard the hit was (`strength`, from 0 to 1) |

#### Example: Critical Hit Celebration

Trigger: `d20 == 20`. Effect: Macro.

```javascript
const { messageId, roll, dsnDie, playSFX } = scope;

playSFX("PlayAnimationBright");

const actor = game.messages.get(messageId)?.speaker?.actor;
const name = game.actors.get(actor)?.name ?? "Someone";
ChatMessage.create({
    content: `<h2>${name} rolled a critical hit!</h2>`,
    whisper: []
});
```

#### Example: System-Specific Critical Detection

Some systems define criticals as a percentage of a skill value. A macro can implement this:

```javascript
const { roll, dsnDie, playSFX } = scope;

const skillValue = roll.options?.skillValue;
if (skillValue && dsnDie.result <= Math.ceil(skillValue * 0.05)) {
    playSFX("PlayConfettiStrength3");
}
```

#### Example: Playing an effect at the die position

`dicemesh` gives access to the 3D object of the die. Use `game.dice3d.getScreenPosition(dicemesh)` to convert it to viewport coordinates, for example to play an animation from another module on top of the die.

```javascript
const { dicemesh } = scope;

const pos = game.dice3d.getScreenPosition(dicemesh);
if (pos) {
    // pos.x and pos.y are in CSS pixels, relative to the viewport
    console.log(`The die landed at ${Math.round(pos.x)}, ${Math.round(pos.y)}`);
}
```

#### playSFX IDs

`playSFX` takes the ID of a special effect, like `PlayAnimationBright` for *White Glow*. To list all the IDs available in your world, including the ones added by modules, type `game.dice3d.getSFXModes()` in the console (F12).

### Custom Sound

**Sound: Custom file** plays an audio file or a Foundry playlist (random track each trigger).

### Confetti

Three intensity levels. Requires the [Celebrate](https://foundryvtt.com/packages/celebrate) module.

:::note
Modules can register additional custom effects via the [SFX API](/foundryvtt-dice-so-nice/api/sfx/).
:::
