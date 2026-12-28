import { DICE_MODELS, DICE_SHAPE } from './DiceModels.js';
import { DiceLayout } from './DiceLayout.js';
import { CHAMFERED_MESHES } from './meshes/chamfered.js';
import { ROUNDED_MESHES } from './meshes/rounded.js';
import { BufferAttribute, BufferGeometry, BufferGeometryLoader } from 'three';

//a number on a face without a model: digit width and height in units of the font size, the part of the box it fills, the largest it gets next to a standard die, the heights tried for its box
const DIGIT_WIDTH = 0.6;
const DIGIT_HEIGHT = 0.75;
const LABEL_FILL = 0.85;
const LABEL_MAX = 1;
const LABEL_STEPS = 24;

export class DiceMeshLibrary {

    static meshes = new Map();

    //geometry() returns a new BufferGeometry in the units of DICE_MODELS: the factory scales it
    //unit: the geometry is in the units of the shape's collider, and the factory sizes it by the preset scale. labelScale: what labels are multiplied by on this mesh
    static register(shape, name, { geometry, layout, faceKeys, unit = false, labelScale = null }) {
        if (!this.meshes.has(shape))
            this.meshes.set(shape, new Map());
        this.meshes.get(shape).set(name, { shape, name, geometry, layout, faceKeys, unit, labelScale });
    }

    //a registered shape without a model file: flat faces built from its own vertices, each numbered face in its tile of the legacy layout, the faces of value 0 in the first edge tile.
    //vertices stay in the units of the collider (times 100, like DICE_MODELS) and the factory scales them by the preset scale, so the die is drawn the size it rolls
    static registerShape(shape, definition) {
        if (this.get(shape, "legacy"))
            return;
        const faces = definition.faces.map(face => definition.skipLastFaceIndex ? face.slice(0, -1) : face);
        const values = definition.faceValues;
        const count = values.filter(value => value !== 0).length;
        const leading = DiceLayout.metricsOf(shape).leading;
        const layout = DiceLayout.legacy(shape, leading + count, count, false, 256);
        let built = null;
        const build = () => built ??= this._fromPolyhedron(definition.vertices, faces, values, definition.labelUp, layout, leading);
        this.register(shape, "legacy", {
            unit: true,
            labelScale: labels => build().labelScale(this._digitsOf(labels, values)),
            geometry: () => this._geometry(build()),
            faceKeys: () => build().keys,
            layout: (labelCount, faceCount, repeated, tileSize) => DiceLayout.legacy(shape, labelCount, faceCount, repeated, tileSize)
        });
    }

