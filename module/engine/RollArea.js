import { BARRIERS_SCALE } from './SceneConstants.js';

//where the dice roll on this screen: a rectangle in css pixels of the board (none: the whole board), the shape of its walls and the appearance of its tray (none: nothing drawn)
export class RollArea {

    //transparent draws nothing and keeps rectangle walls, an empty colour is one the player did not change
    static DEFAULT_APPEARANCE = Object.freeze({
        transparent: false,
        model: "plain",
        shape: "rect",
        surface: "felt",
        surfaceColor: "",
        //rimMaterial and designMaterial are "none" or a registered id, design is "none", a registered id or "custom" for designImage
        rimMaterial: "walnut",
        rimColor: "",
        design: "none",
        designImage: "",
        designColor: "",
        designMaterial: "none",
        designRelief: true
    });

    //css pixels of a die in the drawing of a tray, the unit of its lengths: a die at the default scale on a 1920 x 1080 board is 85 px
    static DIE = 85;

    //{ id, name, icon, outline, ellipse, corners, group, fixed, picture }: a fixed shape sets the rest of its appearance
    static shapes = new Map();

    static models = new Map();

    static rimMaterials = new Map();

    static designs = new Map();

    //the dice one copy of the maps of a rim material or a floor covers when it gives no size
    static SIZE = [2, 2];

    static addShape(shape) {
        if (!shape?.id || RollArea.shapes.has(shape.id)) return;
        RollArea.shapes.set(shape.id, shape);
    }

    static addModel(model) {
        if (!RollArea.models.has(model.id)) RollArea.models.set(model.id, model);
    }

    static addRimMaterial(material) {
        if (!RollArea.rimMaterials.has(material.id)) RollArea.rimMaterials.set(material.id, material);
    }

    static addDesign(design) {
        if (!RollArea.designs.has(design.id)) RollArea.designs.set(design.id, design);
    }

    constructor({ rect = null, shape = "rect", appearance = null } = {}) {
        this.rect = rect;
        this.shape = shape;
        this.appearance = appearance;
    }

    static shipped(id) {
        const folder = "modules/dice-so-nice/textures/tray/";
        return { picture: `${folder}${id}.webp`, maps: Object.fromEntries(["color", "normal", "orm"].map(map => [map, `${folder}${id}-${map}.webp`])) };
    }

    static modelOf(appearance) {
        return RollArea.models.get(appearance.model) ?? RollArea.models.get(RollArea.DEFAULT_APPEARANCE.model);
    }

    static supports(model, shapeId) {
        return !model?.shapes || model.shapes.includes(shapeId);
    }

    static rimWidth(appearance, scale = 1) {
        return appearance ? RollArea.modelOf(appearance).rim.width * scale * RollArea.DIE : 0;
    }

    static rimHeight(appearance, scale = 1) {
        return appearance ? RollArea.modelOf(appearance).rim.height * scale * RollArea.DIE : 0;
    }

    static profile(appearance, scale = 1) {
        const { section, rim } = RollArea.modelOf(appearance);
        return (section ?? [[0, 0], [0, rim.height], [rim.width, rim.height], [rim.width, 0]]).map(([x, y]) => [x * scale * RollArea.DIE, y * scale * RollArea.DIE]);
    }

    static ratio(appearance) {
        const model = appearance && RollArea.modelOf(appearance);
        if (!model?.file) return null;
        const [width, height] = model.file.floor, { rim } = model;
        return (width + 2 * rim.width) / (height + 2 * rim.width);
    }

    static scale(appearance, width, height) {
        const model = appearance && RollArea.modelOf(appearance);
        if (!model?.file) return 1;
        const [floorWidth, floorHeight] = model.file.floor, { rim } = model;
        return Math.min(width / (floorWidth + 2 * rim.width), height / (floorHeight + 2 * rim.width)) / RollArea.DIE;
    }

    get scale() {
        const model = this.appearance && RollArea.modelOf(this.appearance);
        if (!model?.file) return 1;
        const [width, height] = model.file.floor;
        return Math.min(this.rect.width / width, this.rect.height / height) / RollArea.DIE;
    }

    margins(width, height) {
        const { left, top, width: w, height: h } = this.rect;
        //the walls are drawn BARRIERS_SCALE toward the middle of the board: a wall near the edge of the board has a margin below 0
        const margin = (edge, size) => ((2 * Math.max(0, edge) - size) / BARRIERS_SCALE + size) / 2;
        return {
            top: margin(top, height),
            left: margin(left, width),
            right: margin(width - left - w, width),
            bottom: margin(height - top - h, height)
        };
    }

