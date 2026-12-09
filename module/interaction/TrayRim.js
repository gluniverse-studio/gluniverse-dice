import { Box3, BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { RollArea } from '../engine/RollArea.js';

/**
 * What the builder of a tray model is given (see TrayModel.setBuilder): the floor, the path of the rim around it and the tools to draw along it.
 * The lengths it is given and gives are in dice (1 is the edge of a standard d6), what it draws is in the units of the 3D scene.
 */
export class TrayRim {

    //the largest gap between the outer line of a curved rim and the steps that draw it, in css pixels
    static CHORD = 0.5;

    //a section is drawn smooth where it turns by less than this, in degrees
    static SMOOTH = 40;

    //how much light the foot of a swept rim keeps
    static FOOT = 0.45;

    //the texture coordinates of a material with no size count dice
    static ONE = [1, 1];

    //the 3D files of tray.load by url, kept for the session: a new layout does not dispose their geometries
    static _files = new Map();
    static kept = new WeakSet();

    static swept = new WeakSet();

    //walls in scene units, px: scene units per css pixel, scale: the size of a file of setModel, rim.size: the dice one copy of its maps covers, floor.lay: lays its maps from above
    constructor({ model, shape, walls, px, scale = 1, rim, floor, glow, loader }) {
        this._shape = shape;
        this._walls = walls;
        this._unit = RollArea.DIE * px;
        this._rim = rim;
        this._floor = floor;
        this._glow = glow;
        this._loader = loader;
        this._path = new TrayPath(shape, walls, model.rim.width * scale * this._unit, TrayRim.CHORD * px, this._unit);
    }

    /**
     * The width of the floor, in dice. The floor of a shape that is not a rectangle fits in this width and this height
     * @type {number}
     */
    get width() {
        return (this._walls.right - this._walls.left) / this._unit;
    }

    /**
     * The height of the floor on the screen, in dice
     * @type {number}
     */
    get height() {
        return (this._walls.bottom - this._walls.top) / this._unit;
    }

    /**
     * The id of the shape: "rect", "rounded", "round", "hexagon" or "octagon"
     * @type {string}
     */
    get shape() {
        return this._shape;
    }

    /**
     * The size of a die in the units of the 3D scene: multiply your own lengths in dice by it
     * @type {number}
     */
    get unit() {
        return this._unit;
    }

    /**
     * The line the rim follows around the floor, at the walls
     * @type {TrayPath}
     */
    get path() {
        return this._path;
    }

    /**
     * The rim material and colour the player picked, as a three.js material. It uses the vertex colours of tray.sweep
     * @type {Material}
     */
    get material() {
        return this._rim.material;
    }

    /**
     * The material of the floor the player picked, as a three.js material: tray.sweep lays it from above, so it goes on from the floor
     * @type {Material}
     */
    get floor() {
        return this._floor.material;
    }

    /**
     * Whether the glow pass is drawn: a material marked userData.glow glows only then. Without it, draw a light brighter, or with a halo of your own
     * @type {boolean}
     */
    get glow() {
        return this._glow;
    }

    /**
     * A mesh of a section drawn along the path, or along a part of it: mitred at the corners like a picture frame, open at the ends of a part.
     * Its texture coordinates count copies of the maps of the rim material along the path from the middle of each side, and across the section from its middle.
     * On a material of your own they count dice. Its vertex colours make it darker toward the floor, from the top of the section down: a material with vertexColors uses them
     * @param {Array<Array<number>>} section - [across, up] points in dice, as in TrayModel.setSection
     * @param {Object} [part] - a side, a segment or a gap of the path, or { from, to } in dice along it. The whole path by default
     * @param {Object} [options]
     * @param {Material} [options.material] - tray.material by default
     * @param {function(number, number): Array<number>} [options.uv] - the texture coordinates [u, v] of a point at along, in dice along the part from its start,
     *   and across, from 0 to 1 over the section
     * @return {Mesh}
     */
    sweep(section, part = null, { material = this.material, uv = null } = {}) {
        const unit = this._unit;
        const [along, across] = (material === this._rim.material && this._rim.size) || TrayRim.ONE;
        const points = section.map(([x, y]) => [x * unit, y * unit]);
        const out = { position: [], normal: [], uv: [], index: [] };
        const swept = { section: TrayRim._section(points, uv ? null : across * unit), period: along * unit, uv };
        this._path._sweep(out, swept, part);
        const geometry = TrayRim._geometry(out, Math.max(...points.map(([, y]) => y)));
        if (material === this._floor.material) this._floor.lay?.(geometry);
        TrayRim.swept.add(geometry);
        return new Mesh(geometry, material);
    }

    /**
     * A section moved out of itself by a distance, in by a negative one: square to each of its stretches, mitred where two meet
     * @param {Array<Array<number>>} section - [across, up] points in dice
     * @param {number} distance - in dice
     * @return {Array<Array<number>>} the moved points
     */
    offset(section, distance) {
        const normals = section.slice(1).map(([x, y], i) => {
            const [px, py] = section[i];
            const length = Math.hypot(x - px, y - py);
            return [(py - y) / length, (x - px) / length];
        });
        return section.map(([x, y], i) => {
            const a = normals[i - 1] ?? normals[i], b = normals[i] ?? normals[i - 1];
            const k = distance / (1 + a[0] * b[0] + a[1] * b[1]);
            return [x + (a[0] + b[0]) * k, y + (a[1] + b[1]) * k];
        });
    }

    /**
     * Put an object at a corner or a place of the path, turned along it: its x axis along the path, its z axis toward the floor, its y axis up.
     * Its position, rotation and scale are set: model it around its own origin, in dice
     * @param {Object3D} object
     * @param {Object} where - a corner of tray.path, or a place of tray.path.at
     * @return {Object3D} the object
     */
    place(object, where) {
        object.position.set(where.x * this._unit, 0, where.z * this._unit);
        object.rotation.set(0, Math.atan2(-where.dz, where.dx), 0);
        object.scale.setScalar(this._unit);
        return object;
    }

    /**
     * Copies of a piece along a side: a whole number of them, each stretched a little along its x axis so they fill it exactly,
     * each placed as tray.place does, the middle of its box on the middle of its share of the side
     * @param {Object3D} piece - modelled in dice along its x axis, it is not changed: the copies share its geometries
     * @param {Object} side - a side of tray.path, or a part of it
     * @return {Group} the copies
     */
    repeat(piece, side) {
        const first = piece.clone();
        first.position.set(0, 0, 0);
        first.rotation.set(0, 0, 0);
        first.scale.set(1, 1, 1);
        const box = new Box3().setFromObject(first);
        const length = box.max.x - box.min.x, middle = (box.min.x + box.max.x) / 2;
        const count = Math.max(1, Math.round(side.length / length));
        const stretch = side.length / count / length;
        const copies = new Group();
        for (let k = 0; k < count; k++) {
            const place = this._path.at(side.from + (k + 0.5) * side.length / count);
            const copy = this.place(k ? piece.clone() : first, place);
            copy.scale.x *= stretch;
            copy.position.x -= place.dx * middle * stretch * this._unit;
            copy.position.z -= place.dz * middle * stretch * this._unit;
            copies.add(copy);
        }
        return copies;
    }

    /**
     * Load a 3D file with the loader of tabletop objects, once: it is kept for the session and shared by every layout of every tray.
     * Clone what you place, and leave the file as it is
     * @param {string} url - the path of a glTF file (.glb or .gltf)
     * @return {Promise<Object3D>} the scene of the file, its animation clips in its animations
     */
    load(url) {
        if (!TrayRim._files.has(url)) {
            TrayRim._files.set(url, this._loader.loadAsync(url).then(gltf => {
                gltf.scene.traverse(node => {
                    if (node.isMesh) TrayRim.kept.add(node.geometry);
                });
                gltf.scene.animations = gltf.animations;
                return gltf.scene;
            }, error => {
                TrayRim._files.delete(url);
                throw error;
            }));
        }
        return TrayRim._files.get(url);
    }

    //a point where the section turns sharply gets one vertex per stretch so the edge stays sharp, and v counts copies of across from the middle so the middle of the maps falls on the top
    static _section(points, across = null) {
        const stretches = points.slice(0, -1).map(([x1, y1], i) => {
            const [x2, y2] = points[i + 1];
            const length = Math.hypot(x2 - x1, y2 - y1);
            return { length, nx: (y1 - y2) / length, ny: (x2 - x1) / length };
        });
        const total = stretches.reduce((sum, stretch) => sum + stretch.length, 0);
        const smooth = Math.cos(TrayRim.SMOOTH * Math.PI / 180);
        const verts = [], starts = [], ends = [];
        const vertex = ([x, y], nx, ny, v) => verts.push({ x, y, nx, ny, v }) - 1;
        let arc = 0;
        points.forEach((point, i) => {
            const before = stretches[i - 1], after = stretches[i];
            const v = across ? 0.5 + (arc - total / 2) / across : arc / total;
            if (before && after && before.nx * after.nx + before.ny * after.ny >= smooth) {
                const length = Math.hypot(before.nx + after.nx, before.ny + after.ny);
                ends[i - 1] = starts[i] = vertex(point, (before.nx + after.nx) / length, (before.ny + after.ny) / length, v);
            } else {
                if (before) ends[i - 1] = vertex(point, before.nx, before.ny, v);
                if (after) starts[i] = vertex(point, after.nx, after.ny, v);
            }
            if (after) arc += after.length;
        });
        return {
            verts,
            stretches: stretches.map((stretch, k) => ({ a: starts[k], b: ends[k] })),
            width: Math.max(...points.map(([x]) => x))
        };
    }

    //the sides of a convex outline with the mitres of their corners: at x out of the walls, a side runs from kA * x to its length plus kB * x
    static _sides(outline) {
        const n = outline.length;
        const sides = outline.map((a, i) => {
            const b = outline[(i + 1) % n];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
            return { x: a[0], z: a[1], dx, dz, nx: dz, nz: -dx, length };
        });
        const mitre = (p, q) => {
            const k = 1 + p.nx * q.nx + p.nz * q.nz;
            return [(p.nx + q.nx) / k, (p.nz + q.nz) / k];
        };
        sides.forEach((side, i) => {
            const [ax, az] = mitre(sides[(i - 1 + n) % n], side), [bx, bz] = mitre(side, sides[(i + 1) % n]);
            side.kA = ax * side.dx + az * side.dz;
            side.kB = bx * side.dx + bz * side.dz;
        });
        return sides;
    }

    static _ring(out, section, side, s, uv) {
        const first = out.position.length / 3;
        for (const vertex of section.verts) {
            const at = s(vertex.x);
            out.position.push(side.x + side.dx * at + side.nx * vertex.x, vertex.y, side.z + side.dz * at + side.nz * vertex.x);
            out.normal.push(vertex.nx * side.nx, vertex.ny, vertex.nx * side.nz);
            out.uv.push(...uv(at, vertex.v));
        }
        return first;
    }

    static _quads(out, section, h, l) {
        for (const { a, b } of section.stretches) out.index.push(l + a, l + b, h + b, l + a, h + b, h + a);
    }

    //a corner falls half way between two cuts
    static _spaced(length, every) {
        const count = Math.max(1, Math.round(length / every));
        return Array.from({ length: count }, (_, k) => (k + 0.5) * length / count);
    }

    static _ellipse(walls, width, chord) {
        const cx = (walls.left + walls.right) / 2, cz = (walls.top + walls.bottom) / 2;
        const a = (walls.right - walls.left) / 2, b = (walls.bottom - walls.top) / 2;
        const step = t => {
            const q = (a * Math.sin(t)) ** 2 + (b * Math.cos(t)) ** 2;
            const turn = 2 * Math.acos(Math.max(-1, 1 - chord / (q ** 1.5 / (a * b) + width)));
            return turn * q / (a * b);
        };
        const path = [];
        for (let t = 0; t < 2 * Math.PI;) {
            const tangent = Math.hypot(a * Math.sin(t), b * Math.cos(t));
            path.push({ x: cx + a * Math.cos(t), z: cz + b * Math.sin(t), dx: -a * Math.sin(t) / tangent, dz: b * Math.cos(t) / tangent, nx: b * Math.cos(t) / tangent, nz: a * Math.sin(t) / tangent });
            const first = step(t);
            t += Math.min(first, step(t + first));
        }
        path.push({ ...path[0] });
        return path;
    }

    static _rounded(walls, corners, width, chord) {
        const cx = (walls.left + walls.right) / 2, cz = (walls.top + walls.bottom) / 2;
        const hw = (walls.right - walls.left) / 2, hh = (walls.bottom - walls.top) / 2;
        const r = corners * Math.min(hw, hh);
        const steps = Math.max(1, Math.ceil(Math.PI / 4 / Math.acos(Math.max(-1, 1 - chord / (r + width)))));
        const path = [];
        for (const [sx, sz, quarter] of RollArea.QUARTERS) {
            for (let i = 0; i <= steps; i++) {
                const angle = (quarter + i / steps) * Math.PI / 2, cos = Math.cos(angle), sin = Math.sin(angle);
                path.push({ x: cx + sx * (hw - r) + cos * r, z: cz + sz * (hh - r) + sin * r, dx: -sin, dz: cos, nx: cos, nz: sin });
            }
        }
        path.push({ ...path[0] });
        return path;
    }

    static _frameAt(path, along) {
        const length = along[along.length - 1];
        return distance => {
            const d = TrayPath._wrap(distance, length);
            const i = Math.min(path.length - 2, along.findLastIndex(a => a <= d));
            const t = (d - along[i]) / (along[i + 1] - along[i] || 1), p = path[i], q = path[i + 1];
            const nx = p.nx + (q.nx - p.nx) * t, nz = p.nz + (q.nz - p.nz) * t, n = Math.hypot(nx, nz);
            return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, nx: nx / n, nz: nz / n, dx: -nz / n, dz: nx / n };
        };
    }

    static _straight(path) {
        return path.slice(0, -1).map((p, i) => Math.abs(path[i + 1].nx - p.nx) + Math.abs(path[i + 1].nz - p.nz) < 1e-9);
    }

    //a curve that turns all along has no end: an even count from the middle of its right side, so they mirror across both axes
    static _jointsAlong(path, along, every) {
        const length = along[along.length - 1];
        const straight = TrayRim._straight(path);
        const ends = along.slice(0, -1).filter((d, i) => straight[i] !== straight.at(i - 1));
        let centres;
        if (ends.length) {
            centres = ends.flatMap((end, k) => {
                const run = (ends[(k + 1) % ends.length] - end + length) % length || length;
                const count = Math.max(1, Math.round(run / every));
                return Array.from({ length: count }, (_, j) => end + j * run / count);
            });
        } else {
            const zs = path.map(p => p.z), cz = (Math.min(...zs) + Math.max(...zs)) / 2;
            const i = path.findIndex((p, k) => k < path.length - 1 && p.nx > 0 && (p.z - cz) * (path[k + 1].z - cz) <= 0);
            const start = along[i] + (cz - path[i].z) / ((path[i + 1].z - path[i].z) || 1) * (along[i + 1] - along[i]);
            const count = 2 * Math.max(1, Math.round(length / every / 2));
            centres = Array.from({ length: count }, (_, k) => start + k * length / count);
        }
        return centres.map(d => TrayPath._wrap(d, length)).sort((a, b) => a - b);
    }

    //darker toward the foot, where the light does not reach, from the top of the section: the room a model declares with setRim does not change it
    static _geometry({ position, normal, uv, index }, height) {
        const geometry = new BufferGeometry();
        const color = [];
        for (let i = 1; i < position.length; i += 3) {
            const shade = height > 0 ? TrayRim.FOOT + (1 - TrayRim.FOOT) * Math.min(1, Math.max(0, position[i] / height)) : 1;
            color.push(shade, shade, shade);
        }
        geometry.setAttribute("color", new Float32BufferAttribute(color, 3));
        geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
        geometry.setIndex(index);
        return geometry;
    }
}

