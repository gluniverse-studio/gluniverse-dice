// The damage dice: every damage type of Pathfinder 2e has a complete look, only PF2e and SF2e worlds wear them, and their shader finds
// its places in Dice So Nice's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { installAnyFoundry, loadSource } from './workerHarness.mjs';
import { addDiceEffects } from '../module/glu/fx/DiceShader.js';
import { ELEMENTS } from '../module/glu/damage/elements.js';
import { noiseValues } from '../module/glu/damage/NoiseVolume.js';
import { addElement, faceUniform } from '../module/glu/damage/DamageShader.js';

installAnyFoundry();
const { addDamageDice, damageId } = await loadSource('module/glu/damage/DamageDice.js');
const { nameRoles, roleOf } = await loadSource('module/glu/damage/Pf2e.js');
const { ThrowPipeline } = await loadSource('module/throw/ThrowPipeline.js');
const { surgeAt } = await loadSource('module/glu/damage/Surge.js');
const { facesOf } = await loadSource('module/glu/fx/DiceGlow.js');
const { ShaderUtils } = await loadSource('module/engine/ShaderUtils.js');
const { BoxGeometry, MeshStandardMaterial, ShaderLib, Texture } = await import('three');

const TEXTS = JSON.parse(readFileSync(new URL('../module/lang/glu-en.json', import.meta.url)));
//CONFIG.PF2E.damageTypes
const PF2E = ['bludgeoning', 'piercing', 'slashing', 'bleed', 'acid', 'cold', 'electricity', 'fire', 'sonic', 'force', 'vitality', 'void', 'mental', 'poison', 'spirit', 'untyped'];

function dice3d(system, wear = true, damageTypes = Object.fromEntries(PF2E.map(type => [type, type]))) {
    globalThis.CONFIG = { Dice: { rolls: [] }, PF2E: { damageTypes } };
    globalThis.game = { system: { id: system }, settings: { get: () => wear } };
    const got = { materials: [], colorsets: [], roles: [] };
    addDamageDice({ addMaterial: m => got.materials.push(m), addColorset: c => got.colorsets.push(c), addRole: r => got.roles.push(r) });
    return got;
}

test('every damage type of Pathfinder 2e has a look, and its texts', () => {
    assert.deepEqual(Object.keys(ELEMENTS).sort(), [...PF2E].sort());
    const { materials, colorsets } = dice3d('pf2e');
    for (const { name, description, category } of colorsets) for (const key of [description, category]) assert.ok(TEXTS[key], `${name}: ${key}`);
    assert.deepEqual(materials.map(m => m.id), colorsets.map(c => c.material));
    for (const [type, e] of Object.entries(ELEMENTS)) {
        for (const color of ['main', 'accent', 'label', 'outline', 'edge']) assert.match(e[color], /^#[0-9a-f]{6}$/, `${type}.${color}`);
        assert.ok(e.fallback && e.weight > 0 && e.base && e.rim.length === 3, type);
        assert.equal(!e.still, e.shader.includes('gdeTime'), `${type}: only what moves keeps the board drawing`);
    }
});

test('PF2e and SF2e worlds wear them, others only offer them', () => {
    for (const system of ['pf2e', 'sf2e']) {
        const { roles } = dice3d(system);
        assert.deepEqual(roles.map(r => r.id).sort(), [...PF2E, 'healing'].sort());
        for (const { id, label, defaults } of roles) {
            assert.equal(defaults.global.colorset, damageId(id === 'healing' ? 'vitality' : id));
            assert.ok(TEXTS[label], label);
            for (const field of ['colorset', 'texture', 'material', 'font', 'labelInk']) assert.ok(defaults.global[field], `${id}: ${field} would come from the dice of the player`);
        }
    }
    for (const got of [dice3d('dnd5e'), dice3d('pf2e', false)]) {
        assert.equal(got.roles.length, 0);
        assert.equal(got.colorsets.length, 16);
    }
});

test('a damage type the world added gets the plain look, under its own name', () => {
    const { roles } = dice3d('pf2e', true, { fire: 'Fire', ouch: 'Ouch' });
    const added = roles.filter(r => ![...PF2E, 'healing'].includes(r.id));
    assert.deepEqual(added.map(r => [r.id, r.label, r.defaults.global.colorset]), [['ouch', 'Ouch', damageId('untyped')]]);
});

//classes with the shape of PF2e's: DamageRoll > InstancePool > DamageInstance, whose dice are deep in its own terms
for (const current of [true, false]) test(`the dice of a PF2e damage roll get their role, ${current ? 'today' : 'from a version that names no type'}`, () => {
    class Term {}
    class PoolTerm extends Term { constructor(rolls) { super(); this.rolls = rolls; } }
    globalThis.foundry = { dice: { terms: { PoolTerm, ParentheticalTerm: class {}, FunctionTerm: class {} } }, utils: { getProperty: (object, key) => object[key] } };
    class Damage { options = {}; }
    if (current) Damage.prototype.getDSNProperties = () => ({ damageType: 'type' });
    class DamageInstance extends Damage {
        terms = [new Term()];
        constructor(type, kinds, flavor) { super(); Object.assign(this, { type, kinds: new Set(kinds), dice: [{ options: {} }], options: { flavor } }); }
    }
    class DamageRoll extends Damage {
        constructor(...parts) { super(); this.terms = [new PoolTerm(parts)]; this.parts = parts; }
        get dice() { return this.parts.flatMap(part => part.dice); }
    }
    globalThis.CONFIG = { Dice: { rolls: [DamageRoll, DamageInstance] } };
    nameRoles();
    nameRoles();
    const roll = new DamageRoll(
        new DamageInstance('fire', ['damage'], 'persistent,fire'),
        new DamageInstance('untyped', ['healing'], 'healing'),
        new DamageInstance('untyped', ['damage', 'healing']),
        new DamageInstance('vitality', ['damage', 'healing'], 'vitality'),
        new DamageInstance('void', ['healing'], 'void,healing'));
    ThrowPipeline.prototype._stampRole.call(new ThrowPipeline({}), roll);
    assert.deepEqual(roll.dice.map(die => die.options.dsnRole), ['fire', 'healing', 'untyped', 'vitality', 'void']);
    assert.equal(roleOf({ type: 'untyped' }), 'untyped');
});

test('the noise is the same everywhere, in range, and repeats without a seam', () => {
    const size = 24, values = noiseValues(size);
    assert.deepEqual(values, noiseValues(size));
    assert.ok(values.every(v => v >= 0 && v < 2));
    const at = (x, y, z) => values[((z * size + y) * size + x) * 4];
    let inside = 0, seam = 0;
    for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) {
        inside = Math.max(inside, Math.abs(at(11, a, b) - at(12, a, b)));
        seam = Math.max(seam, Math.abs(at(size - 1, a, b) - at(0, a, b)));
    }
    assert.ok(seam < inside * 2, `${seam} at the seam, ${inside} inside`);
});

