import { Mesh, Group, PlaneGeometry, ShadowMaterial, Box3, Sphere, Vector3, Quaternion, Euler } from 'three';
import { LEGACY_TO_METERS } from '../engine/SceneConstants.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceScene } from '../engine/DiceScene.js';
import { BlobShadows } from '../engine/BlobShadows.js';
import { TurnInertia } from './TurnInertia.js';

//showcase grid layout, drag orbit, idle float, lift under the pointer and die raycasting. With reduced motion it draws only when something moves
export class ShowcaseView {

	static EXTRA_DIE_TYPES = ["d3", "d5", "d7", "d14", "d16", "d24", "d30", "d1000", "d10000"];

	//at scale 1 a die fits a cell of 5 x 2 dice in 634 x 245 px
	static CELL_WIDTH = 634 / 5;
	static CELL_HEIGHT = 245 / 2;
	static NAME_HEIGHT = 22;

	//the row under an open die: the All dice button on its left, then cells wide enough for a name, in px
	static BACK_WIDTH = 112;
	static BAND_CELL = 52;
	static BAND_DIE = 56;
	static BAND_MARGIN = 6;
	static BAND_TILE_SIZE = 128;

	static START_ANGLE = 2.4;
	static DRAG_SPEED = 0.01;
	static LIFT = 0.06;
	static LIFT_TIME = 150;
	static FRAME_TIME = 1000 / 30;
	//the idle float: up and down in px at scale 1, and the turn in the screen plane in radians
	static FLOAT = 2.2;
	static SWAY = 0.06;

	static _presetIds = new WeakMap();
	static _nextPresetId = 0;
	static _rotation = new Quaternion();

	static dieTypes(diceFactory, { showExtraDice = false, dieTypes = null, ownLook = [] } = {}) {
		const hidden = diceFactory.getHiddenDieTypes();
		const roleTypes = Array.isArray(dieTypes) && dieTypes.length ? dieTypes : null;
		return [...diceFactory.systems.get("standard").dice.keys()].filter(type => !hidden.has(type)
			&& (!roleTypes || roleTypes.includes(type))
			&& (showExtraDice || ownLook.includes(type) || !ShowcaseView.EXTRA_DIE_TYPES.includes(type)));
	}

	static _grid(count, width, height) {
		let grid = { columns: 1, rows: 1, scale: 0 };
		for (let columns = 1; columns <= count; columns++) {
			const rows = Math.ceil(count / columns);
			const scale = Math.min(width / columns / ShowcaseView.CELL_WIDTH, (height / rows - ShowcaseView.NAME_HEIGHT) / ShowcaseView.CELL_HEIGHT);
			if (scale > grid.scale) grid = { columns, rows, scale };
		}
		return grid;
	}

	static _band(count, width, height) {
		const room = width - ShowcaseView.BACK_WIDTH - ShowcaseView.BAND_MARGIN;
		const rows = Math.ceil(count / Math.max(1, Math.floor(room / ShowcaseView.BAND_CELL)));
		const columns = Math.ceil(count / rows);
		const cell = room / columns;
		const scale = Math.min(cell / ShowcaseView.CELL_WIDTH, ShowcaseView.BAND_DIE / ShowcaseView.CELL_HEIGHT);
		const rowHeight = scale * ShowcaseView.CELL_HEIGHT + ShowcaseView.NAME_HEIGHT;
		const top = height - rows * rowHeight - ShowcaseView.BAND_MARGIN;
		return {
			columns,
			scale,
			cellWidth: cell * LEGACY_TO_METERS,
			cellHeight: rowHeight * LEGACY_TO_METERS,
			x: (ShowcaseView.BACK_WIDTH + cell / 2 - width / 2) * LEGACY_TO_METERS,
			z: (top + (rowHeight - ShowcaseView.NAME_HEIGHT) / 2 - height / 2) * LEGACY_TO_METERS,
			open: { scale: Math.min(width / ShowcaseView.CELL_WIDTH, top / ShowcaseView.CELL_HEIGHT), x: 0, z: (top - height) / 2 * LEGACY_TO_METERS },
			back: { x: ShowcaseView.BAND_MARGIN, y: top + rows * rowHeight / 2 }
		};
	}

