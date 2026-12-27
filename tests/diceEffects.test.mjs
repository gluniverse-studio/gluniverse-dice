// The numbers behind the result glow and the burn, and the places in Dice So Nice's shader they hang on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installAnyFoundry, loadSource } from './workerHarness.mjs';
import { glowAt, glowLook, GLOW_SECONDS } from '../module/glu/fx/GlowLook.js';
import { addDiceEffects, BURN_OFF } from '../module/glu/fx/DiceShader.js';

installAnyFoundry();
const { facesOf } = await loadSource('module/glu/fx/DiceGlow.js');
const { ShaderUtils } = await loadSource('module/engine/ShaderUtils.js');
const { BoxGeometry, MeshStandardMaterial, ShaderLib } = await import('three');

test('the glow catches, flares and cools to a steady light', () => {
    assert.equal(glowAt(0).heat, 0);
    const peak = Math.max(...Array.from({ length: 100 }, (_, i) => glowAt(i / 100).heat));
    assert.ok(peak > 0.8 && peak <= 1);
    assert.ok(glowAt(0.05).spread < glowAt(0.15).spread, 'it runs outwards');
    const last = glowAt(GLOW_SECONDS - 1e-6), rest = glowAt(GLOW_SECONDS);
    assert.ok(!last.done && rest.done);
    assert.ok(Math.abs(last.strength - rest.strength) < 1e-3 && last.heat < 1e-3, 'without a jump at the end');
    assert.deepEqual(glowAt(Infinity), rest);
});

test('calm: no flare, the light only rises', () => {
    let before = -1;
    for (let t = 0; t <= 1; t += 0.05) {
        const { heat, strength } = glowAt(t, true);
        assert.equal(heat, 0);
        assert.ok(strength >= before);
        before = strength;
    }
    assert.equal(before, glowAt(Infinity).strength);
});

test('the light takes the color of the numbers, else of the die, else gold', () => {
    const [r, g, b] = glowLook({ foreground: '#ff3030', background: '#101010' }).tint;
    assert.ok(r > g && r > b);
    const blue = glowLook({ foreground: '#ffffff', background: '#1c4f9c' }).tint;
    assert.ok(blue[2] > blue[0]);
    const gold = glowLook({ foreground: '#ffffff', background: '#222222' }).tint;
    assert.ok(gold[0] > gold[1] && gold[1] > gold[2]);
    for (const look of [{}, { foreground: null, background: ['#ffffff', '#000000'] }, { foreground: 'red' }])
        assert.ok(glowLook(look).tint.every(Number.isFinite));
});

test('dark numbers on a bright die are lit from behind, all others from inside', () => {
    assert.equal(glowLook({ foreground: '#000000', background: '#ffffff' }).backlit, 1);
    assert.equal(glowLook({ foreground: '#ffffff', background: '#7a1420' }).backlit, 0);
    assert.equal(glowLook({ foreground: '#ffffff', background: '#e8e8f0' }).backlit, 0);
    assert.equal(glowLook({ foreground: '#000000', background: '#101010' }).backlit, 0);
});

test('the faces of a die are found from its triangles', () => {
    const faces = facesOf(new BoxGeometry(2, 2, 2));
    assert.equal(faces.length, 6);
    for (const { normal, centre, radius } of faces) {
        assert.ok(Math.abs(centre.dot(normal) - 1) < 1e-6);
        assert.ok(Math.abs(radius - Math.SQRT2) < 1e-6);
    }
});

test('the effects find their places in the shader of the dice, and are off until used', () => {
    const material = new MeshStandardMaterial();
    globalThis.game = { dice3d: { uniforms: { labelGlow: { value: 0.3 } } } };
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    ShaderUtils.labelLightShaderFragment(shader, material);
    addDiceEffects(shader, material);
    for (const name of ['gluGlow', 'gluBurn']) assert.ok(shader.fragmentShader.split(name).length > 2, `${name} is used`);
    for (const name of ['vGluPosition', 'vGluNormal', 'vGluWorld']) assert.ok(new RegExp(`${name} =`).test(shader.vertexShader), name);
    assert.equal(material.userData.uniforms.gluGlow.value.x, 0);
    assert.equal(material.userData.uniforms.gluBurn.value.x, BURN_OFF);
    assert.equal(shader.uniforms.gluGlow, material.userData.uniforms.gluGlow);
});
