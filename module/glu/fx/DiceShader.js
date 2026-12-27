// GLUniverse Dice: what the result glow (DiceGlow.js) and the burn (DiceBurn.js) add to the shader of the dice.
//
// Every die is compiled with both, switched off by their uniforms. Turning one on then changes numbers and
// nothing else: no program is compiled while dice are on the table, and all dice keep sharing theirs.
// The uniforms are in material.userData.uniforms, which Dice So Nice copies for a die that gets its own material.
import { Vector3, Vector4 } from 'three';

//a front this far back burns nothing
export const BURN_OFF = -10;

/** The uniforms of a material, made when it doesn't have them yet. */
export function diceUniforms(material) {
    const uniforms = material.userData.uniforms ??= {};
    //x how strong, y how white-hot (0 to 1), z how far from the middle of the face it has spread, w is 1 for dark numbers on a bright die
    uniforms.gluGlow ??= { value: new Vector4(0, 0, 0, 0) };
    //the direction of the face, w its radius. A d4 has its result around a corner: then the direction of that corner, and w is negative
    uniforms.gluFace ??= { value: new Vector4(0, 1, 0, 1) };
    uniforms.gluFaceCentre ??= { value: new Vector3() };
    //the light on the face, and in the strokes of the number
    uniforms.gluTint ??= { value: new Vector3(1, 1, 1) };
    uniforms.gluStroke ??= { value: new Vector3(1, 1, 1) };
    //x where the front is, y the seed of its shape, z the radius of the die
    uniforms.gluBurn ??= { value: new Vector3(BURN_OFF, 0, 1) };
    uniforms.gluBurnCentre ??= { value: new Vector3() };
    uniforms.gluBurnDown ??= { value: new Vector3(0, 0, 1) };
    return uniforms;
}

const NOISE = /* glsl */`
float gluHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1) * 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float gluNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(mix(gluHash(i), gluHash(i + vec3(1, 0, 0)), f.x), mix(gluHash(i + vec3(0, 1, 0)), gluHash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(gluHash(i + vec3(0, 0, 1)), gluHash(i + vec3(1, 0, 1)), f.x), mix(gluHash(i + vec3(0, 1, 1)), gluHash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z);
}`;

const GLOW_PARS = /* glsl */`
uniform vec4 gluGlow;
uniform vec4 gluFace;
uniform vec3 gluFaceCentre;
uniform vec3 gluTint;
uniform vec3 gluStroke;
varying vec3 vGluPosition;
varying vec3 vGluNormal;`;

//before the glow of the numbers goes to the glow pass: diceLabelLight is the light on the die, dsnLabelGlow what blooms
const GLOW = /* glsl */`
if (gluGlow.x > 0.0) {
    float gluOn = gluFace.w > 0.0
        ? smoothstep(0.9, 0.985, dot(normalize(vGluNormal), gluFace.xyz))
        : smoothstep(0.34, 0.42, dot(normalize(vGluPosition), gluFace.xyz));
    float gluFar = length(vGluPosition - gluFaceCentre) / abs(gluFace.w);
    gluOn *= gluGlow.x * (1.0 - smoothstep(gluGlow.z - 0.3, gluGlow.z, gluFar));
    if (gluOn > 0.0) {
        float gluLabel = diceLabel();
        float gluSoft = max(fwidth(gluLabel), 0.02);
        float gluInk = smoothstep(-gluSoft, gluSoft, gluLabel);
        //it cools unevenly, and first in its thin strokes. Where the light has just arrived it is hottest
        float gluEmber = gluNoise(vGluPosition / abs(gluFace.w) * 7.0);
        float gluHeat = saturate(gluGlow.y * (0.75 + 0.5 * gluEmber) + 0.8 * smoothstep(0.35, 0.0, gluGlow.z - gluFar));
        vec3 gluCore = mix(gluStroke, vec3(1.0, 0.97, 0.92), gluHeat * (1.0 - gluGlow.w));
        //a halo hugging the strokes, and light falling on the face around them
        float gluHalo = (1.0 - gluInk) * exp(min(gluLabel, 0.0) * 3.0) * smoothstep(-1.0, -0.8, gluLabel);
        float gluPool = (1.0 - gluInk) * exp(-gluFar * gluFar * 3.2);
        //dark numbers on a bright die stay dark once they have cooled, and the light is behind them
        float gluLit = gluInk * mix(1.0, 0.16 * gluHeat, gluGlow.w);
        //light doesn't show on a surface that is already bright, but its color does
        float gluBright = smoothstep(0.1, 0.6, dot(diffuseColor.rgb, vec3(0.21, 0.72, 0.07)));
        diffuseColor.rgb *= mix(vec3(1.0), gluTint * gluTint, gluOn * gluBright * saturate(1.3 * gluHalo + (0.45 + 0.3 * gluHeat) * gluPool));
        diceLabelLight += gluOn * (
            gluCore * gluLit * (0.62 + 0.85 * gluHeat)
            + gluTint * gluHalo * (0.3 + 0.2 * gluGlow.w + 0.45 * gluHeat)
            + gluTint * (diffuseColor.rgb + 0.05) * gluPool * (0.35 + 1.15 * gluHeat));
        dsnLabelGlow += gluOn * (gluCore * gluLit * (0.28 + 0.6 * gluHeat) + gluTint * (gluHalo * 0.16 * gluGlow.w + gluPool * 0.1 * gluHeat * (1.0 - 0.7 * gluGlow.w)));
    }
}`;

