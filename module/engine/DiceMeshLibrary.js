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
        geometry.setAttribute("uv", new BufferAttribute(arrays.uv.slice(), 2, true));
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
