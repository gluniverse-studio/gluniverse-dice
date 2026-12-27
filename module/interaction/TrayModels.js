import { AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, SRGBColorSpace, TextureLoader } from 'three';
import { TrayModel } from '../TrayModel.js';
import { RollArea } from '../engine/RollArea.js';

export class TrayModels {

    static PLAIN = [[0, 0], [0, 0.96], [0.04, 1], [0.21, 1], [0.25, 0.96], [0.25, 0]];

    //a metal line along the inner edge of the flat top, from its point 5 to its point 9
    static INLAID = [[0, 0], [0, 0.96], [0.0055, 0.98], [0.02, 0.9945], [0.04, 1], [0.095, 1], [0.101, 1.007], [0.12, 1.011], [0.139, 1.007], [0.145, 1], [0.31, 1], [0.33, 0.9945], [0.3445, 0.98], [0.35, 0.96], [0.35, 0]];
    static LINE = TrayModels.INLAID.slice(5, 10);
    //the line's metal, and the brass of brackets whose maps do not load
    static METAL = { color: "#e8c064", roughness: 0.1, metalness: 1 };

    static HALF_ROUND = [[0, 0], [0, 0.8], [0.015, 0.8765], [0.0585, 0.9415], [0.1235, 0.985], [0.2, 1], [0.2765, 0.985], [0.3415, 0.9415], [0.385, 0.8765], [0.4, 0.8], [0.4, 0]];

    //no rim: the floor is a slab whose top edge is rounded, and the dice stop at its edge
    static MAT = [[0, 0], [0.025, 0], [0.0537, -0.0057], [0.07805, -0.02195], [0.0943, -0.0463], [0.1, -0.075], [0.1, -0.15]];

    static LIGHTS = [[0, 0], [0, 0.84], [0.025, 0.865], [0.16, 1], [0.41, 1], [0.5, 0.91], [0.5, 0]];
    //in dice: about how long a segment is, the width and depth of a joint, how far the glow of its light spreads on each side
    static JOINTS = { every: 1.6, gap: 0.05, depth: 0.03, glow: 0.06, color: "#ff7a1a" };
    //how far a light stands off the floor of its joint, and its glow off the rim, so they are drawn over them
    static LIGHT_LIFT = 0.0025;
    //the lights are drawn this many times their colour, less with the glow pass, which spreads them: without it the tone mapping turns them paler, as a strong light looks
    static LIGHT = 0.7;
    static LIGHT_ALONE = 2.5;
    static HALO = 0.9;
    static SHADE = 0.2;

    //a sleeve over the part of the section above low of its height, thickness thick, with a rivet, reaching reach along each side. color: its brass when its maps do not load
    static BRACKET = { low: 0.6, reach: 0.6, thickness: 0.05, rivet: 0.055, color: "#fdd676", maps: RollArea.shipped("bracket-gold").maps };
    static ROOM = 0.35;
    static RIVET_AT = 0.6;
    static RIVET_RINGS = [[1, -0.1], [0.7, 0.7]];
    static RIVET_HEIGHT = 0.6;
    //the map of a bracket keeps this gap around its parts, so its mipmaps do not mix them
    static MAP_GAP = 0.025;
    //the map's room past the middle line of a corner, in mitres of a rectangle's corner: a sharper corner draws the edge of the map there
    static MAP_MITRE = 2;

    static _textures = new Map();

    static inlaid(tray) {
        const rim = tray.sweep(TrayModels.INLAID);
        //on the same faces as the rim: drawn after it, the line wins
        const line = tray.sweep(TrayModels.LINE, null, { material: new MeshStandardMaterial(TrayModels.METAL) });
        line.renderOrder = 1;
        rim.add(line);
        return rim;
    }

    static lights(tray) {
        const { every, gap, depth, glow, color } = TrayModels.JOINTS;
        const { segments, gaps } = tray.path.split({ every, gap });
        const light = new MeshBasicMaterial({ userData: { glow: true } });
        light.color.set(color).multiplyScalar(tray.glow ? TrayModels.LIGHT : TrayModels.LIGHT_ALONE);
        const strip = tray.offset(TrayModels.LIGHTS, TrayModels.LIGHT_LIFT - depth);
        const rim = new Group();
        gaps.forEach((joint, i) => {
            rim.add(tray.sweep(TrayModels.LIGHTS, segments[i]));
            rim.add(tray.sweep(strip, joint, { material: light }));
        });
        rim.add(TrayModels._joints(tray, gaps, strip));
        if (!tray.glow) rim.add(TrayModels._halo(tray, gaps));
        return rim;
    }

