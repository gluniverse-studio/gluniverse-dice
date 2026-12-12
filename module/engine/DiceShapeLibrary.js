import { DICE_SHAPE } from './DiceModels.js';
import { Triangle, Vector3 } from 'three';

export class DiceShapeLibrary {

    static shapes = new Map();
    static builtins = new Set();
    //the corners of the d4, in the order of the values whose labels they carry: 1, 2, 3, 4
    static D4_CORNERS = [[1, 1, 1], [1, -1, -1], [-1, -1, 1], [-1, 1, -1]];

    static register(name, definition, { builtin = false } = {}) {
        if (this.shapes.has(name))
            throw new Error(`shape "${name}" is already registered`);
        this.shapes.set(name, definition);
        if (builtin)
            this.builtins.add(name);
    }

    static get(name) {
        return this.shapes.get(name) ?? null;
    }

    static has(name) {
        return this.shapes.has(name);
    }

    static isBuiltin(name) {
        return this.builtins.has(name);
    }

    static getBuiltinNames() {
        return [...this.builtins];
    }

    static faceNormals(name) {
        const shape = this.shapes.get(name);
        if (!shape) return null;
        if (shape.type === "Cylinder") {
            const values = shape.faceValues.filter(v => v !== 0);
            if (values.length < 2) return [];
            return [{ normal: new Vector3(0, 1, 0), value: values[1] }, { normal: new Vector3(0, -1, 0), value: values[0] }];
        }
        if (!shape.vertices || !shape.faces) return [];
        const verts = shape.vertices.map(v => new Vector3(v[0], v[1], v[2]));
        const normals = [];
        for (let i = 0; i < shape.faces.length; i++) {
            const face = shape.faces[i];
            const value = shape.faceValues[i];
            if (value === 0) continue;
            const normal = new Vector3();
            new Triangle(verts[face[0]], verts[face[1]], verts[face[2]]).getNormal(normal);
            normals.push({ normal, value });
        }
        return normals;
    }

    //the worker uses vertices as delivered and only applies the radius, 
    //so built-ins are pre-normalized here
    static getWorkerDefinition(name) {
        const def = this.shapes.get(name);
        if (!def) return null;

        const { rotationCombinations, colliderVertices, ...workerDef } = def;
        if (colliderVertices) workerDef.vertices = colliderVertices;
        return workerDef;
    }
}

for (const [name, data] of Object.entries(DICE_SHAPE)) {
    const definition = { ...data };
    if (definition.vertices) {
        definition.vertices = definition.vertices.map(v => {
            const n = new Vector3().fromArray(v).normalize();
            return [n.x, n.y, n.z];
        });
    }
    DiceShapeLibrary.register(name, definition, { builtin: true });
}
