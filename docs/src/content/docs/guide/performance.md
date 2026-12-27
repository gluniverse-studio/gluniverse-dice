---
title: Display
description: Configure ambiance, rendering quality, and visual effects.
---

The Display tab controls the visual rendering of your 3D dice, from ambient lighting to performance-related quality settings. Your changes apply when you save. Only a change of **Ambiance** needs a reload.

![Display tab](../../../assets/display-tab.webp)

## Ambiance

- **Ambiance** - Select the lighting environment for your dice. Each ambiance provides different lighting and reflection patterns:
  - **Neutral** - Clean, balanced lighting
  - **Tavern** - Warm, atmospheric lighting
  - **Neon** - Vibrant, colorful lighting

Game systems and modules can add more ambiances to this list.

## Quality Preset

- **Image Quality** - Select **Automatic**, or one of the quality presets (Low, Medium, High) that configure the settings below. You can also adjust each setting individually after selecting a preset, the preset then shows *Custom*.

**Automatic** is the default. Dice So Nice lowers the quality when the dice slow your game down, and a notification tells you. It never goes back up by itself. To start over, select **Automatic** again and save. You can also select your own quality.

A game system or a module can change the display quality for a session. Your own settings come back after a reload, or as soon as you save a change to them.

## Rendering Settings

- **Realistic Lighting** - When enabled, uses realistic lighting (HDRI environment map). Disabling this drastically reduces visual quality but significantly improves performance. [Custom materials](/foundryvtt-dice-so-nice/guide/appearance/#custom-materials) also require this setting.
- **Shadows Quality** - Select how the dice cast their shadows (none, low, medium, high). **Low** draws a soft dark spot under each die and costs almost nothing, for weaker GPUs. **Medium** and **High** draw the real shadows of the dice, sharper at High.
- **Glowing Lights** - When enabled, dice with light effects (e.g., glowing materials) will emit a glow. Disable to save GPU resources.
- **Anti-aliasing** - Smooth the edges of dice:
  - **None** - No anti-aliasing, the lightest option
  - **MSAA (Hardware)** - Best quality, recommended for most GPUs
  - **SMAA (Software)** - Lighter alternative for older hardware
- **UHD Resolution Support** - Upscales the 3D rendering to take advantage of high-DPI screens (Retina, 4K). Only has an effect on HiDPI displays. Requires a high-end GPU.
- **Advanced Translucent Rendering** - Enables realistic glass rendering with refraction and advanced transparency effects. Disable for better performance.

## Immersive Darkness

- **Enable Immersive Darkness mode** - When enabled, your dice take the light of the scene. They get darker in a dark scene and take the color of its light, like an orange sunset.