/**
 * The line the rim of a tray follows around the floor, at the walls, clockwise on the screen. Its distances are in dice, from its start.
 * A polygon has a corner at each of its points and a side between two. On a rounded rectangle, the corners are the middles of its quarter circles
 * and the sides its straight runs. A round tray has no corner and one side, all the way around. A curve is drawn in short straight steps, and the path follows them.
 * A place is { x, z, dx, dz, at }: where it is on the board in dice, x to the right and z toward the bottom of the screen, the direction of the path there,
 * the outside of the tray is at (dz, -dx), and its distance along the path. A part is { from, to, length }: to can be past the end of the path, it goes on from its start
 */
class TrayPath {

    constructor(shape, walls, width, chord, unit) {
        this._unit = unit;
        this._width = width;
        const drawn = RollArea.shapes.get(shape);
        const steps = drawn?.ellipse ? TrayRim._ellipse(walls, width, chord) : drawn?.corners ? TrayRim._rounded(walls, drawn.corners, width, chord) : null;
        if (steps) this._curve(steps);
        else this._polygon(RollArea.boundary(shape, walls));
    }

    /**
     * The places where the path turns: a corner of a polygon is turned along the side that starts there, and corners[i] is the start of sides[i]
     * @type {Array<Object>}
     */
    get corners() {
        return this._corners;
    }