    //the walls of the joints in the rim's material, darker deep inside: a builder has no texture coordinates of the rim, so they all take one place of its maps
    static _joints(tray, gaps, strip) {
        const half = TrayModels.JOINTS.gap / 2, unit = tray.unit, points = TrayModels.LIGHTS, m = points.length;
        const position = [], normal = [], colors = [], index = [];
        const vertex = (place, at, [x, y], facing, kept) => {
            position.push((place.x + place.dx * at + place.dz * x) * unit, y * unit, (place.z + place.dz * at - place.dx * x) * unit);
            normal.push(...facing);
            colors.push(kept, kept, kept);
        };
        for (const joint of gaps) {
            const place = tray.path.at((joint.from + joint.to) / 2);
            for (const [at, facing] of [[-half, 1], [half, -1]]) {
                const first = position.length / 3;
                for (const [line, kept] of [[points, 1], [strip, TrayModels.SHADE]]) for (const point of line) vertex(place, at, point, [place.dx * facing, 0, place.dz * facing], kept);
                for (let j = 0; j < m - 1; j++) {
                    const o = first + j, c = first + m + j;
                    if (facing > 0) index.push(o, c + 1, o + 1, o, c, c + 1);
                    else index.push(o, o + 1, c + 1, o, c + 1, c);
                }
            }
            for (const i of [0, m - 1]) {
                const first = position.length / 3;
                for (const at of [-half, half]) for (const point of [points[i], strip[i]]) vertex(place, at, point, [0, 1, 0], TrayModels.SHADE);
                if (i === 0) index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
                else index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(normal, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(new Array(position.length / 3 * 2).fill(0), 2));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        geometry.setIndex(index);
        return new Mesh(geometry, tray.material);
    }

    static _halo(tray, gaps) {
        const { gap, glow: spread, color } = TrayModels.JOINTS;
        const unit = tray.unit, half = gap / 2;
        const points = tray.offset(TrayModels.LIGHTS, TrayModels.LIGHT_LIFT);
        const position = [], colors = [], index = [];
        for (const joint of gaps) {
            const place = tray.path.at((joint.from + joint.to) / 2);
            const nx = place.dz, nz = -place.dx;
            let previous = null;
            for (const [at, strength] of [[-half - spread, 0], [-half, 1], [half, 1], [half + spread, 0]]) {
                const ring = position.length / 3;
                for (const [x, y] of points) {
                    position.push((place.x + place.dx * at + nx * x) * unit, y * unit, (place.z + place.dz * at + nz * x) * unit);
                    colors.push(strength, strength, strength);
                }
                if (previous !== null) for (let j = 0; j < points.length - 1; j++) index.push(ring + j, ring + j + 1, previous + j + 1, ring + j, previous + j + 1, previous + j);
                previous = ring;
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
        geometry.setIndex(index);
        return new Mesh(geometry, new MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity: TrayModels.HALO, blending: AdditiveBlending, depthWrite: false }));
    }

    static bracketsRoom() {
        const { thickness, rivet } = TrayModels.BRACKET;
        return { width: Math.max(...TrayModels.PLAIN.map(([x]) => x)) + thickness, height: Math.max(...TrayModels.PLAIN.map(([, y]) => y)) + thickness + rivet * TrayModels.RIVET_HEIGHT };
    }

    static async bracketed(tray, look = TrayModels.BRACKET) {
        const { color, normal, orm } = look.maps;
        const [map, normalMap, ormMap] = await Promise.all([TrayModels._texture(color, SRGBColorSpace), TrayModels._texture(normal, NoColorSpace), TrayModels._texture(orm, NoColorSpace)]);
        const material = map
            ? new MeshStandardMaterial({ roughness: 1, metalness: 1, map, normalMap, aoMap: ormMap, roughnessMap: ormMap, metalnessMap: ormMap })
            : new MeshStandardMaterial({ color: look.color, roughness: TrayModels.METAL.roughness, metalness: TrayModels.METAL.metalness });
        const rim = tray.sweep(TrayModels.PLAIN);
        const width = Math.max(...TrayModels.PLAIN.map(([x]) => x)), half = width / 2;
        const sleeve = TrayModels._sleeve(tray, TrayModels.PLAIN, look.low, look.thickness);
        const map2d = TrayModels._map(sleeve, width, look);
        const { corners, sides } = tray.path;
        const n = sides.length;
        //the mitre of each corner, as tray.sweep cuts it: the side after it starts start past the corner and the side before it ends end past it, half way across the rim
        const cuts = corners.map((q, i) => {
            const p = corners[(i - 1 + n) % n];
            const k = 1 + p.dz * q.dz + p.dx * q.dx;
            const mx = (p.dz + q.dz) / k, mz = (-p.dx - q.dx) / k;
            return { at: q.at, start: (mx * q.dx + mz * q.dz) * half, end: (mx * p.dx + mz * p.dz) * half, reach: Math.min(look.reach, Math.min(sides[i].length, sides[(i - 1 + n) % n].length) * TrayModels.ROOM) };
        });
        const ends = { position: [], normal: [], uv: [], index: [] };
        cuts.forEach(({ at, start, reach }, i) => {
            const next = cuts[(i + 1) % n], to = at + sides[i].length;
            rim.add(tray.sweep(sleeve.points, { from: at, to: at + start + reach }, { material, uv: (along, across) => [map2d.u(along - start), map2d.v(across)] }));
            TrayModels._end(ends, tray, sleeve, tray.path.at(at + start + reach), 1, map2d);
            TrayModels._rivet(ends, tray, tray.path.at(at + start + reach * TrayModels.RIVET_AT), sleeve.top, look.rivet, 1, map2d);
            rim.add(tray.sweep(sleeve.points, { from: to + next.end - next.reach, to }, { material, uv: (along, across) => [map2d.u(next.reach - along), map2d.v(across)] }));
            TrayModels._end(ends, tray, sleeve, tray.path.at(to + next.end - next.reach), -1, map2d);
            TrayModels._rivet(ends, tray, tray.path.at(to + next.end - next.reach * TrayModels.RIVET_AT), sleeve.top, look.rivet, -1, map2d);
        });
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(ends.position, 3));
        geometry.setAttribute("normal", new Float32BufferAttribute(ends.normal, 3));
        geometry.setAttribute("uv", new Float32BufferAttribute(ends.uv, 2));
        geometry.setIndex(ends.index);
        //the rivets sit on the sleeves: drawn after them, they win where they meet
        const ornaments = new Mesh(geometry, material);
        ornaments.renderOrder = 1;
        rim.add(ornaments);
        return rim;
    }

    static _texture(url, colorSpace) {
        if (!TrayModels._textures.has(url)) {
            TrayModels._textures.set(url, new TextureLoader().loadAsync(foundry.utils.getRoute(url)).then(texture => {
                texture.colorSpace = colorSpace;
                return texture;
            }, () => null));
        }
        return TrayModels._textures.get(url);
    }

    static _sleeve(tray, points, low, thickness) {
        const floor = low * Math.max(...points.map(([, y]) => y));
        const first = points.findIndex(([, y]) => y >= floor), last = points.findLastIndex(([, y]) => y >= floor);
        const cross = (p, q) => [p[0] + (q[0] - p[0]) * (floor - p[1]) / (q[1] - p[1]), floor];
        const covered = [
            ...(first > 0 ? [cross(points[first - 1], points[first])] : []),
            ...points.slice(first, last + 1).map(([x, y]) => [x, y]),
            ...(last < points.length - 1 ? [cross(points[last + 1], points[last])] : [])
        ].filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-9);
        const moved = tray.offset(covered, thickness);
        const top = Math.max(...moved.map(([, y]) => y));
        const flat = moved.filter(([, y]) => top - y < 1e-9).map(([x]) => x);
        const outline = [covered[0], ...moved, covered[covered.length - 1]];
        const length = outline.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - outline[i][0], y - outline[i][1]), 0);
        return { points: outline, covered, moved, length, top: { x: (Math.min(...flat) + Math.max(...flat)) / 2, y: top } };
    }

    static _map(sleeve, width, look) {
        const gap = TrayModels.MAP_GAP, reach = look.reach;
        const xs = sleeve.points.map(([x]) => x), ys = sleeve.points.map(([, y]) => y);
        const mitre = TrayModels.MAP_MITRE * Math.max(Math.max(...xs) - width / 2, width / 2 - Math.min(...xs));
        const rivet = TrayModels._rivetRadii(look.rivet)[0];
        const left = gap + mitre, right = left + reach + gap, above = gap + 2 * rivet + gap;
        const wide = Math.max(...xs) - Math.min(...xs), high = Math.max(...ys) - Math.min(...ys);
        const size = Math.max(sleeve.length + 2 * gap, right + Math.max(wide, 2 * rivet) + gap, above + high + gap);
        return {
            size,
            u: along => (left + along) / size,
            v: v => (gap + v * sleeve.length) / size,
            end: (x, y) => [(right + x - Math.min(...xs)) / size, (above + y - Math.min(...ys)) / size],
            rivet: [(right + rivet) / size, (gap + rivet) / size]
        };
    }

    static _end(out, tray, { covered, moved }, place, facing, map) {
        const unit = tray.unit, nx = place.dz, nz = -place.dx;
        const first = out.position.length / 3;
        for (const points of [moved, covered]) points.forEach(([x, y]) => {
            out.position.push((place.x + nx * x) * unit, y * unit, (place.z + nz * x) * unit);
            out.normal.push(place.dx * facing, 0, place.dz * facing);
            out.uv.push(...map.end(x, y));
        });
        const m = covered.length;
        for (let j = 0; j < m - 1; j++) {
            const o = first + j, c = first + m + j;
            if (facing > 0) out.index.push(o, c + 1, o + 1, o, c, c + 1);
            else out.index.push(o, o + 1, c + 1, o, c + 1, c);
        }
    }

    static _rivetRadii(radius) {
        const height = radius * TrayModels.RIVET_HEIGHT;
        const [[a1, r1], [a2, r2]] = TrayModels.RIVET_RINGS;
        const inner = Math.hypot(a2 * radius, (1 - r2) * height);
        return [inner + Math.hypot((a1 - a2) * radius, (r2 - r1) * height), inner];
    }

    static _rivet(out, tray, place, { x, y }, radius, facing, map) {
        const unit = tray.unit, height = radius * TrayModels.RIVET_HEIGHT;
        const nx = place.dz, nz = -place.dx;
        const cx = place.x + nx * x, cz = place.z + nz * x;
        const radii = TrayModels._rivetRadii(radius);
        const first = out.position.length / 3;
        TrayModels.RIVET_RINGS.forEach(([across, rise], ring) => {
            for (let k = 0; k < 6; k++) {
                const angle = k * Math.PI / 3;
                const ox = place.dx * Math.cos(angle) + nx * Math.sin(angle), oz = place.dz * Math.cos(angle) + nz * Math.sin(angle);
                out.position.push((cx + ox * radius * across) * unit, (y + height * rise) * unit, (cz + oz * radius * across) * unit);
                const lx = ox * across / radius, ly = Math.max(0, rise) / height, lz = oz * across / radius;
                const length = Math.hypot(lx, ly, lz);
                out.normal.push(lx / length, ly / length, lz / length);
                out.uv.push(map.rivet[0] + facing * Math.cos(angle) * radii[ring] / map.size, map.rivet[1] + Math.sin(angle) * radii[ring] / map.size);
            }
        });
        out.position.push(cx * unit, (y + height) * unit, cz * unit);
        out.normal.push(0, 1, 0);
        out.uv.push(...map.rivet);
        for (let k = 0; k < 6; k++) {
            const b = first + k, b1 = first + (k + 1) % 6, m = b + 6, m1 = b1 + 6;
            out.index.push(b, b1, m1, b, m1, m, m, m1, first + 12);
        }
    }
}

