// Runs the real physics worker source (module/web-workers/PhysicsWorker.js) in-process under Node, behind the
// same webworker-promise protocol the browser uses. It is bundled with rollup first
// (the source imports CJS sub-paths Node's ESM loader cannot resolve on its own).
import { rollup } from 'rollup';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import WebworkerPromise from 'webworker-promise';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'tests/.build', String(process.pid));

const built = new Map();
/** Bundle a source file and return the path of the bundle. Each file is bundled once per test run. */
function bundle(source) {
    if (!built.has(source)) built.set(source, (async () => {
        const file = path.join(outDir, `${path.basename(source, '.js')}-${process.pid}.mjs`);
        const build = await rollup({
            input: path.join(root, source),
            plugins: [nodeResolve({ browser: false, preferBuiltins: true }), commonjs({ include: /node_modules/ })],
            onwarn() {}
        });
        await build.write({ file, format: 'es', inlineDynamicImports: true });
        await build.close();
        return file;
    })());
    return built.get(source);
}
process.on('exit', () => fs.rmSync(outDir, { recursive: true, force: true }));

/** Import a source of the module that Node cannot load by itself. */
export async function loadSource(source) {
    return import(pathToFileURL(await bundle(source)).href);
}

/** A Worker-like pair: `client` is what WebworkerPromise wraps, `scope` stands in for `self`. */
function createChannel() {
    const scopeListeners = [];
    const deliver = (fn, data, transfer) => {
        const copy = structuredClone(data, { transfer: transfer || [] });
        setImmediate(() => fn(copy));
    };
    const client = {
        onmessage: null,
        postMessage(data, transfer) {
            deliver((d) => scopeListeners.forEach(l => l({ data: d })), data, transfer);
        },
        terminate() {}
    };
    const scope = {
        addEventListener(type, fn) { if (type === 'message') scopeListeners.push(fn); },
        postMessage(data, transfer) {
            deliver((d) => client.onmessage && client.onmessage({ data: d }), data, transfer);
        }
    };
    return { client, scope };
}

/** A physics worker behind a WebworkerPromise, exactly like DiceFactory gets. */
export async function loadWorker() {
    const file = await bundle('module/web-workers/PhysicsWorker.js');
    const { client, scope } = createChannel();
    const previous = globalThis.self;
    globalThis.self = scope;
    //cache-bust so each call gets a fresh module instance (fresh RegisterPromise bound to this scope)
    await import(pathToFileURL(file).href + `?t=${Date.now()}-${Math.random()}`);
    globalThis.self = previous;
    return new WebworkerPromise(client);
}

/** Foundry names that only have to exist while a source is imported: classes to extend, objects to read from. */
export function installAnyFoundry() {
    //a function, so that it can be called (a mixin) and extended
    const any = new Proxy(function () {}, { apply: () => any, get: (target, key) => (key === 'prototype' || typeof key === 'symbol' ? target[key] : any) });
    for (const name of ['foundry', 'game', 'Hooks', 'CONFIG', 'CONST', 'canvas', 'ui']) globalThis[name] ??= any;
}
