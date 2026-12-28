import { BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace, PlaneGeometry, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace, Texture, Vector3, Vector4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { AssetsLoader } from '../AssetsLoader.js';
import { DiceMaterial } from '../DiceMaterial.js';
import { DicePainter } from '../engine/DicePainter.js';
import { NormalMapPass } from '../engine/NormalMapPass.js';
import { RollArea } from '../engine/RollArea.js';
import { SoundManager } from '../engine/SoundManager.js';
import { LEGACY_TO_METERS } from '../engine/SceneConstants.js';
import { TrayRim } from './TrayRim.js';
import { TrayModel } from '../TrayModel.js';
import { DiceScene } from '../engine/DiceScene.js';
import { BlobShadows } from '../engine/BlobShadows.js';
//the module's models are in the list before any package's
import './TrayModels.js';

export class RollAreaTray {

    //a css pixel of the board in world units: the camera shows twice the container size
    static PX = 2 * LEGACY_TO_METERS;

    static RIM = { roughness: 0.55, metalness: 0 };

    static COLORS = { surfaceColor: "#1f4d36", rimColor: "#4a2f1b", designColor: "#c9a227" };

    //a part of the smaller side of the floor
    static DESIGN_SIZE = 0.55;
    static DESIGN_RELIEF = 0.4;
    static RELIEF_SIZE = 512;
    static _edits = new WeakMap();
    static _shaders = new WeakMap();

    static MAX_DICE = 64;
    //for each die: x, z, the height of its center and its radius, in dice from the middle of the floor
    static DICE = {
        trayDice: { value: new Float32Array(RollAreaTray.MAX_DICE * 4) },
        trayDiceOpacity: { value: new Float32Array(RollAreaTray.MAX_DICE) },
        trayDiceCount: { value: 0 }
    };
    //the shaders of the settings preview get no dice
    static NO_DICE = {
        trayDice: { value: new Float32Array(RollAreaTray.MAX_DICE * 4) },
        trayDiceOpacity: { value: new Float32Array(RollAreaTray.MAX_DICE) },
        trayDiceCount: { value: 0 }
    };

    //how a fade goes from the outline (0) to its width (1): a contact shadow drops fast, the falloff of the light is slow
    static SHADOW = [[0, 1], [0.07, 0.72], [0.25, 0.42], [0.55, 0.15], [1, 0]];
    static FALLOFF = [[0, 1], [0.2, 0.62], [0.45, 0.28], [0.75, 0.07], [1, 0]];

    //a tray this high, in dice from the board to its top, casts the whole width of its shade on the board: a lower one a narrower shade
    static SHADE_HEIGHT = 1;

    static _identity = new Matrix4();

    //by url: { users, loaded }, shared with the settings preview, freed when no tray uses them
    static _textures = new Map();

    constructor({ canvasVisibility, readyHook = null, dice = RollAreaTray.NO_DICE }) {
        this.canvasVisibility = canvasVisibility;
        this.readyHook = readyHook;
        this.dice = dice;
        //the middle of the floor in the scene (x, z) and the size of a die there
        this._place = { value: new Vector3() };
        this._packageShaders = [];
        this.group = new Group();
        this.group.name = "dsn-roll-area-tray";
        this.area = null;
        this.box = null;
        this.readyBox = null;
        this.whileRolling = false;
        this.held = false;
        this._kept = false;
        this._built = null;
        this._materials = new Map();
        this._materialsLook = null;
        this._textureUrls = [];
        this._engraving = { map: { value: null }, place: { value: new Vector4() } };
        this._building = null;
        this._shown = null;
        this._lastFrame = 0;
        //a map or a picture that arrives draws the board once, also when no loop runs
        this._drawQueued = false;
        this.requestDraw = () => {
            if (this._drawQueued) return;
            this._drawQueued = true;
            setTimeout(() => {
                this._drawQueued = false;
                this.readyBox?._redraw();
            });
        };
    }

    async attach(box, area) {
        this.box = box;
        this.readyBox = null;
        this.area = area;
        if (!box.ready) return;
        await Promise.all([box.ready, this.readyHook?.()]);
        if (this.box !== box) return;
        this.readyBox = box;
        this.layout();
        box._redraw();
    }

    set(area) {
        this.area = area;
        this.layout();
    }

    //a package's material gets its maps after diceSoNiceReady: a design made of it is made again
    materialAdded(id) {
        const tray = this.area?.appearance;
        const src = tray && RollAreaTray._design(tray);
        if (!src || tray.designMaterial !== id) return;
        this._materials.get("design")?.dispose();
        this._materials.delete("design");
        this._built = null;
        this.layout();
    }

    get keepsCanvas() {
        return !!this.area?.appearance && (!this.whileRolling || this.held);
    }

    //a tray shown only while dice roll does not keep the 3D layer on screen: the layer hides when the board is empty, as it does with no tray
    setWhileRolling(hides) {
        if (this.whileRolling === hides) return;
        this.whileRolling = hides;
        //the layer is on screen from the page load to the first roll, with nothing drawn in it
        if (hides && !this.box?.isVisible) this.canvasVisibility.hideNow();
        if (!this.readyBox) return;
        this._showOrHide(this.readyBox);
        this.readyBox._redraw();
    }

    setHeld(held) {
        if (this.held === held) return;
        this.held = held;
        const box = this.readyBox;
        if (!this.whileRolling || !this.area?.appearance || !box) return;
        if (held) {
            this.canvasVisibility.keep();
            box.isVisible = true;
        } else if (!box.keepsCanvas) {
            this.canvasVisibility.hide();
        }
        this._kept = this.keepsCanvas;
        this._followFrames(box);
    }

    //a tray that only moved is moved, and a resized one keeps its materials: a window dragged on every frame stays cheap
    layout() {
        const box = this.readyBox;
        const tray = this.area?.appearance;
        if (!box || (!tray && !this._built)) return;
        const scene = box.diceScene;
        const walls = tray && scene.areaWalls(this.area);
        const look = tray && JSON.stringify([tray, this.area.shape, scene.display.scale, box.dicefactory.shadows, RollAreaTray._blooms(scene)]);
        const built = this._built;
        const same = built?.box === box && built.look === look;
        if (same && Math.abs(built.width - (walls.right - walls.left)) < 1e-7 && Math.abs(built.height - (walls.bottom - walls.top)) < 1e-7) {
            this.group.position.set(walls.left - built.walls.left, 0, walls.top - built.walls.top);
            this._place.value.set((walls.left + walls.right) / 2, (walls.top + walls.bottom) / 2, this._place.value.z);
            return;
        }
        this._clear();
        this.group.position.set(0, 0, 0);
        this._useMaterials(tray, box.diceScene.renderer);
        if (!same) this._settle(box, tray);
        else this._setRim(scene, tray);
        if (tray) this._build(scene, tray, walls);
        this._built = tray ? { box, look, walls, width: walls.right - walls.left, height: walls.bottom - walls.top } : null;
    }

    _settle(box, tray) {
        box.rollAreaTray = tray ? this : null;
        box.throwEngine.trayGroup = tray ? this.group : null;
        box.soundManager.traySurface = tray && SoundManager.surfaces.has(tray.surface) ? tray.surface : null;
        box.physicsWorker.exec('setWallSounds', tray ? RollArea.modelOf(tray).impactSounds : null);
        this._setFloor(box.diceScene, tray);
        if (tray) box.scene.add(this.group);
        else box.scene.remove(this.group);
        this._showOrHide(box);
    }

    _setFloor(scene, tray) {
        scene.trayFloor = !!tray;
        this._setRim(scene, tray);
        scene._updateBlobShadows();
    }

    //the rim of a tray drawn from a file is as large as the tray is
    _setRim(scene, tray) {
        const scale = tray ? this.area.scale : 1;
        scene.rimWidth = RollArea.rimWidth(tray, scale) * RollAreaTray.PX;
        scene.rimHeight = RollArea.rimHeight(tray, scale) * RollAreaTray.PX;
    }

    //the textures of the new look are taken before the old ones are freed: one both use is not loaded again
    //keyed on what the lists give too: an entry a package registers later takes its maps at the next layout
    _useMaterials(tray, renderer) {
        const look = tray && JSON.stringify([tray, RollAreaTray._design(tray), RollAreaTray.rim(tray).material?.maps, RollAreaTray.floor(tray).material?.maps]);
        if (look === this._materialsLook) return;
        for (const material of this._materials.values()) material.dispose();
        this._materials.clear();
        this._packageShaders = [];
        this._engraving.map.value = null;
        this._materialsLook = look;
        const urls = this._textureUrls;
        this._textureUrls = tray ? RollAreaTray._takeTextures(tray, renderer) : [];
        for (const url of urls) RollAreaTray._freeTexture(url);
    }

    draw(scene, area) {
        const tray = area.appearance;
        this.area = area;
        this._clear();
        this._useMaterials(tray, scene.renderer);
        this._setFloor(scene, tray);
        if (tray) this._build(scene, tray, scene.areaWalls(area));
        if (!this.group.parent) scene.scene.add(this.group);
    }

    dispose() {
        this._clear();
        this._useMaterials(null);
    }

    _clear() {
        this._building = null;
        this._shown = null;
        for (const object of [...this.group.children]) {
            this.group.remove(object);
            RollAreaTray._dispose(object);
        }
    }

    static _dispose(object) {
        object.traverse(node => {
            if (node.geometry && !TrayRim.kept.has(node.geometry)) node.geometry.dispose();
        });
    }

    _material(name, make) {
        if (!this._materials.has(name)) this._materials.set(name, make());
        return this._materials.get(name);
    }

    static colors(tray) {
        const rim = RollAreaTray.rim(tray);
        return {
            surfaceColor: tray.surfaceColor || SoundManager.surfaces.get(tray.surface)?.look?.color || RollAreaTray.COLORS.surfaceColor,
            rimColor: rim.color || rim.material?.color || RollAreaTray.COLORS.rimColor,
            designColor: tray.designColor || RollAreaTray.COLORS.designColor
        };
    }

    static rim(tray) {
        if (!RollArea.modelOf(tray).customizable) return { material: null, color: "" };
        return { material: RollArea.rimMaterials.get(tray.rimMaterial) ?? null, color: tray.rimColor };
    }

    static floor(tray) {
        const look = SoundManager.surfaces.get(tray.surface)?.look;
        return { material: look?.maps ? look : null, color: tray.surfaceColor };
    }

    static _blooms(scene) {
        return !!scene.finalComposer && !!scene.dicefactory.glow;
    }

    static _design(tray) {
        return tray.design === "custom" ? tray.designImage : RollArea.designs.get(tray.design)?.src;
    }

    _build(scene, tray, walls) {
        const shadows = scene.dicefactory.shadows;
        const inner = RollArea.boundary(this.area.shape, walls);
        const { rimWidth, rimHeight } = scene;
        const model = RollArea.modelOf(tray);
        const colors = RollAreaTray.colors(tray);
        const rim = RollAreaTray.rim(tray);
        const ground = RollAreaTray.floor(tray);
        const surface = SoundManager.surfaces.get(tray.surface);
        const look = surface?.look;
        const floorMaterial = this._material("floor", () => this._shaded(ground.material ? this._mappedMaterial(look, ground) : RollAreaTray._material(look, colors.surfaceColor), surface, !!ground.material));
        //made before the model's materials: three.js draws one render order in the order its materials were made, and the model's parts must win over the rim
        const rimMaterial = this._material("rim", () => this._shaded(Object.assign(rim.material ? this._mappedMaterial(RollAreaTray.RIM, rim) : RollAreaTray._material(RollAreaTray.RIM, colors.rimColor), { vertexColors: true }), rim.material, !!rim.material));
        const scale = this.area.scale;
        const tools = new TrayRim({
            model, shape: this.area.shape, walls, px: RollAreaTray.PX, scale,
            rim: { material: rimMaterial, size: rim.material && (rim.material.size ?? RollArea.SIZE) },
            floor: { material: floorMaterial, lay: ground.material ? geometry => RollAreaTray._laid(geometry, ground.material.size, walls, false) : null },
            glow: RollAreaTray._blooms(scene),
            loader: scene.dicefactory.loaderGLTF
        });
        const path = tools.path;

        //the floor runs under the rim, or as far as the flat top of a rim that does not rise above it, so no crack opens between them
        const unit = tools.unit;
        this._place.value.set((walls.left + walls.right) / 2, (walls.top + walls.bottom) / 2, unit);
        const heights = model.section?.map(([, y]) => y) ?? [0, model.rim.height * scale];
        const top = Math.max(...heights), bottom = Math.min(...heights);
        const lip = model.section ? Math.max(...model.section.filter(([, y]) => y === top).map(([x]) => x)) * unit : 0;
        const plane = new ShapeGeometry(RollAreaTray._shape(path._line(rimHeight > 0 ? rimWidth * 0.5 : lip)));
        if (ground.material) RollAreaTray._laid(plane, ground.material.size, walls, true);
        const floor = new Mesh(plane, floorMaterial);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.0004;
        floor.receiveShadow = shadows;
        floor.renderOrder = -2;
        this.group.add(floor);

        const soft = scene.display.scale * 1.4;
        const fade = this._material("fade", () => new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }));
        if (rimHeight > 0) {
            this.group.add(RollAreaTray._fade(inner, -RollAreaTray._inradius(inner) * 0.95, 0.3, -0.00015, fade, RollAreaTray.FALLOFF));
            this.group.add(RollAreaTray._fade(path._line(0), -soft, 0.8, -0.0001, fade));
        }
        const shade = Math.min(1, (top - bottom) / RollAreaTray.SHADE_HEIGHT);
        this.group.add(RollAreaTray._fade(path._line(rimWidth * 0.85), soft * 1.8 * shade, 0.5, bottom * unit - 0.0006, fade));

        //without realistic lighting there is no environment, and a metal would reflect nothing
        const reflected = scene.scene.environment ? null : scene.renderer.scopedTextureCache?.textureCube ?? null;
        if (ground.material) RollAreaTray._reflect(floorMaterial, reflected);
        const metal = material => material === floorMaterial ? !!ground.material : material === rimMaterial ? !!rim.material : material.metalness > 0 || !!material.metalnessMap;
        const drawn = model.builder ? model.builder(tools) : tools.sweep(model.section);
        const show = object => this._show(object, scene, model, tools, metal, reflected);
        if (typeof drawn?.then !== "function") show(drawn);
        else {
            const building = this._building = drawn.then(object => {
                if (this._building !== building) return RollAreaTray._dispose(object);
                this._building = null;
                show(object);
                this.requestDraw();
            });
        }

        const design = RollAreaTray._design(tray);
        if (design) {
            const xs = inner.map(p => p[0]), zs = inner.map(p => p[1]);
            const size = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * RollAreaTray.DESIGN_SIZE;
            const mesh = new Mesh(new PlaneGeometry(size, size), this._material("design", () => this._designMaterial(scene, tray, design, tray.design === "custom" ? tray.designColor : colors.designColor)));
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.set((walls.left + walls.right) / 2, -0.0002, (walls.top + walls.bottom) / 2);
            this._engraving.place.value.set(mesh.position.x, -mesh.position.z, size, size);
            RollAreaTray._textures.get(design).loaded.then(texture => {
                if (!texture || mesh.parent !== this.group) return;
                const { width, height } = texture.image;
                const longest = Math.max(width, height);
                mesh.scale.set(width / longest, height / longest, 1);
                this._engraving.place.value.set(mesh.position.x, -mesh.position.z, size * width / longest, size * height / longest);
                this.requestDraw();
            });
            mesh.receiveShadow = shadows;
            mesh.renderOrder = -1;
            this.group.add(mesh);
        }
    }

    //an animated model, or one that listens to its frames, may change its meshes: they are left as it made them
    _show(object, scene, model, tray, metal, reflected) {
        const shadows = scene.dicefactory.shadows;
        const anisotropy = scene.renderer.capabilities.getMaxAnisotropy();
        if (!model.animated && !model._hasListeners(TrayModel.TRAY_EVENT_TYPE.FRAME)) RollAreaTray._batch(object);
        object.userData.animated = model.animated;
        object.traverse(node => {
            if (!node.isMesh) return;
            const materials = [node.material].flat();
            node.castShadow = node.receiveShadow = shadows && materials.some(material => material.depthWrite);
            for (const material of materials) {
                if (metal(material)) RollAreaTray._reflect(material, reflected);
                for (const [key, value] of Object.entries(material)) {
                    if (key === "envMap" || !value?.isTexture || !value.image || value.anisotropy === anisotropy) continue;
                    value.anisotropy = anisotropy;
                    value.needsUpdate = true;
                }
            }
        });
        this.group.add(object);
        this._shown = { model, object, tray, moves: DiceScene.needsFrames(object) || [...this._materials.values()].some(material => material.userData.animated) };
        this._followFrames(this.readyBox);
    }

    get keepsFrames() {
        return !!this._shown?.moves && this.keepsCanvas;
    }

    get listensFrames() {
        return !!this._shown?.model._hasListeners(TrayModel.TRAY_EVENT_TYPE.FRAME);
    }

    fireFrame() {
        const now = performance.now();
        const delta = this._lastFrame ? (now - this._lastFrame) / 1000 : 0;
        this._lastFrame = now;
        const { model, object, tray } = this._shown;
        model._fire(TrayModel.TRAY_EVENT_TYPE.FRAME, { model, object, tray, delta });
    }

    _followFrames(box) {
        if (!box || box !== this.readyBox) return;
        box._checkAnimated();
        if (this.keepsFrames && box.isVisible) box.startLoop();
        else box.stopLoopIfIdle();
    }

    static _reflect(material, reflected) {
        if (material.envMap === reflected) return;
        material.envMap = reflected;
        material.needsUpdate = true;
    }

    //fewer draw calls: the sweeps of one material and render order, at the object's place, become one mesh
    static _batch(root) {
        const batches = new Map();
        root.traverse(node => {
            if (!node.isMesh || !TrayRim.swept.has(node.geometry) || node.children.length) return;
            for (let at = node; at !== root; at = at.parent) {
                at.updateMatrix();
                if (!at.matrix.equals(RollAreaTray._identity)) return;
            }
            const key = `${node.material.uuid}:${node.renderOrder}`;
            if (!batches.has(key)) batches.set(key, []);
            batches.get(key).push(node);
        });
        for (const meshes of batches.values()) {
            if (meshes.length < 2) continue;
            const mesh = new Mesh(mergeGeometries(meshes.map(each => each.geometry)), meshes[0].material);
            mesh.renderOrder = meshes[0].renderOrder;
            TrayRim.swept.add(mesh.geometry);
            for (const each of meshes) {
                each.removeFromParent();
                each.geometry.dispose();
            }
            root.add(mesh);
        }
    }

    static _material(entry, color) {
        return new MeshStandardMaterial({ color: new Color(color), roughness: entry?.roughness ?? 0.8, metalness: entry?.metalness ?? 0 });
    }

    _mappedMaterial(flat, { material, color }) {
        const mapped = RollAreaTray._material(flat, color || material.color);
        const { color: map, normal, orm } = material.maps;
        Promise.all([map, normal, orm].map(url => url && RollAreaTray._textures.get(url).loaded)).then(([map, normalMap, orm]) => {
            if (!map) return;
            Object.assign(mapped, { map, normalMap, aoMap: orm, roughnessMap: orm, metalnessMap: orm });
            if (orm) mapped.roughness = mapped.metalness = 1;
            RollAreaTray._tint(mapped, color, material.color);
            mapped.needsUpdate = true;
            this.requestDraw();
        });
        return mapped;
    }

    static _tint(material, color, average) {
        material.color.set(color || "#ffffff");
        if (!color) return;
        const uniform = { value: new Color(average) };
        RollAreaTray._edit(material, "tint", shader => {
            shader.uniforms.dsnRimAverage = uniform;
            shader.fragmentShader = /* glsl */`
                uniform vec3 dsnRimAverage;
                ${shader.fragmentShader}
            `.replace(/* glsl */`#include <map_fragment>`, /* glsl */`
                vec4 sampledDiffuseColor = texture2D( map, vMapUv );
                diffuseColor.rgb *= luminance( sampledDiffuseColor.rgb ) / luminance( dsnRimAverage );`);
        });
    }

    _designMaterial(scene, tray, src, color) {
        const renderer = tray.designRelief && scene.renderer;
        const material = Object.assign(RollAreaTray._diceMaterial(scene, tray.designMaterial), { transparent: true, depthWrite: false, side: DoubleSide });
        if (color) {
            material.color.set(color);
            material.onBeforeCompile = shader => {
                shader.fragmentShader = shader.fragmentShader.replace(/* glsl */`#include <map_fragment>`, /* glsl */`
                    #ifdef USE_MAP
                        diffuseColor.a *= texture2D( map, vMapUv ).a;
                    #endif`);
            };
        }
        //drawn once its picture is there: a picture that does not load draws nothing
        material.visible = false;
        //a look replaced while the picture loads has materials of its own
        let replaced = false;
        material.addEventListener("dispose", () => replaced = true);
        RollAreaTray._textures.get(src).loaded.then(texture => {
            if (!texture || replaced) return;
            material.visible = true;
            material.map = texture;
            if (renderer) {
                material.normalMap = RollAreaTray._engraved(renderer, texture);
                material.normalScale.setScalar(RollAreaTray.DESIGN_RELIEF);
                material.addEventListener("dispose", () => material.normalMap.dispose());
                this._engraving.map.value = material.normalMap;
                RollAreaTray._engraveFloor(this._materials.get("floor"), this._engraving);
            }
            material.needsUpdate = true;
            this.requestDraw();
        });
        return material;
    }

    //without realistic lighting the dice have other materials, and the design is the flat paint
    static _diceMaterial(scene, id) {
        const factory = scene.dicefactory;
        const entry = factory.material_options[id];
        //a material of a package gets its entry once its maps are loaded, see materialAdded
        if (!factory.realisticLighting || !DiceMaterial.materials.get(id)?.trayDesign || !entry) return new MeshStandardMaterial({ roughness: 1, metalness: 0 });
        const cache = scene.renderer.scopedTextureCache;
        if (entry.registered) factory._addMaterialTextures(cache, entry);
        const material = entry.type === "physical" ? new MeshPhysicalMaterial(entry.options) : new MeshStandardMaterial(entry.options);
        for (const map of ["roughnessMap", "metalnessMap"])
            material[map] = DicePainter.repeatedMap(cache, entry.scopedOptions?.[map], [1, 1]) ?? null;
        return material;
    }

    static _edit(material, name, edit) {
        if (!RollAreaTray._edits.has(material)) RollAreaTray._edits.set(material, new Map());
        RollAreaTray._edits.get(material).set(name, edit);
        RollAreaTray._program(material);
    }

    //the callbacks of a package are called first, on the shader of three.js. Our edits depend on what the player picked, a package can't know them
    //a material is drawn before its maps are loaded. The callbacks are not called on that shader, which has no map
    static _program(material) {
        const edits = RollAreaTray._edits.get(material);
        const own = RollAreaTray._shaders.get(material);
        const ready = () => own && (!own.mapped || !!material.map);
        material.onBeforeCompile = shader => {
            if (ready()) {
                own.entry._beforeShaderCompile(shader, material);
                RollAreaTray._giveDice(shader, own);
            }
            for (const each of edits?.values() ?? []) each(shader);
        };
        material.customProgramCacheKey = () => [...edits?.keys() ?? [], ready() ? own.entry.id : ""].join();
        material.needsUpdate = true;
    }

    //entry: a TraySurface or a TrayMaterial, mapped: its material waits for maps
    _shaded(material, entry, mapped) {
        if (!entry?._hasShaderCallbacks?.()) return material;
        const own = { entry, mapped, tray: this, dice: false };
        this._packageShaders.push(own);
        RollAreaTray._shaders.set(material, own);
        entry._processMaterial(material);
        RollAreaTray._program(material);
        return material;
    }

    static _giveDice(shader, own) {
        const { tray } = own;
        if (shader.uniforms.trayDice || shader.uniforms.trayDiceCount || shader.uniforms.trayDiceOpacity) {
            Object.assign(shader.uniforms, tray.dice);
            if (!own.dice) {
                own.dice = true;
                //this frame is drawn with the dice of the frame before
                tray.requestDraw();
            }
        }
        if (!shader.fragmentShader.includes("vTrayPosition") && !shader.vertexShader.includes("vTrayPosition")) return;
        shader.uniforms.trayPlace = tray._place;
        const declared = /varying\s+vec2\s+vTrayPosition/.test(shader.vertexShader);
        shader.vertexShader = `uniform vec3 trayPlace;\n${declared ? "" : "varying vec2 vTrayPosition;\n"}` + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
            vTrayPosition = ((modelMatrix * vec4(transformed, 1.0)).xz - trayPlace.xy) / trayPlace.z;`);
    }

    get wantsDice() {
        return this._packageShaders.some(own => own.dice);
    }

    placeDice(containers, fading) {
        const { trayDice, trayDiceOpacity, trayDiceCount } = this.dice;
        const place = this._place.value, x = place.x, z = place.y, unit = place.z;
        let count = 0;
        for (const container of containers) {
            const dicemesh = container.children[0];
            if (!dicemesh?.die?.onBoard || !container.visible || !dicemesh.visible) continue;
            if (count === RollAreaTray.MAX_DICE) break;
            const radius = BlobShadows.radiusOf(dicemesh);
            const at = count * 4;
            trayDice.value[at] = (container.position.x - x) / unit;
            trayDice.value[at + 1] = (container.position.z - z) / unit;
            trayDice.value[at + 2] = container.position.y / unit;
            trayDice.value[at + 3] = radius / unit;
            trayDiceOpacity.value[count] = 1 - (fading.length ? fading.find(entry => entry.mesh === dicemesh)?.fade ?? 0 : 0);
            count++;
        }
        trayDiceCount.value = count;
    }

    position({ x, y, z }) {
        const place = this._place.value;
        return { x: (x - place.x) / place.z, z: (z - place.y) / place.z, height: y / place.z };
    }

    //the floor around an engraved design takes the slope of its relief: the wall of the engraving crosses the edge of the design, as the one of a label does on a die
    static _engraveFloor(material, engraving) {
        RollAreaTray._edit(material, "engraving", shader => {
            shader.uniforms.dsnEngraving = engraving.map;
            shader.uniforms.dsnEngravingPlace = engraving.place;
            shader.vertexShader = /* glsl */`
                uniform vec4 dsnEngravingPlace;
                varying vec2 vDsnEngravingUv;
                varying vec3 vDsnEngravingX;
                varying vec3 vDsnEngravingY;
                ${shader.vertexShader}
            `.replace(/* glsl */`#include <begin_vertex>`, /* glsl */`#include <begin_vertex>
                vDsnEngravingUv = ( transformed.xy - dsnEngravingPlace.xy ) / dsnEngravingPlace.zw + 0.5;
                vDsnEngravingX = normalize( normalMatrix * vec3( 1.0, 0.0, 0.0 ) );
                vDsnEngravingY = normalize( normalMatrix * vec3( 0.0, 1.0, 0.0 ) );`);
            shader.fragmentShader = /* glsl */`
                uniform sampler2D dsnEngraving;
                varying vec2 vDsnEngravingUv;
                varying vec3 vDsnEngravingX;
                varying vec3 vDsnEngravingY;
                ${shader.fragmentShader}
            `.replace(/* glsl */`#include <normal_fragment_maps>`, /* glsl */`#include <normal_fragment_maps>
                {
                    vec3 dsnSlope = texture2D( dsnEngraving, vDsnEngravingUv ).xyz * 2.0 - 1.0;
                    //8 bits have no value for flat: the last step is taken off, or a polished floor shows the square of the design
                    dsnSlope.xy = sign( dsnSlope.xy ) * max( abs( dsnSlope.xy ) - 1.0 / 255.0, 0.0 );
                    vec2 dsnIn = step( vec2( 0.0 ), vDsnEngravingUv ) * step( vDsnEngravingUv, vec2( 1.0 ) );
                    dsnSlope.xy *= ${RollAreaTray.DESIGN_RELIEF.toFixed(3)} * dsnIn.x * dsnIn.y;
                    normal = normalize( normal * dsnSlope.z + dsnSlope.x * vDsnEngravingX + dsnSlope.y * vDsnEngravingY );
                }`);
        });
    }

    static _engraved(renderer, picture) {
        //the size of the designs of the module: a large picture of the player would make a pass of its size, for a relief no finer on the board
        const fit = Math.min(1, RollAreaTray.RELIEF_SIZE / Math.max(picture.image.width, picture.image.height));
        const width = Math.round(picture.image.width * fit), height = Math.round(picture.image.height * fit);
        const canvas = Object.assign(document.createElement("canvas"), { width, height });
        const context = canvas.getContext("2d");
        //white where the picture is opaque, on black: the colours of the picture are not a height
        context.drawImage(picture.image, 0, 0, width, height);
        context.globalCompositeOperation = "source-in";
        context.fillStyle = "#fff";
        context.fillRect(0, 0, width, height);
        context.globalCompositeOperation = "destination-over";
        context.fillStyle = "#000";
        context.fillRect(0, 0, width, height);
        const bump = new CanvasTexture(canvas);
        bump.flipY = picture.flipY;
        const relief = NormalMapPass.fromBump(renderer, bump, bump, 256, -1, renderer.capabilities.getMaxAnisotropy());
        bump.dispose();
        return relief;
    }

    static _takeTextures(tray, renderer) {
        const textures = new Map();
        const design = RollAreaTray._design(tray);
        if (design) textures.set(design, [SRGBColorSpace, null]);
        for (const { material } of [RollAreaTray.rim(tray), RollAreaTray.floor(tray)])
            for (const [kind, url] of Object.entries(material?.maps ?? {})) textures.set(url, [kind === "color" ? SRGBColorSpace : NoColorSpace, RepeatWrapping]);
        for (const [url, [colorSpace, wrapping]] of textures) {
            let entry = RollAreaTray._textures.get(url);
            if (!entry) {
                entry = {
                    users: 0,
                    loaded: new AssetsLoader().loadImage(foundry.utils.getRoute(url)).then(image => {
                        const texture = new Texture(image);
                        texture.colorSpace = colorSpace;
                        if (wrapping) {
                            texture.wrapS = texture.wrapT = wrapping;
                            texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
                        }
                        texture.needsUpdate = true;
                        return texture;
                    }, () => null)
                };
                RollAreaTray._textures.set(url, entry);
            }
            entry.users++;
        }
        return [...textures.keys()];
    }

    static _freeTexture(url) {
        const entry = RollAreaTray._textures.get(url);
        if (--entry.users) return;
        RollAreaTray._textures.delete(url);
        entry.loaded.then(texture => texture?.dispose());
    }

    //a shape lies in x and y before it is turned flat, so its y is the board's -z
    static _laid(geometry, size = RollArea.SIZE, walls, shape) {
        const position = geometry.attributes.position, uv = geometry.attributes.uv;
        const width = size[0] * RollArea.DIE * RollAreaTray.PX, height = size[1] * RollArea.DIE * RollAreaTray.PX;
        const cx = (walls.left + walls.right) / 2, cz = (walls.top + walls.bottom) / 2;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (position.getX(i) - cx) / width, 0.5 - ((shape ? -position.getY(i) : position.getZ(i)) - cz) / height);
    }

    static _inradius(outline) {
        const cx = outline.reduce((sum, p) => sum + p[0], 0) / outline.length;
        const cz = outline.reduce((sum, p) => sum + p[1], 0) / outline.length;
        return Math.min(...outline.map(([x1, z1], i) => {
            const [x2, z2] = outline[(i + 1) % outline.length];
            return Math.abs((x2 - x1) * (z1 - cz) - (x1 - cx) * (z2 - z1)) / (Math.hypot(x2 - x1, z2 - z1) || 1);
        }));
    }

    //toward the centre on each axis: lines moved in by that distance would cross where the outline curves tighter than it
    static _squeeze(outline, by) {
        const xs = outline.map(p => p[0]), zs = outline.map(p => p[1]);
        const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
        const a = Math.max(...xs) - cx, b = Math.max(...zs) - cz;
        const fx = Math.max(0, 1 - by / a), fz = Math.max(0, 1 - by / b);
        return outline.map(([x, z]) => [cx + (x - cx) * fx, cz + (z - cz) * fz]);
    }

    static _fade(outline, width, strength, y, material, steps = RollAreaTray.SHADOW) {
        const rings = steps.map(([at]) => width < 0 ? RollAreaTray._squeeze(outline, -width * at) : RollArea.offset(outline, width * at));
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
        const mesh = new Mesh(geometry, material);
        mesh.renderOrder = -1;
        return mesh;
    }

    static _shape(points) {
        return new Shape(points.map(([x, z]) => ({ x, y: -z })));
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
        this._followFrames(box);
    }
}