	static _standsIn(preset) {
		return preset.failed;
	}

	static _presetId(preset) {
		if (!ShowcaseView._presetIds.has(preset)) ShowcaseView._presetIds.set(preset, ShowcaseView._nextPresetId++);
		return ShowcaseView._presetIds.get(preset);
	}

	//not Box3.setFromObject: it throws on the empty geometry of the root of a 3D model
	static _bounds(object) {
		const box = new Box3();
		const point = new Vector3();
		object.updateWorldMatrix(true, true);
		object.traverse(mesh => {
			const position = mesh.geometry?.isBufferGeometry && mesh.geometry.getAttribute("position");
			if (!position) return;
			for (let i = 0; i < position.count; i++) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
		});
		return box;
	}

	//one die per frame. not scheduler.yield: its continuations are called before the frames
	static _yield() {
		return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
	}

	//no setTimeout here, after a few in a row the browser makes each one wait 4 ms
	static _task() {
		return new Promise(resolve => {
			const { port1, port2 } = new MessageChannel();
			port1.onmessage = () => {
				port1.close();
				resolve();
			};
			port2.postMessage(null);
		});
	}

	constructor(diceScene, diceFactory) {
		this.diceScene = diceScene;
		this.dicefactory = diceFactory;

		this.showExtraDice = false;
		this.openType = null;
		this.diceList = [];
		this.deadDiceList = [];
		this.pane = null;
		this.tileSize = null;

		this.canDraw = () => true;
		this.freeMaterials = () => { };
		this.onDiceChanged = () => { };
		this.onTurnEnd = () => { };
		this._inertia = new TurnInertia();
		this.building = false;
		this._changed = false;
		this._layout = [];
		this._types = [];
		this._cells = null;
		this._open = null;
		this._openShown = null;
		this._orientation = new Quaternion().setFromEuler(new Euler(ShowcaseView.START_ANGLE / 4, ShowcaseView.START_ANGLE, ShowcaseView.START_ANGLE / 10));
		this._still = matchMedia("(prefers-reduced-motion: reduce)");
		this._waiting = new Set();
		this._config = null;
		this._temporary = false;
		this._request = 0;
		this._running = 0;
		this._stopped = false;
		this._hidden = false;
		this._pending = new Set();
		this._compiling = null;
		this._pinned = false;
		this._kept = new Map();
		this._lookKeys = new Set();
		this._formKeys = new Set();
		this._watched = new WeakMap();
		this._disposals = diceFactory.showcaseDisposals;
		this._looping = false;
		this._drawRequested = false;
		this._fadeIn = false;
		this._lastTick = 0;
		this._lastDraw = 0;
		this._pointer = null;
		this._pointerMoved = false;
		this._raised = new Set();
	}

	get busy() {
		return this._running > 0;
	}

	get types() {
		return this._types;
	}

	get largeDie() {
		return this._open?.object ?? null;
	}

	//clear showcase dice
	clearAll() {
		this.deadDiceList = this.deadDiceList.concat(this.diceList);
		if (this._open) this.deadDiceList.push(this._open.object);
		this.diceList = [];
		this._layout = [];
		this._types = [];
		this._open = null;
		this._openShown = null;
		this._kept.clear();
		this._waiting.clear();

		let dice;
		while (dice = this.deadDiceList.pop()) {
			this.diceScene.scene.remove(dice.parent.type == "Scene" ? dice : dice.parent);
		}

		if (this.pane) this.diceScene.scene.remove(this.pane);
		this.diceScene.animatedDiceDetected = false;
	}