    static _fromPolyhedron(vertices, faces, values, labelUp, layout, leading) {
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const unit = v => {
            const length = Math.hypot(v[0], v[1], v[2]);
            return length > 1e-9 ? v.map(x => x / length) : null;
        };
        const aspect = this._aspect(this._digitsOf(null, values));
        const planes = faces.map(face => {
            const points = face.map(i => vertices[i]);
            const center = points.reduce((sum, p) => sum.map((x, k) => x + p[k] / points.length), [0, 0, 0]);
            const normal = unit(points.reduce((sum, p, i) => {
                const q = points[(i + 1) % points.length];
                return [sum[0] + (p[1] - q[1]) * (p[2] + q[2]), sum[1] + (p[2] - q[2]) * (p[0] + q[0]), sum[2] + (p[0] - q[0]) * (p[1] + q[1])];
            }, [0, 0, 0]));
            //numbers stand along labelUp where it lies across the face, else along Y, else along Z
            const along = direction => direction && unit(sub(direction, normal.map(x => x * dot(direction, normal))));
            const up = along(labelUp) ?? along([0, 1, 0]) ?? along([0, 0, 1]);
            const right = cross(up, normal);
            const around = points.map(p => [dot(sub(p, center), right), dot(sub(p, center), up)]);
            //the number is drawn in the middle of its tile: the tile is centred where the face is widest for it
            const { at, half } = this._labelSpot(around, aspect);
            const flat = around.map(([x, y]) => [x - at[0], y - at[1]]);
            const reach = Math.max(...flat.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
            return { points, normal, flat, reach };
        });
        //one scale for every numbered face so that numbers keep the same size on the die
        const tile = layout.tileSize;
        const numbered = planes.filter((_, f) => values[f] !== 0);
        const shared = tile * 0.46 / Math.max(...numbered.map(plane => plane.reach));
        const position = [], normal = [], uv = [], index = [], keys = [];
        planes.forEach((plane, f) => {
            const key = values[f] === 0 ? 0 : leading + values[f] - 1;
            const [x, y] = layout.faces[key].frame;
            const scale = values[f] === 0 ? tile * 0.46 / plane.reach : shared;
            const first = position.length / 3;
            plane.points.forEach((p, i) => {
                position.push(p[0] * 100, p[1] * 100, p[2] * 100);
                normal.push(...plane.normal);
                uv.push((x + tile / 2 + plane.flat[i][0] * scale) / layout.width, (y + tile / 2 - plane.flat[i][1] * scale) / layout.height);
                keys.push(key);
            });
            for (let i = 1; i < plane.points.length - 1; i++)
                index.push(first, first + i, first + i + 1);
        });
        //the font of a label is a third of its tile at scale 1: the number fills most of the box around the middle of its tile on the smallest face
        const scales = new Map();
        const labelScale = digits => {
            if (!scales.has(digits)) {
                const aspect = this._aspect(digits);
                const half = Math.min(...numbered.map(plane => this._boxAt(plane.flat, 0, 0, aspect)));
                const fontSize = 2 * half * LABEL_FILL / (DIGIT_WIDTH * digits) * shared;
                scales.set(digits, Math.min(LABEL_MAX, fontSize / (tile / 3)));
            }
            return scales.get(digits);
        };
        return {
            labelScale,
            position: new Float32Array(position),
            normal: new Float32Array(normal),
            uv: new Float32Array(uv),
            index: new Uint16Array(index),
            keys: new Float32Array(keys)
        };
    }

    //the longest label of the preset in digits, else the longest face value. Pictures and empty labels do not count
    static _digitsOf(labels, values) {
        const texts = (labels ?? []).filter(label => typeof label === "string" && label.trim() && !/[./]/.test(label)).map(label => label.trim().length);
        if (texts.length)
            return Math.max(...texts);
        return Math.max(1, ...values.filter(value => value !== 0).map(value => String(value).length));
    }

    static _aspect(digits) {
        return DIGIT_HEIGHT / (DIGIT_WIDTH * digits);
    }

    //half the width of the biggest box of the given height/width ratio centred on (cx, cy) inside a convex face
    static _boxAt(points, cx, cy, aspect) {
        const inside = ([px, py]) => {
            let sign = 0;
            for (let i = 0; i < points.length; i++) {
                const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
                const side = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
                if (Math.abs(side) < 1e-12) continue;
                if (sign && Math.sign(side) !== sign) return false;
                sign = Math.sign(side);
            }
            return true;
        };
        const fits = half => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sy]) => inside([cx + sx * half, cy + sy * half * aspect]));
        const xs = points.map(([x]) => x);
        let lo = 0, hi = Math.max(...xs) - Math.min(...xs);
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            if (fits(mid)) lo = mid;
            else hi = mid;
        }
        return lo;
    }

    //the biggest box of the given height/width ratio inside a convex face, its centre on the line through the middle of the face along the labels.
    //Heights that give the same box (the sides of a prism) keep the one closest to the middle of the face
    static _labelSpot(points, aspect) {
        const ys = points.map(([, y]) => y), xs = points.map(([x]) => x);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
        const low = Math.min(...ys), high = Math.max(...ys);
        const middle = (low + high) / 2;
        let best = { at: [cx, middle], half: 0 };
        for (let step = 1; step < LABEL_STEPS; step++) {
            const cy = low + (high - low) * step / LABEL_STEPS;
            const half = this._boxAt(points, cx, cy, aspect);
            const same = Math.abs(half - best.half) <= best.half * 1e-4;
            if ((!same && half > best.half) || (same && Math.abs(cy - middle) < Math.abs(best.at[1] - middle)))
                best = { at: [cx, cy], half };
        }
        return best;
    }

    static get(shape, name) {
        return this.meshes.get(shape)?.get(name) ?? null;
    }

    static registerExported(name, table) {
        for (const [shape, data] of Object.entries(table)) {
            let arrays = null, keys = null;
            this.register(shape, name, {
                geometry: () => this._geometry(arrays ??= this._decode(data)),
                faceKeys: () => keys ??= this._faceKeys(Float32Array.from((arrays ??= this._decode(data)).uv, value => value / 65535), arrays.index, data.layout),
                layout: (labelCount, faceCount, repeated, tileSize) => DiceLayout.scaled(data.layout, shape, labelCount, repeated, tileSize)
            });
        }
    }

    static _decode(data) {
        const read = (base64, type) => new type(Uint8Array.from(atob(base64), char => char.charCodeAt(0)).buffer);
        return { position: read(data.position, Float32Array), normal: read(data.normal, Float32Array), uv: read(data.uv, Uint16Array), index: read(data.index, Uint16Array) };
    }

    //taken at the middle of each triangle because a vertex often lies on the outline of its island
    static _faceKeys(uv, index, layout) {
        const keys = new Float32Array(uv.length / 2);
        for (let i = 0; i < index.length; i += 3) {
            const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
            const face = DiceLayout.faceAt(layout, (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3 * layout.width, (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3 * layout.height);
            keys[a] = keys[b] = keys[c] = face?.key ?? 0;
        }
        return keys;
    }

    //scale and rotate change the arrays of a geometry, so each geometry gets its own copy
    static _geometry(arrays) {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(arrays.position.slice(), 3));
        geometry.setAttribute("normal", new BufferAttribute(arrays.normal.slice(), 3));
        geometry.setAttribute("uv", new BufferAttribute(arrays.uv.slice(), 2, arrays.uv instanceof Uint16Array));
        geometry.setIndex(new BufferAttribute(arrays.index.slice(), 1));
        return geometry;
    }
}

for (const shape of Object.keys(DICE_MODELS)) {
    let keys = null;
    DiceMeshLibrary.register(shape, "legacy", {
        geometry: () => new BufferGeometryLoader().parse(DICE_MODELS[shape]),
        faceKeys: () => {
            if (!keys) {
                const geometry = new BufferGeometryLoader().parse(DICE_MODELS[shape]);
                const faces = DICE_SHAPE[shape].faceValues.filter(value => value !== 0).length;
                keys = DiceMeshLibrary._faceKeys(geometry.getAttribute("uv").array, geometry.getIndex().array, DiceLayout.legacy(shape, DiceLayout.metricsOf(shape).leading + faces, faces, false, 256));
            }
            return keys;
        },
        layout: (labelCount, faceCount, repeated, tileSize) => DiceLayout.legacy(shape, labelCount, faceCount, repeated, tileSize)
    });
}
DiceMeshLibrary.registerExported("chamfered", CHAMFERED_MESHES);
DiceMeshLibrary.registerExported("rounded", ROUNDED_MESHES);
