import {
    BufferAttribute,
    BufferGeometry,
    Color,
    Mesh,
    Raycaster,
    ShaderMaterial,
    Triangle,
    Vector3,
    Vector4
} from 'three';
import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';
import { DiePreview } from './DiePreview.js';

//the die of a Dice Editor: a DiePreview where a click picks a face and the pointer outlines the face under it
export class DiceEditorPreview extends DiePreview {

    static LIFT = 0.0003;
    static OUTLINE = { picked: { fill: 0.25, width: 2 }, hovered: { fill: 0, width: 1.25 } };
    static PICKED_STAY = 1500;
    static SCOPE = "editor";

    constructor(container, diceFactory) {
        super(container, diceFactory);
        this.selectedFaces = new Set();
        this.onFaceSelect = null;
    }

    _pointerMove(event) {
        this._point(event);
    }

    _dragStart() {
        this._point(null);
    }

    _click(event) {
        this._pick(event);
    }

    _pointerEnter() {
        this._showPicked(true);
    }

    _pointerLeave(event, pressed) {
        if (!pressed) this._point(null);
        //a finger leaves when it lifts, so the picked faces stay a moment
        this._showPicked(false, event.pointerType === "mouse" ? 0 : DiceEditorPreview.PICKED_STAY);
    }

    _shownDie() {
        this._outline("picked");
        this._outline("hovered");
    }

    _wantsFrames() {
        return !!this._pointerMoved;
    }

    _frameStep() {
        if (this._pointerMoved) this._hover();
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

    _hit(pointer) {
        this.raycaster ??= new Raycaster();
        this.raycaster.setFromCamera(pointer, this.diceScene.camera);
        return this.raycaster.intersectObject(this.dieMesh, true)[0] ?? null;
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

    dispose() {
        clearTimeout(this._pickedTimer);
        super.dispose();
        for (const overlay of [this._pickedMesh, this._hoveredMesh]) {
            overlay?.geometry.dispose();
            overlay?.material.dispose();
        }
        this._pickedMesh = this._hoveredMesh = null;
    }
}