	stop() {
		this._stopped = true;
		this._request++;
		this.building = false;
		this.canDraw = () => false;
		this._inertia.stop();
		this._looping = false;
		canvas.app.ticker.remove(this._tick, this);
	}

	async showcase(config) {
		this.clearAll();
		this.diceScene.container.style.opacity = 0;

		const display = this.diceScene.display;
		if (this.pane) this.diceScene.scene.remove(this.pane);
		if (this.diceScene.desk) this.diceScene.scene.remove(this.diceScene.desk);
		if (this.diceScene.light.castShadow) {

			let shadowplane = new ShadowMaterial();
			shadowplane.opacity = 0.5;
			shadowplane.depthWrite = false;

			this.pane = new Mesh(new PlaneGeometry(display.containerWidth * 2, display.containerHeight * 2, 1, 1), shadowplane);
			this.pane.receiveShadow = true;
			this.pane.rotation.x = -Math.PI / 2;
			this.pane.position.set(0, -0.001, 0);
			this.diceScene.scene.add(this.pane);
		}

		this._hidden = true;
		this._running++;
		try {
			await this.refresh(config, { together: true });
		} finally {
			const compiling = this._compiling;
			this._compiling = null;
			Promise.resolve(compiling).finally(() => {
				this._running--;
				this._hidden = false;
				this._fadeIn = true;
				this.requestDraw();
			});
		}
	}

	async refresh(config, { temporary = false, together = false } = {}) {
		const request = ++this._request;
		const factory = this.dicefactory;
		this._config = config;
		this._temporary = temporary;
		this._running++;
		this.building = true;
		const lookKeys = new Set();
		const waiting = new Set();
		const set = [];
		let done = false;
		try {
			if (this._disposals !== factory.showcaseDisposals) {
				this._disposals = factory.showcaseDisposals;
				for (const entry of this._layout) entry.key = null;
				if (this._open) this._open.key = null;
				this._kept.clear();
			}
			const presets = this._presets(config);
			const types = [...presets.keys()];
			const open = types.includes(this.openType) ? this.openType : null;
			if (types.join() !== this._types.join() || open !== this._openShown) this._arrange(types, open);
			const rowTileSize = this.tileSize = open || this._smallDice() ? ShowcaseView.BAND_TILE_SIZE : null;
			const roleNotation = DsnSettings._roleNotation(config.role);
			const dice = (open ? [open, ...types.filter(type => type !== open)] : types).map(type => ({ type, large: false }));
			if (open) dice.unshift({ type: open, large: true });
			for (const preset of presets.values()) {
				if (!preset.modelFile && !preset.modelLoaded) preset.loadTextures();
			}
			for (const { type, large } of dice) {
				const appearance = factory.getAppearanceForDice(config.appearance, type, roleNotation, config.roleContext ?? null);
				const preset = presets.get(type);
				if (preset.modelFile && !preset.modelLoaded) {
					waiting.add(type);
					this.watchModel(preset);
					this._wait(type, large);
					continue;
				}
				if (!preset.modelFile && !preset.modelLoaded) {
					await preset.loadTextures();
					if (request !== this._request) return;
				}
				const tileSize = large ? null : rowTileSize;
				const key = this._lookKey(type, appearance, preset, config.diceLibrary, tileSize);
				lookKeys.add(key).add(this._lookKey(type, appearance, preset, config.diceLibrary, tileSize ? null : ShowcaseView.BAND_TILE_SIZE));
				const shown = large ? this._open : this._layout.find(entry => entry.type === type);
				if (shown?.key === key) continue;
				let built = this._kept.get(key);
				this._kept.delete(key);
				if (!built) {
					if (temporary && !await this._quiet(request)) return;
					built = await this._build(type, appearance, preset, config.diceLibrary, tileSize);
					if (together) {
						set.push({ type, key, built, large });
						await ShowcaseView._task();
						if (request !== this._request) return;
						continue;
					}
					try {
						if (request !== this._request) return;
						await this.diceScene.prepare([built.object]);
						if (request !== this._request) return;
						await ShowcaseView._yield();
						if (request !== this._request) return;
					} finally {
						this._pending.delete(built.object);
					}
				}
				if (large) this._showOpen(type, key, built);
				else this._swap(type, key, built);
			}
			if (set.length) {
				this._compiling = this.diceScene.prepare(set.map(({ built }) => built.object));
				for (const { type, key, built, large } of set) {
					if (large) this._showOpen(type, key, built);
					else this._swap(type, key, built);
				}
			}
			done = true;
		} finally {
			for (const { built } of set) this._pending.delete(built.object);
			this._running--;
			if (request === this._request) {
				this.building = false;
				if (done) {
					this._lookKeys = lookKeys;
					this._waiting = waiting;
					if (!temporary) this._formKeys = lookKeys;
					this._forget();
				}
			}
			this.freeMaterials();
			if (request === this._request && this._changed && !this._stopped) {
				this._changed = false;
				this.onDiceChanged();
			}
		}
	}

