// A worker stores one geometry per name. Coalesce concurrent requests, invalidate
// on scale change and let a rebuilt board's worker start with an empty cache.
const workers = new WeakMap();

export function ensureShape(worker, name, radius, library) {
    let shapes = workers.get(worker);
    if (!shapes) workers.set(worker, shapes = new Map());
    const current = shapes.get(name);
    if (current?.radius === radius) return current.ready;
    const ready = worker.exec('createShape', { name, radius, definition: library.getWorkerDefinition(name) });
    shapes.set(name, { radius, ready });
    ready.catch(() => {
        if (shapes.get(name)?.ready === ready) shapes.delete(name);
    });
    return ready;
}
