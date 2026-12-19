// Shared rolls use a fixed table. Only the playback coordinates depend on the viewer.
export const TABLE = { width: 0.6144, height: 0.3456 };
export const SCALE = Math.hypot(TABLE.width, TABLE.height) / 13;

// Playback treats missing samples as inactive. Avoid allocating another 28 KB
// per retired die, and keep fast-forward from reading a bogus origin pose.
const empty = new Float32Array(0);
export function clearReplay(sim) {
    sim.stepPositions = sim.stepQuaternions = empty;
}

export function hasReplayFrame(mesh, iteration) {
    const sim = mesh?.sim;
    // Include the exact resting pose. Height distinguishes a recorded frame
    // from padding even when the die crosses x = 0.
    return !!sim && !mesh.userData?.constrained && (!sim.dead || sim.dead >= iteration)
        && !!sim.stepPositions?.[iteration * 3 + 1];
}

export function groupSeed(seed, actorId) {
    return seed && actorId ? seed + '/actor/' + actorId : seed;
}

export function tagRoll(data, seed) {
    if (seed) data.throws.forEach((group, i) => { group.gluSeed = seed + '/' + i; });
    return data;
}

export function splitRolls(batches, persistent, limit = Infinity) {
    // Network timing must not decide which dice collide. Keep local throws together.
    const separate = [];
    for (const batch of batches) {
        const local = batch.filter(group => !group.gluSeed);
        if (local.length) separate.push(local);
        let shared, count = 0;
        for (const group of batch) if (group.gluSeed) {
            if (!shared || count + group.dice.length > limit) {
                shared = [];
                separate.push(shared);
                count = 0;
            }
            shared.push(group);
            count += group.dice.length;
        }
    }
    if (persistent && separate[0]?.[0]?.gluSeed) separate.unshift([]);
    return separate;
}

function generator(seed) {
    let state = 2166136261;
    for (const c of seed) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
    return () => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return state / 4294967296;
    };
}

export function sharedLaunch(group) {
    if (!group.gluSeed) return;
    const random = generator(group.gluSeed);
    const direction = random() * Math.PI * 2;
    const speed = 0.88 + random() * 0.42;
    const x = Math.cos(direction), z = Math.sin(direction);
    // Spread launches across the table. Keep every centre clear of
    // the walls, even for a diagonal release or a large pool.
    const columns = Math.min(4, Math.ceil(Math.sqrt(group.dice.length)));
    const rows = Math.min(3, Math.ceil(group.dice.length / columns));
    const distance = Math.min(0.355 / Math.abs(x), 0.15 / Math.abs(z));
    for (const [i, die] of group.dice.entries()) {
        const v = die.vectors;
        const coin = v.type === 'd2';
        const lateral = (i % columns - (columns - 1) / 2) * 0.115;
        const forward = (Math.floor(i / columns) % rows - (rows - 1) / 2) * 0.115;
        const yaw = direction + (random() - 0.5) * 0.55;
        const vx = Math.cos(yaw), vz = Math.sin(yaw);
        const spin = 24 + random() * 15;
        v.pos = {
            x: -x * distance + lateral,
            y: 0.08 + random() * 0.055 + Math.floor(i / (columns * rows)) * 0.17,
            z: -z * distance + forward
        };
        const s = speed * (coin ? 0.1 : 1);
        v.velocity = { x: vx * s, y: coin ? 0.96 : -0.0032, z: vz * s };
        // Positive forward roll about up cross velocity, with a little independent yaw.
        v.angle = coin ? { x: 156, y: 0, z: 13 } : { x: vz * spin, y: random() * 10 - 5, z: -vx * spin };
        v.axis = { x: 0.6, y: 0, z: 0.8, a: random() };
    }
}

export function boardProjection(display, size) {
    const margin = display.containerMargin ?? {};
    return {
        x: display.innerWidth / TABLE.width, z: display.innerHeight / TABLE.height,
        y: size / SCALE,
        dx: ((margin.left || 0) - (margin.right || 0)) * 0.97,
        dz: ((margin.bottom || 0) - (margin.top || 0)) * 0.97
    };
}

// Convert the roller's world-space hand to the reference table before sending.
export function encodeHand(p, v, projection) {
    const { x, y, z, dx, dz } = projection;
    return {
        pos: { x: 0.5 + (p.x - dx) / (x * TABLE.width), y: 0.5 - (p.z - dz) / (z * TABLE.height) },
        y: p.y / (y * TABLE.width),
        vel: { x: v.x / (x * TABLE.width), y: v.y / (y * TABLE.width), z: v.z / (z * TABLE.width) }
    };
}

export async function simulation(engine, throws, specs, args) {
    if (!throws?.[0]?.gluSeed || !specs.length || args.impulses)
        return engine.physicsWorker.exec('simulateThrow', args);
    const projection = boardProjection(engine.diceScene.display, engine.dicefactory.baseScale);
    const byVector = new Map(specs.map(s => [s.vectordata, s]));
    const jobs = [];
    for (const group of throws) {
        const dice = group.dice.map(d => byVector.get(d.vectors)).filter(Boolean);
        if (dice.length) jobs.push(engine.physicsWorker.exec('simulateShared', {
            specs: dice.map(s => ({ ...s, radius: s.presetScale * SCALE, mass: s.presetMass })),
            table: TABLE, projection, args: { ...args, minIterations: 0 }
        }));
    }
    return combineReplays(await Promise.all(jobs));
}

// Keep independent rolls simultaneous without letting network arrival order
// affect their contacts. Hold each shorter track at its exact final pose.
export function combineReplays(parts) {
    if (parts.length < 2) return parts[0];
    const end = Math.max(...parts.map(p => p.iterationsNeeded));
    const out = { ids: [], positionsBuffers: [], quaternionsBuffers: [], deads: [],
        detectedCollides: [], faceValues: {}, finalQuaternions: {}, iterationsNeeded: end };
    for (const part of parts) {
        for (const [key, stride] of [['positionsBuffers', 3], ['quaternionsBuffers', 4]]) {
            for (const buffer of part[key]) {
                const track = new Float32Array(buffer);
                const last = part.iterationsNeeded * stride;
                for (let j = last + stride; j <= end * stride; j += stride)
                    track.copyWithin(j, last, last + stride);
                out[key].push(buffer);
            }
        }
        out.ids.push(...part.ids);
        out.deads.push(...part.deads.map(d => d ? end : false));
        Object.assign(out.faceValues, part.faceValues);
        Object.assign(out.finalQuaternions, part.finalQuaternions);
        part.detectedCollides.forEach((hit, i) => {
            if (hit && hit[3] > (out.detectedCollides[i]?.[3] ?? -1)) out.detectedCollides[i] = hit;
        });
    }
    return out;
}