	pin() {
		this._pinned = true;
	}

	unpin() {
		this._pinned = false;
		if (this.building) return;
		this._forget();
		this.freeMaterials();
	}

	_forget() {
		for (const key of this._kept.keys()) {
			if (!this._lookKeys.has(key) && !(this._pinned && this._formKeys.has(key))) this._kept.delete(key);
		}
	}

	_presets(config) {
		const factory = this.dicefactory;
		const roleNotation = DsnSettings._roleNotation(config.role);
		const types = ShowcaseView.dieTypes(factory, { showExtraDice: this.showExtraDice, dieTypes: config.dieTypes, ownLook: config.ownLook });
		return new Map(types.map(type => [type, factory.resolvePreset(type, factory.getAppearanceForDice(config.appearance, type, roleNotation, config.roleContext ?? null))]));
	}

	unloadedModels(config) {
		return new Set([...this._presets(config).values()].filter(preset => preset.modelFile && !preset.modelLoaded));
	}

	async _quiet(request) {
		return game.dice3d.box?.whenQuiet(() => request === this._request) ?? true;
	}

	collectMaterials(used) {
		const objects = [...this._layout, ...this._kept.values(), ...(this._open ? [this._open] : [])].map(entry => entry.object).concat([...this._pending]);
		for (const object of objects) {
			object.traverse(mesh => {
				if (mesh.isMesh) [mesh.material].flat().forEach(material => used.add(material));
			});
		}
		return used;
	}

	//faces of 128 px are as sharp as the 256 of the board up to a die drawn 128 px high, see DiePictures._build
	_smallDice() {
		return this._cells.scale * ShowcaseView.CELL_HEIGHT * this.diceScene.pixelRatio() <= ShowcaseView.BAND_TILE_SIZE;
	}

	//keyed on the look before the random colors of a theme, so a die on Fire is not built again when another die changes
	_lookKey(type, appearance, preset, diceLibrary, tileSize) {
		const libraryDie = this.dicefactory.findLibraryDie(appearance, diceLibrary);
		//namedSystem is left out: it changes nothing in what is built (its mesh does, and stays in the key)
		const { namedSystem, ...look } = appearance;
		return JSON.stringify([type, look, ShowcaseView._presetId(preset), ShowcaseView._standsIn(preset), libraryDie?.updatedAt ?? null, tileSize]);
	}