    //the outline of a shape in the walls of the area, in world units: x to the right, z toward the bottom of the screen
    static outline(shapeId, walls) {
        const shape = RollArea.shapes.get(shapeId);
        if (!shape?.outline) return null;
        const cx = (walls.left + walls.right) / 2, cz = (walls.top + walls.bottom) / 2;
        const hw = (walls.right - walls.left) / 2, hh = (walls.bottom - walls.top) / 2;
        return shape.outline(hw, hh).map(([u, v]) => [cx + u * hw, cz + v * hh]);
    }

    static wallSegments(shapeId, walls) {
        const points = RollArea.outline(shapeId, walls);
        if (!points) return [];
        const eps = 1e-6;
        const onBox = ([x1, z1], [x2, z2]) =>
            (Math.abs(x1 - walls.left) < eps && Math.abs(x2 - walls.left) < eps) || (Math.abs(x1 - walls.right) < eps && Math.abs(x2 - walls.right) < eps)
            || (Math.abs(z1 - walls.top) < eps && Math.abs(z2 - walls.top) < eps) || (Math.abs(z1 - walls.bottom) < eps && Math.abs(z2 - walls.bottom) < eps);
        const segments = [];
        points.forEach((a, i) => {
            const b = points[(i + 1) % points.length];
            if (!onBox(a, b)) segments.push({ x1: a[0], z1: a[1], x2: b[0], z2: b[1] });
        });
        return segments;
    }

    //clockwise on screen, the four walls for a shape with no outline
    static boundary(shapeId, walls) {
        return RollArea.outline(shapeId, walls) ?? [[walls.left, walls.top], [walls.right, walls.top], [walls.right, walls.bottom], [walls.left, walls.bottom]];
    }

    static offset(points, distance) {
        const lines = points.map((a, i) => {
            const b = points[(i + 1) % points.length];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const nx = (b[1] - a[1]) / length, nz = -(b[0] - a[0]) / length;
            return { px: a[0] + nx * distance, pz: a[1] + nz * distance, dx: (b[0] - a[0]) / length, dz: (b[1] - a[1]) / length };
        });
        return lines.map((line, i) => {
            const prev = lines[(i - 1 + lines.length) % lines.length];
            const cross = prev.dx * line.dz - prev.dz * line.dx;
            if (Math.abs(cross) < 1e-9) return [line.px, line.pz];
            const t = ((line.px - prev.px) * line.dz - (line.pz - prev.pz) * line.dx) / cross;
            return [prev.px + prev.dx * t, prev.pz + prev.dz * t];
        });
    }

    static spread(shapeId, walls) {
        const shape = RollArea.shapes.get(shapeId);
        if (!shape?.outline || shape.ellipse || shape.corners) return [1, 1, 1, 1];
        const moved = RollArea.offset(RollArea.outline(shapeId, walls), 1);
        const xs = moved.map(([x]) => x), zs = moved.map(([, z]) => z);
        return [walls.left - Math.min(...xs), walls.top - Math.min(...zs), Math.max(...xs) - walls.right, Math.max(...zs) - walls.bottom];
    }

    //offset turns inside out where distance is more than the outline's curve, like the ends of a flat round
    static inset(points, distance) {
        let polygon = points;
        points.forEach((a, i) => {
            const b = points[(i + 1) % points.length];
            const dx = b[0] - a[0], dz = b[1] - a[1];
            const length = Math.hypot(dx, dz) || 1;
            const room = ([x, z]) => ((z - a[1]) * dx - (x - a[0]) * dz) / length - distance;
            polygon = polygon.flatMap((p, j) => {
                const q = polygon[(j + 1) % polygon.length];
                const from = room(p), to = room(q);
                const kept = from >= 0 ? [p] : [];
                if ((from >= 0) !== (to >= 0)) kept.push([p[0] + (q[0] - p[0]) * from / (from - to), p[1] + (q[1] - p[1]) * from / (from - to)]);
                return kept;
            });
        });
        return polygon;
    }

    static depth(points, x, z) {
        return Math.min(...points.map((a, i) => {
            const b = points[(i + 1) % points.length];
            const dx = b[0] - a[0], dz = b[1] - a[1];
            return ((z - a[1]) * dx - (x - a[0]) * dz) / (Math.hypot(dx, dz) || 1);
        }));
    }

