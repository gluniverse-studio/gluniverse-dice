import { BufferGeometry, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace, TextureLoader, Vector2 } from 'three';
import { RollArea } from '../engine/RollArea.js';
import { SoundManager } from '../engine/SoundManager.js';
import { LEGACY_TO_METERS } from '../engine/SceneConstants.js';
import { TrayTextures } from '../rendering/TrayTextures.js';

//the tray of the roll area, drawn in the 3D scene: a floor, a rim whose inner edge is on the walls, and a floor design. Kept across box rebuilds
export class RollAreaTray {

    //a CSS pixel of the board in world units: the camera shows twice the container size
    static PX = 2 * LEGACY_TO_METERS;

    //size of a tile of the surface textures, in world units
    static TILE = 0.12;

    //how a fade goes from the outline (0) to its width (1): a contact shadow drops fast, the falloff of the light is slow
    static SHADOW = [[0, 1], [0.25, 0.5], [0.55, 0.18], [1, 0]];
    static FALLOFF = [[0, 1], [0.2, 0.62], [0.45, 0.28], [0.75, 0.07], [1, 0]];

    constructor({ canvasVisibility }) {
        this.canvasVisibility = canvasVisibility;
        this.group = new Group();
        this.group.name = "dsn-roll-area-tray";
        this.area = null;
        this.box = null;
        this.readyBox = null;
        this._pictures = new Map();
        this._kept = false;
        this.preview = false;
    }

    async attach(box) {
        this.box = box;
        this.readyBox = null;
        if (!box.ready) return;
        await box.ready;
        if (this.box !== box) return;
        this.readyBox = box;
        box.rollAreaTray = this;
        box.scene.add(this.group);
        this.layout();
    }

    set(area) {
        this.area = area;
        this.layout();
    }

    get shown() {
        return !!this.area?.tray;
    }

    get keepsCanvas() {
        return this.shown && (this.area.show === "always" || this.preview);
    }

    setPreview(preview) {
        this.preview = !!preview;
        this.layout();
    }

    //rebuilt on each change of the area and of the walls, it is a few meshes
    layout() {
        const box = this.readyBox;
        if (!box) return;
        this._clear();
        const tray = this.shown ? this.area.tray : null;
        box.soundManager.surfaceOverride = tray && SoundManager.surfaces.has(tray.surface) ? tray.surface : null;
        box.physicsWorker?.exec('setWallSounds', tray ? RollArea.rims.get(tray.rim)?.sounds ?? null : null);
        box.diceScene.trayFloor = !!tray;
        //the dice start this far outside the walls: past the rim, with room for a die
        box.diceScene.spawnOutside = tray ? tray.rimWidth * RollAreaTray.PX + box.diceScene.display.scale * 1.5 : 0;
        box.diceScene._updateBlobShadows();
        if (tray) this._build(box, tray);
        this._showOrHide(box);
        box.renderScene?.();
        box.requestDraw();
    }

