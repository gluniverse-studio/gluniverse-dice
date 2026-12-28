---
title: Dice Editor
description: Create custom dice with per-face labels, images, icons, inks and colors using the Dice Editor.
---

The Dice Editor lets you create fully custom dice with per-face labels, images, icons, inks, colors and textures. Custom dice are stored in your personal [Dice Library](/foundryvtt-dice-so-nice/guide/dice-library/) and the other players see them when you roll.

![Dice Editor](../../../assets/dice-editor.webp)

## Accessing the Editor

1. Open the [Dice Library](/foundryvtt-dice-so-nice/guide/dice-library/) from the Appearance tab: click a die in the 3D preview, then the book button next to **Library Custom Die**.
2. From the Library, click **Create New** to start a new die, or **Edit** to modify an existing one.

## The 3D Preview

- **Drag** to turn the die.
- **Click** a face to select it.
- **Ctrl+click** to select several faces.

On a d4, each value is printed on three faces, so a click selects a value instead of a face.

## Editing Faces

When no face is selected, the fields apply to **All faces**. Once you select one or more faces, the fields only change these faces. A field you did not change on a face shows **Inherit** and follows **All faces**.

A field with its own value on a face has a small dot next to its name. Hover the name and click the **×** to remove it.

![The 20 selected, with its own ink and color](../../../assets/dice-editor-face.webp)

## The Fields

- **Die Name** - The name of the die in your library.
- **Label** - The text of the selected faces. It can also be an [icon, an emoji](#icons-and-emoji) or a [picture](#pictures).
- **Size** - The size of the numbers, or of the picture.
- **Vertical Position** - Moves the numbers or the picture up or down. Useful with a font that isn't centered.
- **Font** - Any font added via Foundry's Font Manager is available here.
- **Ink** - The ink of the numbers, see [Inks](#inks).
- **Label Color**, **Outline** and **Dice Color** - They have the same buttons as in the [Appearance tab](/foundryvtt-dice-so-nice/guide/appearance/#color-pickers).
- **Texture** - A texture of the list, or an image of your own with the file button. Large images can slow things down.
- **Blend Mode** - How the texture combines with the dice color. Each texture has a default blend mode. **Hue Shift** recolors the texture with the dice color.
- **Material** and **Edge Color** - For the whole die only.

Some inks and materials have their own settings. Use the cog button next to the field to change them. They are for the whole die, so if you set another ink on a single face, its default settings are used.

The stamp buttons next to **Font** and **Texture** turn the relief of the numbers and of the texture on or off.

On a d4, **Dice Color**, **Texture** and **Blend Mode** are for the whole die only.

## Icons and Emoji

The button next to **Label** opens a list of icons and emoji. The **Filter** box finds them by name: "skull", "sun", "dragon". You can also paste any emoji in **Label**.

![The list of icons and emoji](../../../assets/dice-editor-glyphs.webp)

## Pictures

The picture button next to **Label** puts an image on the selected faces. You can then flip it, resize it with **Size** and move it with **Vertical Position**.

To color a picture, turn on **Use Label Color** next to it. It is then drawn only in the **Label Color**, with the **Ink** of the face, so this works best with icons and logos on a transparent background. Pictures have no outline.

## Inks

The inks are the same as in the [Appearance tab](/foundryvtt-dice-so-nice/guide/appearance/#all-dice), but you can also set them per face. For example, select **Glowing** on a single face to make only its number glow.

A picture keeps its own look with any ink, and only **Glowing** changes it. If **Use Label Color** is on, the ink is used like on a number.

A die can have up to three inks besides the one of its material.

## Saving

Click **Save** to add the die to your library. It then appears in the **Library Custom Die** list of its die type, in the Appearance tab. **Undo** takes back your last change.

Once saved, **Copy Die ID** in the menu of the title bar gives you the ID of the die, for macros and modules.

## Import and Export

Custom dice definitions are included when you export your settings from the [Profiles & Data](/foundryvtt-dice-so-nice/guide/save-files/) tab. This lets you back up your designs or transfer them between worlds.
