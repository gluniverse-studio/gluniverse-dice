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
import { DiePreview } from './DiePreview.js';
import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';
import { DicePreset } from '../engine/DicePreset.js';
import { DiceMeshLibrary } from '../engine/DiceMeshLibrary.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { DiceColors, TEXTURELIST } from '../engine/DiceColors.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { TILE_SHEETS } from './TileSheets.js';

export class DiePictures {

	static CACHE_SIZE = 300;
	static TILE_CACHE_SIZE = 1000;
	//the list tiles are 56 px, drawn at 2x
	static TILE_SIZE = 112;
	static TILE_DIE = "d20";
	static NEUTRAL_LOOK = { system: "standard", colorset: "custom", labelColor: "#1e1e1e", diceColor: "#d2d2d2", outlineColor: "", edgeColor: "", texture: "none", material: "plastic", font: "auto" };
	//gold numbers on a dark die, where the inks differ the most
	static INK_LOOK = { ...DiePictures.NEUTRAL_LOOK, labelColor: "#d4af37", diceColor: "#1c1c1c", outlineColor: "none" };
	static PACK_SIZE = 128;
	static DROPPED = Symbol("dropped");
	static _packageTiles = new Set();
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

	static tileLook(field, value) {
		if (field == "labelInk") return { ...DiePictures.INK_LOOK, labelInk: value };
		if (field == "system") return { ...DiePictures.NEUTRAL_LOOK, system: value };
		if (field == "colorset") return { system: "standard", colorset: value, texture: "none", material: "auto", font: "auto", labelInk: "auto" };
		return { ...DiePictures.NEUTRAL_LOOK, material: field == "texture" ? "auto" : "plastic", [field]: value };
	}

	static blendLook(mode, texture, diceColor) {
		return { ...DiePictures.NEUTRAL_LOOK, material: "auto", texture, diceColor, textureComposite: mode };
	}

	static _yield() {
		return new Promise(resolve => setTimeout(resolve));
	}

	constructor({ startup, quality }) {
		this.startup = startup;
		this.quality = quality;
		this.box = null;
		//data url promises by key, from the least to the most recently used
		this._pictures = new Map();
		this._tiles = new Map();
		this._waiting = [];
		this._working = false;
		this._lists = 0;
		//three.js removes a shader program when its last material is disposed, and the next picture would compile it again
		//so we keep one material per program
		this._programs = new Map();
		this._gpu = null;
		this._canvas = null;
		this._download = Promise.resolve();
		this._shapes = new Map();
	}

	attach(box) {
		this.box = box;
		this._releasePrograms();
		this._release();
	}

