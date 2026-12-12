---
title: Physics Roll Resolver
description: Use the physics engine of the 3D dice to get the result of your rolls.
---

Usually Foundry picks the result of a roll and the 3D dice only show it. With this feature, a player can choose the opposite. Their dice are thrown first by the physics engine, and the number each die shows when it stops is the result of the roll.

:::note[Developer's note]
This option does nothing for your luck. The physics engine is not a real table. It's just code, and it uses random numbers to launch the dice. If you do not trust Foundry's random numbers, there is no reason to trust ours more. But, if you still want it, go ahead: placebos are known to work even when you know they are placebos :D
:::

## Allowing It (GM)

In the module settings, enable **Allow the 3D physics roll resolver**. Foundry reloads, then each player chooses for their own dice.

## Picking It (Player)

1. Open **Configure Settings**, then the **Core** tab, and click **Dice** to open Foundry's Dice Configuration.
2. Choose **3D Dice (Dice So Nice!)** as the **Default Method**, or only for some die sizes.

Like the rest of Foundry's Dice Configuration, this choice is saved on each of your devices.

## When You Roll

- Your dice are thrown right away, and the chat message appears when they have finished rolling.
- The other players see the dice roll at the same time as you, and their dice land on the same results. Whispered and blind rolls follow the usual rules on their screens.
- These rolls never wait for an [interactive throw](/foundryvtt-dice-so-nice/guide/interactive-throws/) because their dice are already thrown.

## Dice That Keep Foundry's Results

The physics engine gives the result of the d4, d6, d8, d10, d12, d14, d16, d20, d24 and d30, and of the dice made on these shapes, like the d3, Fate dice, d5, d7 and d100. The other dice of a roll are thrown with them and land on the results Foundry picks:

- the coin and the d2, which do not land on each side as often
- [custom dice terms](/foundryvtt-dice-so-nice/guide/custom-dice-terms/)
