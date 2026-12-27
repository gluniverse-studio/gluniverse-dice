import { CustomBlending, DynamicDrawUsage, InstancedMesh, Matrix4, MaxEquation, PlaneGeometry, ShaderMaterial, Sphere } from 'three';
import { DicePreset } from './DicePreset.js';

export class BlobShadows {

	//a die lying on the table has its center under this part of its radius (a d20 at 0.81)
	static REST = 0.85;
	//in radii above its rest: the spot of a die that high is gone
	static RISE = 10;
	static SIZE = 0.9;
	static OPACITY = 0.35;
	static CORE = 0.45;
	//part of the radius the spot moves away from the light, twice that at its highest
	static OFFSET = 0.3;
	//a d4 covers little of the table for its radius
	static SHAPES = { d4: 0.65 };

	static _radii = new WeakMap();

	static scaleOf(dicemesh) {
		return BlobShadows.SHAPES[dicemesh.shape] ?? 1;
	}

	static radiusOf(dicemesh) {
		let radius = BlobShadows._radii.get(dicemesh);
		if (radius === undefined) BlobShadows._radii.set(dicemesh, radius = BlobShadows.measure(dicemesh.parent, dicemesh));
		return radius;
	}

	//around the center of root, in the units of its parent: the same whatever way the die turns
	static measure(root, object = root) {
		let radius = 0;
		root.updateWorldMatrix(true, true);
		const toRoot = new Matrix4().copy(root.matrixWorld).invert();
		const matrix = new Matrix4();
		const sphere = new Sphere();
		object.traverse(node => {
			const geometry = node.geometry;
			if (!geometry?.isBufferGeometry || !geometry.getAttribute('position')) return;
			sphere.copy(DicePreset.boundingSphere(geometry)).applyMatrix4(matrix.multiplyMatrices(toRoot, node.matrixWorld));
			radius = Math.max(radius, sphere.center.length() + sphere.radius);
		});
		return radius * root.scale.x;
	}

	constructor(scene, capacity = 32) {
		this.scene = scene;
		this.count = 0;
		this._changed = false;
		this._away = { x: 0, z: 0 };
		this.geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
		this.material = new ShaderMaterial({
			defines: { CORE: BlobShadows.CORE.toFixed(3) },
			vertexShader: /* glsl */`
				#include <common>
				#include <logdepthbuf_pars_vertex>
				varying vec2 vSpot;
				varying float vOpacity;
				void main() {
					vSpot = position.xz * 2.0;
					//the spot is flat: the y scale of its matrix carries its opacity
					vOpacity = instanceMatrix[1][1];
					gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position.x, 0.0, position.z, 1.0);
					#include <logdepthbuf_vertex>
				}`,
			fragmentShader: /* glsl */`
				#include <logdepthbuf_pars_fragment>
				varying vec2 vSpot;
				varying float vOpacity;
				void main() {
					#include <logdepthbuf_fragment>
					gl_FragColor = vec4(0.0, 0.0, 0.0, vOpacity * (1.0 - smoothstep(CORE, 1.0, length(vSpot))));
				}`,
			transparent: true,
			depthWrite: false,
			//two spots on each other are as dark as the darker one, like two shadows of one light
			blending: CustomBlending,
			blendEquation: MaxEquation
		});
		this._build(capacity);
	}

	_build(capacity) {
		const old = this.mesh;
		const mesh = this.mesh = new InstancedMesh(this.geometry, this.material, capacity);
		mesh.name = 'dsn-blob-shadows';
		mesh.instanceMatrix.setUsage(DynamicDrawUsage);
		mesh.count = old?.count ?? 0;
		mesh.visible = mesh.count > 0;
		mesh.frustumCulled = false;
		mesh.renderOrder = -1;
		const values = this._values;
		this._values = new Float64Array(capacity * 6).fill(NaN);
		if (old) {
			mesh.instanceMatrix.array.set(old.instanceMatrix.array);
			this._values.set(values);
			this.scene.remove(old);
			old.dispose();
			this._changed = true;
		}
		this.scene.add(mesh);
	}

	setLight(light) {
		const x = light.target.position.x - light.position.x;
		const z = light.target.position.z - light.position.z;
		const length = Math.hypot(x, z);
		this._away = length ? { x: x / length, z: z / length } : { x: 0, z: 0 };
		this._values.fill(NaN);
	}

	//grow before the dice are read: a new mesh in the middle of scene.children would skip one of them
	begin(needed = 0) {
		this.count = 0;
		if (needed > this.mesh.instanceMatrix.count) this._build(Math.max(needed, this.mesh.instanceMatrix.count * 2));
	}

	place(x, z, radius, lift, opacity, scale = 1) {
		const i = this.count++;
		if (i === this.mesh.instanceMatrix.count) this._build(i * 2);
		const values = this._values;
		const k = i * 6;
		if (values[k] === x && values[k + 1] === z && values[k + 2] === radius && values[k + 3] === lift && values[k + 4] === opacity && values[k + 5] === scale) return;
		values[k] = x;
		values[k + 1] = z;
		values[k + 2] = radius;
		values[k + 3] = lift;
		values[k + 4] = opacity;
		values[k + 5] = scale;
		const rise = Math.min(Math.max(lift, 0) / (BlobShadows.RISE * radius), 1);
		const size = 2 * BlobShadows.SIZE * radius * scale * (1 - rise / 2);
		const shift = BlobShadows.OFFSET * radius * scale * (1 + rise);
		const matrix = this.mesh.instanceMatrix.array;
		const j = i * 16;
		matrix[j] = size;
		matrix[j + 5] = BlobShadows.OPACITY * opacity * (1 - rise) ** 2;
		matrix[j + 10] = size;
		matrix[j + 12] = x + this._away.x * shift;
		matrix[j + 14] = z + this._away.z * shift;
		this._changed = true;
	}

	end() {
		if (this.mesh.count !== this.count) {
			this.mesh.count = this.count;
			this.mesh.visible = this.count > 0;
		}
		if (this._changed) {
			this.mesh.instanceMatrix.needsUpdate = true;
			this._changed = false;
		}
	}

	dispose() {
		this.scene.remove(this.mesh);
		this.mesh.dispose();
		this.geometry.dispose();
		this.material.dispose();
	}
}