	async _build(type, appearance, preset, diceLibrary, tileSize) {
		const factory = this.dicefactory;
		if (ShowcaseView._standsIn(preset)) appearance = { ...appearance, system: "standard" };
		const dicemesh = await factory.create(this.diceScene.renderer.scopedTextureCache, type, appearance, diceLibrary || null, tileSize);
		let object = dicemesh;
		if (dicemesh.userData.modelScale) {
			object = new Group();
			object.scale.setScalar(dicemesh.userData.modelScale);
			object.add(dicemesh);
		}
		object.castShadow = this.diceScene.light.castShadow && DiceScene.castsShadow(dicemesh);
		object.userData = type;
		dicemesh.userData = type;
		this._pending.add(object);
		//cap oversized custom models at their base size in the showcase
		const modifier = factory.resolvePreset(type, appearance)?.scaleModifier || 1;
		return { object, spotScale: BlobShadows.scaleOf(dicemesh), shadow: DiceScene.castsShadow(dicemesh), unit: object.scale.clone(), normalize: modifier > 1 ? 1 / modifier : 1 };
	}

	watchModel(preset) {
		const loading = preset.loadModel(this.dicefactory.loaderGLTF);
		if (this._watched.get(preset) === loading) return;
		this._watched.set(preset, loading);
		loading.then(() => {
			if (!this._stopped) this.refresh(this._config, { temporary: this._temporary });
		});
	}

	_arrange(types, open) {
		const display = this.diceScene.display;
		const camera = this.diceScene.camera;
		const fromGrid = !this._openShown;
		this._types = types;
		this._openShown = open;
		if (this._open && this._open.type !== open) {
			this._remove(this._open);
			this._open = null;
		}
		if (open) {
			this._cells = ShowcaseView._band(types.length, display.currentWidth, display.currentHeight);
			camera.position.set(0, this.diceScene.cameraHeight.medium, 0);
			const index = fromGrid && !this._open ? this._layout.findIndex(entry => entry.type === open) : -1;
			if (index >= 0) this._open = this._layout.splice(index, 1)[0];
		} else {
			const grid = ShowcaseView._grid(types.length, display.currentWidth, display.currentHeight);
			grid.cellWidth = display.containerWidth / grid.columns;
			grid.cellHeight = display.containerHeight / grid.rows;
			grid.x = 0;
			grid.z = -ShowcaseView.NAME_HEIGHT * LEGACY_TO_METERS / 2;
			this._cells = grid;
			camera.position.set(display.containerWidth / 2 - grid.cellWidth / 2, this.diceScene.cameraHeight.medium, display.containerHeight / 2 - grid.cellHeight / 2);
		}
		camera.fov = 2 * Math.atan(display.containerHeight / (2 * camera.position.y)) * (180 / Math.PI);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();

		for (const entry of this._layout) {
			if (types.includes(entry.type)) this._place(entry);
			else this._remove(entry);
		}
		this._layout = this._layout.filter(entry => types.includes(entry.type));
		if (this._open) this._placeOpen(this._open);
		this._sort();
		this.diceScene.animatedDiceDetected = this._checkForAnimatedDice();
		this._changed = true;
		this._pointerMoved = true;
		this.requestDraw();
		this.onDiceChanged();
	}

	_cellCenter(type, target) {
		const { columns, cellWidth, cellHeight, x, z } = this._cells;
		const cell = this._types.indexOf(type);
		return target.set(x + (cell % columns) * cellWidth, 0, z + Math.floor(cell / columns) * cellHeight);
	}

	_place(entry) {
		const object = entry.object;
		object.scale.copy(entry.unit).multiplyScalar(this._cells.scale * entry.normalize);
		this._cellCenter(entry.type, object.position);
		this._rest(entry, this._cells.scale);
	}

	_rest(entry, scale) {
		const object = entry.object;
		const sphere = ShowcaseView._bounds(object).getBoundingSphere(new Sphere());
		entry.base = object.position.clone();
		entry.offset = sphere.center.sub(object.position);
		entry.radius = sphere.radius;
		entry.spot = BlobShadows.measure(object);
		entry.toCamera = this.diceScene.camera.position.clone().sub(object.position).multiplyScalar(ShowcaseView.LIFT);
		entry.float = ShowcaseView.FLOAT * scale * LEGACY_TO_METERS;
		this._pose(entry);
	}

