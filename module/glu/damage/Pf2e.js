// GLUniverse Dice: what the PF2e and SF2e systems don't tell Dice So Nice about a damage roll (FORK.md "Damage dice").
//
// Each part of a damage roll is a DamageInstance, and the system says its `type`. That leaves healing: a healing potion heals
// "untyped", and would roll the dice of untyped damage.
export const HEALING = "healing";

const ROLE = "gluRole";

/** The role of the dice of a part of a damage roll: its damage type, or healing when all it does is heal and it has no type. */
export function roleOf({ type, kinds }) {
    return type === "untyped" && kinds?.has("healing") && !kinds.has("damage") ? HEALING : type;
}

/** Make every damage roll name the role of its dice. Also for versions of the systems that don't name the damage type yet. */
export function nameRoles() {
    const instance = CONFIG.Dice.rolls.find(roll => roll.name === "DamageInstance")?.prototype;
    if (!instance || ROLE in instance) return;
    Object.defineProperty(instance, ROLE, { configurable: true, get() { return roleOf(this); } });
    const named = instance.getDSNProperties;
    instance.getDSNProperties = function () {
        return { ...named?.call(this), role: ROLE };
    };
}

/** The damage types a world added (Homebrew Elements of the system, or a module), each with its name. */
export function homebrewTypes(known) {
    return Object.entries(CONFIG.PF2E?.damageTypes ?? {}).filter(([type]) => !known.includes(type));
}
