// The numbers behind the result glow and the burn, and the places in Dice So Nice's shader they hang on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installAnyFoundry, loadSource } from './workerHarness.mjs';
import { glowAt, GLOW_SECONDS } from '../module/glu/fx/GlowTime.js';
import { addDiceEffects, BURN_OFF } from '../module/glu/fx/DiceShader.js';

installAnyFoundry();
const { facesOf } = await loadSource('module/glu/fx/DiceGlow.js');
const { ShaderUtils } = await loadSource('module/engine/ShaderUtils.js');
const { BoxGeometry, MeshStandardMaterial, ShaderLib, Texture } = await import('three');

test('the light runs through the number, flares and settles to a steady light', () => {
    assert.equal(glowAt(0).flare, 0);
    const peak = Math.max(...Array.from({ length: 100 }, (_, i) => glowAt(i / 100).flare));
    assert.ok(peak > 0.8 && peak <= 1);
    assert.ok(glowAt(0.05).spread < glowAt(0.15).spread, 'it runs outwards');
    const last = glowAt(GLOW_SECONDS - 1e-6), rest = glowAt(GLOW_SECONDS);
    assert.ok(!last.done && rest.done);
    assert.ok(Math.abs(last.strength - rest.strength) < 1e-3 && last.flare < 1e-3, 'without a jump at the end');
    assert.deepEqual(glowAt(Infinity), rest);
});

test('calm: no flare, the light only rises', () => {
    let before = -1;
    for (let t = 0; t <= 1; t += 0.05) {
        const { flare, strength } = glowAt(t, true);
        assert.equal(flare, 0);
        assert.ok(strength >= before);
        before = strength;
    }
    assert.equal(before, glowAt(Infinity).strength);
});

test('the faces of a die are found from its triangles', () => {
    const faces = facesOf(new BoxGeometry(2, 2, 2));
    assert.equal(faces.length, 6);
    for (const { normal, centre, radius } of faces) {
        assert.ok(Math.abs(centre.dot(normal) - 1) < 1e-6);
        assert.ok(Math.abs(radius - Math.SQRT2) < 1e-6);
    }
    //a mesh of another module (addDiceMesh) can have far more triangles than ours
    assert.equal(facesOf(new BoxGeometry(2, 2, 2, 160, 160, 1)).length, 6);
});

test('the effects find their places in the shader of the dice, and are off until used', () => {
    //the textures of the labels as Dice So Nice hangs them, with and without a relief of the material
    for (const detail of [false, true]) {
        const material = new MeshStandardMaterial({ normalMap: new Texture() });
        if (detail) material.userData.uniforms = { detailNormalMap: { value: new Texture() } };
        globalThis.game = { dice3d: { uniforms: { labelGlow: { value: 0.3 } } } };
        const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
        ShaderUtils.labelLightShaderFragment(shader, material);
        ShaderUtils.diceLabelShaderFragment(shader, material);
        addDiceEffects(shader, material);
        for (const name of ['gluGlow', 'gluBurn']) assert.ok(shader.fragmentShader.split(name).length > 2, `${name} is used`);
        assert.ok(shader.fragmentShader.includes(`#define gluLight(lod) textureLod(${detail ? 'detailNormalMap' : 'normalMap'},`), 'the light has the shape of the number');
        for (const name of ['vGluPosition', 'vGluNormal', 'vGluWorld']) assert.ok(new RegExp(`${name} =`).test(shader.vertexShader), name);
        assert.equal(material.userData.uniforms.gluGlow.value.x, 0);
        assert.equal(material.userData.uniforms.gluBurn.value.x, BURN_OFF);
        assert.equal(shader.uniforms.gluGlow, material.userData.uniforms.gluGlow);
    }
});
