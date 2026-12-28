import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Mesh,
    Quaternion,
    Raycaster,
    ShaderMaterial,
    Triangle,
    Vector2,
    Vector3,
    Vector4
} from 'three';
import { DiceScene } from '../engine/DiceScene.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';
import { BlobShadows } from '../engine/BlobShadows.js';
import { DiceFactory } from '../engine/DiceFactory.js';
import { TurnInertia } from './TurnInertia.js';

//the die of a Dice Editor: drawn off screen by the one "editor" renderer, then copied in a canvas of its own
export class DiceEditorPreview {

    static DRAG_START = 4;
    static LIFT = 0.0003;
    static OUTLINE = { picked: { fill: 0.25, width: 2 }, hovered: { fill: 0, width: 1.25 } };
    static PICKED_STAY = 1500;
    static _triangleFaces = new WeakMap();
    //the share of the smaller side the bounding sphere of the die takes: a d20 fills about four fifths of it
    static FILL = 0.95;
    static CAMERA_DIRECTION = new Vector3(150, 540, 200);
    static _count = 0;
    static _rendererSize = new Vector2();
    static MAX_SHADOW_MAP = 1024;
    //the turn of an idle spin, in px of drag per ms
    static IDLE_SPEED = 0.03;

    //pickFaces: a click picks a face and the pointer outlines the face under it. idleSpin: the die turns slowly on its own until it is dragged
    constructor(container, diceFactory, { pickFaces = true, idleSpin = false } = {}) {
        this.container = container;
        this.diceFactory = diceFactory;
        this.dieMesh = null;
        this.selectedFaces = new Set();
        this.onFaceSelect = null;
        this.diceScene = null;
        this.canvas = null;
        this._scope = `editor:${++DiceEditorPreview._count}:`;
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
        this.pickFaces = pickFaces;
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
                maxShadowMapSize: DiceEditorPreview.MAX_SHADOW_MAP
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
            if (press?.id !== event.pointerId) return this.pickFaces ? this._point(event) : undefined;
            if (!press.drag) {
                if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DiceEditorPreview.DRAG_START) return;
                press.drag = true;
                this.canvas.classList.add("dsn-dragging");
                this._point(null);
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
            if (click && this.pickFaces) this._pick(event);
            else if (turned) this._inertia.release(event.timeStamp);
            this._updateLoop();
        };
        this.canvas.addEventListener("pointerup", release, { signal });
        this.canvas.addEventListener("pointercancel", release, { signal });
        this.canvas.addEventListener("pointerenter", () => this._showPicked(true), { signal });
        this.canvas.addEventListener("pointerleave", event => {
            if (!press && this.pickFaces) this._point(null);
            //a finger leaves when it lifts, so the picked faces stay a moment
            this._showPicked(false, event.pointerType === "mouse" ? 0 : DiceEditorPreview.PICKED_STAY);
        }, { signal });
    }

    _showPicked(shown, delay = 0) {
        clearTimeout(this._pickedTimer);
        const apply = () => {
            this._pointerOn = shown;
            this._outline("picked");
        };
        if (delay) this._pickedTimer = setTimeout(apply, delay);
        else apply();
    }

    _point(event) {
        this._pointer = event && this._ndc(event);
        this._pointerMoved = true;
        this._updateLoop();
    }

    _ndc(event) {
        const rect = this.canvas.getBoundingClientRect();
        return new Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    }

    _hit(pointer) {
        this.raycaster ??= new Raycaster();
        this.raycaster.setFromCamera(pointer, this.diceScene.camera);
        return this.raycaster.intersectObject(this.dieMesh, true)[0] ?? null;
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

    _pick(event) {
        const hit = this._hit(this._ndc(event));
        if (!hit) return;

        const faceValue = this._hitToFaceValue(hit);
        if (faceValue === null) return;

        if (event.ctrlKey || event.metaKey) {
            if (this.selectedFaces.has(faceValue)) {
                this.selectedFaces.delete(faceValue);
            } else {
                this.selectedFaces.add(faceValue);
            }
        } else {
            this.selectedFaces.clear();
            for (const face of this.facesOfValue(faceValue)) this.selectedFaces.add(face);
        }
        this._outline("picked");

        if (this.onFaceSelect) {
            this.onFaceSelect(new Set(this.selectedFaces));
        }
    }

    select(faces) {
        this.selectedFaces = new Set(faces);
        this._outline("picked");
    }

    get byValue() {
        return this._corners || this._faceNormals?.length > this._valueCount;
    }

    labelOf(face) {
        const value = this._shapeToTypeValue?.[face] ?? face;
        return this._typeValueLabels?.[value] ?? String(value);
    }

    facesOfValue(face) {
        if (this._corners || !this._faceNormals) return [face];
        const value = this._shapeToTypeValue[face];
        return this._faceNormals.map(other => other.value).filter(other => this._shapeToTypeValue[other] === value).sort((a, b) => a - b);
    }

    _hitToFaceValue(hit) {
        if (!this._faceNormals) return null;

        const localNormal = this._corners ? hit.object.worldToLocal(hit.point.clone()) : hit.face.normal.clone();

        let bestValue = null;
        let bestAngle = Math.PI;
        for (const { normal, value } of this._faceNormals) {
            const angle = localNormal.angleTo(normal);
            if (angle < bestAngle) {
                bestAngle = angle;
                bestValue = value;
            }
        }

        return bestValue;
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
        this._outline("picked");
        this._outline("hovered");
        this.requestDraw();
    }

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

    _outline(kind) {
        if (!this.diceScene) return;
        const name = kind === "picked" ? "_pickedMesh" : "_hoveredMesh";
        const faces = kind === "picked" ? (this._pointerOn ? this.selectedFaces : null) : this._hovered;
        const overlay = this[name] ??= this._overlay();
        overlay.geometry.dispose();
        overlay.geometry = faces?.size && this.dieMesh ? this._outlineGeometry(faces) : new BufferGeometry();
        overlay.visible = overlay.geometry.getAttribute("position")?.count > 0;
        if (overlay.visible) {
            const { fill, width } = DiceEditorPreview.OUTLINE[kind];
            const material = overlay.material;
            material.uniforms.color.value.setStyle(this._accent());
            material.uniforms.fill.value = fill;
            material.uniforms.width.value = width * this._size.pixelRatio;
            if (!!material.defines.DSN_CORNERS !== !!this._corners) {
                if (this._corners) material.defines.DSN_CORNERS = "";
                else delete material.defines.DSN_CORNERS;
                material.needsUpdate = true;
            }
            if (this._corners) material.uniforms.picked.value.set(...[1, 2, 3, 4].map(value => faces.has(value) ? 1 : 0));
            this.dieMesh.add(overlay);
        } else overlay.removeFromParent();
        this.requestDraw();
    }

    _overlay() {
        //the line of the d4 is where its nearest corner changes, the line of other dice is on the edges of the triangles at the border
        const near = `vec4( ${DiceShapeLibrary.D4_CORNERS.map(corner => `dot( vPoint, vec3( ${corner.map(value => value.toFixed(1)).join(", ")} ) )`).join(", ")} )`;
        const material = new ShaderMaterial({
            uniforms: { color: { value: new Color() }, fill: { value: 0 }, width: { value: 1 }, picked: { value: new Vector4() } },
            vertexShader: /* glsl */`
                #include <common>
                #include <logdepthbuf_pars_vertex>
                #ifdef DSN_CORNERS
                    attribute vec3 dsnPoint;
                    varying vec3 vPoint;
                #else
                    attribute vec3 dsnEdge;
                    varying vec3 vEdge;
                #endif
                void main() {
                    #ifdef DSN_CORNERS
                        vPoint = normalize( dsnPoint );
                    #else
                        vEdge = dsnEdge;
                    #endif
                    vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
                    gl_Position = projectionMatrix * mvPosition;
                    #include <logdepthbuf_vertex>
                }`,
            fragmentShader: /* glsl */`
                #include <logdepthbuf_pars_fragment>
                uniform vec3 color;
                uniform float fill;
                uniform float width;
                #ifdef DSN_CORNERS
                    uniform vec4 picked;
                    varying vec3 vPoint;
                #else
                    varying vec3 vEdge;
                #endif
                void main() {
                    #include <logdepthbuf_fragment>
                    #ifdef DSN_CORNERS
                        vec4 near = ${near};
                        vec4 inside = mix( vec4( - 9.0 ), near, picked );
                        vec4 outside = mix( near, vec4( - 9.0 ), picked );
                        float side = max( max( inside.x, inside.y ), max( inside.z, inside.w ) ) - max( max( outside.x, outside.y ), max( outside.z, outside.w ) );
                        float scale = fwidth( side );
                        if ( side < 0.0 ) discard;
                        float distance = side / scale;
                    #else
                        vec3 edge = vEdge / fwidth( vEdge );
                        float distance = min( min( edge.x, edge.y ), edge.z );
                    #endif
                    gl_FragColor = vec4( color, max( fill, 1.0 - smoothstep( width - 0.5, width + 0.5, distance ) ) );
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`,
            transparent: true,
            depthWrite: false
        });
        const overlay = new Mesh(new BufferGeometry(), material);
        //a click goes through it to the die
        overlay.raycast = () => { };
        overlay.renderOrder = 1;
        this.diceScene.glowHidden.add(overlay);
        return overlay;
    }

    //with the logarithmic depth buffer of the dice a polygon offset does nothing, so each triangle is pushed out a little along its normal
    _outlineGeometry(faces) {
        const source = this.dieMesh.geometry;
        const position = source.getAttribute("position");
        const index = source.getIndex();
        const corner = i => index ? index.getX(i) : i;
        const owners = this._corners ? null : this._facesOfTriangles(source);
        source.boundingSphere ?? source.computeBoundingSphere();
        const radius = source.boundingSphere.radius;
        const lift = DiceEditorPreview.LIFT * radius;
        const triangles = [];
        for (let t = 0; t < (index ? index.count : position.count) / 3; t++) {
            if (!owners || faces.has(owners[t])) triangles.push(t);
        }
        const point = i => [position.getX(i), position.getY(i), position.getZ(i)].map(value => Math.round(value / radius * 1e5)).join();
        const edge = (t, k) => [point(corner(3 * t + (k + 1) % 3)), point(corner(3 * t + (k + 2) % 3))].sort().join("|");
        const shared = new Map();
        if (!this._corners) {
            for (const t of triangles) {
                for (let k = 0; k < 3; k++) shared.set(edge(t, k), (shared.get(edge(t, k)) ?? 0) + 1);
            }
        }
        const lifted = new Float32Array(triangles.length * 9);
        const points = new Float32Array(triangles.length * 9);
        const edges = new Float32Array(triangles.length * 9);
        const vertices = [new Vector3(), new Vector3(), new Vector3()];
        const triangle = new Triangle(...vertices);
        const along = new Vector3();
        let o = 0;
        for (const t of triangles) {
            const inner = [0, 1, 2].map(k => shared.get(edge(t, k)) > 1 ? 1 : 0);
            vertices.forEach((vertex, k) => vertex.fromBufferAttribute(position, corner(3 * t + k)));
            triangle.getNormal(along);
            for (let k = 0; k < 3; k++) {
                const vertex = vertices[k];
                vertex.toArray(points, o);
                vertex.addScaledVector(along, lift).toArray(lifted, o);
                for (let j = 0; j < 3; j++) edges[o + j] = (j === k ? 1 : 0) + inner[j];
                o += 3;
            }
        }
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(lifted, 3));
        geometry.setAttribute(this._corners ? "dsnPoint" : "dsnEdge", new BufferAttribute(this._corners ? points : edges, 3));
        return geometry;
    }

    //a triangle as near to two faces belongs to neither: the flat edge of a chamfered die, which goes on under the faces beside it
    _facesOfTriangles(geometry) {
        let faces = DiceEditorPreview._triangleFaces.get(geometry);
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
        DiceEditorPreview._triangleFaces.set(geometry, faces);
        return faces;
    }

    _accent() {
        const light = this.container.closest(".theme-light, .theme-dark")?.classList.contains("theme-light");
        return getComputedStyle(this.container).getPropertyValue(light ? "--color-shadow-primary" : "--color-text-accent").trim();
    }

    _hover() {
        this._pointerMoved = false;
        const hit = this._pointer && this.dieMesh && this._hit(this._pointer);
        const face = hit ? this._hitToFaceValue(hit) : null;
        const faces = face === null ? [] : this.facesOfValue(face);
        if (faces.join() === [...this._hovered ?? []].join()) return;
        this._hovered = new Set(faces);
        this._outline("hovered");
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
        const share = DiceEditorPreview.FILL * Math.min(width, height) / height * Math.tan(camera.fov * Math.PI / 360);
        camera.position.copy(DiceEditorPreview.CAMERA_DIRECTION).setLength(radius * Math.sqrt(1 + 1 / (share * share)));
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
    }

    requestDraw() {
        this._drawRequested = true;
        this._updateLoop();
    }

    _updateLoop() {
        const needed = !!this.diceScene && (this._drawRequested || this._inertia.spinning || this._idling() || this.diceScene.animatedDiceDetected || this._pointerMoved);
        if (needed === this._looping) return;
        this._looping = needed;
        if (needed) canvas.app.ticker.add(this._tick, this);
        else canvas.app.ticker.remove(this._tick, this);
    }

    _idling() {
        return this._idleSpin && !!this.dieMesh && !this._pressed && !this._inertia.spinning;
    }

    _tick() {
        if (this._inertia.spinning) {
            const { dx, dy } = this._inertia.step();
            if (this.dieMesh) this._turn(dx, dy);
        } else if (this._idling()) {
            this._turn(DiceEditorPreview.IDLE_SPEED * Math.min(canvas.app.ticker.deltaMS, 100), 0);
        }
        if (this._pointerMoved) this._hover();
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
        const size = renderer.getSize(DiceEditorPreview._rendererSize);
        if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
        this.diceScene.renderScene();
        //copied in the same task: the browser clears the canvas of the renderer once it shows a frame
        this._context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this._context.drawImage(renderer.domElement, 0, 0);
    }

    dispose() {
        this._disposed = true;
        this._listening?.abort();
        clearTimeout(this._pickedTimer);
        this._resizing?.disconnect();
        this._inertia.stop();
        this._looping = false;
        canvas.app.ticker.remove(this._tick, this);
        if (this.diceScene) {
            this.diceScene.clearScene();
            this.diceScene.release();
            this.diceScene = null;
        }
        for (const overlay of [this._pickedMesh, this._hoveredMesh]) {
            overlay?.geometry.dispose();
            overlay?.material.dispose();
        }
        this.dieMesh = this._shown = this._kept = this._pickedMesh = this._hoveredMesh = null;
        this._free();
        this.canvas?.remove();
    }
}
