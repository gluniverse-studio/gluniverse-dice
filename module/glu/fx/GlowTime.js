// GLUniverse Dice: the result glow (DiceGlow.js) over time. Numbers only, so it runs in Node.

const clamp = x => Math.min(1, Math.max(0, x));

export const GLOW_SECONDS = 1.4;
const ATTACK = 0.08, SPREAD = 0.24, CALM_SECONDS = 0.5;

/**
 * The glow, t seconds after the die stopped: white light runs through the groove of the number from the middle of the face,
 * flares, and settles to a steady light. Calm, for people sensitive to flashes: it only fades in.
 * @returns {{strength: number, flare: number, spread: number, done: boolean}}
 */
export function glowAt(t, calm = false) {
    if (calm) return { strength: clamp(t / CALM_SECONDS), flare: 0, spread: 2, done: t >= CALM_SECONDS };
    if (t >= GLOW_SECONDS) return { strength: 1, flare: 0, spread: 2, done: true };
    const spread = 1 - (1 - clamp(t / SPREAD)) ** 2;
    const cooling = Math.max(0, t - ATTACK);
    //exactly at rest at the end
    const flare = clamp(t / ATTACK) * Math.exp(-cooling / 0.26) * (1 - clamp(t / GLOW_SECONDS) ** 4);
    return { strength: clamp(t / ATTACK), flare, spread: 0.3 + 1.7 * spread, done: false };
}
