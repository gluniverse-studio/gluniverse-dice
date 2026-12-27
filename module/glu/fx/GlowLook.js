// GLUniverse Dice: how the result glow (DiceGlow.js) looks on a die and over time. Numbers only, so it runs in Node.
import { Color } from 'three';

//the glow of a die with no color of its own: warm, like metal
const GOLD = [1, 0.66, 0.26];
//below this difference between its channels, a color is a grey
const GREY = 0.14;

const clamp = x => Math.min(1, Math.max(0, x));

function parse(value) {
    const color = Array.isArray(value) ? value[0] : value;
    if (typeof color !== "string" || !/^#[0-9a-f]{6}/i.test(color.trim())) return null;
    return new Color(color.trim().slice(0, 7));
}

//the hue at full brightness. The dark channels keep a part of the light, a pure one looks like a LED
function lightOf(color) {
    const rgb = color?.clone().convertLinearToSRGB().toArray();
    if (!rgb || Math.max(...rgb) - Math.min(...rgb) < GREY) return null;
    const top = Math.max(...rgb), low = Math.min(...rgb);
    const lit = rgb.map(channel => 0.14 + 0.86 * ((channel - low) / (top - low)) ** 1.2);
    //blue is dark to the eye: it gets some of the others, or a dark die shows nothing
    const luminance = 0.21 * lit[0] + 0.72 * lit[1] + 0.07 * lit[2];
    const lift = clamp((0.42 - luminance) * 0.9);
    return lit.map(channel => channel + (1 - channel) * lift);
}

const luminanceOf = color => color ? 0.21 * color.r + 0.72 * color.g + 0.07 * color.b : 0;

/**
 * How the glow looks on a die.
 * @param {{foreground?: string, background?: string}} appearance dicemesh.die.appearance
 * @returns {{tint: number[], stroke: number[], backlit: number}} the color of the light: of the numbers, else of the body, else gold.
 * The light in the strokes. And from 0 to 1, how much the light is behind the number instead of in it, for dark numbers on a bright die
 */
export function glowLook({ foreground, background }) {
    const ink = parse(foreground), body = parse(background);
    const tint = lightOf(ink) ?? lightOf(body) ?? [...GOLD];
    const dark = luminanceOf(ink) < luminanceOf(body);
    //light of the color of the body in dark numbers would hide them
    const lift = dark ? 0.55 : 0;
    return {
        tint,
        stroke: tint.map(channel => channel + (1 - channel) * lift),
        backlit: dark ? clamp((luminanceOf(body) - 0.16) / 0.1) : 0
    };
}

export const GLOW_SECONDS = 1.8;
const ATTACK = 0.07, SPREAD = 0.17, CALM_SECONDS = 0.5;
const REST = 0.72;

/**
 * The glow, t seconds after the die stopped: it catches in the middle of the face, runs outwards, flares white-hot, and cools
 * to a steady light. Calm, for people sensitive to flashes: it only fades in.
 * @returns {{strength: number, heat: number, spread: number, done: boolean}}
 */
export function glowAt(t, calm = false) {
    if (calm) return { strength: REST * clamp(t / CALM_SECONDS), heat: 0, spread: 2, done: t >= CALM_SECONDS };
    if (t >= GLOW_SECONDS) return { strength: REST, heat: 0, spread: 2, done: true };
    const spread = 1 - (1 - clamp(t / SPREAD)) ** 2;
    const cooling = Math.max(0, t - ATTACK);
    //fast at first, then slowly, and exactly at rest at the end
    const heat = clamp(t / ATTACK) * (0.55 * Math.exp(-cooling / 0.13) + 0.45 * Math.exp(-cooling / 0.42)) * (1 - clamp(t / GLOW_SECONDS) ** 4);
    return { strength: REST + (1.15 - REST) * heat, heat, spread: 0.25 + 1.75 * spread, done: false };
}
