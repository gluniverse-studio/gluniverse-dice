# GLUniverse Dice: fork notes

## Notice (AGPL-3.0 section 5)

**GLUniverse Dice is a modified version of [Dice So Nice!](https://gitlab.com/riccisi/foundryvtt-dice-so-nice)
by Simone (riccisi) and JDW.** It is based on Dice So Nice 7.1.0 (upstream commit `ce138f1`) and is
distributed under the same licence, the GNU Affero General Public License v3
([LICENSE.md](./LICENSE.md)). Every upstream copyright notice and credit is kept; see
[README.md](./README.md) and [CREDITS.md](./CREDITS.md).

Changes from Dice So Nice, newest last:

| Date | Change |
|---|---|
| 2026-11-07 | Forked from Dice So Nice 6.4.5. Package renamed to `gluniverse-dice` / "GLUniverse Dice", declared as conflicting with `dice-so-nice`. The `dice-so-nice` identity stays reachable (see [Identity](#identity)). |
| 2026-12-27 | Rebuilt on Dice So Nice 7.0.1. Everything the 6.4.5 fork added was taken out, and only the features below came back, written anew for 7. See [Taken out in 7.0.1-glu.1](#taken-out-in-701-glu1). |
| 2026-12-27 | Shared tumbles: every client that shows a throw sees the dice tumble and land the same way. See [Shared tumbles](#shared-tumbles). |
| 2026-12-27 | Result glow: the number a die shows lights up when that die stops. See [Result glow](#result-glow). |
| 2026-12-27 | Burn away: the dice leave the table by burning away, after a time the GM sets. See [Burn away](#burn-away). |
| 2026-12-28 | Result glow made again: the groove of the number is a white light, whatever the colours of the die. |
| 2026-12-28 | Damage dice: a material and a theme for each of the sixteen damage types of Pathfinder 2e. See [Damage dice](#damage-dice). |
| 2026-12-29 | Moved to Dice So Nice 7.1.0. Nothing of ours changed or was dropped. |

The AGPL requires the corresponding source to be offered to everyone who receives the module. The
repository is public, so the source is offered next to every release.

**Releases.** `.github/workflows/release.yml`, run by hand (Actions → Release → Run workflow).
Versions are `<DSN base>-glu.N`. Blank bumps N from the latest such tag; after a move to a new Dice
So Nice version, type the first one (for example `7.1.0-glu.1`). It stamps `package.json` and
`module/module.json`, builds with `npm run build:prod`, runs the tests, commits the bump, and
publishes `module.json` and `module.zip` (made from `dist/`, without source maps). Manifest URL:
`https://github.com/gluniverse-studio/gluniverse-dice/releases/latest/download/module.json`.

Licence field: upstream's `package.json` says `"AGPL"` without a version, and LICENSE.md is the
v3 text. We kept `"AGPL"`. Choosing between `AGPL-3.0-only` and `AGPL-3.0-or-later` is a
licensing decision for the maintainer, not a refactor.

## The rule: new files, minimal hooks

We keep Dice So Nice's public API whole (`game.dice3d`, every `diceSoNice*` hook, colorsets,
roles, `term.options.colorset` / `appearance`), so every system and module that integrates DSN
works unchanged. To keep following upstream cheap:

1. **New behaviour goes in new files**, in `module/glu/`. Never inline a feature into an upstream file.
2. **Use an upstream hook when there is one** (`diceSoNiceShaderOnBeforeCompile`,
   `diceSoNiceDiceSpawn`, …). Otherwise an upstream file gets one import plus one call, marked
   `//GLUniverse Dice`.
3. **Every upstream file we touch is listed below**, with the reason. Update the table in the
   same commit.
4. **Before adding a feature, check that upstream doesn't have it by now.** Most of what the 6.4.5
   fork added came to Dice So Nice 7 in its own form.

### Upstream files we touch

| File | Change | Why |
|---|---|---|
| `module/main.js` | Line 1: `import "./glu/index.js";` | Entry for everything we add. Must stay the first import so the identity shim installs before any init hook. |
| `module/module.json` | id, title, description, version, authors (GLUniverse added, DSN authors kept), URLs, `license`, `relationships.conflicts`, extra `lang/glu-en.json` entry | Package identity and the texts of our settings. |
| `rollup.config.js` | Import `tools/rollup-glu.js`; add `gluIdentityReplace()`; GitHub download URL | Build-time id rewrite. |
| `package.json`, `package-lock.json` | name, version, URLs, scripts; dependency `@rollup/plugin-replace` | Package metadata. |
| `README.md` | Fork section at the top | AGPL notice. Everything upstream wrote is kept. |
| `.gitignore` | `tests/.build/`; `.github` narrowed to `.github/*` with `!.github/workflows/` | Test bundles; our release workflow is tracked. |
| `module/engine/ThrowEngine.js` | One import; in `simulate`, the `simulateThrow` call to the worker goes through `simulateThrow(this, throws, …)` | Shared tumbles: the worker is asked for the shared one first. |
| `module/web-workers/PhysicsWorker.js` | One import; operation `simulateShared` and its method, which calls `sharedReplay` | The worker side of shared tumbles. |
| `module/throw/ThrowPipeline.js` | In `show`, a synchronized roll without a launch seed gets one before it is sent | Rolls shown through the API (`showForRoll`, `show`) have no message to take the seed from. |
| `module/Dice3D.js` | One import; in `_afterShow`, `if (burnAwayDice(this)) return;` before Dice So Nice hides the dice, and its delay goes through `hideDelay(…)` | Burn away, and the world's time on the table. |

Files that are entirely ours: `FORK.md`, `ROADMAP.md`, `CREDITS.md`, `DEVELOPMENT.md`, `AGENTS.md`,
`CLAUDE.md`, `module/glu/*`, `tools/*`, `tests/*`, `docs/mocks/*`, `.github/workflows/release.yml`, `module/web-workers/sharedReplay.js`, `module/lang/glu-en.json`, `module/fonts/glu-barlow*`.

## Identity

The module id is `gluniverse-dice`. Systems and modules that integrate Dice So Nice find it as
`dice-so-nice` in three ways, each handled differently:

| Lookup | Example | What we do |
|---|---|---|
| Package lookup | `game.modules.get("dice-so-nice")?.active`; the user's `gluniverse-foundry-modules` gates Spotlight Roll, Combat Intro, PF2e FX and the stream dice wait on it, and checks `version` major ≥ 6 | `module/glu/LegacyIdentity.js` overrides `get`/`has` **on the `game.modules` instance** to map `dice-so-nice` to our package. Iteration is untouched, so the package is never listed twice. Our version follows Dice So Nice's (`7.1.0-glu.N`), so gates on a major version pass. |
| Flag scope | `user.getFlag("dice-so-nice", "settings")` throws unless the scope is an active package id | The shim adds `dice-so-nice` to `CONFIG.DatabaseBackend.getFlagScopes()`. The server does not validate flag scopes. |
| Namespaces that are only strings | `game.settings.get("dice-so-nice", …)`, keybindings, tours, CSS classes `.dice-so-nice`, flags written as data, hook names | **Unchanged on purpose.** Foundry does not validate settings, keybinding or tour namespaces against package ids (checked in v14.370 `client-settings.mjs`, `client-keybindings.mjs`, and the server `Setting` document). Keeping them means an existing DSN world keeps every setting, appearance and role when it switches to GLUniverse Dice. The settings UI files them under our package because its category lookup goes through `game.modules.get`. |
| Socket channel and asset URLs | `module.dice-so-nice`, `modules/dice-so-nice/sounds/…` | These **must** follow the real id: the server only relays `module.<id>`, and serves files at `modules/<id>/`. `tools/rollup-glu.js` rewrites both strings at bundle time, so the ~110 upstream source lines stay untouched. |

**Timing.** Foundry evaluates system scripts before module scripts, then runs
`globalThis.game = await Game.create()` and fires `init`. A system's `init` listener therefore
runs before ours. The shim does not wait for `init`: at script evaluation it traps the
`globalThis.game` assignment and installs the moment `game.modules` exists, before any package
code can look. An `init` fallback covers anything unusual.

**Conflict.** If the real Dice So Nice is **active**, the shim never shadows it; with both
active it logs an error and shows a permanent notification. Installed but disabled (a server
that switched over and kept DSN on disk), the shim still maps `dice-so-nice` to us: otherwise
`get("dice-so-nice")?.active` reads false for every integration, and Foundry files DSN's settings
under the disabled package's own tab (`SettingsConfig._categorizeEntry` uses
`game.modules.get(namespace)`). `tests/legacyIdentity.test.mjs` covers the three cases. `relationships.conflicts` makes
Foundry warn at activation.

Options considered:

1. *Keep the id `dice-so-nice`.* No shim needed, but it cannot coexist with DSN, and Foundry's
   package browser and The Forge would treat us as DSN. Rejected: the brief asks for a rename.
2. *Insert a second entry under `dice-so-nice` into `game.modules`.* Every iteration (module
   list, flag scopes, compatibility checks) would see the package twice. Rejected.
3. *Instance-level `get`/`has` alias plus flag scope, string namespaces unchanged* (chosen).
   It is invisible to iteration and needs zero edits in other packages. Residual risk: code that
   iterates `game.modules` looking for the id `dice-so-nice` will not find it. None of the
   user's packages do this.
4. *Ask every integrating package to also check `gluniverse-dice`.* Works for the user's own
   packages, not for the ecosystem. Keep it as a belt-and-braces change in
   `gluniverse-foundry-modules` later; it is not required.

The remaining residue: the tour selectors in `DiceTourMain.js` that target
`[data-tab="dice-so-nice"]` in the settings window now see the tab id `gluniverse-dice`
(SettingsConfig names a category by `module.id`). The guided tour's settings steps need a check in
a running Foundry.

## Shared tumbles

`module/glu/SharedThrow.js` (main thread) and `module/web-workers/sharedReplay.js` (worker).

Dice So Nice 7 gives each message a launch seed, so every client throws the dice in the same
direction and strength, but the tumble differs: start poses are random and the board has the size of
each screen. Here a seeded throw is simulated on a **reference table** that is the same for
everybody (15 x 9.6 die sizes), alone in a clean world, with Dice So Nice's own launch code drawing
from a generator seeded with the launch seed, the dice and their results. Only the finished replay
is placed on the local board: scaled to the size of the dice there, centred in the roll area, and
stretched by -8% to +15% along each axis to use the space. No new network message: the seed travels
in the data Dice So Nice already sends.

A client plays the throw with its own physics instead, as Dice So Nice does, when the shared one
would look wrong there:

- the roll area is too small for the table (a Dice size over about 130% in a full HD window, a narrow window or a small tray);
- a die already on the board, or a tabletop object, is in the way: dice never pass through each other;
- the throw is of persistent dice, which start from where they lie, or has no seed.

The result is Foundry's either way. The clients need the same version of this module and the same
shape for each die type.

## Dice shader

`module/glu/fx/DiceShader.js`, through the hook `diceSoNiceShaderOnBeforeCompile`. The glow and the
burn are compiled into every die, switched off by uniforms, so using them on the table compiles no
dice shader. The uniforms are in `material.userData.uniforms`, which `die.isolateMaterial()` copies
for one die. `tests/diceEffects.test.mjs` fails when Dice So Nice moves the lines they hang on.

## Result glow

`module/glu/fx/DiceGlow.js`, `GlowTime.js` (timing), and the glow part of `DiceShader.js`. Client
setting `settleGlow`.

The groove of the number a die shows is a white light. It lights up the moment that die stops, not
at the end of the throw: the light runs through the groove from the middle of the face, flares, and
settles in 1.4 s. The groove is brightest at its bottom, its edge is a thin dark line, and the light
that leaves it falls on the face in the shape of the number: the distance field of the labels read
at small mip levels, so no extra pass or texture. Dice So Nice's glow pass adds the bloom. The die
goes darker around the number, a bright die the most, so that white light also shows on a white die.
A d4 lights the corner that points up.

It costs no extra draw call, and no frame is drawn once the light is steady. While it moves it is an
entry of `DiceSFXManager.renderQueue`. Skipped: ghost dice, persistent dice, 3D model dice (no field
of their labels). With Foundry's photosensitive mode or reduced motion it only fades in.

## Burn away

`module/glu/fx/DiceBurn.js`. World setting `diceLinger` (seconds on the table, 0 leaves it to each
user), client setting `burnAway`.

Burning dice are entries of `DiceBox.fadingDice`, the list Dice So Nice fades out, so they are
drawn, removed and cancelled by a new throw as its own. Effects on disappear play first. Their
shadow burns with them (`customDepthMaterial`). With reduced motion Dice So Nice hides the dice its
own way.

## Damage dice

`module/glu/damage/`. World setting `damageDice`, only in `pf2e` and `sf2e` worlds. No upstream file is
touched: everything goes through `addMaterial`, `addColorset` and `addRole`.

- `elements.js`: the sixteen looks. Each is a GLSL function `gdeElement`, two colours a player can
  change, and what the die is made of (weight, sounds, look without Realistic Lighting).
- `DamageShader.js`: what they share. The shader knows the faces of the die, so it follows the view
  into the glass to where it leaves it, and knows how far a point is from an edge. It runs on Dice So
  Nice's physical material, so labels, room light, bloom and the result glow stay as they are. It also does what
  makes a die look made: edges ground round, light mirrored once inside the glass, scratches, and a
  metal setting around the numbers (`rim`). Without Advanced Glass it takes fewer steps into the glass.
- `NoiseVolume.js`: the one texture they need, 64³, computed once with fixed seeds. No image files.
- The numbers are in GLU Barlow (`module/fonts/`, made by `tools/dice-font.py` from Barlow SemiBold with a wider space, so the dot of a 6 and a 9 stays off the number), which `DamageDice.js` adds to `DiceColors.FONTS`.
- `Pf2e.js`: healing that has no type (a potion) is `untyped` to the system. It gets its own role `healing`, in the
  look of vitality, through `getDSNProperties` of the system's `DamageInstance`. It also names the type for versions of the system
  older than that method (June 2026). Damage types a world added get a role in the look of untyped, for its GM to change.
- `Surge.js`: a damage die that rolls its highest number flares up for a moment. Dice So Nice skips it
  in photosensitive mode, where the dice also move slower and lightning doesn't jump.

**Roles.** PF2e gives each die its damage type, which is the id of the role. PF2e maps its types to Dice So
Nice's looks in its own `diceSoNiceReady` hook. Systems register theirs before modules do, so our defaults
come last and win. What a GM sets in Dice Roles, or a player for a role, still wins over ours. A role says every
field of the look: one that is missing would come from the player's own dice.

**Telling them apart.** Each type has a colour, a brightness and a pattern that no other has, and the pattern alone
is enough where two colours look alike to a colour-blind player: rivets, needles, hot cuts, veins, bubbles, snow
crystals, yellow bolts, lava crust, rings, a green and gold sun, a black hole, a circle of runes, spirals,
scales, rising threads, black stone with white cracks. Keep it so when a look changes, and look at all sixteen at table size.

**Limits.** A dice system with 3D models or its own theme keeps its look. The Foundry coin (`dc`) stays a coin.
Without Realistic Lighting a die is a plain one in the colour of its type.

**A new damage type**: one entry in `elements.js` and `GLUDICE.Damage.<Type>` in `glu-en.json`.

## Taken out in 7.0.1-glu.1

The last version with these is the tag `6.4.5-glu.9`.

| Feature of the 6.4.5 fork | Now |
|---|---|
| Rapier physics | Dropped. Dice So Nice 7 reworked its cannon-es physics. |
| Smoother motion, performance and memory fixes | Dropped. Dice So Nice 7 interpolates the replay, prepares its shaders and frees its boards itself. |
| Grab and roll (the hand) | Dropped for Dice So Nice's own interactive throws. |
| Impact sparks | Dropped. |
| Gemstone, pearlescent and inner galaxy materials, enhanced materials | Dropped. Colour sets that name one of them show as plastic. |
| Nice more Dice bundled | Dropped. Install the original [Nice more Dice](https://github.com/LyncsCwtsh/fvtt-module-nice-more-dice) module next to this one. |
| Stream roll area API (`game.dice3d.rollArea`) | Dropped. The roll area of each client is a Dice So Nice setting. |
| Dice tags and emphasis (`term.options.gluDice`, `gluDiceSettle`, `api.presentation`) | Dropped. The option is ignored. |

## Build and load

Requires Node 20+ (22 used here).

```sh
npm ci
npm run build          # dev build, sourcemaps, writes dist/
npm run build:prod     # minified
npm test               # the physics worker and our own logic, in Node
```

`dist/` is the module folder. Load it in Foundry by linking it into the user data directory; the
folder name must equal the id:

```sh
ln -s "$PWD/dist" ~/.local/share/FoundryVTT/Data/modules/gluniverse-dice
```

Restart Foundry, enable **GLUniverse Dice** in the world, and keep **Dice So Nice!** disabled.
Watch mode (`npm run watch`) skips the static copy, so run a full build after changing templates,
CSS or assets. Foundry v14 only, like Dice So Nice 7.

## Moving to a new Dice So Nice version

`upstream-master` mirrors DSN `master`. Never commit to it, never push to `upstream`.

1. Fetch the release tag of Dice So Nice and merge it into a branch from `main`. Conflicts should
   only be in the files of the table above: take upstream's side, then put our marked lines back.
2. Read its changelog and drop whatever of ours it now does itself.
3. Run `grep -rn "dice-so-nice" module --include='*.js' | grep -v "settings\.\|Flag\|flags"` and
   check new upstream strings: new asset paths and socket emits are rewritten by the build, but a
   new *kind* of id use (for example a package lookup of its own id) needs a decision here.
4. `npm ci && npm test && npm run build`, then roll in a running Foundry with two clients.
5. Set `version` in `package.json` to `<dsn-version>-glu.1`.
