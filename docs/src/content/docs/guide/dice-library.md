---
title: Dice Library
description: Manage your personal collection of custom dice created with the Dice Editor.
---

The Dice Library is your personal collection of custom dice. Each die you create with the [Dice Editor](/foundryvtt-dice-so-nice/guide/dice-editor/) is stored here and becomes available as a preset in your appearance settings.

## Accessing the Library

1. Open the Dice So Nice! configuration dialog.
2. Go to the **Appearance** tab.
3. Click a die, or its name, in the 3D preview to open it.
4. Click the book button next to **Library Custom Die** to open the Dice Library for that die type.

## Library Operations

From the Dice Library dialog, you can:

- **View** all custom dice you have created, each with a picture.
- **Create New** to make a new custom die in the [Dice Editor](/foundryvtt-dice-so-nice/guide/dice-editor/).
- **Edit** a die to change it in the Dice Editor.
- **Duplicate** a die to make a variant of it.
- **Delete** dice you no longer need.

## Using Custom Dice

Once a custom die is saved to your library, it appears in the **Library Custom Die** list of its die type, in the Appearance tab. Select it to use your custom die for all rolls of that type.

When you open the library from the book button of a die, the dice of that type also have a **Use for D20** button (or **Use for D6**, and so on). It selects the die for you in the Appearance tab.

![Use for D20 in the library opened from the book button of the D20](../../../assets/dice-library-use-for.webp)

## Rolling a Library Die by Name

You can roll a specific library die directly from the chat by adding a `die:` prefix inside flavor brackets:

```
/r 1d6[die:Fire Oracle]
```

This looks up a d6 named "Fire Oracle" in your library and uses its full appearance (base colors, textures, per-face overrides). The name matching is **case-insensitive**, so `[die:fire oracle]` works too.

### Rolling another player's die

Use the `User:Die` syntax to roll a die from another player's library:

```
/r 1d6[die:Alice:Fate Die]
```

The user name is matched case-insensitively. The die name can contain colons: only the first colon after `die:` separates the user from the die name.

### Multiple library dice in one roll

Each die term resolves its own flavor independently, so you can mix different library dice:

```
/r 1d6[die:Sun]+1d6[die:Moon]+1d6[die:Star]
```

### Behavior notes

- **Type matching is strict**: `[die:Fire Oracle]` on a d20 roll only finds a d20 named "Fire Oracle", not a d6 with the same name.
- **No match**: if the die name isn't found, the die silently uses your default appearance. No error is shown.
- **Independent of dice roles**: the `die:` prefix works even if "Apply optional dice role appearances" is disabled in your preferences. Regular flavors like `[fire]` still select a [dice role](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles) as before.

## World Library

Next to the personal libraries, the world has its own library of custom dice, owned by the GM and readable by every client. World dice are listed in the Dice Library dialog under **World Dice**, between your dice and the other players' dice. The GM can create (globe button at the bottom), edit, duplicate and delete them, and copy one of their own dice to the world library; players can copy a world die into their own library.

The world library is what the GM uses when setting the world-wide appearance of a [dice role](/foundryvtt-dice-so-nice/guide/preferences/#dice-roles-table-gm-only): the role's appearance editor only offers world dice, so every client can render them. Anyone can also roll a world die by name:

```
/r 1d6[die:world:Fire Oracle]
```

## Visibility

Your custom dice are visible to other players in the world. When you roll with a Library Custom Die, other players see your custom design.

## Import and Export

Custom dice definitions are included when you export your settings from the [Profiles & Data](/foundryvtt-dice-so-nice/guide/save-files/) tab. This lets you back up your library or transfer it between worlds.