	async render(dieType, look, { size = 128, face = null } = {}) {
		await this.startup;
		const box = this.box;
		if (!box.ready) return null;
		await box.ready;
		const factory = box.dicefactory;
		const appearance = this._resolve(factory, dieType, look);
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
			picture = this._schedule(() => this._make(job));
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

	//"picture" is not a registered role: the look is resolved like a role slot over the global look of the player
	_resolve(factory, dieType, look) {
		const roleContext = { picture: { player: look, customizable: true, userId: game.user.id } };
		return factory.getAppearanceForDice(DsnSettings.APPEARANCE(game.user), dieType, DsnSettings._roleNotation("picture"), roleContext);
	}

	async preview(container, dieType, look, { idleSpin = true } = {}) {
		await this.startup;
		if (!this.box?.ready) return null;
		await this.box.ready;
		const factory = this.box.dicefactory;
		const preview = new DiePreview(container, factory, { idleSpin });
		await preview.init();
		let disposed = false;
		let shown = Promise.resolve();
		const show = (type, next) => shown = shown.then(async () => {
			if (disposed) return;
			const appearance = this._resolve(factory, type, next ?? {});
			if (appearance.libraryDieId) await this._preloadLibraryDie(appearance);
			await preview.refresh(type, appearance, DiceLibrary.getLibraryForUser(game.user));
		}).catch(err => console.error(err));
		await show(dieType, look);
		return {
			update: (type = dieType, next = look) => {
				dieType = type;
				look = next;
				return show(type, next);
			},
			dispose: () => {
				if (disposed) return;
				disposed = true;
				preview.dispose();
			}
		};
	}

	tileKey(kind, id, size = DiePictures.TILE_SIZE) {
		const config = this.box?.config ?? {};
		return [kind, id, this._tileDie(kind, id), size, !!config.bumpMapping, !!config.advancedGlass].join("|");
	}

	_tileDie(kind, id) {
		return kind == "system" && this.box ? this.box.dicefactory.packPictureDie(id) : DiePictures.TILE_DIE;
	}

	cachedTile(kind, id, size) {
		const picture = this._tiles.get(this.tileKey(kind, id, size));
		return typeof picture == "string" ? picture : undefined;
	}

	static packageTile(kind, id) {
		DiePictures._packageTiles.add(`${kind}|${id}`);
	}

	_sheetTile(kind, id) {
		const sheet = TILE_SHEETS[kind];
		const index = sheet ? sheet.ids.indexOf(id) : -1;
		if (index < 0 || DiePictures._packageTiles.has(`${kind}|${id}`)) return null;
		return { url: `modules/dice-so-nice/images/tiles/${kind}.webp`, column: index % sheet.columns, row: Math.floor(index / sheet.columns), columns: sheet.columns, rows: Math.ceil(sheet.ids.length / sheet.columns) };
	}

	tilePicture({ kind, id, look, wait = null }) {
		const sheet = this._sheetTile(kind, id);
		if (sheet) return { sheet };
		const url = this.cachedTile(kind, id);
		if (url) return { url };
		return {
			draw: async signal => {
				if (wait) await wait(signal);
				return signal.aborted ? null : this.tile({ kind, id, look, signal });
			}
		};
	}

	tile({ kind, id, look, size = DiePictures.TILE_SIZE, signal }) {
		const box = this.box;
		if (!box?.ready) return Promise.resolve(null);
		const key = this.tileKey(kind, id, size);
		let job = this._tiles.get(key);
		if (typeof job == "string") {
			this._tiles.delete(key);
			this._tiles.set(key, job);
			return Promise.resolve(job);
		}
		if (!job) {
			const config = box.config;
			job = { kind, id, look, size, dieType: this._tileDie(kind, id), signals: new Set([signal]), quality: { realisticLighting: !!config.bumpMapping, advancedGlass: !!config.advancedGlass } };
			job.wanted = () => [...job.signals].some(signal => !signal.aborted);
			job.picture = this._schedule(() => this._makeTile(job), job.wanted).then(url => {
				if (this._tiles.get(key) !== job) return url;
				this._tiles.delete(key);
				if (url && !job.otherQuality) this._keepTile(key, url);
				return url;
			}, () => {
				if (this._tiles.get(key) === job) this._tiles.delete(key);
				return null;
			});
			this._tiles.set(key, job);
		}
		job.signals.add(signal);
		return job.picture;
	}

	_keepTile(key, url) {
		this._tiles.set(key, url);
		if (this._tiles.size <= DiePictures.TILE_CACHE_SIZE) return;
		for (const [oldest, picture] of this._tiles) {
			if (typeof picture != "string") continue;
			this._tiles.delete(oldest);
			return;
		}
	}

	openList() {
		this._lists++;
	}

	closeList() {
		this._lists = Math.max(0, this._lists - 1);
		if (!this._lists && !this._working) this._releasePrograms();
	}

	downloadPack(systemId) {
		const download = this._download.then(() => this._downloadPack(systemId));
		this._download = download.catch(() => null);
		return download;
	}

	async _downloadPack(systemId) {
		await this.startup;
		if (!this.box.ready) return;
		const quality = this.quality.get();
		await this.quality.set("high");
		let files;
		try {
			files = await this._packFiles(systemId);
		} finally {
			await this.quality.set(quality.temporary ? quality : null);
		}
		foundry.utils.saveDataToFile(DiePictures.zip(files), "application/zip", `${systemId}.zip`);
	}

	async _packFiles(systemId) {
		const factory = this.box.dicefactory;
		const tileDie = factory.packPictureDie(systemId);
		const made = [...factory.systems.get("standard").dice.keys()].filter(type => factory.packDie(type, systemId).makes);
		const look = { ...DiePictures.NEUTRAL_LOOK, system: systemId };
		const quality = { realisticLighting: !!this.box.config.bumpMapping, advancedGlass: !!this.box.config.advancedGlass };
		//an open settings window gives the factory the quality of its form, for its preview
		const shown = { realisticLighting: factory.realisticLighting, advancedGlass: factory.advancedGlass };
		const other = shown.realisticLighting !== quality.realisticLighting || shown.advancedGlass !== quality.advancedGlass;
		const use = values => {
			Object.assign(factory, values);
			factory.initializeMaterials();
		};
		if (other) use(quality);
		const files = [];
		try {
			for (const dieType of new Set([tileDie, ...made])) {
				const job = { kind: "system", id: systemId, look, dieType, size: DiePictures.PACK_SIZE, models: true, quality };
				const url = await this._schedule(() => this._makeTile(job));
				if (!url) continue;
				const data = Uint8Array.from(atob(url.split(",")[1]), char => char.charCodeAt(0));
				if (dieType == tileDie) files.push({ name: "picture.webp", data });
				if (made.includes(dieType)) files.push({ name: `${dieType}.webp`, data });
			}
		} finally {
			if (other) use(shown);
		}
		return files;
	}

	//a zip of stored entries: a webp is already compressed
	static zip(files) {
		const now = new Date();
		const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
		const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
		const encoder = new TextEncoder();
		const entries = [];
		const directory = [];
		let offset = 0;
		for (const { name, data } of files) {
			const path = encoder.encode(name);
			//version 2.0, utf-8 names, stored, time, date, crc, sizes, name length, no extra field
			const fields = [[20, 2], [0x800, 2], [0, 2], [time, 2], [date, 2], [DiePictures._crc32(data), 4], [data.length, 4], [data.length, 4], [path.length, 2], [0, 2]];
			entries.push(DiePictures._fields([[0x04034b50, 4], ...fields]), path, data);
			//made by version 2.0, no comment, disk 0, no attributes, then where the entry starts
			directory.push(DiePictures._fields([[0x02014b50, 4], [20, 2], ...fields, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), path);
			offset += 30 + path.length + data.length;
		}
		const size = directory.reduce((sum, part) => sum + part.length, 0);
		const end = DiePictures._fields([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]]);
		const parts = [...entries, ...directory, end];
		const zip = new Uint8Array(offset + size + end.length);
		let at = 0;
		for (const part of parts) {
			zip.set(part, at);
			at += part.length;
		}
		return zip;
	}

	static _fields(fields) {
		const bytes = new Uint8Array(fields.reduce((sum, [, length]) => sum + length, 0));
		const view = new DataView(bytes.buffer);
		let at = 0;
		for (const [value, length] of fields) {
			if (length == 2) view.setUint16(at, value, true);
			else view.setUint32(at, value, true);
			at += length;
		}
		return bytes;
	}

	static _crc32(bytes) {
		const table = DiePictures._crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
			for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
			return n;
		});
		let crc = 0xffffffff;
		for (const byte of bytes) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
		return (crc ^ 0xffffffff) >>> 0;
	}

	_schedule(run, wanted = null) {
		return new Promise((resolve, reject) => {
			this._waiting.push({ run, wanted, resolve, reject });
			this._work();
		});
	}

	async _work() {
		if (this._working) return;
		this._working = true;
		while (this._waiting.length) {
			const job = this._waiting.shift();
			if (job.wanted && !job.wanted()) {
				job.resolve(null);
				continue;
			}
			try {
				job.resolve(await job.run());
			} catch (error) {
				job.reject(error);
			}
		}
		this._working = false;
		if (!this._lists) this._releasePrograms();
	}

	async _onLastBox(make) {
		while (true) {
			const box = this.box;
			try {
				const url = await make(box);
				if (this.box === box) return url;
			} catch (error) {
				if (error === DiePictures.DROPPED) return null;
				if (this.box === box) throw error;
			}
		}
	}

	_make(job) {
		return this._onLastBox(box => this._draw(box, job));
	}

	_makeTile(job) {
		return this._onLastBox(async box => {
			await box.ready;
			const factory = box.dicefactory;
			if (!job.appearance) {
				job.value = Math.max(...factory.get(job.dieType).values);
				job.appearance = factory.getAppearanceForDice({ global: job.look }, job.dieType);
				job.appearance.firstVariant = true;
				//a look's blend mode is not kept by getAppearanceForDice
				if (job.look.textureComposite) job.appearance.textureComposite = job.look.textureComposite;
			}
			const asked = factory.getPresetBySystem(job.dieType, job.appearance.system);
			if (job.models && asked?.modelFile && !asked.modelLoaded) {
				asked.forgetFailure();
				await asked.loadModel(factory.loaderGLTF);
			}
			if (job.kind == "system" && asked?.modelFile && !asked.modelLoaded) return null;
			const diceobj = factory.resolvePreset(job.dieType, job.appearance);
			if (!diceobj.modelLoaded) await (diceobj.modelFile ? diceobj.loadModel(factory.loaderGLTF) : diceobj.loadTextures());
			return this._draw(box, job, job.wanted);
		});
	}

	async _draw(box, job, wanted = null) {
		await box.ready;
		const factory = box.dicefactory;
		const renderer = box.renderer;
		const gpu = this._resources(renderer);
		const quiet = async () => {
			if (!await this._whenQuiet(box, wanted)) throw DiePictures.DROPPED;
		};
		let reading;
		try {
			await quiet();
			job.otherQuality = factory.realisticLighting !== job.quality.realisticLighting || factory.advancedGlass !== job.quality.advancedGlass;
			const holder = await this._build(box, gpu, job);
			try {
				await DiePictures._yield();
				await quiet();
				await this._upload(renderer, gpu);
				await DiePictures._yield();
				await quiet();
				reading = this._render(renderer, gpu, job.size);
			} finally {
				gpu.scene.remove(holder);
			}
		} finally {
			this._freeMaterials(factory, renderer);
		}
		const pixels = await reading;
		//a lost context reads nothing
		if (!pixels.some((value, i) => i % 4 == 3 && value))
			throw new Error("[Dice So Nice] empty die picture");
		await quiet();
		return this._encode(pixels, job.size);
	}

	_whenQuiet(box, wanted) {
		return box.whenQuiet(() => {
			if (this.box !== box) throw new Error("[Dice So Nice] the dice box was rebuilt during a picture");
			return !wanted || wanted();
		});
	}

	async _build(box, gpu, job) {
		const { dieType, appearance, diceLibrary, value, size } = job;
		const factory = box.dicefactory;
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
		gpu.scene.add(holder);
		return holder;
	}

	//the shaders depend on the render target. a shader edited by a system or a material gets its edits on the second compile (ShaderUtils.applyDiceSoNiceShader)
	async _upload(renderer, gpu) {
		const target = renderer.getRenderTarget();
		let compiled;
		renderer.setRenderTarget(gpu.linear);
		try {
			DiceScene.initTextures(renderer, gpu.scene);
			renderer.compile(gpu.scene, gpu.camera);
			compiled = renderer.compileAsync(gpu.scene, gpu.camera);
		} finally {
			renderer.setRenderTarget(target);
		}
		await compiled;
	}

	_render(renderer, gpu, size) {
		gpu.linear.setSize(size, size);
		gpu.rgba.setSize(size, size);
		const target = renderer.getRenderTarget();
		renderer.getClearColor(gpu.clearColor);
		const clearAlpha = renderer.getClearAlpha();
		const bloom = game.dice3d.uniforms.globalBloom;
		const bloomValue = bloom.value;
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
		}
		const pixels = new Uint8Array(size * size * 4);
		return renderer.readRenderTargetPixelsAsync(gpu.rgba, 0, 0, size, size, pixels).then(() => pixels);
	}

	//a material of a look can contain tens of MB of textures, a grid of pictures must not keep them
	_freeMaterials(factory, renderer) {
		for (const material of factory.takeCachedMaterials("picture")) {
			const program = renderer.properties.get(material).currentProgram?.cacheKey;
			if (program && !this._programs.has(program)) this._programs.set(program, material);
			else material.dispose();
		}
	}

	_releasePrograms() {
		for (const material of this._programs.values()) material.dispose();
		this._programs.clear();
	}

	//a die of the player lying on the table with its highest number up, turned by yaw in degrees
	async lyingDie(factory, textureCache, dieType, yaw) {
		const appearance = factory.getAppearanceForDice(DsnSettings.APPEARANCE(game.user), dieType);
		if (appearance.libraryDieId) await this._preloadLibraryDie(appearance);
		const dicemesh = await factory.create(textureCache, dieType, appearance, DiceLibrary.getLibraryForUser(game.user));
		dicemesh.mixer?.update(0);
		const holder = new Group();
		holder.scale.setScalar(dicemesh.userData.modelScale ?? 1);
		holder.add(dicemesh);
		this._turn(holder, dicemesh, factory, dieType, appearance, Math.max(...factory.get(dieType).values), { yaw });
		return holder;
	}

	_turn(holder, dicemesh, factory, dieType, appearance, value, view = null) {
		const diceobj = factory.resolvePreset(dieType, appearance);
		const faceValue = DiePictures._shapeValue(factory.get(dieType), diceobj.shape, value);
		const faces = DiceShapeLibrary.faceNormals(diceobj.shape);
		const normal = faces?.find(face => face.value === faceValue)?.normal;
		view ??= DiePictures.VIEWS[!normal && diceobj.modelFile ? "model" : diceobj.shape] ?? DiePictures.VIEWS.default;
		const standard = diceobj.modelFile ? this._standardGeometry(factory, diceobj.shape) : null;
		const legacy = diceobj.modelFile ? null : this._legacySphere(factory, dicemesh, diceobj, appearance);
		if (!normal) return { view, standard, legacy };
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
		} else {
			//a 3D model is aligned on the standard die of its shape, with its numbers where the standard die has its labels
			const labelUp = this._labelUp(diceobj.modelFile ? standard : dicemesh.geometry, normal);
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
		return { view, baseline, standard, legacy };
	}

	//a die on another mesh is framed like the legacy die of its shape, so that all the pictures of a shape have the same size
	_legacySphere(factory, dicemesh, { shape, scale: typeScale, scaleModifier }, appearance) {
		const mesh = factory.resolveMesh(shape, appearance);
		const legacy = this._standardGeometry(factory, shape);
		if (!legacy || mesh === DiceMeshLibrary.get(shape, "legacy")) return null;
		const key = `${shape}|${mesh.name}`;
		if (!this._shapes.has(key)) {
			const own = factory.loadGeometry(shape, 100, mesh, typeScale / scaleModifier);
			own.computeBoundingSphere();
			this._shapes.set(key, own);
		}
		const geometry = dicemesh.geometry;
		if (!geometry.boundingSphere) geometry.computeBoundingSphere();
		const scale = geometry.boundingSphere.radius / this._shapes.get(key).boundingSphere.radius;
		const sphere = legacy.boundingSphere.clone();
		sphere.center.multiplyScalar(scale);
		sphere.radius *= scale;
		return { sphere, object: dicemesh };
	}

	_standardGeometry(factory, shape) {
		if (!this._shapes.has(shape)) {
			const geometry = DiceMeshLibrary.get(shape, "legacy") ? factory.loadGeometry(shape, 100) : null;
			geometry?.computeBoundingSphere();
			this._shapes.set(shape, geometry);
		}
		return this._shapes.get(shape);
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

	_frame(camera, holder, { view, baseline, standard, legacy }) {
		holder.updateWorldMatrix(true, true);
		const extent = new Sphere();
		const sphere = new Sphere();
		holder.traverse(object => {
			if (!object.isMesh || !object.geometry?.isBufferGeometry) return;
			const geometry = object.geometry;
			if (!standard) DicePreset.boundingSphere(geometry);
			else if (!geometry.boundingSphere) geometry.computeBoundingSphere();
			extent.union(sphere.copy(geometry.boundingSphere).applyMatrix4(object.matrixWorld));
		});
		const bounds = standard ? standard.boundingSphere.clone().applyMatrix4(holder.matrixWorld)
			: legacy ? legacy.sphere.clone().applyMatrix4(legacy.object.matrixWorld) : extent;
		extent.union(bounds);
		const elevation = MathUtils.degToRad(view.elevation);
		const distance = bounds.radius * 1.05 / Math.sin(MathUtils.degToRad(view.fov / 2));
		const back = new Vector3(0, Math.sin(elevation), Math.cos(elevation));
		const depth = distance - back.dot(sphere.center.subVectors(extent.center, bounds.center));
		camera.fov = view.fov;
		camera.position.copy(back).multiplyScalar(distance).add(bounds.center);
		camera.near = Math.max(depth - extent.radius * 1.05, distance / 100);
		camera.far = depth + extent.radius * 1.05;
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
