---
title: System Settings
description: Settings of dice systems, materials and inks, including boolean, string, color, file, select and range types, sending them to a shader, and setting types of your own.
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

## Sending a setting to your shader

Give a setting the `uniform` option, with the name of a uniform of your shader. Dice So Nice creates the uniform and gives it the value of the setting for each die, so you only declare it in your GLSL.

In this example, the three settings of an ink are sent to its shader:

```javascript
import { DiceLabelInk } from '../dice-so-nice/api.js';

Hooks.once('diceSoNiceReady', (dice3d) => {
    const lava = new DiceLabelInk('my-module.lava', 'Lava').setGlow().setShader(`
        uniform float lavaHeat;
        uniform vec3 lavaTint;
        uniform sampler2D lavaPattern;
        void diceInk(inout DiceInk ink, in DiceInkInfo info) {
            vec3 pattern = texture2D(lavaPattern, info.position.xy * 0.5 + 0.5).rgb;
            ink.color = lavaTint * pattern;
            ink.glow *= lavaHeat;
        }`);
    lava.addSettingRange({ id: 'heat', name: 'Heat', defaultValue: 1, min: 0, max: 2, step: 0.1, uniform: 'lavaHeat' });
    lava.addSettingColor({ id: 'tint', name: 'Tint', defaultValue: '#ff6600', uniform: 'lavaTint' });
    lava.addSettingFile({ id: 'pattern', name: 'Pattern', uniform: 'lavaPattern' });
    dice3d.addLabelInk(lava);
});
```

Here is what a shader receives for each type of setting:
- a range or a select: a `float`. The keys of the options of a select must then be numbers
- a boolean: a `float`, 1 or 0
- a color: a `vec3`, in the same color space as the colors of the die
- a file: a `sampler2D` with the picture, white when there is no picture

On a material or a dice system, declare the uniform in your shader callback, see [Materials](/foundryvtt-dice-so-nice/api/materials/#custom-shaders).

## Your own setting types

To add a type of setting, extend `DiceSystem`, `DiceMaterial` or `DiceLabelInk` and add the setting with `addSetting(type, options)`. The options are the ones of the methods above, and any other field you give is kept on the setting. Then override these methods for your type, and call `super` for the other types:
- `renderSetting(setting, input)` returns the field, as HTML or as an element. `input` has the `name` the field must have, its `value` and the `label` of the line. Dice So Nice draws the label and the line around your field
- (Optional) `activateSetting(setting, element)` adds your listeners. It is called once for each line, the first time the settings dialog shows it. `element` contains your field
- (Optional) `settingUniform(setting, value)` returns the value sent with the `uniform` option: a number, a three.js `Color` or a `Vector`

The field must be one form field (`input`, `select` or `textarea`) with the name of `input.name`, and its value a text, a number or a boolean. When your own code changes its value, fire a `change` event on it, as the browser does when the player edits it.

In this example, an angle is typed in degrees and sent to the shader in radians. `withAngle` adds the type to any of the three classes, so `withAngle(DiceMaterial)` and `withAngle(DiceSystem)` work the same way.

```javascript
import { DiceLabelInk } from '../dice-so-nice/api.js';

const ANGLE = 'my-module.angle';
const withAngle = Base => class extends Base {
    renderSetting(setting, input) {
        if (setting.type !== ANGLE) return super.renderSetting(setting, input);
        const field = document.createElement('input');
        Object.assign(field, { type: 'number', name: input.name, value: input.value, min: 0, max: 360, step: 15 });
        return field;
    }

    activateSetting(setting, element) {
        if (setting.type !== ANGLE) return super.activateSetting(setting, element);
        element.querySelector('input').addEventListener('change', event => event.target.value = Math.round(event.target.value / 15) * 15);
    }

    settingUniform(setting, value) {
        return setting.type === ANGLE ? value * Math.PI / 180 : super.settingUniform(setting, value);
    }
};

Hooks.once('diceSoNiceReady', (dice3d) => {
    const stripes = new (withAngle(DiceLabelInk))('my-module.stripes', 'Stripes').setShader(`
        uniform float stripesAngle;
        void diceInk(inout DiceInk ink, in DiceInkInfo info) {
            vec2 direction = vec2(cos(stripesAngle), sin(stripesAngle));
            ink.color *= 0.4 + 0.6 * step(0.5, fract(6.0 * dot(info.position.xy, direction)));
        }`);
    stripes.addSetting(ANGLE, { id: 'angle', name: 'Angle', defaultValue: 45, uniform: 'stripesAngle' });
    dice3d.addLabelInk(stripes);
});
```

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
