---
title: Per-Actor Appearance
description: Give each character their own dice look, independent of the player's settings.
---

Per-actor appearance lets you configure a unique dice look for individual characters. When an actor has its own appearance, those settings overlay on top of the owning player's dice, so each character can roll with distinctive dice without changing the player's own configuration.

## How It Works

Actor appearance works as an overlay. You only configure what you want to change. Any setting you leave untouched falls back to the player's own appearance.

For example, if you set a character's theme to "Poison" but don't change the font, the character's dice will use the Poison theme with the player's font. This applies per die type too: if you customize the d20 for an actor but not the d6, the d6 falls through to the player's settings.

When a roll is made, the resolution order is:

1. Token appearance (if the roll comes from an unlinked token with its own appearance)
2. Actor appearance (if the actor has one configured)
3. Player appearance
4. Default appearance

The most specific appearance always takes priority when present.

## Linked vs Unlinked Tokens

In Foundry VTT, tokens can be **linked** or **unlinked** to their base actor:

- **Linked tokens** (typically player characters) share the same data as the base actor. Editing dice appearance through a linked token's sheet edits the actor directly.
- **Unlinked tokens** (typically monsters and NPCs) each have their own independent copy of the actor data. You can give each copy its own dice appearance. For example, five goblins on the map could each roll with different dice themes.

When you open an unlinked token's sheet and configure its dice appearance, the settings are stored on that specific token. When that token rolls, its appearance is used. The base actor's appearance is unaffected.

## Configuring Actor Appearance

To set up a per-actor appearance:

1. Open the actor's character sheet (from the sidebar or by double-clicking a token).
2. Click the **header menu** (top-right of the sheet) and select **3D Dice Settings**.
3. The Dice So Nice! configuration dialog opens in actor mode, showing only appearance controls.
4. Adjust the appearance settings for this character.
5. Click **Save**.

![3D Dice Settings in the actor sheet header menu](../../../assets/peractor-appearance.jpg)

The **3D Dice Settings** entry is not shown when your **Dice visibility** is *Hide all*, or when your GM gave the same dice to every player.

In actor mode, only the Appearance tab is available. Preferences, Special Effects, Display, and Profiles are not available.

## From Your Own Settings Window

If you own two or more characters, you can also set their dice in your own settings window, with **Dice of** at the top of the left column. It lists your name first, then your characters under **Actors**. Pick a character to see and change its dice. While a character is shown, only the Appearance tab stays.

For a GM, **Dice of** lists the players, and the characters that already have their own dice: under their player, or under **Actors** when no player owns them. Your own character is always listed.

Click **Save** once to save every character you changed, then your own settings. A character you did not change is left as it is.

## Resetting Actor Appearance

To remove a character's custom appearance and revert to using the player's dice:

1. Open the actor's dice configuration (dice icon in the sheet header).
2. Click the **Reset** button in the footer.
3. Confirm the reset.

The actor's appearance data is cleared and the character will use the player's dice appearance again.

## Multiplayer

When a player rolls as a character that has a custom appearance, all other players in the session see the actor's dice. The appearance data is included in the roll's network message, so remote clients resolve it automatically.

## Limitations

- **ApplicationV2 sheets only.** The header button uses Foundry's V2 application hook system. Game systems still using the legacy V1 ActorSheet will not show the dice config button in the header.
- **No export/import.** Actor appearances are stored as `flags` on the actor document. The Profiles & Data export/import covers player-level data only.
- **Token resolution on rolls.** When an actor has tokens on the current scene, Foundry associates rolls with a token even if you triggered the roll from the actor sidebar. This means the token's appearance (if any) will be used. This is standard Foundry behavior and only affects unlinked tokens that have their own custom appearance.
