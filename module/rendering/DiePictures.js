import {
	Color,
	DirectionalLight,
	Group,
	HalfFloatType,
	HemisphereLight,
	MathUtils,
	PerspectiveCamera,
	Quaternion,
	Scene,
	Sphere,
	Vector2,
	Vector3,
	WebGLRenderTarget
} from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { DiceScene } from '../engine/DiceScene.js';
import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { DiceColors, TEXTURELIST } from '../engine/DiceColors.js';
import { DsnSettings } from '../settings/DsnSettings.js';

export class DiePictures {

	static CACHE_SIZE = 300;
	//in degrees: the die turns by yaw around the vertical, tips toward the camera by tilt, then leans to the side by lean
	static VIEWS = {
		default: { elevation: 15, fov: 25, yaw: 30, tilt: 40 },
		model: { elevation: 40, fov: 30 },
		d2: { elevation: 50, fov: 30, lean: 30 },
		d4: { elevation: 40, fov: 30, yaw: 30 },
		d6: { elevation: 35, fov: 25, yaw: 45, level: true },
		d12: { elevation: 15, fov: 25, yaw: 18, tilt: 40 },
		//more tilt on small faces, or the face under the shown one is the one facing the camera
		d20: { elevation: 15, fov: 25, yaw: 30, tilt: 55 },
		d24: { elevation: 15, fov: 25, yaw: 30, tilt: 55 },
		d30: { elevation: 15, fov: 25, yaw: 30, tilt: 55 }
	};

	constructor({ queue, startup }) {
		this.queue = queue;
		this.startup = startup;
		this.box = null;
		//data url promises by key, from the least to the most recently used
		this._pictures = new Map();
		this._jobs = Promise.resolve();
		this._gpu = null;
		this._canvas = null;
	}

	attach(box) {
		this.box = box;
		this._release();
	}

	async render(dieType, look, { size = 128, face = null } = {}) {
		await this.startup;
		const box = this.box;
		if (!box.ready) return null;
		await box.ready;
		const factory = box.dicefactory;
		//"picture" is not a registered role: the look is resolved like a role slot over the global look of the player
		const roleContext = { picture: { player: look, customizable: true, userId: game.user.id } };
		const appearance = factory.getAppearanceForDice(DsnSettings.APPEARANCE(game.user), dieType, DsnSettings._roleNotation("picture"), roleContext);
		const diceobj = factory.resolvePreset(dieType, appearance);
		if (!diceobj.modelLoaded) await (diceobj.modelFile ? diceobj.loadModel(factory.loaderGLTF) : diceobj.loadTextures());
		if (appearance.libraryDieId) await this._preloadLibraryDie(appearance);
		const diceLibrary = DiceLibrary.getLibraryForUser(game.user);
		const materialData = diceobj.modelFile ? null : factory.generateMaterialData(diceobj, foundry.utils.deepClone(appearance), diceLibrary);
		const value = face ?? Math.max(...factory.get(dieType).values);
		const quality = { realisticLighting: factory.realisticLighting, advancedGlass: factory.advancedGlass };
		const key = [factory.materialKey(dieType, appearance, materialData), value, size, quality.realisticLighting, quality.advancedGlass].join("|");

		let picture = this._pictures.get(key);
		if (picture) {
			this._pictures.delete(key);
		} else {
			const job = { dieType, appearance, diceLibrary, value, size, quality };
			picture = this._jobs.then(() => this._make(job));
			this._jobs = picture.catch(() => { });
			//a failed picture is not kept, nor one drawn at another quality than the one of its key
			picture.then(() => job.otherQuality, () => true).then(drop => {
				if (drop && this._pictures.get(key) === picture) this._pictures.delete(key);
			});
		}
		this._pictures.set(key, picture);
		if (this._pictures.size > DiePictures.CACHE_SIZE)
			this._pictures.delete(this._pictures.keys().next().value);
		return picture;
	}

	async _make(job, retry = true) {
		await this.queue.settled();
		//the build of a material would freeze the dice in the hand of the player
		while (this.box.inputHandler?.mouse.constraintDown) {
			await new Promise(resolve => setTimeout(resolve, 100));
			await this.queue.settled();
		}
		const box = this.box;
		try {
			const url = await this._draw(box, job);
			if (this.box === box || !retry) return url;
		} catch (error) {
			if (this.box === box || !retry) throw error;
		}
		return this._make(job, false);
	}

