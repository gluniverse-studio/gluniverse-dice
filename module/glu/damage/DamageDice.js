// GLUniverse Dice: a material and a theme for every Pathfinder 2e damage type (FORK.md "Damage dice").
//
// Everything goes through the public API of Dice So Nice. The materials and themes can be picked in any world. Only in a PF2e or
// SF2e world do dice of a damage type wear them by themselves.
import { MODULE_ID } from '../LegacyIdentity.js';
import { DiceMaterial } from '../../DiceMaterial.js';
import { DiceColors } from '../../engine/DiceColors.js';
import { facesOf } from '../fx/DiceGlow.js';
import { addElement, faceUniform } from './DamageShader.js';
import { ELEMENTS } from './elements.js';
import { noiseVolume } from './NoiseVolume.js';
import { HEALING, homebrewTypes, nameRoles } from './Pf2e.js';
import { DamageSurge } from './Surge.js';

const SETTING = "damageDice";
const GROUP = "GLUDICE.Damage.Group";
//in Dice So Nice's list of fonts it ships: it registers them all with Foundry on init, and offers them to the players
const FONT = "GLU Barlow";
DiceColors.FONTS[FONT] = "glu-barlow.woff2";
//the systems with these damage types
const SYSTEMS = ["pf2e", "sf2e"];

export const damageId = type => `${MODULE_ID}.${type}`;
const labelOf = type => `GLUDICE.Damage.${type[0].toUpperCase()}${type.slice(1)}`;

export function registerDamageSettings() {
    if (!SYSTEMS.includes(game.system.id)) return;
    game.settings.register(MODULE_ID, SETTING, {
        name: "GLUDICE.Settings.DamageDice.Name",
        hint: "GLUDICE.Settings.DamageDice.Hint",
        scope: "world",
        config: true,
        type: Boolean,
        default: true,
        requiresReload: true
    });
}

const facesOfShape = new Map();

//the faces only depend on the shape: all lengths are divided by the radius of the die
function facesFor(type, appearance) {
    const factory = game.dice3d.DiceFactory;
    const preset = factory.resolvePreset(type, appearance);
    const mesh = preset && !preset.modelFile && preset.shape !== "d2" ? factory.resolveMesh(preset.shape, appearance) : null;
    if (!mesh) return faceUniform([], 1);
    const key = `${preset.shape}|${mesh.name}`;
    if (!facesOfShape.has(key)) {
        const geometry = mesh.geometry();
        geometry.computeBoundingSphere();
        facesOfShape.set(key, faceUniform(facesOf(geometry), geometry.boundingSphere.radius));
        geometry.dispose();
    }
    return facesOfShape.get(key);
}

function createMaterial(type, element) {
    const material = new DiceMaterial(damageId(type), labelOf(type), GROUP)
        .setBase("physical", element.base)
        .setFallback(element.fallback)
        .setWeight(element.weight)
        .setGlow()
        .addUniform("gluSurge", 0)
        .addReaction({ formula: "d* == max", specialEffect: DamageSurge });
    if (!element.still) material.setAnimated();
    if (element.sounds) material.setImpactSounds(element.sounds);
    material.addSettingColor({ id: "main", name: "GLUDICE.Damage.Main", defaultValue: element.main, uniform: "gdeMain" });
    material.addSettingColor({ id: "accent", name: "GLUDICE.Damage.Accent", defaultValue: element.accent, uniform: "gdeAccent" });
    material.registerProcessMaterialCallback((diceType, threeMaterial, appearance) => {
        const { planes, count } = facesFor(diceType, appearance);
        Object.assign(threeMaterial.userData.uniforms, {
            gdeFaces: { value: planes },
            gdeFaceCount: { value: count },
            //fewer steps into the glass without Advanced Glass
            gdeFine: { value: game.dice3d.DiceFactory.advancedGlass ? 1 : 0.6 },
            gdeCalm: { value: game.settings.get("core", "photosensitiveMode") ? 1 : 0 }
        });
    });
    material.registerBeforeShaderCompileCallback(shader => addElement(shader, element));
    return material;
}

/** Hook diceSoNiceReady. */
export function addDamageDice(dice3d) {
    const wear = SYSTEMS.includes(game.system.id) && game.settings.get(MODULE_ID, SETTING);
    //made now, not in the middle of the first roll
    if (wear) noiseVolume();
    for (const [type, element] of Object.entries(ELEMENTS)) {
        const id = damageId(type);
        dice3d.addMaterial(createMaterial(type, element));
        dice3d.addColorset({
            name: id,
            description: labelOf(type),
            category: GROUP,
            foreground: element.label,
            background: element.plain ?? element.main,
            outline: element.outline,
            edge: element.edge,
            texture: "none",
            material: id,
            font: FONT
        });
    }
    if (!wear) return;
    nameRoles();
    const types = Object.keys(ELEMENTS);
    for (const type of types) addRole(dice3d, type, labelOf(type), type);
    addRole(dice3d, HEALING, labelOf(HEALING), "vitality");
    //a type of the world itself: plain, until its GM gives it a look in Dice Roles
    for (const [type, label] of homebrewTypes([...types, HEALING])) addRole(dice3d, type, label, "untyped");
}

//every field is said here: a missing one would come from the player's own dice, their texture on our fire
function addRole(dice3d, role, label, look) {
    const id = damageId(look);
    dice3d.addRole({
        id: role,
        label,
        group: "DICESONICE.DamageTypes",
        optional: true,
        detectors: { types: [role] },
        defaults: { global: { colorset: id, texture: "none", material: id, font: FONT, labelInk: "paint" } }
    }, { package: MODULE_ID });
}
