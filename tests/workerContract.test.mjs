// The physics worker answers what the main thread asks, through the real webworker-promise protocol,
// and a shared tumble (module/glu/SharedThrow.js) is the same on every client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installAnyFoundry, loadSource, loadWorker } from './workerHarness.mjs';
import { DiceShapeLibrary } from '../module/engine/DiceShapeLibrary.js';
import { ThrowLaunch } from '../module/throw/ThrowLaunch.js';
import { sharedPlacement, sharedVectors, simulateThrow, TABLE } from '../module/glu/SharedThrow.js';

installAnyFoundry();
const { ThrowEngine } = await loadSource('module/engine/ThrowEngine.js');
const L2M = 0.016 / 50, WALLS = 0.97;
const MARGIN = { top: 0, bottom: 0, left: 0, right: 0 };
const PRESETS = Object.fromEntries(['d4', 'd6', 'd8', 'd10', 'd12', 'd20'].map(type => [type, { type, shape: type, scale: 1, mass: 300, inertia: 13 }]));

//a board as DiceScene sees it: the size of a window, the margin of the chat on the right, the size of the dice
async function board({ width = 1920, height = 1080, right = 0, diceScale = 1, shape = null } = {}) {
    const worker = await loadWorker();
    const margin = { ...MARGIN, right: right * L2M };
    const display = { containerWidth: width * L2M, containerHeight: height * L2M };
    await worker.exec('init', { muteSoundSecretRolls: false, width: display.containerWidth, height: display.containerHeight, margin });
    const hw = display.containerWidth, hh = display.containerHeight;
    const walls = { left: -hw * WALLS, right: (hw - 2 * margin.right) * WALLS, top: -hh * WALLS, bottom: hh * WALLS };
    const baseScale = Math.hypot(width, height) * L2M / 13 * diceScale;
    const made = new Set();
    const engine = Object.assign(Object.create(ThrowEngine.prototype), {
        physicsWorker: worker,
        diceList: [],
        throwingForce: 'strong',
        dicefactory: { baseScale, resolvePreset: type => PRESETS[type] },
        diceScene: { areaOutline: shape?.(walls) ?? null, _areaOutline() { return this.areaOutline ?? [[walls.left, walls.top], [walls.right, walls.top], [walls.right, walls.bottom], [walls.left, walls.bottom]]; } }
    });
    let nextId = Math.floor(Math.random() * 1e6);
    return {
        worker, walls, baseScale, engine,
        async roll(groups, args = {}) {
            engine.diceList = [];
            const specs = [];
            for (const [g, group] of groups.entries()) {
                group.resolvedLaunch = ThrowLaunch.complete(group.launch, group.launchSeed);
                for (const die of group.dice) {
                    if (!made.has(die.type)) await worker.exec('createShape', { name: die.type, radius: baseScale, definition: DiceShapeLibrary.getWorkerDefinition(die.type) });
                    made.add(die.type);
                    //the local start, not used by a shared tumble
                    die.vectors = { type: die.type, pos: { x: Math.random() * 0.2, y: 0.1, z: Math.random() * 0.2 }, velocity: { x: 1, y: 0, z: 0.2 }, angle: { x: 4, y: 0, z: 3 }, axis: { x: 0, y: 0, z: 0, a: 0 } };
                    const mesh = { id: nextId++, notation: die.vectors, startAtIteration: g * 15, options: {}, userData: { diceSounds: 'plastic', tableSounds: null } };
                    engine.diceList.push(mesh);
                    specs.push({ id: mesh.id, shape: die.type, diceSounds: 'plastic', tableSounds: null, vectordata: die.vectors, mass: 300, startAtIteration: mesh.startAtIteration, options: {} });
                }
            }
            await worker.exec('createDiceBatch', specs);
            const asked = [];
            const exec = worker.exec;
            worker.exec = (name, ...rest) => { asked.push(name); return exec.call(worker, name, ...rest); };
            const result = await simulateThrow(engine, groups, { minIterations: (groups.length - 1) * 15, nbIterationsBetweenRolls: 15, framerate: 1 / 60, canBeFlipped: false, impulses: null, hitEvents: true, ...args });
            delete worker.exec;
            return { ...result, meshes: engine.diceList, shared: !asked.includes('simulateThrow') };
        }
    };
}