	async _draw(box, job) {
		const { dieType, appearance, diceLibrary, value, size } = job;
		await box.ready;
		const factory = box.dicefactory;
		job.otherQuality = factory.realisticLighting !== job.quality.realisticLighting || factory.advancedGlass !== job.quality.advancedGlass;
		const renderer = box.renderer;
		const gpu = this._resources(renderer);
		try {
			//faces of 128 px are as sharp as the 256 of the board up to a picture of 128 px. Not smaller: the engraving of the labels is blurred over a few pixels, on a smaller face it gets too wide
			const tileSize = size > 128 ? 256 : 128;
			const dicemesh = await factory.create(gpu.textureCache, dieType, foundry.utils.deepClone(appearance), diceLibrary, tileSize);
			dicemesh.mixer?.update(0);
			const holder = new Group();
			if (dicemesh.userData.modelScale)
				holder.scale.setScalar(dicemesh.userData.modelScale);
			holder.add(dicemesh);
			this._frame(gpu.camera, holder, this._turn(holder, dicemesh, factory, dieType, appearance, value));

			const lights = factory.realisticLighting ? DiceScene.LIGHTS.realistic : DiceScene.LIGHTS.basic;
			gpu.ambient.color.set(lights.ambient);
			gpu.ambient.groundColor.set(lights.ground);
			gpu.ambient.intensity = lights.ambientIntensity;
			gpu.light.color.set(lights.spotlight);
			gpu.light.intensity = lights.intensity;
			gpu.scene.environment = factory.realisticLighting ? gpu.textureCache.textureCube : null;

			gpu.linear.setSize(size, size);
			gpu.rgba.setSize(size, size);
			const target = renderer.getRenderTarget();
			renderer.getClearColor(gpu.clearColor);
			const clearAlpha = renderer.getClearAlpha();
			const bloom = game.dice3d.uniforms.globalBloom;
			const bloomValue = bloom.value;
			gpu.scene.add(holder);
			try {
				//at 1, a die draws only its glow. Only the composer of the board sets it, before each of its frames
				bloom.value = 0;
				renderer.setClearColor(0x000000, 0);
				renderer.setRenderTarget(gpu.linear);
				//the first draw of a material with shader edits compiles it without them, the second one has them
				for (let i = 0; i < 2; i++) {
					renderer.clear();
					renderer.render(gpu.scene, gpu.camera);
				}
				gpu.gamma.render(renderer, gpu.rgba, gpu.linear);
			} finally {
				renderer.setRenderTarget(target);
				renderer.setClearColor(gpu.clearColor, clearAlpha);
				bloom.value = bloomValue;
				gpu.scene.remove(holder);
			}
		} finally {
			//a material of a look can contain tens of MB of textures, a grid of pictures must not keep them
			factory.disposeCachedMaterials("picture");
		}
		const pixels = new Uint8Array(size * size * 4);
		await renderer.readRenderTargetPixelsAsync(gpu.rgba, 0, 0, size, size, pixels);
		//a lost context reads nothing
		if (!pixels.some((value, i) => i % 4 == 3 && value))
			throw new Error("[Dice So Nice] empty die picture");
		return this._encode(pixels, size);
	}

