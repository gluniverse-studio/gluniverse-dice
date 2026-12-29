// GLUniverse Dice: every client sees the same tumble (FORK.md "Shared tumbles").
//
// Dice So Nice gives each message a launch seed, so every client throws the dice the same way, but
// the dice then tumble differently on each screen: the start poses are random and the board has the
// size and shape of that screen. Here a seeded throw is simulated a second way, on one reference
// table that is the same for everybody, and only its replay is placed on the local board.
//
// The local throw is still prepared as usual. The worker plays it instead of the shared one when
// the shared one would not look right on this screen: see sharedPlacement (a small board, or large
// dice) and sharedReplay.js (dice already lying in the way).
import { RollArea } from '../engine/RollArea.js';
import { BARRIERS_SCALE, LEGACY_TO_METERS } from '../engine/SceneConstants.js';

//size of a die on the reference table, in meters: the one of a 1920 x 1080 board
const SCALE = Math.hypot(1920, 1080) * LEGACY_TO_METERS / 13;
//from the middle of the table to its walls, in die sizes: it fits a full HD window next to the chat, with a Dice size up to about 130%
const HALF_WIDTH = 7.5, HALF_HEIGHT = 4.8;
//how far the table may be stretched along the board: more, and two dice that touch would visibly overlap or bounce off nothing
const STRETCH_MIN = 0.92, STRETCH_MAX = 1.15;

export const TABLE = Object.freeze({
    width: HALF_WIDTH * SCALE / BARRIERS_SCALE,
    height: HALF_HEIGHT * SCALE / BARRIERS_SCALE,
    scale: SCALE
});

//what the throw computation reads of a DiceScene, for the reference table
const TABLE_SCENE = Object.freeze({
    rollShape: null,
    display: { innerWidth: TABLE.width, innerHeight: TABLE.height, scale: SCALE },
    areaToWorld: ({ x, y }) => ({ x: (x * 2 - 1) * HALF_WIDTH * SCALE, z: (y * 2 - 1) * HALF_HEIGHT * SCALE })
});

/** Uniform numbers from 0 to 1, the same on every client for the same seed (mulberry32 on an FNV-1a hash). */
export function seededRandom(seed) {
    let state = 2166136261;
    for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
    return () => {
        state = (state + 0x6D2B79F5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

//the rolls of one message share its launch seed: their dice tell them apart
function seedOf(group) {
    return `${group.launchSeed}|${group.dice.map(die => `${die.type}=${die.result}`).join()}`;
}

/** The preset and the start on the reference table of each die of a throw, or null when a die has no preset. */
export function sharedVectors(throwEngine, group, seed = seedOf(group)) {
    const presets = group.dice.map(die => throwEngine.dicefactory.resolvePreset(die.type, die.resolvedAppearance));
    if (presets.some(preset => !preset)) return null;
    const engine = Object.create(throwEngine, {
        diceScene: { value: TABLE_SCENE },
        //a setting of each client, not of the player who rolls
        throwingForce: { value: "medium" }
    });
    const copy = { dice: group.dice.map(({ type, role }, i) => ({ type, role, preset: presets[i] })) };
    //Dice So Nice's own throw, drawn from the seed: nothing in it is asynchronous, so nobody else draws these numbers
    const random = Math.random;
    Math.random = seededRandom(seed);
    try {
        engine._vectors(copy, group.resolvedLaunch, die => die.preset);
    } finally {
        Math.random = random;
    }
    return copy.dice;
}

/**
 * Where the reference table goes on the local board, or null when it does not fit.
 * @param {number[][]} outline the walls of the board, clockwise, in meters
 * @param {number} scale the size of the dice on the board, in meters
 * @param {boolean} rectangle the walls are the four sides of a rectangle
 * @returns {{x:number, z:number, kx:number, ky:number, kz:number}|null} the middle, and the factor of each axis
 */
export function sharedPlacement(outline, scale, rectangle = true) {
    const xs = outline.map(([x]) => x), zs = outline.map(([, z]) => z);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
    const hw = HALF_WIDTH * scale, hh = HALF_HEIGHT * scale;
    let sx, sz;
    if (rectangle) {
        sx = (Math.max(...xs) - x) / hw;
        sz = (Math.max(...zs) - z) / hh;
    } else {
        //the largest table of the same proportions with its four corners inside the shape
        const corner = Math.hypot(hw, hh);
        sx = sz = Math.min(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) =>
            RollArea.chord(outline, x, z, a * hw / corner, b * hh / corner)[1])) / corner;
    }
    if (!(Math.min(sx, sz) >= STRETCH_MIN)) return null;
    const ky = scale / SCALE;
    return { x, z, kx: ky * Math.min(sx, STRETCH_MAX), ky, kz: ky * Math.min(sz, STRETCH_MAX) };
}

function sharedRequest(throwEngine, throws, args) {
    //persistent dice are thrown from where they lie on this board
    if (args.impulses || !throws?.length || !throws.every(group => group.launchSeed)) return null;
    const scene = throwEngine.diceScene;
    const placement = sharedPlacement(scene._areaOutline(), throwEngine.dicefactory.baseScale, !scene.areaOutline);
    if (!placement) return null;
    const meshes = new Map(throwEngine.diceList.map(mesh => [mesh.notation, mesh]));
    const groups = [], seeds = new Set();
    for (const group of throws) {
        //twice the same dice in one message: they are always thrown together, so their order is the same for everybody
        let seed = seedOf(group);
        while (seeds.has(seed)) seed += "+";
        seeds.add(seed);
        const shared = sharedVectors(throwEngine, group, seed);
        if (!shared) return null;
        const specs = [];
        let offset = 0;
        for (const [i, die] of group.dice.entries()) {
            const mesh = meshes.get(die.vectors);
            //over the limit of dice on the board: this client doesn't throw it
            if (!mesh) continue;
            const { vectors, preset } = shared[i];
            offset = mesh.startAtIteration;
            specs.push({
                id: mesh.id,
                shape: preset.shape,
                radius: preset.scale * SCALE,
                //without the weight of the material: a client that shows another material must get the same tumble
                mass: preset.mass,
                diceSounds: mesh.userData.diceSounds,
                tableSounds: mesh.userData.tableSounds,
                vectordata: vectors,
                startAtIteration: 0,
                options: mesh.options
            });
        }
        if (specs.length) groups.push({ specs, offset });
    }
    return groups.length ? { table: TABLE, placement, groups, args } : null;
}

/** ThrowEngine.simulate: the shared tumble when there is one for this throw and it fits this board, else the local one. */
export async function simulateThrow(throwEngine, throws, args) {
    try {
        const request = sharedRequest(throwEngine, throws, args);
        const shared = request && await throwEngine.physicsWorker.exec('simulateShared', request);
        if (shared) return shared;
    } catch (err) {
        console.warn("GLUniverse Dice | shared tumble failed, this throw is simulated locally", err);
    }
    return throwEngine.physicsWorker.exec('simulateThrow', args);
}