    _clear() {
        for (const mesh of [...this.group.children]) {
            this.group.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
    }

    _build(box, tray) {
        const scene = box.diceScene;
        const shadows = box.dicefactory.shadows;
        const walls = scene._areaWalls();
        const inner = RollArea.boundary(this.area.shape, walls);
        const rimWidth = tray.rimWidth * RollAreaTray.PX;
        const height = Math.max(0.004, scene.display.scale * 0.55);
        const bevel = Math.min(rimWidth * 0.3, height * 0.25);

        const floor = new Mesh(new ShapeGeometry(RollAreaTray._shape(RollArea.offset(inner, Math.max(rimWidth * 0.5, 0.001)))), this._floorMaterial(tray, inner));
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.0004;
        floor.receiveShadow = shadows;
        floor.renderOrder = -2;
        this.group.add(floor);

        //the light falls off toward the rim, the floor darkens where it meets the rim, and the tray shades the board under it
        const soft = scene.display.scale * 1.4;
        this.group.add(RollAreaTray._fade(inner, -RollAreaTray._inradius(inner) * 0.95, 0.3, -0.00015, RollAreaTray.FALLOFF));
        this.group.add(RollAreaTray._fade(inner, -soft, 0.55, -0.0001));
        if (rimWidth > 0) this.group.add(RollAreaTray._fade(RollArea.offset(inner, rimWidth - bevel * 0.5), soft * 1.8, 0.5, -0.0006));

        if (rimWidth > 0) {
            const outer = this.area.shape === "rect" && tray.radius > 0
                ? RollAreaTray._roundedRect(walls, rimWidth - bevel, tray.radius * RollAreaTray.PX)
                : RollAreaTray._shape(RollArea.offset(inner, rimWidth - bevel));
            //the bevel moves the sides of the hole out by its size: the inner side of the rim falls on the walls
            outer.holes.push(RollAreaTray._path(RollArea.offset(inner, -bevel)));
            const rim = new Mesh(new ExtrudeGeometry(outer, { depth: height - bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12 }), this._rimMaterial(tray));
            rim.rotation.x = -Math.PI / 2;
            rim.castShadow = shadows;
            rim.receiveShadow = shadows;
            this.group.add(rim);
        }

        const design = this._designMaterial(tray);
        if (design) {
            const xs = inner.map(p => p[0]), zs = inner.map(p => p[1]);
            const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * tray.designSize;
            const mesh = new Mesh(new PlaneGeometry(size, size), design);
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set((walls.left + walls.right) / 2, -0.0002, (walls.top + walls.bottom) / 2);
            mesh.receiveShadow = shadows;
            mesh.renderOrder = -1;
            this.group.add(mesh);
        }
    }

    _floorMaterial(tray, inner) {
        const look = SoundManager.surfaces.get(tray.surface)?.look ?? {};
        const material = RollAreaTray._physical(look, tray.color, !tray.image);
        if (tray.image) {
            material.color.set(0xffffff);
            material.sheenColor?.set(0xffffff).multiplyScalar(0.25);
            this._picture(tray.image, texture => {
                const xs = inner.map(p => p[0]), zs = inner.map(p => -p[1]);
                const minX = Math.min(...xs), minY = Math.min(...zs);
                const w = Math.max(...xs) - minX, h = Math.max(...zs) - minY;
                const image = texture.image;
                const ratio = image ? (image.width / image.height) / (w / h) : 1;
                const fit = texture.clone();
                fit.repeat.set(ratio > 1 ? 1 / (w * ratio) : 1 / w, ratio > 1 ? 1 / h : ratio / h);
                fit.offset.set(-minX * fit.repeat.x + (1 - w * fit.repeat.x) / 2, -minY * fit.repeat.y + (1 - h * fit.repeat.y) / 2);
                fit.needsUpdate = true;
                material.map = fit;
                material.needsUpdate = true;
                this.readyBox?.requestDraw();
            });
        }
        return material;
    }

    //a material that looks like the real thing: the relief of its texture, the sheen of a cloth, the varnish of wood
    static _physical(look, color, textured = true) {
        const material = new MeshPhysicalMaterial({
            color: new Color(color),
            roughness: look.roughness ?? 0.8,
            metalness: look.metalness ?? 0,
            sheen: look.sheen ?? 0,
            sheenRoughness: look.sheenRoughness ?? 0.5,
            sheenColor: new Color(color).lerp(new Color(0xffffff), 0.35),
            clearcoat: look.clearcoat ?? 0,
            clearcoatRoughness: look.clearcoatRoughness ?? 0.3,
            envMapIntensity: look.metalness > 0.5 ? 1 : 0.55
        });
        const map = textured ? TrayTextures.texture(look.texture) : null;
        if (map) {
            material.map = RollAreaTray._tiled(map);
            const normal = TrayTextures.normal(look.texture);
            if (normal) {
                material.normalMap = RollAreaTray._tiled(normal);
                material.normalScale = new Vector2(look.relief ?? 0.5, look.relief ?? 0.5);
            }
        }
        return material;
    }

    //how far the outline can shrink before it turns inside out: the distance from its center to the nearest edge
    static _inradius(outline) {
        const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
        const cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
        return Math.min(...outline.map(([x1, z1], i) => {
            const [x2, z2] = outline[(i + 1) % outline.length];
            return Math.abs((x2 - x1) * (z1 - cz) - (x1 - cx) * (z2 - z1)) / (Math.hypot(x2 - x1, z2 - z1) || 1);
        }));
    }

    //a band along an outline that fades from black to nothing: inward with a negative width
    static _fade(outline, width, strength, y, steps = RollAreaTray.SHADOW) {
        const rings = steps.map(([at]) => RollArea.offset(outline, width * at));
        const positions = [], colors = [], index = [];
        const n = outline.length;
        rings.forEach((ring, r) => ring.forEach(([x, z]) => {
            positions.push(x, y, z);
            colors.push(0, 0, 0, strength * steps[r][1]);
        }));
        for (let r = 0; r < rings.length - 1; r++) {
            for (let i = 0; i < n; i++) {
                const a = r * n + i, b = r * n + (i + 1) % n, c = a + n, d = b + n;
                index.push(a, b, c, b, d, c);
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
        geometry.setIndex(index);
        const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
        mesh.renderOrder = -1;
        return mesh;
    }

    _rimMaterial(tray) {
        const rim = RollArea.rims.get(tray.rim) ?? RollArea.rims.get("plain");
        const material = RollAreaTray._physical(rim, tray.rimColor, !rim.src);
        if (rim.src) this._picture(rim.src, texture => {
            material.map = RollAreaTray._tiled(texture);
            material.needsUpdate = true;
            this.readyBox?.requestDraw();
        });
        return material;
    }

    _designMaterial(tray) {
        const design = RollArea.designs.get(tray.design);
        const src = tray.design === "custom" ? tray.designImage : design?.src;
        const drawn = design?.draw ? TrayTextures.design(design.draw) : null;
        if (!drawn && !src) return null;
        const material = new MeshStandardMaterial({
            color: new Color(tray.designColor),
            transparent: true,
            opacity: tray.designOpacity,
            depthWrite: false,
            roughness: 0.5,
            metalness: 0,
            alphaMap: drawn,
            side: DoubleSide
        });
        if (!drawn) this._picture(src, texture => {
            material.alphaMap = texture;
            material.needsUpdate = true;
            this.readyBox?.requestDraw();
        });
        return material;
    }

    _picture(src, then) {
        let entry = this._pictures.get(src);
        if (!entry) {
            entry = new Promise(resolve => new TextureLoader().load(foundry.utils.getRoute(src), texture => {
                texture.colorSpace = SRGBColorSpace;
                resolve(texture);
            }, undefined, () => resolve(null)));
            this._pictures.set(src, entry);
        }
        entry.then(texture => texture && then(texture));
    }

    static _tiled(texture) {
        const tiled = texture.clone();
        tiled.repeat.set(1 / RollAreaTray.TILE, 1 / RollAreaTray.TILE);
        tiled.needsUpdate = true;
        return tiled;
    }

    //a shape of three is in XY: x stays, the screen z becomes -y, and the mesh is turned flat with rotation.x = -PI/2
    static _shape(points) {
        return new Shape(points.map(([x, z]) => ({ x, y: -z })));
    }

    static _path(points) {
        return new Path(points.map(([x, z]) => ({ x, y: -z })));
    }

    static _roundedRect(walls, grow, radius) {
        const left = walls.left - grow, right = walls.right + grow;
        const top = -(walls.top - grow), bottom = -(walls.bottom + grow);
        const r = Math.min(radius, (right - left) / 2, (top - bottom) / 2);
        const shape = new Shape();
        shape.moveTo(left + r, bottom);
        shape.lineTo(right - r, bottom);
        shape.quadraticCurveTo(right, bottom, right, bottom + r);
        shape.lineTo(right, top - r);
        shape.quadraticCurveTo(right, top, right - r, top);
        shape.lineTo(left + r, top);
        shape.quadraticCurveTo(left, top, left, top - r);
        shape.lineTo(left, bottom + r);
        shape.quadraticCurveTo(left, bottom, left + r, bottom);
        return shape;
    }

    _showOrHide(box) {
        const kept = this.keepsCanvas;
        if (kept) {
            this.canvasVisibility.showInPlace();
            box.isVisible = true;
        } else if (this._kept && !box.keepsCanvas && !box.rolling) {
            const engine = box.throwEngine;
            if (!engine.diceList.length && !engine.deadDiceList.length && !box.fadingDice.length) {
                box.isVisible = false;
                this.canvasVisibility.hideNow();
            } else {
                this.canvasVisibility.hide();
            }
        }
        this._kept = kept;
    }
}
