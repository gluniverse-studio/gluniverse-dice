---
title: Getting Started
description: How to install and configure Dice So Nice! for Foundry VTT.
---

Dice So Nice! adds 3D dice animations to Foundry VTT. Every time a roll is made, animated 3D dice appear on screen, simulate physics, and land on the correct result.

## Installation

Search for **"Dice So Nice"** in the module browser inside Foundry VTT (Configuration and Setup > Game Modules > Install Module).

Alternatively, install manually:

1. Inside Foundry, select the **Game Modules** tab in the Configuration and Setup menu.
2. Click **Install Module** and enter the following manifest URL:
   ```
   https://gitlab.com/riccisi/foundryvtt-dice-so-nice/raw/master/module/module.json
   ```
3. Click **Install** and wait for installation to complete.

Dice So Nice! is also available on [The Forge](https://forge-vtt.com/bazaar#package=dice-so-nice).

## First Roll

Once the module is enabled in your world, 3D dice will automatically appear every time a roll is made - no additional setup needed.

![Dice roll in action](../../../assets/dice-so-nice.gif)

## Accessing Settings

To customize your dice:

1. Open the **Module Settings** (gear icon in the sidebar > Module Settings).
2. Find **Dice So Nice!** in the list.
3. Click the **Dice So Nice!** button to open the configuration dialog.

You can also open the configuration dialog from the [Dice So Nice! sidebar tab](#sidebar-tab).

The settings dialog shows its tabs in a column on the left, with **Dice of** above them for a GM or a player with two or more characters:

- **Appearance** - Customize how your dice look (colors, textures, materials, fonts).
- **Dice Board** - Roll your dice on a board instead of the whole screen (see [Dice Board](/foundryvtt-dice-so-nice/guide/dice-board/)).
- **Special Effects** - Add animations triggered by specific roll results.
- **Display** - Adjust rendering quality and visual options.
- **Preferences** - Control behavior (auto-hide, sounds, speed, layer position).
- **Profiles & Data** - Manage setting profiles and back up or restore your configuration.

## GM Settings

GM settings are configured in the Module Settings panel and affect all players in the world.

### Action Buttons

Three buttons are available in the Dice So Nice! section of Module Settings:

- **Dice So Nice!** - Opens the main configuration dialog.
- **Dice Roles** (GM only) - Opens the Dice Roles table, where the world-wide appearance of each dice role (damage types, special system dice...) is set (see [Preferences](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles-table-gm-only)).
- **Custom Dice Terms** (GM only) - Opens the custom dice terms dialog (see [Custom Dice Terms](/foundryvtt-dice-so-nice/guide/custom-dice-terms/)).

### Settings Worth Noting

Most GM settings are self-explanatory from their in-app labels and hints. The following benefit from extra context:

- **Max Number of Dice** - Applies independently to rolled dice and persistent tabletop dice. Each pool has its own cap.
- **Simultaneous rolls are merged** - Merges rolls from different simultaneous actions (e.g. two players rolling at the same time) into a single animation.
- **Same-message rolls are merged** - When a single chat message contains multiple rolls, play all dice at once instead of sequentially by roll order.
- **Show Ghost dice for hidden rolls** - Shows faceless dice to players on GM/Blind rolls. Three options: disabled, visible to all players, or visible to the roll author only.
- **Dice can be flipped** - Lets newly rolling dice flip settled dice on impact. Purely visual, does not affect results.
- **Allow the 3D physics roll resolver** - Lets players pick **3D Dice (Dice So Nice!)** in Foundry's Dice Configuration. The faces their dice land on then become the result of their rolls (see [Physics Roll Resolver](/foundryvtt-dice-so-nice/guide/physics-roll-resolver/)).

## Sidebar Tab

The Dice So Nice! tab in the right sidebar (the d20 icon) gathers the controls you use during a session. The GM can hide it from the module settings.

![Dice So Nice! sidebar tab](../../../assets/persistent-dice-toolbox.webp)

- **Open 3D Dice Config** - Opens the configuration dialog.
- **Dice visibility** - Show all players' dice, only yours, or none. Same setting as in the [Preferences](/foundryvtt-dice-so-nice/guide/preferences/#visibility) tab.
- **Protect my persistent dice** - Prevents other players from grabbing or throwing your persistent dice. The GM can always grab them.
- **Interactive throws (world)** (GM only) - Disables or allows [interactive throws](/foundryvtt-dice-so-nice/guide/interactive-throws/) in the world.
- **Interactive throws** - Your own interactive throws preference, same as in the Preferences tab.
- **Persistent Dice** - Adds and removes [persistent dice](/foundryvtt-dice-so-nice/guide/persistent-dice/) on the tabletop.
- **Saved Profiles** - Loads one of your [saved profiles](/foundryvtt-dice-so-nice/guide/save-files/) in one click. Only shown when you have at least one.

## Keyboard Shortcuts

Dice So Nice! registers two keybindings that can be customized in Foundry's **Configure Controls** menu:

- **Dismiss visible dice** - Instantly clear any non-persistent 3D dice currently on screen.
- **Delete selected persistent dice** - Remove persistent dice you have selected. Non-GM players can only delete their own dice.

## Chat Command

With the [Chat Commander](https://foundryvtt.com/packages/_chatcommands) module, type `/dice3d 2d6` (or `/d3d`, `/dsn`) to throw dice for everyone without posting a message in the chat.