const roll = (seed, ...dice) => ({ launchSeed: seed, launch: null, dice: dice.map(([type, result]) => ({ type, result })) });
const quaternionsOf = result => result.meshes.map(mesh => new Float32Array(result.quaternionsBuffers[result.ids.indexOf(mesh.id)]));
const positionsOf = result => result.meshes.map(mesh => new Float32Array(result.positionsBuffers[result.ids.indexOf(mesh.id)]));

test('two clients with different windows, chat and dice sizes see the same tumble', async () => {
    const a = await board({ right: 300 }), b = await board({ width: 2560, height: 1300, diceScale: 1.1 });
    for (const seed of ['one:0', 'two:0', 'three:0']) {
        const [ra, rb] = [await a.roll([roll(seed, ['d20', 14], ['d12', 3], ['d6', 6], ['d4', 1])]), await b.roll([roll(seed, ['d20', 14], ['d12', 3], ['d6', 6], ['d4', 1])])];
        assert.ok(ra.shared && rb.shared, 'both boards have room for the table');
        assert.equal(ra.iterationsNeeded, rb.iterationsNeeded);
        assert.ok(ra.iterationsNeeded > 30 && ra.iterationsNeeded < 1000);
        assert.deepEqual(quaternionsOf(ra), quaternionsOf(rb));
        assert.deepEqual(ra.meshes.map(mesh => ra.faceValues[mesh.id]), rb.meshes.map(mesh => rb.faceValues[mesh.id]));
        await a.worker.exec('removeDice', ra.ids);
        await b.worker.exec('removeDice', rb.ids);
    }
});

test('another seed or another result gives another tumble', async () => {
    const a = await board();
    const rolls = [];
    for (const [seed, result] of [['one:0', 5], ['two:0', 5], ['one:0', 6]]) {
        const made = await a.roll([roll(seed, ['d20', result])]);
        rolls.push(quaternionsOf(made)[0]);
        await a.worker.exec('removeDice', made.ids);
    }
    assert.notDeepEqual(rolls[0], rolls[1]);
    assert.notDeepEqual(rolls[0], rolls[2]);
});

test('a shared tumble answers like a local one and stays inside the walls', async () => {
    const a = await board({ right: 320 });
    const shared = await a.roll([roll('walls:0', ['d6', 1], ['d6', 2], ['d8', 3], ['d10', 4])]);
    assert.ok(shared.shared);
    await a.worker.exec('removeDice', shared.ids);
    const local = await a.roll([roll(null, ['d6', 1])]);
    assert.equal(local.shared, false, 'no seed, no shared tumble');
    assert.deepEqual(Object.keys(shared).sort(), Object.keys(local).sort());
    for (const track of positionsOf(shared)) {
        assert.equal(track.length, 1001 * 3);
        for (let i = 0; i <= shared.iterationsNeeded * 3; i += 3) {
            assert.ok(track[i] > a.walls.left && track[i] < a.walls.right && track[i + 2] > a.walls.top && track[i + 2] < a.walls.bottom, `frame ${i / 3} is on the board`);
            assert.ok(track[i + 1] > 0);
        }
    }
    assert.ok(shared.hits.some(hit => hit.kind === 'table' && hit.position && hit.sound));
    assert.ok(shared.hits.every((hit, i) => !i || hit.step >= shared.hits[i - 1].step), 'hits are in the order they play');
});

test('the live bodies end where the replay ends', async () => {
    const a = await board();
    const made = await a.roll([roll('live:0', ['d6', 1], ['d20', 2])]);
    assert.ok(made.shared);
    for (const mesh of made.meshes) {
        assert.deepEqual(await a.worker.exec('getBodyQuaternion', mesh.id), made.finalQuaternions[mesh.id]);
        assert.equal(await a.worker.exec('getDiceValue', mesh.id), made.faceValues[mesh.id]);
    }
    const step = await a.worker.exec('playStep', { time_diff: 1 / 60 });
    assert.equal(step.worldAsleep, true);
});

test('the throws of a batch start one after the other and keep their own tumble', async () => {
    const a = await board(), b = await board();
    const alone = await b.roll([roll('second:0', ['d8', 8])]);
    let both;
    //two independent throws may cross: then this client plays them locally, so look for a pair that does not
    for (let i = 0; i < 20 && !both?.shared; i++) {
        if (both) await a.worker.exec('removeDice', both.ids);
        both = await a.roll([roll(`first${i}:0`, ['d6', 1]), roll('second:0', ['d8', 8])]);
    }
    assert.ok(both.shared);
    const [track] = quaternionsOf(alone), late = quaternionsOf(both)[1];
    const at = (q, frame) => [...q.slice(frame * 4, frame * 4 + 4)];
    for (const frame of [0, 10, 40, alone.iterationsNeeded]) assert.deepEqual(at(late, frame + 15), at(track, frame));
    assert.deepEqual(at(late, 5), at(track, 0));
});

