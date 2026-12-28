import {
    Quaternion,
    Triangle,
    Vector2,
    Vector3
} from 'three';
import { DiceScene } from '../engine/DiceScene.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';
import { BlobShadows } from '../engine/BlobShadows.js';
import { DiceFactory } from '../engine/DiceFactory.js';
import { TurnInertia } from './TurnInertia.js';

//a live die in an element: drawn off screen by the one "editor" renderer, then copied in a canvas of its own. The player turns it by dragging it
export class DiePreview {

    static DRAG_START = 4;
    static _triangleFaces = new WeakMap();
    //the share of the smaller side the bounding sphere of the die takes: a d20 fills about four fifths of it
    static FILL = 0.95;
    static CAMERA_DIRECTION = new Vector3(150, 540, 200);
    static _count = 0;
    static _rendererSize = new Vector2();
    static MAX_SHADOW_MAP = 1024;
    //the turn of an idle spin, in px of drag per ms
    static IDLE_SPEED = 0.03;
    //the start of the material cache keys of a preview
    static SCOPE = "preview";

    //idleSpin: the die turns slowly on its own until the player drags it
    constructor(container, diceFactory, { idleSpin = false } = {}) {
        this.container = container;
        this.diceFactory = diceFactory;
        this.dieMesh = null;
        this.diceScene = null;
        this.canvas = null;
        this._scope = `${this.constructor.SCOPE}:${++DiePreview._count}:`;
        this._materials = new Set();
        this._revision = 0;
        this._request = 0;
        this._shown = null;
        this._kept = null;
        this._size = { width: 0, height: 0, pixelRatio: 1 };
        this._looping = false;
        this._drawRequested = false;
        this._disposed = false;
        this._inertia = new TurnInertia();
        this._idleSpin = idleSpin && !matchMedia("(prefers-reduced-motion: reduce)").matches;
        this._pressed = false;
    }

    async init() {
        const width = this.container.clientWidth || 300;
        const height = this.container.clientHeight || 300;

        const config = foundry.utils.mergeObject(
            DsnSettings.ALL_CONFIG(),
            {
                rendererCacheKey: "editor",
                offscreen: true,
                dimensions: { width, height },
                autoscale: false,
                scale: 60,
                maxShadowMapSize: DiePreview.MAX_SHADOW_MAP
            }
        );

        const diceScene = new DiceScene(this.container, this.diceFactory, config);
        await diceScene.initialize();
        if (this._disposed) {
            diceScene.clearScene();
            return diceScene.release();
        }
        diceScene.setupBloomPipeline();
        this.diceScene = diceScene;
        //material cache keys of its own, so an edit frees the materials of this preview only. The textures stay the renderer's
        this._textureCache = new Proxy(diceScene.renderer.scopedTextureCache, { get: (cache, key) => key === "type" ? this._scope : cache[key] });

        this.canvas = document.createElement("canvas");
        //a finger turns the die instead of scrolling the window
        this.canvas.style.touchAction = "none";
        //an inline canvas sits on the baseline: in an element without a height, it would make the element grow at each resize
        this.canvas.style.display = "block";
        this._context = this.canvas.getContext("2d");
        this.container.append(this.canvas);
        this._listen();
        this._resizing = new ResizeObserver(() => this._resize());
        this._resizing.observe(this.container);
        this._resize();
    }