    /**
     * The parts between the corners
     * @type {Array<Object>}
     */
    get sides() {
        return this._sides;
    }

    /**
     * The length of the path, in dice
     * @type {number}
     */
    get length() {
        return this._length / this._unit;
    }

    /**
     * The place at a distance along the path
     * @param {number} distance - in dice
     * @return {Object} { x, z, dx, dz, at }
     */
    at(distance) {
        const unit = this._unit;
        const d = TrayPath._wrap(distance * unit, this._length);
        let frame;
        if (this._outline) {
            const i = Math.max(0, this._starts.findLastIndex(start => start <= d + 1e-9));
            const side = this._edges[i], s = d - this._starts[i];
            frame = { x: side.x + side.dx * s, z: side.z + side.dz * s, dx: side.dx, dz: side.dz };
        } else {
            frame = this._frameAt(this._mid(d));
        }
        return { x: frame.x / unit, z: frame.z / unit, dx: frame.dx, dz: frame.dz, at: distance };
    }

    /**
     * The path cut in segments of about every, with a gap between two: evenly along each side, a corner half way between two cuts,
     * and on a curve at both ends of each turn, evenly along the middle of the rim. The two walls of a gap are parallel: each is square to the path at the middle of the gap.
     * segments[i] ends at gaps[i]
     * @param {{every: number, gap: number}} cut - in dice
     * @return {{segments: Array<Object>, gaps: Array<Object>}} parts of the path
     */
    split({ every, gap }) {
        const unit = this._unit, half = gap * unit / 2, segments = [], gaps = [];
        //a gap as wide as the room between two cuts leaves an empty segment there
        const segment = (back, cut, from, to) => {
            const room = TrayPath._wrap(this._distanceOf(cut) - this._distanceOf(back), this._length) || this._length;
            return room > 2 * half ? this._part(from, to) : this._part(cut, cut);
        };
        if (this._outline) {
            const cuts = this._edges.flatMap((side, i) => TrayRim._spaced(side.length, every * unit).map(s => ({ side: i, s })));
            cuts.forEach((cut, k) => {
                const back = cuts.at(k - 1);
                segments.push(segment(back, cut, { side: back.side, s: back.s + half }, { side: cut.side, s: cut.s - half }));
                gaps.push(this._part({ side: cut.side, s: cut.s - half }, { side: cut.side, s: cut.s + half }));
            });
        } else {
            const centres = TrayRim._jointsAlong(this._steps, this._alongM, every * unit);
            const origin = centres[centres.length - 1] - this._lengthM;
            const frames = centres.map(this._frameAt);
            centres.forEach((centre, k) => {
                const back = { frame: frames.at(k - 1), centre: k ? centres[k - 1] : origin, offset: 0 }, cut = { frame: frames[k], centre, offset: 0 };
                segments.push(segment(back, cut, { ...back, offset: half }, { ...cut, offset: -half }));
                gaps.push(this._part({ ...cut, offset: -half }, { ...cut, offset: half }));
            });
        }
        return { segments, gaps };
    }

