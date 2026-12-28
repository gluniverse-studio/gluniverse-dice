import { DICE_MODELS, DICE_SHAPE } from './DiceModels.js';
import { DiceLayout } from './DiceLayout.js';
import { CHAMFERED_MESHES } from './meshes/chamfered.js';
import { ROUNDED_MESHES } from './meshes/rounded.js';
import { BufferAttribute, BufferGeometry, BufferGeometryLoader } from 'three';

export class DiceMeshLibrary {

    static meshes = new Map();

    //geometry() returns a new BufferGeometry in the units of DICE_MODELS: the factory scales it
    static register(shape, name, { geometry, layout, faceKeys }) {
        if (!this.meshes.has(shape))
            this.meshes.set(shape, new Map());
        this.meshes.get(shape).set(name, { shape, name, geometry, layout, faceKeys });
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
            labelScale: () => build().labelScale,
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
            const flat = points.map(p => [dot(sub(p, center), right), dot(sub(p, center), up)]);
            const reach = Math.max(...flat.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
            const across = Math.max(...flat.map(([x]) => Math.abs(x)));
            return { points, normal, flat, reach, across };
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
        //a label is sized to its tile: on a face narrower than the tile it shrinks to fit across the face
        const labelScale = Math.min(1, 2 * Math.min(...numbered.map(plane => plane.across)) * shared / tile * 0.85);
        return {
            labelScale,
            position: new Float32Array(position),
            normal: new Float32Array(normal),
            uv: new Float32Array(uv),
            index: new Uint16Array(index),
            keys: new Float32Array(keys)
        };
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