	_turn(holder, dicemesh, factory, dieType, appearance, value) {
		const diceobj = factory.resolvePreset(dieType, appearance);
		const view = DiePictures.VIEWS[diceobj.modelFile ? "model" : diceobj.shape] ?? DiePictures.VIEWS.default;
		const faceValue = DiePictures._shapeValue(factory.get(dieType), diceobj.shape, value);
		const faces = DiceShapeLibrary.faceNormals(diceobj.shape);
		const normal = faces?.find(face => face.value === faceValue)?.normal;
		if (!normal) return { view };
		const isD4 = diceobj.shape == "d4";
		holder.quaternion.setFromUnitVectors(normal, new Vector3(0, isD4 ? -1 : 1, 0));
		let yaw = MathUtils.degToRad(view.yaw ?? 0);
		let baseline = null;
		if (isD4) {
			let nearest = Math.PI;
			for (const face of faces) {
				const direction = face.normal.clone().applyQuaternion(holder.quaternion);
				const azimuth = Math.atan2(direction.x, direction.z);
				if (direction.y > 0 && Math.abs(azimuth) < Math.abs(nearest)) nearest = azimuth;
			}
			yaw -= nearest;
		} else if (!diceobj.modelFile) {
			const labelUp = this._labelUp(dicemesh.geometry, normal);
			if (labelUp) {
				if (view.level) baseline = labelUp.clone().cross(normal);
				labelUp.applyQuaternion(holder.quaternion);
				//turn around the vertical axis so the label points away from the camera
				yaw += Math.PI - Math.atan2(labelUp.x, labelUp.z);
			}
		}
		holder.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw));
		if (view.tilt) holder.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(view.tilt)));
		if (view.lean) holder.quaternion.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(view.lean)));
		baseline?.applyQuaternion(holder.quaternion);
		return { view, baseline };
	}

	static _shapeValue(preset, shape, value) {
		if (preset.valueMap) return preset.valueMap[value];
		const index = preset.values.indexOf(value);
		if (index >= 0) return index + 1;
		return shape == "d10" && value == 0 ? 10 : value;
	}

	//the label is drawn upright on the canvas and the texture is not flipped: its top is toward a lower v
	_labelUp(geometry, normal) {
		const position = geometry?.getAttribute?.("position");
		const uv = geometry?.getAttribute?.("uv");
		if (!position || !uv) return null;
		const index = geometry.getIndex();
		const count = index ? index.count : position.count;
		const points = [new Vector3(), new Vector3(), new Vector3()];
		const uvs = [new Vector2(), new Vector2(), new Vector2()];
		const edge1 = new Vector3();
		const edge2 = new Vector3();
		const triangleNormal = new Vector3();
		let best = 0.9;
		let up = null;
		for (let i = 0; i + 2 < count; i += 3) {
			for (let k = 0; k < 3; k++) {
				const vertex = index ? index.getX(i + k) : i + k;
				points[k].fromBufferAttribute(position, vertex);
				uvs[k].fromBufferAttribute(uv, vertex);
			}
			edge1.subVectors(points[1], points[0]);
			edge2.subVectors(points[2], points[0]);
			const dot = triangleNormal.crossVectors(edge1, edge2).normalize().dot(normal);
			if (dot <= best) continue;
			const du1 = uvs[1].x - uvs[0].x, dv1 = uvs[1].y - uvs[0].y;
			const du2 = uvs[2].x - uvs[0].x, dv2 = uvs[2].y - uvs[0].y;
			const det = du1 * dv2 - du2 * dv1;
			if (Math.abs(det) < 1e-12) continue;
			best = dot;
			up = new Vector3().addScaledVector(edge1, du2).addScaledVector(edge2, -du1).divideScalar(det);
		}
		return up;
	}

	_frame(camera, holder, { view, baseline }) {
		holder.updateWorldMatrix(true, true);
		const bounds = new Sphere();
		const sphere = new Sphere();
		let empty = true;
		holder.traverse(object => {
			if (!object.isMesh || !object.geometry?.isBufferGeometry) return;
			if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
			sphere.copy(object.geometry.boundingSphere).applyMatrix4(object.matrixWorld);
			if (empty) bounds.copy(sphere);
			else bounds.union(sphere);
			empty = false;
		});
		const elevation = MathUtils.degToRad(view.elevation);
		const distance = bounds.radius * 1.05 / Math.sin(MathUtils.degToRad(view.fov / 2));
		camera.fov = view.fov;
		camera.position.set(0, Math.sin(elevation), Math.cos(elevation)).multiplyScalar(distance).add(bounds.center);
		camera.near = distance - bounds.radius * 1.5;
		camera.far = distance + bounds.radius * 1.5;
		camera.lookAt(bounds.center);
		if (baseline) {
			const screen = baseline.applyQuaternion(camera.quaternion.clone().invert());
			camera.rotateZ(Math.atan2(screen.y, screen.x));
		}
		camera.updateProjectionMatrix();
	}

	//the pixels come bottom row first, with the colors multiplied by the alpha
	_encode(pixels, size) {
		const canvas = this._canvas ??= document.createElement("canvas");
		canvas.width = canvas.height = size;
		const context = canvas.getContext("2d");
		const image = context.createImageData(size, size);
		const row = size * 4;
		for (let y = 0; y < size; y++) {
			let from = (size - 1 - y) * row;
			const end = from + row;
			for (let to = y * row; from < end; from += 4, to += 4) {
				const alpha = pixels[from + 3];
				const k = alpha ? 255 / alpha : 0;
				image.data[to] = pixels[from] * k;
				image.data[to + 1] = pixels[from + 1] * k;
				image.data[to + 2] = pixels[from + 2] * k;
				image.data[to + 3] = alpha;
			}
		}
		context.putImageData(image, 0, 0);
		return canvas.toDataURL("image/webp");
	}

	async _preloadLibraryDie(appearance) {
		const owner = DiceLibrary.resolveOwner(appearance.libraryDieOwner) ?? game.user;
		const die = DiceLibrary.getFromUser(owner, appearance.libraryDieId);
		if (!die) return;
		const urls = new Set();
		const textures = new Map();
		DiceLibrary.collectDieAssets(die, urls, textures);
		const loads = [...urls].map(url => DiceLibrary.loadImage(url));
		for (const [path, composite] of textures) {
			if (!TEXTURELIST[`custom:${path}`]) loads.push(DiceColors.registerCustomTexture(path, composite));
		}
		await Promise.allSettled(loads);
	}

	_resources(renderer) {
		if (this._gpu?.renderer === renderer) return this._gpu;
		this._release();
		const scene = new Scene();
		const ambient = new HemisphereLight();
		const light = new DirectionalLight();
		light.position.set(-1, 20, -1);
		scene.add(ambient, light);
		this._gpu = {
			renderer,
			//like the persistent dice: the textures of the board, but materials of their own in the factory cache, see disposeCachedMaterials("picture")
			textureCache: { ...renderer.scopedTextureCache, type: "picture" },
			linear: new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }),
			rgba: new WebGLRenderTarget(1, 1, { depthBuffer: false }),
			gamma: new ShaderPass(DiceScene.GAMMA_SHADER),
			scene,
			ambient,
			light,
			camera: new PerspectiveCamera(),
			clearColor: new Color()
		};
		return this._gpu;
	}

	_release() {
		if (!this._gpu) return;
		this._gpu.linear.dispose();
		this._gpu.rgba.dispose();
		this._gpu.gamma.dispose();
		this._gpu = null;
	}
}
