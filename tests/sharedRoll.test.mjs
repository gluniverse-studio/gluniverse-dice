import test from 'node:test';
import assert from 'node:assert/strict';
import { groupSeed, tagRoll, sharedLaunch, encodeHand, boardProjection, SCALE, TABLE, combineReplays } from '../module/glu/SharedRoll.js';

test('simultaneous rolls retain the shorter final pose and strongest collision', () => {
    const track = (n, stride) => {
        const data = new Float32Array(5 * stride);
        data.fill(n, n * stride, (n + 1) * stride);
        return [data.buffer];
    };
    const part = n => ({ ids: [n], iterationsNeeded: n, deads: [n], positionsBuffers: track(n, 3),
        quaternionsBuffers: track(n, 4), detectedCollides: [['table', null, null, n / 10]],
        faceValues: { [n]: n }, finalQuaternions: {} });
    const result = combineReplays([part(2), part(4)]);
    assert.deepEqual(result.deads, [4, 4]);
    assert.equal(result.detectedCollides[0][3], 0.4);
    assert.deepEqual(result.faceValues, { 2: 2, 4: 4 });
    assert.equal(new Float32Array(result.positionsBuffers[0])[14], 2);
    assert.equal(new Float32Array(result.quaternionsBuffers[0])[19], 2);
});

test('actor groups in one initiative message get distinct reproducible launches', () => {
    function launch(actor) {
        const group = { dice: [{ vectors: { type: 'd20' } }] };
        tagRoll({ throws: [group] }, groupSeed('initiative', actor));
        sharedLaunch(group);
        return group.dice[0].vectors;
    }
    assert.deepEqual(launch('a'), launch('a'));
    assert.notDeepEqual(launch('a'), launch('b'));
});

test('hand projection round trips position and velocity across asymmetric margins and scaling', () => {
    const p = boardProjection({ innerWidth: 0.8, innerHeight: 0.28, containerMargin: { right: 0.1, top: 0.03 } }, SCALE * 0.85);
    const hand = encodeHand({ x: 0, y: 0.17, z: -0.05 }, { x: 1, y: 0.2, z: -0.8 }, p);
    const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9);
    close((hand.pos.x - 0.5) * TABLE.width * p.x + p.dx, 0);
    close((0.5 - hand.pos.y) * TABLE.height * p.z + p.dz, -0.05);
    close(hand.y * TABLE.width * p.y, 0.17);
    close(hand.vel.x * TABLE.width * p.x, 1);
    close(hand.vel.y * TABLE.width * p.y, 0.2);
    close(hand.vel.z * TABLE.width * p.z, -0.8);
});