	_pose(entry) {
		entry.object.position.copy(entry.base).addScaledVector(entry.toCamera, entry.lift * entry.lift * (3 - 2 * entry.lift));
		entry.object.quaternion.copy(this._orientation);
	}

	_swap(type, key, built) {
		const old = this._layout.find(entry => entry.type === type);
		const entry = { ...built, type, key, lift: old?.lift ?? 0, target: old?.target ?? 0 };
		entry.object.quaternion.copy(this._orientation);
		this._place(entry);
		if (old) {
			this._layout[this._layout.indexOf(old)] = entry;
			this._remove(old);
		} else {
			this._layout.push(entry);
		}
		this._sort();
		this.diceScene.scene.add(entry.object);
		this.diceScene.animatedDiceDetected = this._checkForAnimatedDice();
		this._changed = true;
		this._pointerMoved = true;
		this.requestDraw();
		if (this._waiting.has(type)) this.onDiceChanged();
	}

	_showOpen(type, key, built) {
		if (this._open) this._remove(this._open);
		this._open = { ...built, type, key, lift: 0, target: 0 };
		this._open.object.quaternion.copy(this._orientation);
		this._placeOpen(this._open);
		this.diceScene.scene.add(this._open.object);
		this.diceScene.animatedDiceDetected = this._checkForAnimatedDice();
		this._pointerMoved = true;
		this.requestDraw();
		if (this._waiting.has(type)) this.onDiceChanged();
	}

	_placeOpen(entry) {
		const { scale, x, z } = this._cells.open;
		entry.object.scale.copy(entry.unit).multiplyScalar(scale * entry.normalize);
		entry.object.position.set(x, 0, z);
		entry.lift = entry.target = 0;
		this._rest(entry, scale);
	}

	_wait(type, large) {
		const shown = large ? this._open : this._layout.find(entry => entry.type === type);
		if (!shown && this._waiting.has(type)) return;
		this._waiting.add(type);
		if (shown) {
			this._remove(shown);
			if (large) this._open = null;
			else this._layout.splice(this._layout.indexOf(shown), 1);
			this._sort();
			this.diceScene.animatedDiceDetected = this._checkForAnimatedDice();
			this.requestDraw();
		}
		this.onDiceChanged();
	}

	//in css pixels of the preview: the places of the dice whose 3D model loads
	placeholders() {
		const { currentWidth, currentHeight } = this.diceScene.display;
		const camera = this.diceScene.camera;
		const point = new Vector3();
		const place = (type, scale) => {
			point.project(camera);
			return { type, x: (point.x + 1) / 2 * currentWidth, y: (1 - point.y) / 2 * currentHeight, size: scale * ShowcaseView.CELL_HEIGHT };
		};
		const places = [];
		for (const type of this._waiting) {
			if (!this._types.includes(type)) continue;
			if (!this._layout.some(entry => entry.type === type)) {
				this._cellCenter(type, point);
				places.push(place(type, this._cells.scale));
			}
			if (type === this._openShown && !this._open) {
				point.set(this._cells.open.x, 0, this._cells.open.z);
				places.push({ ...place(type, this._cells.open.scale), large: true });
			}
		}
		return places;
	}

	_remove(entry) {
		this.diceScene.scene.remove(entry.object);
		if (entry.key) this._kept.set(entry.key, entry);
	}

	backAnchor() {
		return this._openShown ? this._cells.back : null;
	}

	_sort() {
		this._layout.sort((a, b) => this._types.indexOf(a.type) - this._types.indexOf(b.type));
		this.diceList = this._layout.map(entry => entry.object);
	}