const BURN_PARS = /* glsl */`
uniform vec3 gluBurn;
uniform vec3 gluBurnCentre;
uniform vec3 gluBurnDown;
varying vec3 vGluWorld;
float gluNoise2(vec3 p) {
    return gluNoise(p) * 0.65 + gluNoise(p * 2.03 + vec3(4.1, 7.3, 1.9)) * 0.35;
}
//how long until the front reaches this point, 0 when it is there. Holes open at a few spots, spread and merge, a third of it goes
//from the top of the screen down, and a fine crackle tears the edge. In world space, so the die and its shadow burn as one
float gluBurnAhead() {
    vec3 p = (vGluWorld - gluBurnCentre) / gluBurn.z;
    vec3 q = p * 1.9 + vec3(gluBurn.y);
    vec3 warp = vec3(gluNoise2(q), gluNoise2(q + vec3(5.2, 1.3, 7.7)), gluNoise2(q + vec3(2.9, 8.1, 4.4))) - 0.5;
    q = q * 1.35 + warp * 2.2;
    float holes = gluNoise(q) * 0.5 + gluNoise(q * 2.07 + vec3(1.7, 9.2, 3.1)) * 0.25 + gluNoise(q * 4.28 + vec3(5.2, 28.2, 9.5)) * 0.125 + 0.03;
    return (dot(p, gluBurnDown) * 0.5 + 0.5) * 0.34 + saturate((holes - 0.28) / 0.44) * 0.66
        + (gluNoise(p * 21.0 + vec3(gluBurn.y)) - 0.5) * 0.05 - gluBurn.x;
}`;

//white light, never fire: a hairline core, a soft halo with a breath of lavender, and the surface ahead bleaching
const BURN = /* glsl */`
if (gluBurn.x > ${(BURN_OFF + 1).toFixed(1)}) {
    float gluAhead = gluBurnAhead();
    if (gluAhead < 0.0) discard;
    float gluHairline = exp(-gluAhead / 0.012);
    float gluGlare = exp(-gluAhead / 0.05);
    float gluBleach = 1.0 - smoothstep(0.0, 0.1, gluAhead);
    vec3 gluWhite = vec3(1.0, 0.985, 1.0);
    outgoingLight = mix(outgoingLight, gluWhite, gluBleach * gluBleach * 0.28);
    vec3 gluEdge = gluWhite * gluHairline * 2.6 + mix(vec3(0.84, 0.8, 1.0), gluWhite, gluGlare) * gluGlare * 0.7;
    outgoingLight += gluEdge;
    diffuseColor.a = max(diffuseColor.a, min(1.0, gluHairline + gluGlare));
    diceGlow += gluEdge * gluEdge.r * 0.12;
}`;

const WORLD = /* glsl */`
vGluWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`;

//what Dice So Nice writes just before the light of the numbers goes to the glow pass (ShaderUtils.labelLightShaderFragment)
const LABEL_LIGHT = 'diceGlow += dsnLabelGlow;';

/** Hook diceSoNiceShaderOnBeforeCompile: every material of a die, before three.js compiles it. */
export function addDiceEffects(shader, material) {
    const { vertexShader, fragmentShader } = shader;
    if (![vertexShader, fragmentShader].every(source => source.includes('#include <common>'))
        || !vertexShader.includes('#include <project_vertex>') || !fragmentShader.includes('#include <opaque_fragment>')) return;
    const glow = vertexShader.includes('#include <begin_vertex>') && fragmentShader.includes(LABEL_LIGHT);
    const uniforms = diceUniforms(material);
    for (const name of ['gluGlow', 'gluFace', 'gluFaceCentre', 'gluTint', 'gluStroke', 'gluBurn', 'gluBurnCentre', 'gluBurnDown'])
        shader.uniforms[name] = uniforms[name];
    shader.vertexShader = vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGluPosition;\nvarying vec3 vGluNormal;\nvarying vec3 vGluWorld;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGluPosition = position;\nvGluNormal = normal;`)
        .replace('#include <project_vertex>', `#include <project_vertex>${WORLD}`);
    shader.fragmentShader = fragmentShader
        .replace('#include <common>', `#include <common>${NOISE}${glow ? GLOW_PARS : ''}${BURN_PARS}`)
        .replace('#include <opaque_fragment>', `${BURN}\n#include <opaque_fragment>`)
        .replace(LABEL_LIGHT, `${GLOW}\n${LABEL_LIGHT}`);
}

/** The shadow of a burning die has the same holes: the same for the material that draws it in the shadow map. */
export function burnShadow(shader, uniforms) {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vGluWorld;`)
        .replace('#include <project_vertex>', `#include <project_vertex>${WORLD}`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>${NOISE}${BURN_PARS}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (gluBurnAhead() < 0.0) discard;`);
}