    //an end on a polygon is { side, s, corner }, cut on the mitre at a corner, on a curve { frame, centre, offset }, cut square to the frame at offset from the frame's place
    _part(a, b) {
        const from = this._distanceOf(a), to = this._distanceOf(b);
        const end = to < from ? to + this._length : to;
        return { from: from / this._unit, to: end / this._unit, length: (end - from) / this._unit, _ends: { a, b } };
    }

    //on a curve, offset from the place of its frame, so a gap is as long as it is wide
    _distanceOf(end) {
        if (this._outline) return TrayPath._wrap(this._starts[end.side] + end.s, this._length);
        return TrayPath._wrap(this._walls(end.centre) + end.offset, this._length);
    }

    _polygon(outline) {
        const unit = this._unit;
        this._outline = outline;
        this._edges = TrayRim._sides(outline);
        this._starts = [];
        let length = 0;
        for (const side of this._edges) {
            this._starts.push(length);
            length += side.length;
        }
        this._length = length;
        this._corners = this._edges.map((side, i) => ({ x: side.x / unit, z: side.z / unit, dx: side.dx, dz: side.dz, at: this._starts[i] / unit }));
        this._sides = this._edges.map((side, i) => this._part({ side: i, s: 0, corner: true }, { side: i, s: side.length, corner: true }));
    }

