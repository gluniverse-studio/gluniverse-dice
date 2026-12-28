---
title: Dice Roles
description: Detect what each die means in your game (hope, fear, fire...) and give each role its own appearance.
---

A **role** is what a die means in your game: `hope`, `wild`, `fire`, `acid`... Every die has exactly one role. `basic` is the default and is what a player's regular appearance settings describe. Every other role resolves to its own appearance, so a `hope` d12 can use a different preset and theme than a basic d12.

Detection runs in this order and the first match wins:

1. **Explicit role** set by the system: `term.options.dsnRole` on a die term, or a `role` path declared through [`getDSNProperties()`](/foundryvtt-dice-so-nice/api/roll/#declaring-roll-properties-with-getdsnproperties) on the Roll class.
2. **Denomination** listed in a role's `denominations`, see [Giving a role to a Die class](#giving-a-role-to-a-die-class).
3. **Modifier token** declared by a role (`detectors.modifiers`). The token is matched exactly against the modifier command: `h` matches `h` and `h2`, not `hp`.
4. **`term.options.type`** then **`term.options.flavor`** matched against `detectors.types` of every role, then against the built-in damage type ids. A die term with no `type` or `flavor` of its own uses `Roll.options.type` and `Roll.options.flavor`, so a system can set them once at the roll level.

Dice that match nothing are `basic`. A player who turns off the **Apply optional dice role appearances** preference sends every *optional* role back to `basic`, whichever way it was detected: built-in damage types and roles created by the GM are optional, registered roles are not unless they say so.

## Tagging dice explicitly

```javascript
// on a die term
let r = await new Roll('1d12 + 1d12').evaluate();
r.dice[0].options.dsnRole = 'hope';
r.dice[1].options.dsnRole = 'fear';
r.toMessage();

// from the Roll class, resolved per roll scope
class DamageRoll extends Roll {
    getDSNProperties() {
        return { role: 'options.damageType' };
    }
}
```

Declaring `role` through `getDSNProperties()` makes Dice So Nice! ignore `.type` and `.flavor` for that roll's dice and trust the declared path only. See [Declaring Roll properties with `getDSNProperties`](/foundryvtt-dice-so-nice/api/roll/#declaring-roll-properties-with-getdsnproperties) for the full convention.

## Registering a role

Systems and modules register roles from the `diceSoNiceReady` hook with `dice3d.addRole(role, { package })`. The package id is optional. Registering an id that already exists merges into it. When two packages set the same default field, the last one wins.

Registering `basic` with `defaults` gives regular dice a default look for new players, see [Basic dice](#basic-dice).

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    // detected through a roll modifier declared by the system's own die term
    dice3d.addRole({
        id: 'hope',
        label: 'Hope',
        group: 'My Game',
        customizable: true,
        dieTypes: ['d6', 'd12', 'd20'],
        defaults: { global: { colorset: 'radiant' } },
        detectors: { modifiers: ['h'] }
    }, { package: 'my-system' });

    // a damage type detected through the type or flavor of the roll
    dice3d.addRole({
        id: 'sacred',
        label: 'Sacred',
        group: 'DICESONICE.DamageTypes',
        optional: true,
        detectors: { types: ['sacred', 'holy'] },
        defaults: { global: { colorset: 'radiant' } }
    }, { package: 'my-system' });
});
```

A role record has the following fields:

- **id** - role id (`hope`, `fire`).
- **label** - display name, can be a localization key.
- **group** - group shown in the UIs (the name of your game, `"DICESONICE.DamageTypes"`...), can be a localization key.
- **customizable** - when `true`, players can pick this role in their dice settings and give it their own look. The GM can flip any role from the Dice Roles table.
- **optional** - when `true`, the player preference "Apply optional dice role appearances" turns this role off. Defaults to `false`: set it on roles that are a coloring convention laid over the player's dice (damage types) rather than dice of their own. The GM can flip it from the Dice Roles table.
- **dieTypes** - optional die type whitelist (`["d6", "d12"]`). Only narrows what the player settings show for this role; it does not affect detection or resolution.
- **denominations** - denominations of Die classes from your system (`["q"]`). Their dice get the role and roll as the regular die of their size, see [Giving a role to a Die class](#giving-a-role-to-a-die-class).
- **defaults** - the default appearance of the role: `{ global?: {...}, d4?: {...}, d12?: {...} }`. Each slot accepts the same fields as a player appearance (`colorset`, `system`, `texture`, `material`, `materialSettings`, `font`, `labelInk`, `labelInkSettings`, `labelColor`, `diceColor`, `outlineColor`, `outlineWidth`, `edgeColor`, `textureRelief`, `labelRelief`...). `textureRelief` and `labelRelief` are `false` for a flat texture or flat numbers. Missing fields are inherited.
- **detectors** - `{ modifiers?: [...], types?: [...] }`. `modifiers` are roll modifier tokens declared by the system's own dice term class, `types` are matched against the type or flavor of the roll.

## Giving a role to a Die class

If your system rolls regular numbered dice through its own Die class (`1dq6`, `1dq8`...), list its denomination in the role. Every die of that class gets the role and rolls as the regular die of its size: a `1dq8` is a d8 with the look of the role, and players don't see a separate `dq` die type in their settings.

```javascript
Hooks.once('diceSoNiceReady', (dice3d) => {
    dice3d.addRole({
        id: 'my-role1',
        label: 'My Role',
        group: 'My Game',
        customizable: true,
        denominations: ['q'],
        dieTypes: ['d4', 'd6', 'd8', 'd10', 'd12']
    }, { package: 'my-system' });
});
```

Don't use it for dice with custom faces like icons or symbols: they would roll as plain numbered dice.

## Roles and dice systems

A `DiceSystem` can make itself the default for roles with `setRoleDefaults`, and be listed only for some roles with `includeRoles` and `excludeRoles`. This is how a dice set ships a different 3D model for some roles. See [Making a system the default for a role](/foundryvtt-dice-so-nice/api/dice-systems/#making-a-system-the-default-for-a-role) and [Limiting a system to some roles](/foundryvtt-dice-so-nice/api/dice-systems/#limiting-a-system-to-some-roles).

## Appearance resolution

For a die in a role, each appearance field is resolved separately and the first value found wins:

1. the player's own appearance for that role, when the role is customizable
2. the world appearance set by the GM in the Dice Roles table
3. the defaults registered with `addRole` or `setRoleDefaults`
4. the player's basic global appearance

At each step the slot of the die type is read before the global slot. Per-actor appearance and the "Use character owner's dice appearance" setting apply to roles the same way they apply to basic dice. A die's own `options.appearance`, when a system sets one, is merged last and overrides the whole role resolution.

Role appearances can also reference a die from the [Dice Library](/foundryvtt-dice-so-nice/guide/dice-library/). World appearances reference dice from the world library, which the GM edits and every client can read.

### Basic dice

For basic dice, the first value found is used in this order:

1. the player's own appearance, once they changed it in their dice settings
2. the default set by the GM on the **Basic** row of the Dice Roles table
3. the defaults registered for `basic`
4. a plain die in the player's color

The GM can also stop players from customizing their basic dice. Their own appearance is not used in that case. Registering `basic` with `customizable: false` doesn't stop them, only the GM can do it.

## Reading roles

`getRoles` lists the roles known to this client, with the changes the GM made in the Dice Roles table. `getRole` returns one role by its id, or `undefined`.

```javascript
// the roles players can customize
const roles = game.dice3d.getRoles({ customizable: true });

// one role
const hope = game.dice3d.getRole('hope');
```

Roles the GM deleted from the table are left out of `getRoles`, pass `includeDeleted: true` to get them too.

## Built-in roles

The following damage types are built-in roles in the "Damage Types" group: `fire`, `acid`, `cold`, `radiant`, `poison`, `thunder`, `lightning`, `air`, `water`, `earth`, `force`, `psychic`, `necrotic`, `ice`. Each is detected through its id and defaults to the matching colorset.
