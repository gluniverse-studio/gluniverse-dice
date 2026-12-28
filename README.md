# GLUniverse Dice

3D dice for Foundry VTT v14: a modified version (soft fork) of **Dice So Nice!** by Simone and
JDW, based on version 7.0.1. It keeps Dice So Nice's public API (`game.dice3d`, the `diceSoNice*`
hooks, colorsets, roles and the `dice-so-nice` settings), so systems and modules built for Dice
So Nice work unchanged, and a world switching over keeps its dice settings.

## Install

In Foundry's setup screen: **Add-on Modules → Install Module**, paste this manifest URL into
**Manifest URL**, then **Install**:

```
https://github.com/gluniverse-studio/gluniverse-dice/releases/latest/download/module.json
```

Enable **GLUniverse Dice** in the world and keep **Dice So Nice!** disabled (the two declare a
conflict). Foundry v14 only. Updates arrive through Foundry's normal update check.

## What it adds to Dice So Nice

- **Everybody sees the same tumble.** Dice So Nice shows the same result on every screen, but each
  screen tumbles its dice its own way. Here a roll tumbles and lands the same way for every player
  whose window has room for it.
- **The result lights up.** When a die stops, the groove of its number fills with white light, flares and
  stays lit. Each player can turn it off.
- **The dice burn away.** After a time the GM sets for everybody (5 seconds by default), the dice
  burn away in spreading holes with a white edge.
- **Damage dice for Pathfinder 2e and Starfinder 2e.** Each of the sixteen damage types has its own die, with
  materials made for this module: flames behind a crust of lava, snow crystals in ice, viper scales over
  venom, riveted iron. Every type has its own color and pattern, so it can be told at a glance. In other systems they can be picked as themes.

[FORK.md](./FORK.md) says what changed and how, [ROADMAP.md](./ROADMAP.md) what is planned, and
[CREDITS.md](./CREDITS.md) lists the bundled assets and their credits. Licence: AGPL-3.0, like
Dice So Nice; the full source is this repository.

---

> Everything below is Dice So Nice's own README, kept as written, including its credits. Its
> install instructions are for Dice So Nice itself; to install GLUniverse Dice use the manifest
> URL above.