	//in css pixels of the preview: the names of a row share one line, under its lowest die as it is when lifted and floating
	nameAnchors() {
		const { currentWidth, currentHeight } = this.diceScene.display;
		const camera = this.diceScene.camera;
		const corner = new Vector3();
		const anchors = this._types.map(type => {
			const center = this._cellCenter(type, corner).project(camera);
			const middle = (1 - center.y) / 2 * currentHeight;
			const anchor = { type, x: (center.x + 1) / 2 * currentWidth, y: middle + this._cells.scale * ShowcaseView.CELL_HEIGHT / 2 };
			const entry = this._layout.find(entry => entry.type === type);
			if (!entry) return anchor;
			entry.object.position.copy(entry.base);
			const box = ShowcaseView._bounds(entry.object);
			this._pose(entry);
			let bottom = -1;
			for (let i = 0; i < 8; i++) {
				corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
				bottom = Math.max(bottom, (1 - corner.y) / 2 * currentHeight);
			}
			anchor.y = middle + (bottom - middle) / (1 - ShowcaseView.LIFT) + ShowcaseView.FLOAT * this._cells.scale;
			return anchor;
		});
		const line = index => Math.floor(index / this._cells.columns);
		const lines = new Map();
		anchors.forEach((anchor, index) => lines.set(line(index), Math.max(lines.get(line(index)) ?? -Infinity, anchor.y)));
		anchors.forEach((anchor, index) => anchor.y = lines.get(line(index)));
		return anchors;
	}

	requestDraw() {
		this._drawRequested = true;
		this._updateLoop();
	}

	turn(dx, dy = 0, time = performance.now()) {
		this._inertia.drag(dx, dy, time);
		this._rotate(dx, dy);
	}

	grab() {
		if (this._inertia.spinning) this.onTurnEnd();
		this._inertia.stop();
	}

	letGo(time = performance.now()) {
		if (this._inertia.release(time)) this._updateLoop();
		else this.onTurnEnd();
	}

	_rotate(dx, dy) {
		const camera = this.diceScene.camera;
		const rotation = ShowcaseView._rotation;
		this._orientation.premultiply(rotation.setFromAxisAngle(new Vector3(0, 1, 0).applyQuaternion(camera.quaternion), dx * ShowcaseView.DRAG_SPEED));
		this._orientation.premultiply(rotation.setFromAxisAngle(new Vector3(1, 0, 0).applyQuaternion(camera.quaternion), dy * ShowcaseView.DRAG_SPEED));
		for (const entry of this._entries()) this._pose(entry);
		this.requestDraw();
	}

	//pointer in normalized device coordinates, null when it leaves the preview
	pointAt(pointer) {
		this._pointer = pointer;
		this._pointerMoved = true;
		this._updateLoop();
	}

	raise(types) {
		const raised = new Set(types);
		if (raised.size === this._raised.size && [...raised].every(type => this._raised.has(type))) return;
		this._raised = raised;
		this._pointerMoved = true;
		this._updateLoop();
	}

	_updateLoop() {
		const drawing = !this._hidden && this.canDraw();
		//a spin ends when the preview stops drawing, or the dice would jump by the rest of it when they show again
		if (!drawing && this._inertia.spinning) {
			this._inertia.stop();
			this.onTurnEnd();
		}
		const needed = drawing && (this._drawRequested || this._pointerMoved || this._inertia.spinning || this._lifting() || this.diceScene.animatedDiceDetected || this._floats());
		if (needed && !this._looping) {
			this._looping = true;
			this._lastTick = performance.now();
			canvas.app.ticker.add(this._tick, this);
		} else if (!needed && this._looping) {
			this._looping = false;
			canvas.app.ticker.remove(this._tick, this);
		}
	}