    //a curve: distances along the walls, and along the middle of the rim, where the texture is laid and a split is even
    _curve(steps) {
        const half = this._width / 2;
        this._steps = steps;
        this._alongW = [0];
        this._alongM = [0];
        for (let i = 1; i < steps.length; i++) {
            const p = steps[i - 1], q = steps[i];
            this._alongW.push(this._alongW[i - 1] + Math.hypot(q.x - p.x, q.z - p.z));
            this._alongM.push(this._alongM[i - 1] + Math.hypot(q.x - p.x + (q.nx - p.nx) * half, q.z - p.z + (q.nz - p.nz) * half));
        }
        this._length = this._alongW[steps.length - 1];
        this._lengthM = this._alongM[steps.length - 1];
        this._frameAt = TrayRim._frameAt(steps, this._alongM);
        const straight = TrayRim._straight(steps);
        const runs = [];
        straight.forEach((flat, i) => {
            if (runs.length && runs[runs.length - 1].flat === flat) runs[runs.length - 1].to = i + 1;
            else runs.push({ flat, from: i, to: i + 1 });
        });
        const at = i => ({ frame: steps[i], centre: this._alongM[i], offset: 0 });
        const sided = straight.includes(true);
        this._corners = sided ? runs.filter(run => !run.flat).map(run => this.at((this._alongW[run.from] + this._alongW[run.to]) / 2 / this._unit)) : [];
        this._sides = sided
            ? runs.filter(run => run.flat).map(run => this._part(at(run.from), at(run.to)))
            : [{ from: 0, to: this._length / this._unit, length: this._length / this._unit, _ends: null }];
    }

