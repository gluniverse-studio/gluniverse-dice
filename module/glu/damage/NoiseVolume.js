// GLUniverse Dice: the noise every damage die is made of, as one small 3D texture (FORK.md "Damage dice").
//
// Reading a texture costs far less than computing noise in the shader, so the dice can afford many layers. It repeats without a
// seam, and it is always the same: the seeds are fixed, so every client sees the same dice.
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat } from 'three';

const SIZE = 64;
//cells along one side of the volume, for the clouds (each octave twice as fine) and for the cells
const CLOUD_CELLS = 4, CLOUD_OCTAVES = 3, CELLS = 6;

const hash = (x, y, z, seed) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1103515245);
    h = Math.imul(h ^ (h >>> 16), 668265263);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a, b, t) => a + (b - a) * t;

/** Gradient noise that repeats every `cells`, about -1 to 1. */
function gradientNoise(x, y, z, cells, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = fade(xf), v = fade(yf), w = fade(zf);
    const corner = (dx, dy, dz) => {
        const cx = (xi + dx) % cells, cy = (yi + dy) % cells, cz = (zi + dz) % cells;
        const cos = hash(cx, cy, cz, seed) * 2 - 1, angle = hash(cx, cy, cz, seed + 1) * Math.PI * 2, sin = Math.sqrt(1 - cos * cos);
        return (Math.cos(angle) * sin * (xf - dx) + Math.sin(angle) * sin * (yf - dy) + cos * (zf - dz)) * 1.6;
    };
    return mix(
        mix(mix(corner(0, 0, 0), corner(1, 0, 0), u), mix(corner(0, 1, 0), corner(1, 1, 0), u), v),
        mix(mix(corner(0, 0, 1), corner(1, 0, 1), u), mix(corner(0, 1, 1), corner(1, 1, 1), u), v), w);
}

function clouds(x, y, z, seed) {
    let sum = 0, strength = 0.5;
    for (let octave = 0, cells = CLOUD_CELLS; octave < CLOUD_OCTAVES; octave++, cells *= 2, strength /= 2)
        sum += strength * gradientNoise(x * cells, y * cells, z * cells, cells, seed + octave * 7);
    return Math.min(1, Math.max(0, 0.5 + sum * 0.85));
}

/** The distances to the nearest and to the second nearest point of a repeating grid with one point per cell, in cells. */
function nearest(x, y, z, seed) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    let first = 9, second = 9;
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = (xi + dx + CELLS) % CELLS, cy = (yi + dy + CELLS) % CELLS, cz = (zi + dz + CELLS) % CELLS;
        const px = xi + dx + hash(cx, cy, cz, seed) - x, py = yi + dy + hash(cx, cy, cz, seed + 1) - y, pz = zi + dz + hash(cx, cy, cz, seed + 2) - z;
        const distance = px * px + py * py + pz * pz;
        if (distance < first) { second = first; first = distance; }
        else if (distance < second) second = distance;
    }
    return [Math.sqrt(first), Math.sqrt(second)];
}

/** The volume as numbers, 4 per point: clouds, other clouds, distance to the nearest cell point, distance to the wall between two cells. */
export function noiseValues(size = SIZE) {
    const values = new Float32Array(size ** 3 * 4);
    let i = 0;
    for (let z = 0; z < size; z++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const [px, py, pz] = [x / size, y / size, z / size];
        const [first, second] = nearest(px * CELLS, py * CELLS, pz * CELLS, 91);
        values[i++] = clouds(px, py, pz, 11);
        values[i++] = clouds(px, py, pz, 57);
        values[i++] = first;
        values[i++] = second - first;
    }
    return values;
}

let volume = null;

/** One texture for all the dice, made on first use. */
export function noiseVolume() {
    if (volume) return volume;
    //half floats: 256 steps would show as terraces where the noise is a relief
    volume = new Data3DTexture(Uint16Array.from(noiseValues(), DataUtils.toHalfFloat), SIZE, SIZE, SIZE);
    volume.format = RGBAFormat;
    volume.type = HalfFloatType;
    volume.colorSpace = NoColorSpace;
    volume.minFilter = volume.magFilter = LinearFilter;
    volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping;
    volume.unpackAlignment = 1;
    volume.needsUpdate = true;
    return volume;
}