test('the shader gets the faces in radii of the die, and none for a shape without flat faces', () => {
    const { planes, count } = faceUniform(facesOf(new BoxGeometry(2, 2, 2)), Math.sqrt(3));
    assert.equal(count, 6);
    assert.equal(planes.length, 20);
    for (const plane of planes.slice(0, 6)) assert.ok(Math.abs(plane.w - 1 / Math.sqrt(3)) < 1e-6);
    assert.equal(faceUniform([], 1).count, 0);
});

test('every element finds its places in the shader of the dice, after the result glow', () => {
    globalThis.game = { dice3d: { uniforms: { labelGlow: { value: 0.3 }, time: { value: 0 } } } };
    for (const [type, element] of Object.entries(ELEMENTS)) {
        const material = new MeshStandardMaterial({ normalMap: new Texture() });
        const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
        ShaderUtils.labelLightShaderFragment(shader, material);
        ShaderUtils.diceLabelShaderFragment(shader, material);
        addDiceEffects(shader, material);
        addElement(shader, element);
        const { fragmentShader: code } = shader;
        const places = ['float gluShade', 'void gdeLook()', 'void gdeElement(inout Gde die)', 'void main()', 'gluShade = (', 'gdeElement(gde)', '#include <lights_physical_fragment>'].map(part => code.indexOf(part));
        assert.ok(places.every((place, i) => place > (places[i - 1] ?? -1)), `${type}: ${places}`);
        assert.ok(shader.vertexShader.includes('vGdePosition = position'));
        assert.equal(shader.uniforms.gdeClock, game.dice3d.uniforms.time);
    }
});

test('a surge flares up and ends at nothing', () => {
    assert.equal(surgeAt(0), 0);
    assert.equal(surgeAt(2), 0);
    const peak = Math.max(...Array.from({ length: 151 }, (_, i) => surgeAt(i / 100)));
    assert.ok(peak > 0.9 && peak <= 1);
    assert.ok(surgeAt(1.49) < 0.01);
});

test('the font of the numbers ships with the module, with its license', () => {
    const file = readFileSync(new URL('../module/glu/damage/DamageDice.js', import.meta.url), 'utf8').match(/DiceColors\.FONTS\[FONT\] = "(.+)\.woff2"/)[1];
    for (const name of [`${file}.woff2`, `${file}-OFL.txt`]) assert.ok(existsSync(new URL(`../module/fonts/${name}`, import.meta.url)), name);
});