const WOOD = "surface.wood_tray";
RollArea.addModel(new TrayModel("plain", "DICESONICE.RollAreaModelPlain").setIcon("fa-regular fa-square").setImpactSounds(WOOD).setSection(TrayModels.PLAIN));
RollArea.addModel(new TrayModel("inlaid", "DICESONICE.RollAreaModelInlaid").setIcon("fa-regular fa-frame").setImpactSounds(WOOD).setSection(TrayModels.INLAID).setBuilder(TrayModels.inlaid));
RollArea.addModel(new TrayModel("half_round", "DICESONICE.RollAreaModelHalfRound").setIcon("fa-regular fa-circle-half-stroke").setImpactSounds(WOOD).setSection(TrayModels.HALF_ROUND));
//the edge of the floor itself, in the floor's material: the dice sound as on the table
RollArea.addModel(new TrayModel("mat", "DICESONICE.RollAreaModelMat").setIcon("fa-regular fa-rectangle").setSection(TrayModels.MAT).setCustomizable(false).setBuilder(tray => tray.sweep(TrayModels.MAT, null, { material: tray.floor })));
RollArea.addModel(new TrayModel("lights", "DICESONICE.RollAreaModelLights").setIcon("fa-regular fa-lightbulb").setImpactSounds(WOOD).setSection(TrayModels.LIGHTS).setBuilder(TrayModels.lights));
//not on the round, which has no corner. Its rim is as wide and high as its brackets, so its own window does not cut them
RollArea.addModel(new TrayModel("bracketed", "DICESONICE.RollAreaModelBracketed").setIcon("fa-regular fa-vector-square").setImpactSounds(WOOD).setRim(TrayModels.bracketsRoom()).setShapes(["rect", "hexagon", "octagon"]).setBuilder(TrayModels.bracketed));