    _mid(d) {
        const i = Math.min(this._steps.length - 2, Math.max(0, this._alongW.findLastIndex(a => a <= d)));
        return this._alongM[i] + (d - this._alongW[i]) / (this._alongW[i + 1] - this._alongW[i] || 1) * (this._alongM[i + 1] - this._alongM[i]);
    }

    _walls(d) {
        const m = TrayPath._wrap(d, this._lengthM);
        const i = Math.min(this._steps.length - 2, Math.max(0, this._alongM.findLastIndex(a => a <= m)));
        return this._alongW[i] + (m - this._alongM[i]) / (this._alongM[i + 1] - this._alongM[i] || 1) * (this._alongW[i + 1] - this._alongW[i]);
    }

    static _wrap(d, length) {
        return d - length * Math.floor(d / length);
    }

    _line(distance) {
        if (this._outline) return RollArea.offset(this._outline, distance);
        return this._steps.slice(1).map(p => [p.x + p.nx * distance, p.z + p.nz * distance]);
    }

    _ends(part) {
        if (!part || part.length * this._unit >= this._length - 1e-9) return null;
        if (part._ends) return part._ends;
        const unit = this._unit, from = part.from * unit, to = part.to * unit;
        if (this._outline) {
            const n = this._edges.length;
            const end = (d, last) => {
                const w = TrayPath._wrap(d, this._length);
                let i = Math.max(0, this._starts.findLastIndex(start => start <= w + 1e-9));
                let s = w - this._starts[i];
                if (Math.abs(s - this._edges[i].length) <= 1e-9) {
                    i = (i + 1) % n;
                    s = 0;
                }
                if (Math.abs(s) > 1e-9) return { side: i, s };
                //a part that ends on a corner ends on the mitre of the side before it
                const before = (i - 1 + n) % n;
                return last ? { side: before, s: this._edges[before].length, corner: true } : { side: i, s: 0, corner: true };
            };
            return { a: end(from, false), b: end(to, true) };
        }
        const a = this._mid(TrayPath._wrap(from, this._length)), b = this._mid(TrayPath._wrap(to, this._length));
        return { a: { frame: this._frameAt(a), centre: a, offset: 0 }, b: { frame: this._frameAt(b), centre: b <= a ? b + this._lengthM : b, offset: 0 } };
    }

