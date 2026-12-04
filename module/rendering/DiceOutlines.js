import { BackSide, BufferAttribute, Color, CustomBlending, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, MeshBasicMaterial, OneFactor, ShaderMaterial, Vector2, Vector3 } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { DicePreset } from '../engine/DicePreset.js';

export class DiceOutlines {

	static WHITE = "#ffffff";
	static ORANGE = "#ffb347";
	//css pixels from the edge of the die
	static WIDTHS = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 7.5, 9.5, 11.5, 14.5, 17.5, 21.5];
	//what each shell adds to the color and to the alpha. Together they give the edge of three.js OutlinePass with edgeStrength 3, 3, 2.5 and edgeGlow 0, 0.5, 0.4
	static KINDS = {
		selected: { pulse: 1.5, color: [0.24766, 0.52464, 0.40001, 0.15109, 0.03164, 0.00403, 0.00015], alpha: [0.03621, 0.22243, 0.33916, 0.23438, 0.11599, 0.04752, 0.00432] },
		remote: { pulse: 2, color: [0.28066, 0.61964, 0.50222, 0.21855, 0.06456, 0.01934, 0.00521, 0.00311, 0.00256, 0.00146, 0.0005, 0.00006], alpha: [0, 0.1528, 0.30936, 0.24031, 0.12316, 0.06204, 0.02502, 0.02005, 0.02307, 0.02138, 0.01627, 0.00654] },
		eligible: { pulse: 3, color: [0.19033, 0.41699, 0.33439, 0.14223, 0.04006, 0.01093, 0.00247, 0.00138, 0.00114, 0.00065, 0.00022, 0.00003], alpha: [0.06548, 0.22238, 0.28655, 0.19927, 0.10144, 0.04928, 0.0174, 0.01336, 0.01538, 0.01425, 0.01085, 0.00436] }
	};

	static VERTEX = /* glsl */`
		#include <common>
		#include <logdepthbuf_pars_vertex>
		uniform float widths[ SHELLS ];
		uniform float pixel;
		uniform float count;
		attribute float shell;
		varying float vShell;
		void main() {
			vShell = shell;
			vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
			vec2 outward = ( normalMatrix * normal ).xy;
			if ( length( outward ) > 1e-4 ) mvPosition.xy += normalize( outward ) * widths[ int( shell ) ] * pixel * - mvPosition.z;
			gl_Position = shell < count ? projectionMatrix * mvPosition : vec4( 0.0 );
			#include <logdepthbuf_vertex>
		}`;

	static FRAGMENT = /* glsl */`
		#include <logdepthbuf_pars_fragment>
		uniform vec3 color;
		uniform float pulse;
		uniform float colors[ SHELLS + 1 ];
		uniform float alphas[ SHELLS + 1 ];
		varying float vShell;
		vec4 edge( int i ) {
			vec4 edge = vec4( color * pulse * colors[ i ], alphas[ i ] );
			//drawn straight to the canvas, each shell adds its step of the edge as the last pass of the composer would show it
			#ifdef TONE_MAPPING
				edge.rgb = linearToOutputTexel( vec4( toneMapping( edge.rgb ), 1.0 ) ).rgb;
				edge.a = max( edge.a, max( edge.r, max( edge.g, edge.b ) ) );
			#endif
			return edge;
		}
		void main() {
			#include <logdepthbuf_fragment>
			int i = int( vShell + 0.5 );
			gl_FragColor = edge( i ) - edge( i + 1 );
		}`;

	static _shells = new WeakMap();
	static _hulls = new WeakMap();

	constructor(diceScene) {
		this.diceScene = diceScene;
		this.selected = [];
		this.effects = new Set();
		this.remote = new Map();
		this.eligible = [];
		this._shown = new Map();
		this._objects = new Set();
		this._depth = null;
		this._size = new Vector2();
	}

	get size() {
		let size = 0;
		for (const mesh of this._shown.keys()) if (mesh.die?.onBoard) size++;
		return size;
	}

	has(object) {
		return this._objects.has(object);
	}

	update() {
		const wanted = new Map();
		const add = (mesh, kind, color) => {
			if (mesh.die?.onBoard && !wanted.has(mesh)) wanted.set(mesh, { kind, color });
		};
		for (const mesh of [...this.selected, ...this.effects]) add(mesh, "selected", DiceOutlines.WHITE);
		for (const [mesh, color] of this.remote) add(mesh, "remote", color);
		for (const mesh of this.eligible) add(mesh, "eligible", DiceOutlines.ORANGE);
		for (const [mesh, shown] of this._shown) {
			const next = wanted.get(mesh);
			if (next?.kind === shown.kind && next.color === shown.color) wanted.delete(mesh);
			else this._hide(mesh);
		}
		for (const [mesh, { kind, color }] of wanted) this._show(mesh, kind, color);
	}

	dispose() {
		this.selected = [];
		this.effects.clear();
		this.remote.clear();
		this.eligible = [];
		for (const mesh of [...this._shown.keys()]) this._hide(mesh);
		this._depth?.dispose();
	}

	_show(mesh, kind, color) {
		const parts = [];
		mesh.traverse(object => { if (object.isMesh) parts.push(object); });
		if (!parts.length) return;
		//one outline around the whole die, behind a copy that only writes depth. Otherwise the outline shows along each part and through a die we can see into
		const whole = parts.length > 1 || parts.some(part => [part.material].flat().some(material => !material.depthWrite));
		const geometry = whole ? DiceOutlines._hullOf(mesh, parts) : parts[0].geometry;
		const part = whole ? mesh : parts[0];
		const objects = [this._outline(geometry, part, kind, color)];
		if (whole) objects.push(this._follower(geometry, part, this._depth ??= new MeshBasicMaterial({ colorWrite: false, transparent: true })));
		for (const object of objects) {
			mesh.parent.add(object);
			this.diceScene.glowHidden.add(object);
			this._objects.add(object);
		}
		this._shown.set(mesh, { kind, color, objects });
	}

	_hide(mesh) {
		for (const object of this._shown.get(mesh).objects) {
			object.removeFromParent();
			this.diceScene.glowHidden.delete(object);
			this._objects.delete(object);
			if (object.material !== this._depth) object.material.dispose();
		}
		this._shown.delete(mesh);
	}

	//next to the die in its container and not in it, because the shadow spot of a die is measured on its own meshes
	_follower(geometry, part, material) {
		const object = new Mesh(geometry, material);
		object.matrixAutoUpdate = false;
		object.matrixWorldAutoUpdate = false;
		object.frustumCulled = false;
		object.renderOrder = 1;
		object.raycast = () => { };
		object.onBeforeRender = () => object.matrixWorld.copy(part.matrixWorld);
		return object;
	}

	_outline(geometry, part, kind, color) {
		const { pulse, color: colors, alpha } = DiceOutlines.KINDS[kind];
		const sums = values => [...DiceOutlines.WIDTHS.map((_, i) => values.slice(i).reduce((sum, value) => sum + value, 0)), 0];
		const material = new ShaderMaterial({
			defines: { SHELLS: DiceOutlines.WIDTHS.length },
			uniforms: {
				color: { value: new Color(color) },
				pulse: { value: 1 },
				pixel: { value: 0 },
				count: { value: colors.length },
				widths: { value: DiceOutlines.WIDTHS },
				colors: { value: sums(colors) },
				alphas: { value: sums(alpha) }
			},
			vertexShader: DiceOutlines.VERTEX,
			fragmentShader: DiceOutlines.FRAGMENT,
			side: BackSide,
			transparent: true,
			depthWrite: false,
			blending: CustomBlending,
			blendSrc: OneFactor,
			blendDst: OneFactor,
			blendSrcAlpha: OneFactor,
			blendDstAlpha: OneFactor
		});
		const object = this._follower(DiceOutlines._shellsOf(geometry), part, material);
		object.renderOrder = 2;
		const uniforms = material.uniforms;
		object.onBeforeRender = (renderer, scene, camera) => {
			object.matrixWorld.copy(part.matrixWorld);
			uniforms.pixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / renderer.getSize(this._size).y;
			uniforms.pulse.value = 0.625 + 0.375 * Math.cos(performance.now() * 0.01 / pulse);
		};
		return object;
	}

	//each point is pushed out along the mean of the faces that meet there, so the shells of a die with hard edges stay closed
	static _shellsOf(geometry) {
		let shells = DiceOutlines._shells.get(geometry);
		if (shells) return shells;
		const position = geometry.getAttribute("position");
		const points = new Float32BufferAttribute(position.count * 3, 3);
		for (let i = 0; i < position.count; i++) points.setXYZ(i, position.getX(i), position.getY(i), position.getZ(i));
		shells = new InstancedBufferGeometry();
		shells.setAttribute("position", points);
		if (geometry.index) shells.setIndex(new BufferAttribute(geometry.index.array, 1));
		shells.computeVertexNormals();
		const normal = shells.getAttribute("normal");
		const radius = DicePreset.boundingSphere(geometry).radius;
		const key = i => [points.getX(i), points.getY(i), points.getZ(i)].map(value => Math.round(value / radius * 1e5)).join();
		const sums = new Map();
		for (let i = 0; i < points.count; i++) {
			if (!sums.has(key(i))) sums.set(key(i), new Vector3());
			sums.get(key(i)).add(new Vector3().fromBufferAttribute(normal, i));
		}
		for (let i = 0; i < points.count; i++) {
			const sum = sums.get(key(i)).normalize();
			normal.setXYZ(i, sum.x, sum.y, sum.z);
		}
		shells.setAttribute("shell", new InstancedBufferAttribute(new Float32Array(DiceOutlines.WIDTHS.map((_, i) => i)), 1));
		shells.instanceCount = DiceOutlines.WIDTHS.length;
		geometry.addEventListener("dispose", () => shells.dispose());
		DiceOutlines._shells.set(geometry, shells);
		return shells;
	}

	static _hullOf(mesh, parts) {
		let hulls = DiceOutlines._hulls.get(parts[0].geometry);
		if (!hulls) {
			hulls = new Map();
			DiceOutlines._hulls.set(parts[0].geometry, hulls);
			parts[0].geometry.addEventListener("dispose", () => hulls.forEach(hull => hull.dispose()));
		}
		const key = parts.map(part => part.geometry.uuid).join();
		if (hulls.has(key)) return hulls.get(key);
		mesh.updateWorldMatrix(true, true);
		const toDie = new Matrix4().copy(mesh.matrixWorld).invert();
		const matrix = new Matrix4();
		const points = [];
		for (const part of parts) {
			matrix.multiplyMatrices(toDie, part.matrixWorld);
			const position = part.geometry.getAttribute("position");
			for (let i = 0; i < position.count; i++) points.push(new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
		}
		const hull = new ConvexGeometry(points);
		hulls.set(key, hull);
		return hull;
	}
}
