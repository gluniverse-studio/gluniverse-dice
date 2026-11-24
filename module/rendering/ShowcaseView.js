import { Mesh, Group, PlaneGeometry, ShadowMaterial, Box3, Sphere, Vector3 } from 'three';
import { LEGACY_TO_METERS } from '../engine/SceneConstants.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceScene } from '../engine/DiceScene.js';

//showcase grid layout, drag spin, lift under the pointer and die raycasting. It draws only when something moves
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
	static ANIMATED_FRAME_TIME = 1000 / 30;

	static _presetIds = new WeakMap();
	static _nextPresetId = 0;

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

	//the standard die is shown while the model loads, or when the textures of the preset failed
	static _standsIn(preset) {
		return (preset.modelFile && !preset.modelLoaded) || preset.failed;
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

	//one die per frame. not scheduler.yield: its continuations run before the frames
	static _yield() {
		return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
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

		//false while another tab shows, the window is minimized or another window holds the renderer
		this.canDraw = () => true;
		this.freeMaterials = () => { };
		this.onDiceChanged = () => { };
		this.building = false;
		this._changed = false;
		this._layout = [];
		this._types = [];
		this._cells = null;
		//the open die, kept apart from the row: diceList keeps one die per type
		this._open = null;
		this._openShown = null;
		this._turn = ShowcaseView.START_ANGLE;
		this._config = null;
		this._temporary = false;
		this._request = 0;
		this._running = 0;
		this._stopped = false;
		this._hidden = false;
		//built dice not shown yet: their materials are in use
		this._pending = new Set();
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

	//a refresh, even a cancelled one, is still running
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
		this._looping = false;
		canvas.app.ticker.remove(this._tick, this);
	}

	async showcase(config) {
		this.clearAll();
		this.diceScene.container.style.opacity = 0;

		const display = this.diceScene.display;
		if (this.pane) this.diceScene.scene.remove(this.pane);
		if (this.diceScene.desk) this.diceScene.scene.remove(this.diceScene.desk);
		if (this.dicefactory.shadows) {

			let shadowplane = new ShadowMaterial();
			shadowplane.opacity = 0.5;
			shadowplane.depthWrite = false;

			this.pane = new Mesh(new PlaneGeometry(display.containerWidth * 2, display.containerHeight * 2, 1, 1), shadowplane);
			this.pane.receiveShadow = this.dicefactory.shadows;
			this.pane.rotation.x = -Math.PI / 2;
			this.pane.position.set(0, -0.001, 0);
			this.diceScene.scene.add(this.pane);
		}

		//the dice show together once all are built
		this._hidden = true;
		try {
			await this.refresh(config);
		} finally {
			this._hidden = false;
			this._fadeIn = true;
			this.requestDraw();
		}
	}

	//only the dice whose look changed are built again, one per frame. a newer call stops this one
	//temporary: a look shown for a moment, like a hover in a list. its dice are built only while the board is quiet
	async refresh(config, { temporary = false } = {}) {
		const request = ++this._request;
		const factory = this.dicefactory;
		this._config = config;
		this._temporary = temporary;
		this._running++;
		this.building = true;
		const lookKeys = new Set();
		let done = false;
		try {
			if (this._disposals !== factory.showcaseDisposals) {
				//another caller freed the materials of these dice: build them all again
				this._disposals = factory.showcaseDisposals;
				for (const entry of this._layout) entry.key = null;
				if (this._open) this._open.key = null;
				this._kept.clear();
			}
			const presets = this._presets(config);
			const types = [...presets.keys()];
			const open = types.includes(this.openType) ? this.openType : null;
			const rowTileSize = this.tileSize = open ? ShowcaseView.BAND_TILE_SIZE : null;
			if (types.join() !== this._types.join() || open !== this._openShown) this._arrange(types, open);
			const roleNotation = DsnSettings._roleNotation(config.role);
			const dice = (open ? [open, ...types.filter(type => type !== open)] : types).map(type => ({ type, large: false }));
			if (open) dice.unshift({ type: open, large: true });
			//load the textures of every die at once, the dice are still built one per frame
			for (const preset of presets.values()) {
				if (!preset.modelFile && !preset.modelLoaded) preset.loadTextures().catch(() => { });
			}
			for (const { type, large } of dice) {
				const appearance = factory.getAppearanceForDice(config.appearance, type, roleNotation, config.roleContext ?? null);
				const preset = presets.get(type);
				if (!preset.modelFile && !preset.modelLoaded) {
					await preset.loadTextures().catch(() => { });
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
					try {
						if (request !== this._request) return;
						await this._prepare(built.object);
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
			done = true;
		} finally {
			this._running--;
			if (request === this._request) {
				this.building = false;
				if (done) {
					this._lookKeys = lookKeys;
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

	//while pinned, the dice of the form's look stay built, so going back to it is instant
	pin() {
		this._pinned = true;
	}

	//a refresh still running does this cleanup when it ends
	unpin() {
		this._pinned = false;
		if (this.building) return;
		this._forget();
		this.freeMaterials();
	}

	//removed dice stay built only for the look shown, at both tile sizes: opening a die and going back builds nothing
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

	//keyed on the look before the random colors of a theme, so a die on Fire is not built again when another die changes
	_lookKey(type, appearance, preset, diceLibrary, tileSize) {
		const libraryDie = this.dicefactory.findLibraryDie(appearance, diceLibrary);
		return JSON.stringify([type, appearance, ShowcaseView._presetId(preset), ShowcaseView._standsIn(preset), libraryDie?.updatedAt ?? null, tileSize]);
	}

	async _build(type, appearance, preset, diceLibrary, tileSize) {
		const factory = this.dicefactory;
		if (ShowcaseView._standsIn(preset)) {
			if (preset.modelFile) this.watchModel(preset);
			appearance = { ...appearance, system: "standard" };
		}
		const dicemesh = await factory.create(this.diceScene.renderer.scopedTextureCache, type, appearance, diceLibrary || null, tileSize);
		let object = dicemesh;
		if (dicemesh.userData.modelScale) {
			object = new Group();
			object.scale.setScalar(dicemesh.userData.modelScale);
			object.add(dicemesh);
		}
		object.castShadow = factory.shadows;
		object.userData = type;
		dicemesh.userData = type;
		this._pending.add(object);
		//cap oversized custom models at their base size in the showcase
		const modifier = factory.getPresetBySystem(type, appearance.system)?.scaleModifier || 1;
		return { object, unit: object.scale.clone(), normalize: modifier > 1 ? 1 / modifier : 1 };
	}

	//refresh once the model has loaded or failed. the promise is kept, not a flag, so a new try is watched too
	watchModel(preset) {
		const loading = preset.loadModel(this.dicefactory.loaderGLTF);
		if (this._watched.get(preset) === loading) return;
		this._watched.set(preset, loading);
		loading.then(() => {
			if (!this._stopped) this.refresh(this._config, { temporary: this._temporary });
		});
	}

	//upload the textures and compile the shaders before the die shows, so its first frame is not slower than the others
	async _prepare(object) {
		const { renderer, camera, scene } = this.diceScene;
		const target = renderer.getRenderTarget();
		let compiled;
		//with a composer the dice are drawn in its target, and the shaders depend on it
		renderer.setRenderTarget(this.diceScene.finalComposer?.renderTarget1 ?? null);
		try {
			DiceScene.initTextures(renderer, object);
			//a shader edited by a system or a material gets its edits on the second compile, see ShaderUtils.applyDiceSoNiceShader
			renderer.compile(object, camera, scene);
			compiled = renderer.compileAsync(object, camera, scene);
		} finally {
			renderer.setRenderTarget(target);
		}
		await compiled;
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
			//the grid die has the same tile size as an open die: it becomes the open die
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
		//move the names now, not once the dice of the new layout are built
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
		const sphere = ShowcaseView._bounds(object).getBoundingSphere(new Sphere());
		entry.base = object.position.clone();
		entry.offset = sphere.center.sub(object.position);
		entry.radius = sphere.radius;
		entry.toCamera = this.diceScene.camera.position.clone().sub(object.position).multiplyScalar(ShowcaseView.LIFT);
		object.position.addScaledVector(entry.toCamera, entry.lift * entry.lift * (3 - 2 * entry.lift));
	}

	_swap(type, key, built) {
		const old = this._layout.find(entry => entry.type === type);
		const entry = { ...built, type, key, lift: old?.lift ?? 0, target: old?.target ?? 0 };
		entry.object.rotation.set(this._turn / 4, this._turn, this._turn / 10);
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
	}

	_showOpen(type, key, built) {
		if (this._open) this._remove(this._open);
		this._open = { ...built, type, key, lift: 0, target: 0 };
		this._open.object.rotation.set(this._turn / 4, this._turn, this._turn / 10);
		this._placeOpen(this._open);
		this.diceScene.scene.add(this._open.object);
		this.diceScene.animatedDiceDetected = this._checkForAnimatedDice();
		this.requestDraw();
	}

	_placeOpen(entry) {
		const { scale, x, z } = this._cells.open;
		entry.object.scale.copy(entry.unit).multiplyScalar(scale * entry.normalize);
		entry.object.position.set(x, 0, z);
		entry.lift = entry.target = 0;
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

	//in css pixels of the preview: each name goes under its die as it is when lifted
	nameAnchors() {
		const { currentWidth, currentHeight } = this.diceScene.display;
		const camera = this.diceScene.camera;
		const corner = new Vector3();
		return this._types.map(type => {
			const object = this._layout.find(entry => entry.type === type)?.object;
			if (!object) {
				const center = this._cellCenter(type, corner).project(camera);
				return { type, x: (center.x + 1) / 2 * currentWidth, y: (1 - center.y) / 2 * currentHeight + this._cells.scale * ShowcaseView.CELL_HEIGHT / 2 };
			}
			const box = ShowcaseView._bounds(object);
			let bottom = -1;
			for (let i = 0; i < 8; i++) {
				corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
				bottom = Math.max(bottom, (1 - corner.y) / 2);
			}
			const center = corner.copy(object.position).project(camera);
			const middle = (1 - center.y) / 2;
			return {
				type,
				x: (center.x + 1) / 2 * currentWidth,
				y: (middle + (bottom - middle) / (1 - ShowcaseView.LIFT)) * currentHeight
			};
		});
	}

	requestDraw() {
		this._drawRequested = true;
		this._updateLoop();
	}

	turn(dx) {
		const angle = dx * ShowcaseView.DRAG_SPEED;
		this._turn += angle;
		for (const object of this._open ? [...this.diceList, this._open.object] : this.diceList) {
			object.rotation.y += angle;
			object.rotation.x += angle / 4;
			object.rotation.z += angle / 10;
		}
		this.requestDraw();
	}

	//pointer in normalized device coordinates, null when it leaves the preview
	pointAt(pointer) {
		this._pointer = pointer;
		this._pointerMoved = true;
		this._updateLoop();
	}

	//lift the dice of these types too, as if they were under the pointer
	raise(types) {
		const raised = new Set(types);
		if (raised.size === this._raised.size && [...raised].every(type => this._raised.has(type))) return;
		this._raised = raised;
		this._pointerMoved = true;
		this._updateLoop();
	}

	_updateLoop() {
		const needed = !this._hidden && this.canDraw() && (this._drawRequested || this._pointerMoved || this._lifting() || this.diceScene.animatedDiceDetected);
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
			if (this._pointerMoved) this._findLifted();
			const lifted = this._stepLift(delta);
			const animatedFrame = this.diceScene.animatedDiceDetected && now - this._lastDraw >= ShowcaseView.ANIMATED_FRAME_TIME - 4;
			if (this._drawRequested || lifted || animatedFrame) {
				this._drawRequested = false;
				this._lastDraw = now;
				this.diceScene.renderScene();
				if (this._fadeIn) {
					this._fadeIn = false;
					this.diceScene.container.style.opacity = "";
				}
			}
		}
		this._updateLoop();
	}

	//bounding spheres are enough for the lift, the click keeps the exact raycast
	_findLifted() {
		this._pointerMoved = false;
		let lifted = null;
		if (this._pointer) {
			const ray = this.diceScene.raycaster;
			ray.setFromCamera(this._pointer, this.diceScene.camera);
			const center = new Vector3();
			let closest = Infinity;
			for (const entry of this._layout) {
				const distance = ray.ray.distanceSqToPoint(center.copy(entry.object.position).add(entry.offset)) / (entry.radius * entry.radius);
				if (distance <= 1 && distance < closest) {
					closest = distance;
					lifted = entry;
				}
			}
		}
		for (const entry of this._layout) entry.target = entry === lifted || this._raised.has(entry.type) ? 1 : 0;
		this.diceScene.container.classList.toggle("dsn-over-die", !!lifted);
	}

	_stepLift(delta) {
		let moved = false;
		const step = delta / ShowcaseView.LIFT_TIME;
		for (const entry of this._layout) {
			if (entry.lift === entry.target) continue;
			entry.lift = entry.target > entry.lift ? Math.min(entry.target, entry.lift + step) : Math.max(entry.target, entry.lift - step);
			const eased = entry.lift * entry.lift * (3 - 2 * entry.lift);
			entry.object.position.copy(entry.base).addScaledVector(entry.toCamera, eased);
			moved = true;
		}
		return moved;
	}

	_lifting() {
		return this._layout.some(entry => entry.lift !== entry.target);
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