![Banner](./banner.jpg?raw=true)  
[![Forge Installs](https://img.shields.io/badge/dynamic/json?label=Forge%20Installs&query=package.installs&suffix=%25&url=https%3A%2F%2Fforge-vtt.com%2Fapi%2Fbazaar%2Fpackage%2Fdice-so-nice&colorB=4aa94a)](https://forge-vtt.com/bazaar#package=dice-so-nice)
[![Foundry Hub Endorsements](https://img.shields.io/endpoint?logoColor=white&url=https%3A%2F%2Fwww.foundryvtt-hub.com%2Fwp-json%2Fhubapi%2Fv1%2Fpackage%2Fdice-so-nice%2Fshield%2Fendorsements)](https://www.foundryvtt-hub.com/package/dice-so-nice/)
[![Foundry Hub Comments](https://img.shields.io/endpoint?logoColor=white&url=https%3A%2F%2Fwww.foundryvtt-hub.com%2Fwp-json%2Fhubapi%2Fv1%2Fpackage%2Fdice-so-nice%2Fshield%2Fcomments)](https://www.foundryvtt-hub.com/package/dice-so-nice/)
[![Translation status](https://weblate.foundryvtt-hub.com/widgets/dice-so-nice/-/main/svg-badge.svg)](https://weblate.foundryvtt-hub.com/engage/dice-so-nice/)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/E1E43RA5Z)

This module for Foundry VTT adds the ability to show a 3D dice simulation when dice are rolled.

![Preview](./dice-so-nice.gif?raw=true)

[[_TOC_]]

# Installation

To install, search for "Dice So Nice" in the module browser inside Foundry VTT.

Alternatively, you can manually install the module by following these steps:

1. Inside Foundry, select the Game Modules tab in the Configuration and Setup menu.
2. Click the Install Module button and enter the following URL: https://gitlab.com/riccisi/foundryvtt-dice-so-nice/raw/master/module/module.json
3. Click Install and wait for installation to complete.

Dice So Nice! is also available on [The Forge](https://forge-vtt.com/bazaar#package=dice-so-nice).

# Documentation

- **[User Guide](https://riccisi.gitlab.io/foundryvtt-dice-so-nice/guide/getting-started/)** — Settings, customization, special effects, and everything you need to get the most out of your 3D dice.
- **[Developer & API Docs](https://riccisi.gitlab.io/foundryvtt-dice-so-nice/api/integration/)** — API reference, custom presets, dice systems, hooks, and integration guide for module and system developers.

# Compatibility

Compatible with Foundry VTT v14 and later.

If you need to use an older Foundry version, please [download a compatible older version](https://foundryvtt.com/packages/dice-so-nice/).

# Development and Contributing

Dice So Nice! is a free and open source project. You can contribute by submitting a [merge request](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/merge_requests) or by opening a [GitLab issue](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/issues).

Translations are managed on the Foundry Hub Weblate. Check the [Weblate page](https://weblate.foundryvtt-hub.com/engage/dice-so-nice/) to contribute.

[![Translation status](https://weblate.foundryvtt-hub.com/widgets/dice-so-nice/-/multi-auto.svg)](https://weblate.foundryvtt-hub.com/engage/dice-so-nice/)

## Build instructions

```
npm install
npx rollup -c -w
```

# Contributors

A huge thank you to everyone who has contributed code, models, translations, and feedback over the years.

- **[JDW](https://gitlab.com/JiDW)** — Main developer and maintainer since v2.
- **[Simone](https://gitlab.com/riccisi)** — Creator of the project. Entire v1, co-developed v2 and many features.
- **[Aioros](https://gitlab.com/Aioros)** — AppV2 migration, manual throws, d4 custom label support, and many bug fixes.
- **[Steve Barnett](https://gitlab.com/mooped)** — d14, d16, d24, and d30 geometries. Developer on the [DCC system](https://www.foundryvtt-hub.com/package/dcc/).
- **RoiLeaf** - Original idea and first version of the Dice Board.

[View all contributors](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/graphs/master)

# Sponsors and partners

Dice So Nice! is free and open source, and some of its development has been funded by companies who chose to invest in a tool the whole community gets to use. Thank you.

- **[Foundry VTT](https://foundryvtt.com)** — Official partner since 2022. Foundry VTT supports the ongoing development of Dice So Nice! and works with us on the rolling API that makes deep 3D dice integration possible.
- **[Metamorphic Digital](https://www.metamorphic-digital.com/)** — Sponsored the custom physics shape API (`addDiceShape`, v6.3.0), which lets custom 3D models roll on their own collider.

# Acknowledgment

Based on the "Online 3D dice roller" by Anton Natarov, published under public domain.

> "You can assume that it has the MIT license (or that else) if you wish so. I do not love any licenses at all and prefer to simply say that it is completely free =)" - Anton Natarov

v2 of "Dice So Nice" was based on Anton's fork from MajorVictory, with his direct consent.

d10 geometry created by Greewi who did all the maths for our custom "Pentagonal Trapezohedron". You can find his homebrewed (French) TTRPG Feerie/Solaires here: https://feerie.net

Built on [Three.js](https://threejs.org/), [cannon-es](https://pmndrs.github.io/cannon-es/), and [three.quarks](https://github.com/Alchemist0823/three.quarks).

## Theme and model credits

- **Spencer Thayer:** `Thylean Bronze` theme
- **Foundry VTT:** For the FVTT Logo in the `Foundry VTT` preset and in the Dice Board designs.
- **LyncsCwtsh:** For the `Spectrum` system.
- **MajorVictory:** For a lot of the themes added in v2!
- **Kenney:** For various textures and assets (CC0) on https://kenney.nl
- The sounds below come from Freesound and were edited for the module. Licenses: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
  - **klankbeeld:** For the sound of the [`Abyss`](https://freesound.org/people/klankbeeld/sounds/260216/) rift opening (CC BY 4.0)
  - **Moulaythami:** For the sound of [`Static Fork`](https://freesound.org/people/Moulaythami/sounds/576590/) (CC BY 4.0)
  - **EminYILDIRIM:** For the sounds of [`Gold Strike`](https://freesound.org/people/EminYILDIRIM/sounds/541477/), [`Tidal Sigil`](https://freesound.org/people/EminYILDIRIM/sounds/572141/), [`Frost Bloom`](https://freesound.org/people/EminYILDIRIM/sounds/550267/), [`Sunbreak`](https://freesound.org/people/EminYILDIRIM/sounds/563662/), [`Arcane Rift`](https://freesound.org/people/EminYILDIRIM/sounds/541480/) and [`Supernova`](https://freesound.org/people/EminYILDIRIM/sounds/541480/) (CC BY 4.0)
  - **LloydEvans09:** For the jump of [`Jump Drive`](https://freesound.org/people/LloydEvans09/sounds/185849/) (CC BY 4.0)
  - **ZeltBolt:** For the sound of [`Zephyr`](https://freesound.org/people/ZeltBolt/sounds/833074/) (CC BY 4.0)
  - **juskiddink:** For the sounds of [`White Glow`](https://freesound.org/people/juskiddink/sounds/62055/) and [`Supernova`](https://freesound.org/people/juskiddink/sounds/108640/) (CC BY 4.0)
  - **duckduckpony:** For the wind of [`Magic Vortex`](https://freesound.org/people/duckduckpony/sounds/130509/) (CC BY 4.0)
  - **Benboncan:** For the sound of [`Epic Fail`](https://freesound.org/people/Benboncan/sounds/73581/) (CC BY 4.0)
  - **SilverIllusionist:** For the fire burst of [`Last Cinder`](https://freesound.org/people/SilverIllusionist/sounds/472688/), [`Cinder Draft`](https://freesound.org/people/SilverIllusionist/sounds/472688/), [`Burning Sigil`](https://freesound.org/people/SilverIllusionist/sounds/472688/) and [`Supernova`](https://freesound.org/people/SilverIllusionist/sounds/472688/) (CC BY 4.0)
  - **CTCollab:** For the sounds of [`Cinder Draft`](https://freesound.org/people/CTCollab/sounds/223611/) and [`Burning Sigil`](https://freesound.org/people/CTCollab/sounds/223611/) (CC BY 3.0)
- **Lorc** and **Delapouite:** For Dice Board designs (CC BY 3.0) on https://game-icons.net
- **The Inter Project Authors:** For the `Inter Black` font (SIL Open Font License 1.1) on https://github.com/rsms/inter
- **The Barlow Project Authors:** For the `Barlow` font the damage dice of GLUniverse Dice use, with a changed space (SIL Open Font License 1.1) on https://github.com/jpt/barlow
- **The Ma Shan Zheng Project Authors:** For the `Ma Shan Zheng` font (SIL Open Font License 1.1) on https://github.com/googlefonts/mashanzheng

Many thanks to the people who continue to support us on Discord, to the amazing system and module developers who integrate our module, and to the artists who have let us integrate their textures in Dice So Nice!

# Feedback

Every suggestion and feedback is appreciated. Please contact JDW (`@jidw`) on Discord.

To report a bug, please open a new issue [in our tracker](https://gitlab.com/riccisi/foundryvtt-dice-so-nice/-/issues).

# License

FoundryVTT Dice So Nice is a module for Foundry VTT by Simone and JDW and is licensed under [GNU AFFERO GENERAL PUBLIC LICENSE](./LICENSE.md).

The Foundry VTT platform integration is licensed under Foundry Virtual Tabletop [EULA - Limited License Agreement for module development](https://foundryvtt.com/article/license/).
