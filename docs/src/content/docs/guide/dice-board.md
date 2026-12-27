---
title: Dice Board
description: Roll your dice on a board you can move, resize and put in its own window.
---

The Dice Board lets you roll your dice on a board instead of the whole screen. You can move it and resize it like any other Foundry window, change its appearance, and detach it to put it on a second screen or to capture it for your stream.

![Dice Board tab](../../../assets/dice-board-tab.webp)

## Enabling the Board

The board is configured in the **Dice Board** tab of the 3D Dice Settings. Its first setting, **Dice board**, enables it:

- **Off** - The dice roll on the whole screen.
- **Always shown** - The board stays on your screen.
- **Shown while dice roll** - The board is hidden when there are no dice on it.

Whether your board is enabled, its position and its size are saved separately on each of your devices.

## Moving and Resizing

![A dice board with its three buttons shown](../../../assets/dice-board-grip.webp)

- Drag the bar in the middle of the top rim to move the board. Hover it to show its buttons: the Dice Board settings, **Detach** and **Close**.
- Drag the bottom right corner of the rim to resize the board.

## Detaching the Board

**Detach** moves the board to its own browser window. This is useful to put your dice on a second screen, or to capture them in your streaming software. The board fills this window and is resized with it.

To bring the board back, click the same button or close this browser window.

If you need a green screen, select the **Plain** surface and set its **Surface Color**.

## Appearance

- **Model** - The rim of the board:
  - **Plain** - A thin rim.
  - **Inlaid** - A wider rim with a metal line.
  - **Half-round** - A rim with a rounded top.
  - **Lights** - A wide rim with strips of orange light.
  - **Bracketed** - The plain rim with metal brackets on its corners. Only for the Rectangle, Hexagon and Octagon shapes.
  - **Mat** - No rim, like a dice mat.
- **Shape** - Rectangle, Rounded, Round, Hexagon or Octagon. **None** is a board with [no appearance](#a-board-with-no-appearance).
- **Surface** and **Surface Color** - The material of the floor, and its color. **Plain** is a single color.
- **Rim Material** and **Rim Color** - The material of the rim, like wood or steel, and its color. With **None**, the rim is a single color.
- **Floor Design** and **Design Color** - A symbol in the middle of the floor. The button at the end of the row lets you use your own image.
- **Design Material** - The material of the design, among the materials of the dice. It requires **Realistic Lighting**.
- **Design Relief** - Engraves the design in the floor.

The colors are optional. A material keeps its own colors until you pick one.

## The Default Board (GM Only)

As a GM, you can switch between **Default board for players** and **My board** at the top of the tab. The default board is the one your players get: whether it is enabled, its appearance, **Automatically scale dice based on the board size** and **Board collision sounds**.

Players can still change their own board. A setting they changed is marked as **Customized**, and the × next to it brings back the default.

## A Board With No Appearance

With **None** as the shape, the board is invisible. The dice roll in a rectangle of your screen, and your clicks go through it. Hover this rectangle to show its bar and its corner.

:::note[Rollable Area]
The **Rollable Area** setting of the previous versions is now a board with no appearance. If you had one, it was converted automatically.
:::

## Dice Size

- **Automatically scale dice based on the board size** - When enabled, the dice are smaller on a small board and larger on a large one. When disabled, they keep the size they have without a board, see **Auto Scale** and **Manual Scale** in [Preferences](/foundryvtt-dice-so-nice/guide/preferences/#scale-and-speed).

## Dice Sound

- **Board collision sounds** - The sound of the dice when they hit the table. **Automatic** follows the surface of your board, or uses felt when you have no board. Game systems and modules can add more sounds to this list.

Some dice have their own sounds: metal and wood dice, coins, and some of the dice presets and materials added by your game system or a module. When they come with their own table sound, it is used instead of your table surface.