	_tick() {
		if (!this._hidden && this.canDraw()) {
			const now = performance.now();
			const delta = now - this._lastTick;
			this._lastTick = now;
			if (this._inertia.spinning) {
				const { dx, dy } = this._inertia.step(now);
				this._rotate(dx, dy);
				if (!this._inertia.spinning) this.onTurnEnd();
			}
			if (this._pointerMoved) this._findLifted();
			const lifted = this._stepLift(delta);
			const floats = this._floats();
			const frame = (floats || this.diceScene.animatedDiceDetected) && now - this._lastDraw >= ShowcaseView.FRAME_TIME - 4;
			if (this._drawRequested || lifted || frame) {
				this._drawRequested = false;
				this._lastDraw = now;
				if (floats) this._float(now);
				this._placeSpots();
				this.diceScene.renderScene();
				if (floats) for (const entry of this._entries()) this._pose(entry);
				if (this._fadeIn) {
					this._fadeIn = false;
					this.diceScene.container.style.opacity = "";
				}
			}
		}
		this._updateLoop();
	}

	_entries() {
		return this._open ? [...this._layout, this._open] : this._layout;
	}

	_placeSpots() {
		const spots = this.diceScene.blobShadows;
		if (!spots) return;
		const entries = this._entries();
		spots.begin(entries.length);
		for (const entry of entries) {
			if (!entry.shadow) continue;
			const position = entry.object.position;
			spots.place(position.x + entry.offset.x, position.z + entry.offset.z, entry.spot, position.y - entry.base.y, 1, entry.spotScale);
		}
		spots.end();
	}

	_floats() {
		return !this._still.matches && (this._layout.length > 0 || !!this._open);
	}

	_float(time) {
		const camera = this.diceScene.camera;
		const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
		const facing = new Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
		for (const entry of this._entries()) {
			const step = entry === this._open ? -1 : this._types.indexOf(entry.type);
			entry.object.position.addScaledVector(up, Math.sin(time / 900 + step * 1.7) * entry.float);
			entry.object.quaternion.premultiply(ShowcaseView._rotation.setFromAxisAngle(facing, Math.sin(time / 1500 + step) * ShowcaseView.SWAY));
		}
	}

	_findLifted() {
		this._pointerMoved = false;
		let lifted = null;
		if (this._pointer) {
			const ray = this.diceScene.raycaster;
			ray.setFromCamera(this._pointer, this.diceScene.camera);
			const center = new Vector3();
			let closest = Infinity;
			for (const entry of this._entries()) {
				const distance = ray.ray.distanceSqToPoint(center.copy(entry.object.position).add(entry.offset)) / (entry.radius * entry.radius);
				if (distance <= 1 && distance < closest) {
					closest = distance;
					lifted = entry;
				}
			}
		}
		for (const entry of this._entries()) entry.target = entry === lifted || this._raised.has(entry.type) ? 1 : 0;
		this.diceScene.container.classList.toggle("dsn-over-die", !!lifted && lifted !== this._open);
	}

	_stepLift(delta) {
		let moved = false;
		const step = delta / ShowcaseView.LIFT_TIME;
		for (const entry of this._entries()) {
			if (entry.lift === entry.target) continue;
			entry.lift = entry.target > entry.lift ? Math.min(entry.target, entry.lift + step) : Math.max(entry.target, entry.lift - step);
			this._pose(entry);
			moved = true;
		}
		return moved;
	}

	_lifting() {
		return this._entries().some(entry => entry.lift !== entry.target);
	}

	findRootObject(object) {
		if (object.hasOwnProperty("shape"))
			return object;
		else if (object.parent)
			return this.findRootObject(object.parent);
		else
			return null;
	}

	findShowcaseDie(pos) {
		this.diceScene.raycaster.setFromCamera(pos, this.diceScene.camera);
		const intersects = this.diceScene.raycaster.intersectObjects([...this.diceList, ...this.deadDiceList], true);
		if (intersects.length) {
			return intersects[0];
		}
		else
			return null;
	}

	_checkForAnimatedDice() {
		return [...this.diceList, this._open?.object].some(dicemesh => dicemesh && DiceScene.needsFrames(dicemesh));
	}
}
