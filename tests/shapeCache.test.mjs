import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureShape } from '../module/glu/ShapeCache.js';

test('shape uploads coalesce per worker and radius, and failures can be retried', async () => {
    let calls = 0;
    const library = { getWorkerDefinition: name => ({ name }) };
    const worker = { async exec() { if (++calls === 3) throw Error('upload failed'); } };
    const upload = (w, radius) => ensureShape(w, 'd6', radius, library);
    await Promise.all(Array.from({ length: 10 }, () => upload(worker, 1)));
    assert.equal(calls, 1);
    await upload(worker, 2);
    await assert.rejects(upload(worker, 3), /upload failed/);
    await upload(worker, 3);
    await upload({ ...worker }, 3);
    assert.equal(calls, 5);
});
