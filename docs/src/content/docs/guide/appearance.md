---
title: Appearance
description: Customize how your 3D dice look - dice packs, themes, colors, textures, materials, and fonts.
---

The Appearance tab controls the visual style of your dice. Every setting here is per-player and per-world.

![Appearance tab](../../../assets/appearance-tab.webp)

## The 3D Preview

The preview at the top of the tab shows your dice, with the name of each die under it. The dice float a little, or hold still if your system asks for reduced motion. Drag anywhere on the preview to turn all the dice, up, down, left or right. The die under the pointer comes a little closer. Click a die, or its name, to [give it its own look](#per-die-customization). While the 3D model of a die loads, a die sign with a spinner holds its place.

Under the preview, **Download new themes and 3D models** opens the list of [add-ons](/foundryvtt-dice-so-nice/addons/) made by the community.

## All Dice

While no die is open, the title over the fields reads **All dice**. These fields apply to all your dice:

- **Dice Pack** - The faces of your dice, and for some packs their whole look. "Standard" uses text labels on every face. Some game systems pick a pack for all players, to show their own dice. See [Dice Packs](#dice-packs).
- **Theme** - Select a color theme. Themes change all color settings at once and can include multiple random colors selected each roll. A theme may also come with its own texture, material, ink and font.
- **Texture** - Select a texture for the dice. **Theme's texture** uses the texture of the theme, if any. The stamp button next to it, **Texture relief**, turns the relief of the texture on (lit) or off.
- **Material** - Select a material. Game systems and modules can add [their own materials](#custom-materials). **Theme's material** uses the material of the theme or of the texture.
- **Ink** - Select an ink for the numbers. **Theme's ink** uses the ink of the theme, if any. Game systems and modules can add their own inks.
  - **Paint** - Painted numbers.
  - **Metal** - Metal numbers, in the **Label Color**.
  - **Holographic** - The color of the numbers changes with the view angle.
  - **Glowing** - Makes the labels glow. You can customize the strength.
  - **Starwell** - The numbers open onto a starry sky. You can customize its nebula, depth and speed.
- **Outline Width** - The width of the outline around the numbers. At 0%, the numbers have no outline.
- **Font** - Select a font for the dice labels. **Theme's font** uses the font of the theme. Dice So Nice! uses Foundry VTT's font system, so any font added via Foundry's Font Manager will be available here. The stamp button next to it, **Numbers relief**, turns the relief of the numbers on (lit) or off.

## Picture Lists

**Dice Pack**, **Theme**, **Texture**, **Material**, **Ink** and **Font** show a small picture of the current choice. Click one to open its list of pictures. The list opens over the fields, so the preview stays in view.

- Themes come in groups, each shown on a die. Hover a theme to see its id.
- Textures, materials and fonts are shown on a plain light grey die.
- **Theme's texture**, **Theme's material**, **Theme's ink** and **Theme's font** show a palette sign, since what you get depends on the theme.
- **- Custom -** shows a die in your own colors.

Long lists have a **Filter** box. With the keyboard, Tab moves from picture to picture and Enter picks one. Escape, a click outside the list, or Tab out of it closes the list without a change.

While a list is open, the dice in the preview take the look of the picture under the pointer, or of the one you reach with Tab, before you pick it. If you close the list without picking, the dice go back as they were.

## Dice Packs

The **Dice Pack** list has two parts:

- **Customizable dice** - Packs that take your theme and colors. *Standard* comes first, then *Rounded*, then packs like *Dot (White)* and *Foundry VTT*.
- **Designer dice** - Packs that give some or all of their dice a look of their own, with 3D models or a fixed theme, like *Spectrum*.

![The Dice Pack list](../../../assets/appearance-dice-pack-list.webp)

*Rounded* gives you the *Standard* dice with rounded edges and corners. It has all the die types of *Standard*, and every field works on it the same way. The numbers are a little smaller.

Inside each part, the packs of Dice So Nice! come first, then the packs of each brand under its name. A pack shows its d20, or its die with the most faces if it has no d20. Some packs come with a picture of their own.

A pack with 3D models that are not loaded yet shows a plain die with an eye button, **Load the preview**. Click the eye to load that die and see it. A click on the picture picks the pack. Until its 3D models are loaded, a pack does not show on the dice in the preview, even if it has a picture of its own.

With a die open, the packs that do not have that die are greyed out.

Under a **Designer dice** pack, the fields below **Dice Pack** may change only some of your dice. On **All dice**, while the pointer or the keyboard is on a field, or while its list is open, the dice that field changes come a little closer. When the fields change none of the dice in the preview, they are all disabled.

A field that changes none of your dice is disabled, like **Font** under *Foundry VTT*.

## Color Pickers

Four color fields let you fine-tune the dice appearance:

- **Label Color** - The color of the text/numbers on each face. The half black, half white button next to it, **Readable numbers**, picks black or white, whichever is easier to read on your dice as they are drawn, with their material and their texture.
- **Dice Color** - The base color of the dice body. The button next to it, **Random color**, picks a color for you.
- **Outline Color** - The color of the outline around each label. The **×** next to it, **No outline**, removes the outline.
- **Edge Color** - The color of the dice edges (bevels). The **×** next to it, **Same as the dice color**, gives the edges the **Dice Color**.

On a theme with one color per field, like *Blood Moon* or *Black*, the color fields show the colors of the theme and you can change them. Your first change turns **Theme** into **- Custom -** and keeps the rest of the theme: its other colors, and its texture, material, ink and font in the fields still on **Theme's texture**, **Theme's material**, **Theme's ink** and **Theme's font**. A texture, material, ink or font you picked yourself stays. **Theme** and the fields that changed flash for a moment.

Themes with several colors or blends, like *Fire* or *Rainbow*, keep their color fields disabled. Pick **- Custom -** to set your own colors.

## Undo

**Undo**, at the bottom of the window, takes back your last change on the Appearance tab. A theme turned into **- Custom -** comes back in one step. Undo also takes you back to the die and the role where you made the change.

Undo is only shown on the Appearance tab. It starts over after **Reset to Default**, **Save as…** or an export.

## Per-Die Customization

You can give a die type its own look, for example a d20 of another color than your d6:

1. **Click a die**, or its name, in the 3D preview. The die shows large over a row of all your dice, and the fields switch to that die.
2. Change its fields. The title over the fields shows the name of the die with **Same as All dice**, then **Customized** once you change something.
3. Click **All dice**, on the left of the row, to go back. Click another die of the row to open it.

![An open d20 over the row of all dice](../../../assets/appearance-open-die.webp)

A customized die has a small dot next to its name, on **All dice** and in the row. Hover the name and the dot turns into a **×**: click it to remove the customization of that die without opening it, so it follows **All dice** again. The **×** next to **Customized** does the same for the open die. **Undo** brings the customization back. A die you open and leave unchanged keeps following **All dice**.

With the keyboard, Tab goes to the names under the dice and Enter opens a die.

With a die open, **Library Custom Die** sits next to **Dice Pack**. Pick a die of your [Dice Library](/foundryvtt-dice-so-nice/guide/dice-library/) there, or click the book button to open the library. While a library die is set, the other fields of that die are greyed out: the library die brings its own look.

## Custom Materials

Game systems and modules can add their own materials to the **Material** list. You select them like any other material.

Some of them come with their own settings. When that's the case, a cog button appears next to the **Material** field and opens the **Material Settings** dialog. These settings are saved with your appearance, so other players see your dice the same way you do.

Some built-in materials have settings too, for example to disable their own special effects or the glow around their dice.

Custom materials require **Realistic Lighting**, and **Advanced Translucent Rendering** for the translucent ones. Both are found in the [Display](/foundryvtt-dice-so-nice/guide/performance/#rendering-settings) tab. If you disabled one of them, you will see a default material instead. This only affects what you see, not what the other players see.

## Dice Roles

Some dice can play a specific role in your game: damage types, some system special dice, etc. When your game system or the GM makes a role customizable, a **Dice role** dropdown appears above the 3D preview. It lists *Basic* (your regular dice) plus every role you may customize, grouped by origin.

Picking a role swaps the whole Appearance tab to that role: same preview, same dice, same controls, different data. Your basic dice are untouched. With a character or a player picked in **Dice of**, you edit the roles of that character or player.

- Every field of a role starts on **Inherit**. An inheriting field falls back to the world appearance set by the GM for this role, then to the defaults of the package that registered the role, then to the **All dice** settings of your basic dice.
- The reset icon next to the **Dice role** dropdown clears your customization of the role you are editing, back to full Inherit. Your basic dice and the other roles are untouched.

The preview's test roll tags its dice with the selected role, so what you see is what those dice will look like in play.

If your GM gave the same dice to every player, *Basic* is not in the list. Without a role you may customize, the Appearance tab is not shown.

## More Dice Types

Check **Show more dice types**, under the preview, to show and customize special dice types like d3, d5, d7, d14, d16, d24, and d30. These dice are less common but used by some game systems (e.g., DCC). A customized die stays in the preview when the box is unchecked.

## Per-Actor Appearance

You can also configure a unique dice appearance for individual characters. If you own two or more characters, **Dice of**, at the top of the left column, lets you set their dice in this window too. See [Per-Actor Appearance](/foundryvtt-dice-so-nice/guide/actor-appearance/) for details.

## Disabling 3D Dice

If a player does not want 3D dice animations, they can set **Dice visibility** to *Hide all* in the [Preferences](/foundryvtt-dice-so-nice/guide/preferences/#visibility) tab or in the Dice So Nice! sidebar tab. This only affects that player. Other players continue to see their own 3D dice normally.

With *Hide all*, the settings window has no Appearance tab and opens on Preferences.
