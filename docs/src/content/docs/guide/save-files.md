---
title: Profiles & Data
description: Save, load, import, export, and share your Dice So Nice! settings.
---

The Profiles & Data tab lets you manage your dice configuration. You can save multiple profiles and switch between them, or share settings with others.

![Profiles & Data tab](../../../assets/data-tab.webp)

## Save and Load

- **Save As** - Save your current settings to a named profile. You can create an unlimited number of profiles to quickly switch between different configurations.
- **Load** - Load a previously created profile, restoring all its settings.

## Import and Export

- **Import** - Import a Dice So Nice! settings file (JSON) from your computer. This will overwrite your current settings but not your saved profiles. This operation can't be undone.
- **Export All** - Export all settings (appearance, preferences, special effects, display) to a JSON file.
- **Export Special Effects** - Export only your special effects list to a JSON file. Useful for sharing SFX configurations without overwriting someone's appearance.
- **Export my Dice Library** - Export your custom dice created in the Dice Editor.

## GM Tools

These options are only available to the Game Master:

- **Push my config to players** - Push your current dice configuration to every other player, including disconnected ones. You can choose which parts to push: basic dice appearance, special effects, and/or preferences & display settings. Role appearances are not pushed: set them world-wide from the [Dice Roles table](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles-table-gm-only) instead. Your dice board is not pushed either: set the [default board for players](/foundryvtt-dice-so-nice/guide/dice-board/) instead.

To set the dice of one player, pick that player under **Players** in **Dice of**, at the top of the left column of the settings window. Only the Appearance tab stays: you set the appearance of their dice and of their roles, not their special effects or preferences. **Save** makes it that player's own appearance: their next roll shows it, on every screen. If you and the player both save their appearance, the last **Save** overrides the other.

## Reset

- **Reset to Default** - Reset all settings to their default values, including the defaults of your game system and dice modules. This cannot be undone.
