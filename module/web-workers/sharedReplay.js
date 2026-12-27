// GLUniverse Dice: the worker side of shared tumbles (module/glu/SharedThrow.js).
//
// Each throw is simulated alone in a new world with the walls of the reference table, so neither the
// board of this client, nor its other dice, nor the order the messages arrived in can change it.
// The replay is then placed on the local board, and the live bodies are put where it ends.
import { Body } from 'cannon-es';
import RegisterPromise from 'webworker-promise/lib/register';
import { LEGACY_TO_METERS } from '../engine/SceneConstants.js';

//the frames of a replay buffer, see PhysicsWorker._simulate
const FRAMES = 1001;
//two dice closer than this part of their two radii would be drawn inside each other: a die is between a cube and a ball
const TOUCH = 0.75;
const FRAMERATE = 1 / 60;

//sine and cosine may differ in their last digit from one browser to another, and a tumble amplifies it
const rounded = value => Math.round(value * 1e7) / 1e7;

function simulate(live, createWorld, { table, args }, { specs }) {
    const world = createWorld();
    world.init({ width: table.width, height: table.height, margin: { top: 0, bottom: 0, left: 0, right: 0 }, muteSoundSecretRolls: live.muteSoundSecretRolls });
    world.setWallSounds(live.wallSounds);
    for (const { shape, radius } of specs) {
        if (!world.shapeList.has(shape)) world.createShape({ name: shape, radius, definition: live.shapeDefs.get(shape) });
    }
    world.createDiceBatch(specs);
    for (const [, body] of world.diceList) {
        const { x, y, z, w } = body.quaternion;
        body.quaternion.set(rounded(x), rounded(y), rounded(z), rounded(w));
        body.quaternion.normalize();
        world.forgetPreviousStep(body);
    }
    return world.simulateThrow({ ...args, impulses: null, minIterations: 0, framerate: FRAMERATE }).payload;
}

//the poses of one die on the local board. It waits at its start until its throw begins, and stays at its end
function place(positions, quaternions, last, offset, { x, z, kx, ky, kz }) {
    const outPositions = new Float32Array(FRAMES * 3);
    const outQuaternions = new Float32Array(FRAMES * 4);
    for (let frame = 0; frame < FRAMES; frame++) {
        const from = Math.min(last, Math.max(0, frame - offset));
        outPositions[frame * 3] = x + positions[from * 3] * kx;
        outPositions[frame * 3 + 1] = positions[from * 3 + 1] * ky;
        outPositions[frame * 3 + 2] = z + positions[from * 3 + 2] * kz;
        for (let i = 0; i < 4; i++) outQuaternions[frame * 4 + i] = quaternions[from * 4 + i];
    }
    return { positions: outPositions, quaternions: outQuaternions };
}

function overlaps(tracks, obstacles, end) {
    const near = (a, i, x, y, z, reach) => (a[i] - x) ** 2 + (a[i + 1] - y) ** 2 + (a[i + 2] - z) ** 2 < reach * reach;
    for (const [index, track] of tracks.entries()) {
        for (let frame = track.offset; frame <= end; frame++) {
            const i = frame * 3;
            for (const { x, y, z, radius } of obstacles)
                if (near(track.positions, i, x, y, z, TOUCH * (radius + track.radius))) return true;
            for (let other = 0; other < index; other++) {
                const { group, offset, positions, radius } = tracks[other];
                //the dice of one throw already met in its own world
                if (group === track.group || frame < offset) continue;
                if (near(track.positions, i, positions[i], positions[i + 1], positions[i + 2], TOUCH * (radius + track.radius))) return true;
            }
        }
    }
    return false;
}

/**
 * @param {PhysicsWorker} live the worker of the board
 * @param {() => PhysicsWorker} createWorld a worker without a world yet
 * @returns the same answer as PhysicsWorker.simulateThrow, or null, with nothing changed, when the shared tumble would go through something on this board
 */
export function sharedReplay(live, createWorld, request) {
    const { placement, groups, args } = request;
    //a tabletop object is only on this board: the dice have to hit it
    if (live.objectList.size) return null;

    const tracks = [], hits = [], faceValues = {}, finalQuaternions = {};
    let end = 0;
    for (const [group, thrown] of groups.entries()) {
        const { offset } = thrown;
        const result = simulate(live, createWorld, request, thrown);
        end = Math.max(end, offset + result.iterationsNeeded);
        if (end >= FRAMES) return null;
        result.ids.forEach((id, i) => tracks.push({
            id, group, offset,
            radius: live.diceList.get(id).boundingRadius * LEGACY_TO_METERS,
            ...place(new Float32Array(result.positionsBuffers[i]), new Float32Array(result.quaternionsBuffers[i]), result.iterationsNeeded, offset, placement)
        }));
        const move = position => position && [placement.x + position[0] * placement.kx, position[1] * placement.ky, placement.z + position[2] * placement.kz];
        for (const hit of result.hits)
            hits.push({ ...hit, step: hit.step + offset, position: move(hit.position), sound: hit.sound && { ...hit.sound, position: move(hit.sound.position) } });
        Object.assign(faceValues, result.faceValues);
        Object.assign(finalQuaternions, result.finalQuaternions);
    }

    const thrown = new Set(tracks.map(track => track.id));
    const obstacles = [...live.diceList].filter(([id]) => !thrown.has(id)).map(([, body]) => ({
        x: body.position.x * LEGACY_TO_METERS, y: body.position.y * LEGACY_TO_METERS, z: body.position.z * LEGACY_TO_METERS,
        radius: body.boundingRadius * LEGACY_TO_METERS
    }));
    if (overlaps(tracks, obstacles, end)) return null;

    for (const { id, positions } of tracks) {
        const body = live.diceList.get(id);
        if (!body.world) live.world.addBody(body);
        body.position.set(positions[end * 3] / LEGACY_TO_METERS, positions[end * 3 + 1] / LEGACY_TO_METERS, positions[end * 3 + 2] / LEGACY_TO_METERS);
        body.quaternion.copy(finalQuaternions[id]);
        body.velocity.setZero();
        body.angularVelocity.setZero();
        body.aabbNeedsUpdate = true;
        live.forgetPreviousStep(body);
        //it starts outside the walls of a tray in the local throw
        live.entering.delete(body);
        body.collisionFilterMask = -1;
        body.result = faceValues[id];
        if (!args.canBeFlipped) {
            body.mass = 0;
            body.dead = end;
            body.updateMassProperties();
        }
        body.sleepState = Body.SLEEPING;
    }
    live.outsideStarts = [];

    const positionsBuffers = tracks.map(track => track.positions.buffer);
    const quaternionsBuffers = tracks.map(track => track.quaternions.buffer);
    return new RegisterPromise.TransferableResponse({
        ids: tracks.map(track => track.id),
        quaternionsBuffers,
        positionsBuffers,
        hits: hits.sort((a, b) => a.step - b.step),
        deads: tracks.map(({ id }) => live.diceList.get(id).dead ?? false),
        iterationsNeeded: end,
        faceValues,
        finalQuaternions
    }, [...quaternionsBuffers, ...positionsBuffers]);
}