test('two throws of the same dice in one message do not fall on each other', async () => {
    const a = await board();
    const made = await a.roll([roll('twice:0', ['d6', 3]), roll('twice:0', ['d6', 3])]);
    const [first, second] = quaternionsOf(made);
    assert.notDeepEqual([...first.slice(0, 4)], [...second.slice(15 * 4, 15 * 4 + 4)]);
});

test('a die lying where the shared tumble goes sends the throw to the local physics', async () => {
    const a = await board();
    const first = await a.roll([roll('same:0', ['d20', 20])]);
    assert.ok(first.shared);
    //the same tumble would end inside the first die
    const second = await a.roll([roll('same:0', ['d20', 20])]);
    assert.equal(second.shared, false);
    assert.equal(second.meshes.length, 1);
    assert.ok(second.ids.includes(second.meshes[0].id));
});

test('small boards and large dice are not forced into the shared table', async () => {
    const small = await board({ width: 1920, height: 1080 });
    const rect = (hw, hh) => [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const s = small.baseScale;
    assert.equal(sharedPlacement(rect(4 * s, 3 * s), s), null);
    const fits = sharedPlacement(rect(11 * s, 6 * s), s);
    assert.ok(fits && fits.x === 0 && fits.z === 0);
    assert.ok(fits.kx / fits.ky <= 1.15 + 1e-9 && fits.kz / fits.ky <= 1.15 + 1e-9, 'never stretched far');
    //a round tray: the corners of the table stay inside
    const circle = Array.from({ length: 24 }, (_, i) => [Math.cos(i * Math.PI / 12) * 9 * s, Math.sin(i * Math.PI / 12) * 9 * s]);
    const round = sharedPlacement(circle, s, false);
    assert.ok(Math.hypot(round.kx * TABLE.width * WALLS, round.kz * TABLE.height * WALLS) <= 9 * s + 1e-9);
    assert.equal(sharedPlacement(circle.map(([x, z]) => [x * 0.8, z * 0.8]), s, false), null);
});

test('the launch of a gesture aims the shared throw, and Math.random is given back', async () => {
    const random = Math.random;
    const a = await board();
    const group = { ...roll('aim:0', ['d6', 1]), launch: { direction: { x: 1, y: 0 }, strength: 1 } };
    group.resolvedLaunch = ThrowLaunch.complete(group.launch, group.launchSeed);
    const [{ vectors }] = sharedVectors(a.engine, group);
    assert.ok(vectors.velocity.x > 0 && Math.abs(vectors.velocity.z) < vectors.velocity.x);
    assert.equal(Math.random, random);
});

test('a local throw: staggered dice, persistent dice, live hits', async () => {
    const a = await board();
    const made = await a.roll([roll(null, ['d6', 1]), roll(null, ['d6', 2])]);
    assert.equal(made.shared, false);
    const w = a.worker;
    const live = [];
    w.on('hit', hit => live.push(hit));
    await w.exec('createDice', { id: 10, shape: 'd6', mass: 300, startAtIteration: 0, diceSounds: 'plastic', tableSounds: null, options: { persistent: true },
        vectordata: { type: 'd6', pos: { x: 0.3, y: 0.3, z: 0.1 }, velocity: { x: 0, y: 0, z: 0 }, angle: { x: 1, y: 0, z: 0 }, axis: { x: 0, y: 0, z: 0, a: 0 } } });
    await w.exec('addDice', 10);
    let asleep = false;
    for (let i = 0; i < 900 && !asleep; i++) asleep = (await w.exec('playStep', { time_diff: 1 / 60, hitEvents: true })).worldAsleep;
    assert.ok(asleep && live.length > 0);
    const thrown = await w.exec('simulateThrow', { minIterations: 0, nbIterationsBetweenRolls: 15, framerate: 1 / 60, canBeFlipped: false, impulses: { 10: { velocity: { x: 0.8, y: 0.5, z: 0.2 }, angularVelocity: { x: 10, y: 2, z: -6 } } } });
    assert.equal(thrown.deads[thrown.ids.indexOf(10)], false, 'a persistent die never dies');
});