    _listen() {
        this._listening = new AbortController();
        const signal = this._listening.signal;
        let press = null;
        this.canvas.addEventListener("pointerdown", event => {
            if (event.button !== 0 || !this.dieMesh) return;
            press = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, drag: false };
            this.canvas.setPointerCapture(event.pointerId);
            this._pressed = true;
            this._inertia.stop();
        }, { signal });
        this.canvas.addEventListener("pointermove", event => {
            if (press?.id !== event.pointerId) return this._pointerMove(event);
            if (!press.drag) {
                if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DiePreview.DRAG_START) return;
                press.drag = true;
                //once dragged, the die stays as the player left it
                this._idleSpin = false;
                this.canvas.classList.add("dsn-dragging");
                this._dragStart();
            }
            this._inertia.drag(event.clientX - press.lastX, event.clientY - press.lastY, event.timeStamp);
            this._turn(event.clientX - press.lastX, event.clientY - press.lastY);
            press.lastX = event.clientX;
            press.lastY = event.clientY;
        }, { signal });
        const release = event => {
            if (press?.id !== event.pointerId) return;
            const click = !press.drag && event.type === "pointerup";
            const turned = press.drag;
            press = null;
            this._pressed = false;
            this.canvas.classList.remove("dsn-dragging");
            if (click) this._click(event);
            else if (turned) this._inertia.release(event.timeStamp);
            this._updateLoop();
        };
        this.canvas.addEventListener("pointerup", release, { signal });
        this.canvas.addEventListener("pointercancel", release, { signal });
        this.canvas.addEventListener("pointerenter", event => this._pointerEnter(event), { signal });
        this.canvas.addEventListener("pointerleave", event => this._pointerLeave(event, !!press), { signal });
    }

    //what a subclass does with the pointer besides turning the die
    _pointerMove(event) { }

    _dragStart() { }

    _click(event) { }

    _pointerEnter(event) { }

    _pointerLeave(event, pressed) { }

    _ndc(event) {
        const rect = this.canvas.getBoundingClientRect();
        return new Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    }

    //turns the mesh, not the camera, so the lighting of the environment moves on the die
    _turn(dx, dy) {
        //camera-relative axes so drag direction always feels natural
        const speed = 0.01;
        const cameraRight = new Vector3();
        const cameraUp = new Vector3();
        cameraRight.setFromMatrixColumn(this.diceScene.camera.matrixWorld, 0);
        cameraUp.setFromMatrixColumn(this.diceScene.camera.matrixWorld, 1);

        const qX = new Quaternion().setFromAxisAngle(cameraUp, dx * speed);
        const qY = new Quaternion().setFromAxisAngle(cameraRight, dy * speed);
        this.dieMesh.quaternion.premultiply(qX).premultiply(qY);
        this.requestDraw();
    }

    _buildFaceNormals(diceobj) {
        this._shapeToTypeValue = {};
        this._corners = diceobj.shape === "d4";
        this._valueCount = diceobj.values.length;
        this._faceNormals = this._corners ? DiceShapeLibrary.D4_CORNERS.map((corner, i) => ({ normal: new Vector3(...corner).normalize(), value: i + 1 })) : DiceShapeLibrary.faceNormals(diceobj.shape);
        if (!this._faceNormals) return;

        //for inherited shapes (df->d6, d3->d6, etc), values cycle
        const mapToTypeValue = (shapeFaceValue) => {
            return diceobj.values[(shapeFaceValue - 1) % diceobj.values.length];
        };
        for (const { value } of this._faceNormals) {
            this._shapeToTypeValue[value] = mapToTypeValue(value);
        }

        this._typeValueLabels = {};
        const labels = Array.isArray(diceobj.labels[0]) ? diceobj.labels[0] : diceobj.labels;
        const edgeOffset = labels.length - diceobj.values.length;
        for (let i = 0; i < diceobj.values.length; i++) {
            const label = labels[i + edgeOffset];
            if (label !== undefined && typeof label === 'string') {
                this._typeValueLabels[diceobj.values[i]] = label;
            }
        }
    }

    async refresh(dieType, appearance, diceLibrary = null, { temporary = false } = {}) {
        if (!this.diceScene) return;
        const request = ++this._request;
        const die = this.diceFactory.findLibraryDie(appearance, diceLibrary);
        const look = JSON.stringify([dieType, appearance, die]);
        if (!temporary && this._kept?.look === look) {
            this._show(this._kept);
            this._kept = null;
            return this._free();
        }

        let drawn = { ...appearance };
        if (die) {
            //the editor changes its die in place: a die of another id for each refresh
            const id = `${this._scope}${++this._revision}`;
            drawn = { ...drawn, libraryDieId: id, libraryDieOwner: null };
            diceLibrary = [{ ...die, id }];
        }
        const mesh = await this.diceFactory.create(this._textureCache, dieType, drawn, diceLibrary);
        for (const [key, material] of Object.entries(this.diceFactory.baseMaterialCache)) if (key.startsWith(this._scope)) this._materials.add(material);
        if (mesh && this.diceScene && request === this._request) await this.diceScene.prepare([mesh]);
        if (!this.diceScene) return this._free();
        if (request !== this._request) return;
        if (mesh) {
            mesh.scale.multiplyScalar(1.7);
            if (!temporary) this._kept = null;
            else if (!this._shown?.temporary) this._kept = this._shown;
            this._show({ mesh, look, temporary, radius: BlobShadows.measure(mesh), diceobj: this.diceFactory.resolvePreset(dieType, { ...appearance, system: appearance.system || "standard" }) });
        }
        this._free();
    }

    _show(entry) {
        const scene = this.diceScene.scene;
        const previous = this.dieMesh;
        if (previous) scene.remove(previous);
        this._shown = entry;
        this.dieMesh = entry.mesh;
        scene.add(entry.mesh);
        if (entry.diceobj) this._buildFaceNormals(entry.diceobj);
        this.diceScene.animatedDiceDetected = DiceScene.needsFrames(entry.mesh);
        const spots = this.diceScene.blobShadows;
        if (spots) {
            spots.begin(1);
            if (DiceScene.castsShadow(entry.mesh)) spots.place(0, 0, entry.radius, 0, 1, BlobShadows.scaleOf(entry.mesh));
            spots.end();
        }
        this._frame();
        if (previous) entry.mesh.quaternion.copy(previous.quaternion);
        else this._showHighest();
        this._shownDie();
        this.requestDraw();
    }

    //what a subclass adds on a die just shown
    _shownDie() { }

    _showHighest() {
        if (!this._faceNormals?.length) return;
        const mesh = this.dieMesh;
        const highest = this._faceNormals.reduce((best, face) => this._shapeToTypeValue[face.value] > this._shapeToTypeValue[best.value] ? face : best);
        const view = this.diceScene.camera.position.clone().sub(mesh.position).normalize();
        mesh.quaternion.setFromUnitVectors(highest.normal.clone().normalize(), view);
        const up = this._labelUp(highest);
        if (!up) return;
        const screenUp = new Vector3().setFromMatrixColumn(this.diceScene.camera.matrixWorld, 1);
        up.applyQuaternion(mesh.quaternion).projectOnPlane(view);
        screenUp.projectOnPlane(view);
        mesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(view, Math.atan2(view.dot(up.clone().cross(screenUp)), up.dot(screenUp))));
    }

    _labelUp(face) {
        const geometry = this.dieMesh.geometry;
        const uv = geometry?.getAttribute("uv");
        if (this._corners || !uv) return null;
        const position = geometry.getAttribute("position");
        const index = geometry.getIndex();
        const owners = this._facesOfTriangles(geometry);
        const vertices = [new Vector3(), new Vector3(), new Vector3()];
        const normal = new Vector3();
        let flattest = -1, best = Infinity;
        for (let t = 0; t < owners.length; t++) {
            if (owners[t] !== face.value) continue;
            vertices.forEach((vertex, k) => vertex.fromBufferAttribute(position, index ? index.getX(3 * t + k) : 3 * t + k));
            const angle = new Triangle(...vertices).getNormal(normal).angleTo(face.normal);
            if (angle < best) {
                best = angle;
                flattest = t;
            }
        }
        if (flattest < 0) return null;
        const corners = [0, 1, 2].map(k => index ? index.getX(3 * flattest + k) : 3 * flattest + k);
        const [p0, p1, p2] = corners.map(i => new Vector3().fromBufferAttribute(position, i));
        const [t0, t1, t2] = corners.map(i => new Vector2().fromBufferAttribute(uv, i));
        const e1 = p1.sub(p0), e2 = p2.sub(p0);
        const [du1, dv1, du2, dv2] = [t1.x - t0.x, t1.y - t0.y, t2.x - t0.x, t2.y - t0.y];
        const area = du1 * dv2 - du2 * dv1;
        if (!area) return null;
        return e1.multiplyScalar(du2).sub(e2.multiplyScalar(du1)).divideScalar(area);
    }

    //a triangle as near to two faces belongs to neither: the flat edge of a chamfered die, which goes on under the faces beside it
    _facesOfTriangles(geometry) {
        let faces = DiePreview._triangleFaces.get(geometry);
        if (faces) return faces;
        const position = geometry.getAttribute("position");
        const index = geometry.getIndex();
        const count = (index ? index.count : position.count) / 3;
        const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
        const triangle = new Triangle();
        const normal = new Vector3();
        faces = new Int16Array(count);
        for (let t = 0; t < count; t++) {
            [a, b, c].forEach((vertex, k) => vertex.fromBufferAttribute(position, index ? index.getX(3 * t + k) : 3 * t + k));
            triangle.set(a, b, c).getNormal(normal);
            const angles = this._faceNormals.map(face => normal.angleTo(face.normal));
            const nearest = Math.min(...angles);
            faces[t] = angles.filter(angle => angle - nearest < 0.02).length > 1 ? 0 : this._faceNormals[angles.indexOf(nearest)].value;
        }
        DiePreview._triangleFaces.set(geometry, faces);
        return faces;
    }

    _free() {
        const used = new Set();
        for (const entry of [this._shown, this._kept]) {
            entry?.mesh.traverse(object => {
                if (object.isMesh) [object.material].flat().forEach(material => used.add(material));
            });
        }
        //a material added with game.dice3d.addMaterial empties the whole cache, so what this preview made is freed from its own list
        for (const material of this._materials) {
            if (used.has(material)) continue;
            DiceFactory._disposeTextures(material);
            material.dispose();
            this._materials.delete(material);
        }
        this.diceFactory.disposeCachedMaterials(this._scope, used);
    }

    _resize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        const pixelRatio = this.diceScene.pixelRatio();
        const size = this._size;
        if (width === size.width && height === size.height && pixelRatio === size.pixelRatio) return;
        this._size = { width, height, pixelRatio };
        this.canvas.width = Math.floor(width * pixelRatio);
        this.canvas.height = Math.floor(height * pixelRatio);
        Object.assign(this.canvas.style, { width: `${width}px`, height: `${height}px` });
        if (!width || !height) return;
        const camera = this.diceScene.camera;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        if (this.diceScene.finalComposer) this.diceScene.setComposerSize(width, height);
        this._frame();
        this.requestDraw();
    }

    _frame() {
        const { width, height } = this._size;
        const radius = this._shown?.radius;
        if (!radius || !width || !height) return;
        const camera = this.diceScene.camera;
        const share = DiePreview.FILL * Math.min(width, height) / height * Math.tan(camera.fov * Math.PI / 360);
        camera.position.copy(DiePreview.CAMERA_DIRECTION).setLength(radius * Math.sqrt(1 + 1 / (share * share)));
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
    }

    requestDraw() {
        this._drawRequested = true;
        this._updateLoop();
    }

    _idling() {
        return this._idleSpin && !!this.dieMesh && !this._pressed && !this._inertia.spinning;
    }

    //whether a subclass needs frames of its own
    _wantsFrames() {
        return false;
    }

    _updateLoop() {
        const needed = !!this.diceScene && (this._drawRequested || this._inertia.spinning || this._idling() || this.diceScene.animatedDiceDetected || this._wantsFrames());
        if (needed === this._looping) return;
        this._looping = needed;
        if (needed) canvas.app.ticker.add(this._tick, this);
        else canvas.app.ticker.remove(this._tick, this);
    }

    //what a subclass does on each frame, before the die is drawn
    _frameStep() { }

    _tick() {
        if (this._inertia.spinning) {
            const { dx, dy } = this._inertia.step();
            if (this.dieMesh) this._turn(dx, dy);
        } else if (this._idling()) {
            this._turn(DiePreview.IDLE_SPEED * Math.min(canvas.app.ticker.deltaMS, 100), 0);
        }
        this._frameStep();
        if (this._drawRequested || this.diceScene.animatedDiceDetected) {
            this._drawRequested = false;
            this._draw();
        }
        this._updateLoop();
    }

    _draw() {
        const { width, height, pixelRatio } = this._size;
        if (!width || !height || !this.dieMesh) return;
        const renderer = this.diceScene.renderer;
        //the renderer is shared by every preview: it takes the size of the one it draws
        if (renderer.getPixelRatio() !== pixelRatio) DiceScene.setPixelRatio(renderer, pixelRatio);
        const size = renderer.getSize(DiePreview._rendererSize);
        if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
        this.diceScene.renderScene();
        //copied in the same task: the browser clears the canvas of the renderer once it shows a frame
        this._context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this._context.drawImage(renderer.domElement, 0, 0);
    }

    dispose() {
        this._disposed = true;
        this._listening?.abort();
        this._resizing?.disconnect();
        this._inertia.stop();
        this._looping = false;
        canvas.app.ticker.remove(this._tick, this);
        if (this.diceScene) {
            this.diceScene.clearScene();
            this.diceScene.release();
            this.diceScene = null;
        }
        this.dieMesh = this._shown = this._kept = null;
        this._free();
        this.canvas?.remove();
    }
}
