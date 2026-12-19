// Simulate in a clean world so previous rolls, local bystanders and collider allocation
// order cannot change the contacts. Retain the final pose in the live interaction world.
export function sharedReplay(live, world, { specs, table, projection, args }, place) {
    const { x, y, z, dx, dz } = projection;
    const project = p => ({ x: p[0] * x + dx, y: p[1] * y, z: p[2] * z + dz });
    try {
        world.init({ ...table, margin: { left: 0, right: 0, top: 0, bottom: 0 },
            muteSoundSecretRolls: live.muteSoundSecretRolls });
        for (const { shape, radius } of specs) {
            if (!world.shapeList.has(shape))
                world.createShape({ name: shape, radius, definition: live.shapeDefs.get(shape) });
        }
        world.createDiceBatch(specs);
        const response = world.simulateThrow({ ...args, framerate: 1 / 60 });
        const result = response.payload ?? response;
        for (const [i, id] of result.ids.entries()) {
            const p = new Float32Array(result.positionsBuffers[i]);
            const end = result.iterationsNeeded * 3;
            for (let j = 0; j <= end; j += 3) {
                p[j] = p[j] * x + dx;
                p[j + 1] *= y;
                p[j + 2] = p[j + 2] * z + dz;
            }
            place(live.diceList.get(id), { x: p[end], y: p[end + 1], z: p[end + 2] },
                result.finalQuaternions[id], result.deads[i]);
        }
        for (const hit of result.detectedCollides) {
            if (!hit?.[4]) continue;
            const p = project(hit[4]);
            hit[4] = [p.x, p.y, p.z];
        }
        return response;
    } finally {
        world._disposeWorld?.();
    }
}