    static clamp(points, x, z) {
        let inside = true, nearest = null, nearestDistance = Infinity;
        points.forEach((a, i) => {
            const b = points[(i + 1) % points.length];
            const dx = b[0] - a[0], dz = b[1] - a[1];
            if ((x - a[0]) * dz - (z - a[1]) * dx > 0) inside = false;
            const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
            const px = a[0] + dx * t, pz = a[1] + dz * t;
            const distance = (x - px) ** 2 + (z - pz) ** 2;
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearest = [px, pz];
            }
        });
        return inside ? [x, z] : nearest;
    }

    //the part of the line from (x, z) along (dx, dz) inside the outline shrunk by inset, as [from, to] distances: from > to when it misses
    static chord(points, x, z, dx, dz, inset = 0) {
        let from = -Infinity, to = Infinity;
        points.forEach((a, i) => {
            const b = points[(i + 1) % points.length];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const nx = (b[1] - a[1]) / length, nz = -(b[0] - a[0]) / length;
            const room = (a[0] - x) * nx + (a[1] - z) * nz - inset;
            const toward = dx * nx + dz * nz;
            if (toward > 0) to = Math.min(to, room / toward);
            else if (toward < 0) from = Math.max(from, room / toward);
            else if (room < 0) to = -Infinity;
        });
        return [from, to];
    }

    static rounded(hw, hh, corners, steps) {
        const r = corners * Math.min(hw, hh);
        const points = [];
        for (const [sx, sz, quarter] of RollArea.QUARTERS) {
            for (let i = 0; i <= steps; i++) {
                const angle = (quarter + i / steps) * Math.PI / 2;
                points.push([sx * (1 - r / hw) + Math.cos(angle) * r / hw, sz * (1 - r / hh) + Math.sin(angle) * r / hh]);
            }
        }
        return points;
    }

    static QUARTERS = [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]];

    static polygon(sides, start = 0) {
        return Array.from({ length: sides }, (_, i) => {
            const angle = start + i * 2 * Math.PI / sides;
            return [Math.cos(angle), Math.sin(angle)];
        });
    }
}

//one copy of the maps of a built-in rim material is 4 dice along the rim and the unrolled section of Plain across it, or larger in the same ratio
const rimMaterial = (id, name, color, width = 4) => RollArea.addRimMaterial({ id, name, color, size: [width, width * 2.203 / 4], ...RollArea.shipped(id) });
rimMaterial("walnut", "DICESONICE.RollAreaMaterialWalnut", "#5f3d25");
rimMaterial("mahogany", "DICESONICE.RollAreaMaterialMahogany", "#a95122");
rimMaterial("steel", "DICESONICE.RollAreaMaterialSteel", "#808080");
rimMaterial("painted", "DICESONICE.RollAreaMaterialPainted", "#d93420", 9);
rimMaterial("plastic", "DICESONICE.RollAreaMaterialPlastic", "#1c1c1c");
rimMaterial("carbon", "DICESONICE.RollAreaMaterialCarbon", "#272727", 5);

//one-colour pictures: only their alpha is drawn, in the design colour
for (const [id, name] of [["compass", "Compass"], ["sun", "Sun"], ["moon", "Moon"], ["tree", "Tree"], ["crown", "Crown"], ["fleur_de_lis", "FleurDeLis"], ["dragon", "Dragon"], ["dragon_head", "DragonHead"], ["wolf", "Wolf"], ["crow", "Crow"], ["compass_needle", "CompassNeedle"], ["crossed_swords", "CrossedSwords"], ["crowned_skull", "CrownedSkull"], ["d20", "D20"], ["ouroboros", "Ouroboros"], ["pentagram_rose", "PentagramRose"], ["foundry", "Foundry"]])
    RollArea.addDesign({ id, name: `DICESONICE.RollAreaDesign${name}`, src: `modules/dice-so-nice/textures/tray/design-${id}.webp` });

//outline: a convex polygon in a square from -1 to 1, clockwise on screen, x to the right and y down, none for the four walls
RollArea.addShape({ id: "rect", name: "DICESONICE.RollAreaShapeRect", icon: "fa-regular fa-square-full" });
RollArea.addShape({ id: "rounded", name: "DICESONICE.RollAreaShapeRounded", icon: "fa-regular fa-square", outline: (hw, hh) => RollArea.rounded(hw, hh, 0.2, 4), corners: 0.2 });
RollArea.addShape({ id: "round", name: "DICESONICE.RollAreaShapeRound", icon: "fa-regular fa-circle", outline: () => RollArea.polygon(24), ellipse: true });
RollArea.addShape({ id: "hexagon", name: "DICESONICE.RollAreaShapeHexagon", icon: "fa-solid fa-hexagon", outline: () => [[-1, 0], [-0.5, -1], [0.5, -1], [1, 0], [0.5, 1], [-0.5, 1]] });
RollArea.addShape({ id: "octagon", name: "DICESONICE.RollAreaShapeOctagon", icon: "fa-solid fa-octagon", outline: () => [[-0.5, -1], [0.5, -1], [1, -0.5], [1, 0.5], [0.5, 1], [-0.5, 1], [-1, 0.5], [-1, -0.5]] });
