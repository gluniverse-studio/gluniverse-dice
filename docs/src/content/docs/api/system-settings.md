---
title: System Settings
description: Framework for managing custom settings in DiceSystem, including boolean, string, color, file, and select types.
---

The `DiceSystem` class provides a robust framework for managing various types of settings related to dice systems. These settings work like native Dice So Nice settings like "texture" or "font style." They are also shared across users in the same way. They can be of different types, such as boolean, string, color, file, etc.

## Adding Settings

To add a setting to a `DiceSystem`, you can use one of the provided methods such as `addSettingBoolean`, `addSettingString`, `addSettingColor`, `addSettingFile`, `addSettingSelect`, and `addSettingRange`. Each method requires an argument object that specifies the properties of the setting.

### Boolean Setting

A boolean setting allows you to store a true/false value.

```javascript
myDSNSystem.addSettingBoolean({
    id: 'enableFeatureX',
    name: 'Enable Feature X',
    defaultValue: false
});
```

### String Setting

A string setting allows you to store a text value.

```javascript
myDSNSystem.addSettingString({
    id: 'userName',
    name: 'User Name',
    defaultValue: 'Anonymous'
});
```

### Color Setting

A color setting allows you to store a color value in HEX format.

```javascript
myDSNSystem.addSettingColor({
    id: 'backgroundColor',
    name: 'Background Color',
    defaultValue: '#FFFFFF'
});
```

### File Setting

A file setting allows you to store a reference to a file.

```javascript
myDSNSystem.addSettingFile({
    id: 'customTexture',
    name: 'Custom Texture',
    defaultValue: ''
});
```

### Select Setting

A select setting allows you to choose from a list of options.

```javascript
myDSNSystem.addSettingSelect({
    id: 'diceType',
    name: 'Dice Type',
    defaultValue: 'd6',
    options: {
        d4: 'D4',
        d6: 'D6',
        d8: 'D8',
        d10: 'D10',
        d12: 'D12',
        d20: 'D20'
    }
});
```

### Range Setting

A range setting allows you to store a number, picked with a slider.

```javascript
myDSNSystem.addSettingRange({
    id: 'glowIntensity',
    name: 'Glow Intensity',
    defaultValue: 50,
    min: 0,
    max: 100,
    step: 5
});
```

## Formatting Settings

The `DiceSystem` class also supports special formatting settings, which can be used to add visual elements or custom HTML content to the settings dialog.

### Separator

A separator is a visual element used to organize settings into sections.

```javascript
myDSNSystem.addSettingSeparator({ name: 'General Settings' });
```

### HTML

An HTML setting allows you to include custom HTML content in the settings dialog.

```javascript
myDSNSystem.addSettingHTML({ name: '<strong>Custom HTML Content</strong>' });
```

## Showing a setting only for some values

Every method above takes a `showIf` object. The setting is then only shown in the dialog when another setting has the given value. This is useful when a choice opens its own options.

```javascript
myDSNSystem.addSettingSelect({
    id: 'inside',
    name: 'Inside',
    defaultValue: 'nothing',
    options: { nothing: 'Nothing', shape: 'A shape', liquid: 'A liquid' }
});

// only shown when "Inside" is set to "A shape"
myDSNSystem.addSettingSelect({
    id: 'shape',
    name: 'Shape',
    defaultValue: 'sword',
    options: { sword: 'Sword', skull: 'Skull' },
    showIf: { inside: 'shape' }
});
```

- The key is the `id` of the other setting. For a boolean setting, use `true` or `false`.
- An array means any of these values: `showIf: { inside: ['shape', 'liquid'] }`.
- With several keys, all of them have to match.

## Localization

The name of a setting, the title of a separator and the labels of the options of a select can be localization keys.

## Retrieving and Using Settings

You can read these settings in `appearance.systemSettings`, in the callbacks of `registerProcessMaterialCallback` and `registerBeforeShaderCompileCallback`. To learn more, see the [Custom shaders](/foundryvtt-dice-so-nice/api/shaders/) documentation.

## Full demo
![image](../../../assets/wiki/06db602d_image.webp)

```js
const HDSystem = new DiceSystem(
    'trs-housedivided-dice-set',
    'A House Divided',
    'default',
    'The Rollsmith'
);
HDSystem.addSettingHTML({
    name: '<h3>Enable both colors to animate glow.</h3>'
});
HDSystem.addSettingColor({
    id: 'color1',
    name: 'Primary Glow Color',
    defaultValue: '#6866b4'
});
HDSystem.addSettingBoolean({
    id: 'enableColor1',
    name: 'Enable Primary Glow',
    defaultValue: false
});
HDSystem.addSettingColor({
    id: 'color2',
    name: 'Secondary Glow Color',
    defaultValue: '#b74a01'
});
HDSystem.addSettingBoolean({
    id: 'enableColor2',
    name: 'Enable Secondary Glow',
    defaultValue: false
});

if (game.modules.get('house-divided')?.active) {
    HDSystem.addSettingHTML({
        name: "<h3>Override for 'A House Divided' scenes</h3>"
    });
    HDSystem.addSettingBoolean({
        id: 'enableHouseDividedAutoGlow',
        name: "'A House Divided' Glow Override",
        defaultValue: true
    });
}
```