    _sweep(out, { section, period, uv }, part) {
        if (part?.length === 0) return;
        const ends = this._ends(part);
        if (this._outline) return this._sweepSides(out, section, period, uv, ends);
        const length = this._lengthM;
        const repeats = Math.max(1, Math.round(length / period));
        //the texture repeats a whole number of times along the curve, so the loop closes
        const ring = (frame, offset, d, w) => TrayRim._ring(out, section, frame, () => offset, uv ? (at, v) => uv(w / this._unit, v) : (at, v) => [repeats * d / length, v]);
        if (!ends) {
            let previous = null;
            this._steps.forEach((p, i) => {
                const next = ring(p, 0, this._alongM[i], this._alongW[i]);
                if (previous !== null) TrayRim._quads(out, section, previous, next);
                previous = next;
            });
            return;
        }
        //from one cut to the next: a step that is not wholly past the cut before it and short of the next one is left out
        const { a, b } = ends;
        const start = this._walls(a.centre) + a.offset;
        const ahead = (frame, p) => [0, section.width].map(x => (p.x + p.nx * x - frame.x) * frame.dx + (p.z + p.nz * x - frame.z) * frame.dz);
        const steps = this._steps.slice(0, -1).map((p, i) => ({ p, d: this._alongM[i] - length * Math.floor((this._alongM[i] - a.centre) / length), w: TrayPath._wrap(this._alongW[i] - start, this._length) })).sort((m, n) => m.d - n.d);
        let previous = ring(a.frame, a.offset, a.centre + a.offset, 0);
        for (const { p, d, w } of steps) {
            if (d <= a.centre || d >= b.centre || Math.min(...ahead(a.frame, p)) <= a.offset || Math.max(...ahead(b.frame, p)) >= b.offset) continue;
            const next = ring(p, 0, d, w);
            TrayRim._quads(out, section, previous, next);
            previous = next;
        }
        TrayRim._quads(out, section, previous, ring(b.frame, b.offset, b.centre + b.offset, TrayPath._wrap(this._walls(b.centre) + b.offset - start, this._length)));
    }

    //the texture is laid in real length from the middle of each side, and cut at the corners as on a picture frame
    _sweepSides(out, section, period, uv, ends) {
        const n = this._edges.length, half = section.width / 2;
        const first = ends ? ends.a.side : 0;
        //a part that ends on the side it starts on, before its start, goes all around
        const span = ends ? (ends.b.side - first + n) % n : n - 1;
        const count = span || !ends || ends.a.s < ends.b.s ? span + 1 : n + 1;
        let before = ends && !ends.a.corner ? -ends.a.s : 0;
        for (let k = 0; k < count; k++) {
            const i = (first + k) % n, side = this._edges[i];
            const middle = (side.kA * half + side.length + side.kB * half) / 2;
            const along = before;
            const ringUv = uv ? (at, v) => uv((along + at) / this._unit, v) : (at, v) => [(at - middle) / period, v];
            const a = ends && k === 0 ? ends.a : null, b = ends && k === count - 1 ? ends.b : null;
            const from = a && !a.corner ? () => a.s : x => side.kA * x;
            const to = b && !b.corner ? () => b.s : x => side.length + side.kB * x;
            TrayRim._quads(out, section, TrayRim._ring(out, section, side, from, ringUv), TrayRim._ring(out, section, side, to, ringUv));
            before += side.length;
        }
    }
}
