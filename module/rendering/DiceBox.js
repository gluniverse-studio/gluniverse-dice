import { DiceScene } from '../engine/DiceScene.js';
import { DiceFactory } from '../engine/DiceFactory.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceSFXManager } from '../sfx/DiceSFXManager.js';
import { DiceSystem } from '../DiceSystem.js';
import { DiceEvents } from '../engine/DiceEvents.js';
import { InputHandler } from '../interaction/InputHandler.js';
import { PersistentDiceManager } from '../interaction/PersistentDiceManager.js';
import { SpawnLayout } from '../interaction/SpawnLayout.js';
import { SoundManager } from '../engine/SoundManager.js';
import { ThrowEngine } from '../engine/ThrowEngine.js';
import { BlobShadows } from '../engine/BlobShadows.js';
import { Utils } from '../Utils.js';
import { ShaderUtils } from '../engine/ShaderUtils.js';
import { DiceOutlines } from './DiceOutlines.js';
import { RollArea } from '../engine/RollArea.js';
import { WindowFrames } from './WindowFrames.js';
import Stats from 'stats-gl';

import {
	Color,
	SRGBColorSpace,
	Vector3
} from 'three';


export class DiceBox {

	//in ms: the physics only says once per frame whether a die moves
	static MOVING_TIME = 250;
	static QUIET_POLL = 100;
	//the dice on the table and the dice held before a throw play faster than real time
	static LIVE_SPEED = 1.5;
	static SETTLED_TIME = 1000;
	//in world units: far above the rounding of a place read as a part of the roll area and put back
	static PLACE_EPSILON = 1e-9;
	static _reaches = new WeakMap();

	constructor(element_container, dice_factory, config) {
		this.container = element_container;
		this.dicefactory = dice_factory;
		this.config = config;
		this.diceScene = null;
		this.throwEngine = null;
		this.persistentDiceManager = null;
		this.inputHandler = null;
		this.isVisible = false;
		this._preparingThrow = false;
		this.last_time = 0;
		this.last_frame = 0;
		this.allowInteractivity = false;

		this.outlines = null;

		this.immersiveDarkness = true;

		this.showExtraDice = false;

		this.fadingDice = [];
		this._disappearing = null;
		this._physicsMovedAt = -Infinity;
		this._framesWanted = 0;
		this._drawUntil = 0;

		this.cachedRendererStats = null;
		this._lastStatsCacheTime = 0;

		this.soundManager = new SoundManager(this);

		this.layers = {
			dice: 0,
			bloom: 1
		};

		this.debugMode = false;
		this.initialized = false;
		this.ready = null;

		this.tabletopObjects = null;

		this.throwWatch = null;
		this._throwFrames = null;

		this._particles = null;
		this._particlesShown = false;
		this._lastParticleUpdate = 0;

		this._userLookWanted = false;
		this._userLookBuild = null;

		this._heldRollArea = null;
		this._packedDice = new WeakSet();

		this._setView(element_container.ownerDocument.defaultView);
	}

	//the board is drawn on the frames of its browser window: foundry's ticker in the page, the window's own frames in the tray's window
	_setView(view) {
		this.view = view;
		this.frames = view === window ? null : new WindowFrames(view, () => this.animateThrow());
	}

	useView(view) {
		const looping = this._stopLoop();
		this._setView(view);
		if (looping) this._runLoop();
	}

	//getters delegating to DiceScene
	get scene() { return this.diceScene?.scene; }
	get camera() { return this.diceScene?.camera; }
	get renderer() { return this.diceScene?.renderer; }
	get light() { return this.diceScene?.light; }
	get light_amb() { return this.diceScene?.light_amb; }
	get desk() { return this.diceScene?.desk; }
	get display() { return this.diceScene?.display; }
	get clock() { return this.diceScene?.clock; }
	get raycaster() { return this.diceScene?.raycaster; }
	get anisotropy() { return this.diceScene?.anisotropy ?? 1; }
	get cameraHeight() { return this.diceScene?.cameraHeight; }

	//getters delegating to ThrowEngine
	get running() { return this.throwEngine ? this.throwEngine.running : false; }
	get rolling() { return this.throwEngine ? this.throwEngine.rolling : false; }

	//getters delegating to PersistentDiceManager
	get persistentDiceList() {
		return this.persistentDiceManager ? this.persistentDiceManager.persistentDiceList : [];
	}

	get selectedPersistentDiceIds() {
		return this.persistentDiceManager ? this.persistentDiceManager.selectedPersistentDiceIds : new Set();
	}

	get persistentDiceVisibility() {
		return this.persistentDiceManager ? this.persistentDiceManager.persistentDiceVisibility : "all";
	}

	get keepsCanvas() {
		return this.persistentDiceList.length > 0 || !!this.tabletopObjects?.hasPersistent() || !!this.rollAreaTray?.keepsCanvas;
	}

	get keepsFrames() {
		return !!this.tabletopObjects?.keepsFrames() || !!this.rollAreaTray?.keepsFrames;
	}

	get diceAnimating() {
		if (!this.throwEngine) return false;
		const mouse = this.inputHandler?.mouse;
		const starting = DiceSFXManager.starting;
		return !!(this._preparingThrow || this.throwEngine.running || (this.throwEngine.rolling && !starting.length) || this.animationQueue?.arriving
			|| DiceSFXManager.renderQueue.length || starting.some(entry => entry.draws) || this.fadingDice.length || this._particlesLive()
			|| mouse?.constraintDown || mouse?.preRoll
			|| performance.now() - this._physicsMovedAt < DiceBox.MOVING_TIME
			|| this.persistentDiceList.some(mesh => mesh.userData?.lockedBy && mesh.userData.lockedBy !== game.user?.id));
	}

	get pictureChanging() {
		const mouse = this.inputHandler?.mouse;
		return this._framesWanted > 0 || this.diceScene.animatedDiceDetected
			|| this.outlines.size > 0
			|| DiceSFXManager.starting.length > 0 || mouse?.pendingThrowDice.length > 0
			|| this.diceAnimating || performance.now() < this._drawUntil;
	}

	//two frames because a new material gets the shader edits of a system on its second draw
	//and we keep drawing for a short time because a package can change a die just after the event
	requestDraw() {
		this._framesWanted = 2;
		this._drawUntil = performance.now() + DiceBox.MOVING_TIME;
	}

	async whenQuiet(wanted = () => true) {
		while (true) {
			if (!wanted()) return false;
			if (!this.diceAnimating) return true;
			await new Promise(resolve => setTimeout(resolve, DiceBox.QUIET_POLL));
		}
	}

	//getters for SFX duck-typing contract (SFX subclasses access box.volume, box.shadows, box.muteSoundSecretRolls)
	get volume() { return this.soundManager.sounds ? this.soundManager.volume : 0; }
	get shadows() { return !!this.light?.castShadow; }
	get muteSoundSecretRolls() { return this.soundManager.muteSoundSecretRolls; }

	initialize() {
		this.ready = new Promise(async resolve => {
			this.soundManager.update({
				sounds: this.config.sounds,
				volume: this.config.soundsVolume,
				soundsSurface: this.config.soundsSurface,
				muteSoundSecretRolls: this.config.muteSoundSecretRolls
			});

			this.showExtraDice = this.config.showExtraDice;
			this.allowInteractivity = this.config.boxType == "board" && game.settings.get("dice-so-nice", "allowInteractivity");
			this.persistentDiceEnabled = this.allowInteractivity && game.settings.get("dice-so-nice", "persistentDice");

			this.dicefactory.setQualitySettings(this.config);
			this.immersiveDarkness = this.config.immersiveDarkness;

			this.diceScene = new DiceScene(this.container, this.dicefactory, {
				rendererCacheKey: this.config.boxType,
				dimensions: this.config.dimensions,
				scale: this.config.scale,
				autoscale: this.config.autoscale
			});
			await this.diceScene.initialize();
			this.outlines = new DiceOutlines(this.diceScene);
			this.followSceneLight();

			// disable auto-reset so stats accumulate across bloom passes per frame
			if (this.renderer) this.renderer.info.autoReset = false;

			//DiceScene computed display.scale during init - push it to the factory
			this.dicefactory.setScale(this.display.scale);

			this.stats = null;
			if (this.debugMode && this.config.boxType == "board") {
				this.stats = new Stats({
					trackGPU: true,
					trackHz: true,
					trackCPT: true,
					logsPerSecond: 4,
					graphsPerSecond: 30,
					samplesLog: 40,
					samplesGraph: 10,
					precision: 2,
					horizontal: true,
					minimal: false,
					mode: 0
				});
				document.body.appendChild( this.stats.dom );
				this.stats.init(this.renderer);
			}

			//post-processing (board only, realistic lighting)
			if (this.config.boxType == "board") {
				this.setupPostProcessing();
				//the maps of the materials made during the loss are drawn by restore listeners added after this one (NormalMapPass._whenDrawable), so we redraw in a timeout
				this.renderer.domElement.addEventListener("webglcontextrestored", () => setTimeout(() => this._redraw()));
			}

			if (this.config.boxType == "board") {
				this.physicsWorker = this.dicefactory.physicsWorker;

				await this.physicsWorker.exec('init', {
					muteSoundSecretRolls: this.muteSoundSecretRolls,
					height: this.display.containerHeight,
					width: this.display.containerWidth,
					margin: this.display.containerMargin
				});

				this._setRollShape(this.config.dimensions.shape);

				this.physicsWorker.off('hit');
				this.physicsWorker.on('hit', (hit) => {
					if (hit.sound) this.soundManager.eventCollide(hit.sound);
					if (!hit.position) return;
					const event = DiceEvents.hit(hit, this.persistentDiceManager._buildMeshByIdMap());
					if (event) this.persistentDiceManager.playHandHit(event);
				});

				this.persistentDiceManager = new PersistentDiceManager(this.diceScene, this.physicsWorker, this.dicefactory, this.soundManager);
				this.persistentDiceManager.persistentDiceVisibility = this.config.visibility || "all";
				this.persistentDiceManager.sfxContext = this;
				this.persistentDiceManager.onSelectionChanged = () => this.updateSelectionOutlines();
				this.persistentDiceManager.onRemoteThrowReplayed = () => this.updateSelectionOutlines();

				this.throwEngine = new ThrowEngine(this.diceScene, this.physicsWorker, this.dicefactory, this.soundManager);
				this.throwEngine.sfxContext = this;
				this.throwEngine.persistentDiceManager = this.persistentDiceManager;
				this.throwEngine.persistentDiceList = this.persistentDiceManager.persistentDiceList;
				this.throwEngine.onClearAll = () => this.clearAll();

				this.persistentDiceManager.setThrowEngine(this.throwEngine);

				this.inputHandler = new InputHandler(this.diceScene, this.physicsWorker, this.persistentDiceManager, this.throwEngine);
				this.inputHandler._isVisibleFn = () => this.isVisible;
				this.inputHandler.onPersistentEvent = (type, data) => {
					if (this.persistentDiceManager.onPersistentEvent) this.persistentDiceManager.onPersistentEvent(type, data);
				};
				this.inputHandler.onSelectionChanged = () => this.updateSelectionOutlines();
				this.inputHandler.onDiceClicked = (root, pos) => {
					this.requestDraw();
					DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.CLICK, root, { position: pos });
				};
				this.inputHandler.pickObject = (raycaster) => this.tabletopObjects?.pick(raycaster) ?? null;
				this.inputHandler.onObjectClicked = (object, pos) => {
					this.requestDraw();
					this.tabletopObjects.click(object, pos);
				};

				let globalAnimationSpeed = game.settings.get("dice-so-nice", "globalAnimationSpeed");
				if (globalAnimationSpeed === "0")
					this.throwEngine.speed = this.config.speed;
				else
					this.throwEngine.speed = parseInt(globalAnimationSpeed, 10);
				this.throwEngine.throwingForce = this.config.throwingForce;
			}
			this.initialized = true;
			this.applyHeldRollArea();
			resolve();
		});
		return this.ready;
	}

	setScene(dimensions) {
		this.diceScene.setScene(dimensions);
		if (this.config.boxType == "board") {
			this.setupPostProcessing();
		}
	}

	setupPostProcessing() {
		this.diceScene.setupBloomPipeline();
		if (!this.diceScene.finalComposer) return;

		//drawn straight to the canvas, transparent things would be blended after the tone mapping, so they would not look the same
		if (!this.dicefactory.glow && this.dicefactory.aa == "none")
			this.diceScene.drawsDirect = () => !DiceSFXManager.renderQueue.length && !this.fadingDice.length && !this._seeThrough();
	}

	async update(config) {
		if (!this.initialized) return;
		this.showExtraDice = config.showExtraDice;
		if (config.visibility) this.applyVisibility(config.visibility);

		this.soundManager.update({
			muteSoundSecretRolls: config.muteSoundSecretRolls,
			sounds: config.sounds,
			volume: config.soundsVolume,
			soundsSurface: config.soundsSurface
		});

		this.diceScene.updateScale(config.scale, config.autoscale);
		if (this.config.boxType == "board") {
			this.dicefactory.setScale(this.display.scale);
		}
		this.tabletopObjects?.layout();

		this.dicefactory.setQualitySettings(config);

		if (this.throwEngine) {
			let globalAnimationSpeed = game.settings.get("dice-so-nice", "globalAnimationSpeed");
			if (globalAnimationSpeed === "0")
				this.throwEngine.speed = parseInt(config.speed, 10);
			else
				this.throwEngine.speed = parseInt(globalAnimationSpeed, 10);
		}

		this.diceScene.updateRenderSettings();
		if (this.throwEngine) {
			for (const dicemesh of [...this.throwEngine.diceList, ...this.throwEngine.deadDiceList, ...this.persistentDiceList]) {
				dicemesh.castShadow = this.light.castShadow && DiceScene.castsShadow(dicemesh);
				dicemesh.receiveShadow = this.light.castShadow;
			}
		}

		await this.dicefactory.preloadPresets(true, null, config.appearance);

		if (this.throwEngine) this.throwEngine.throwingForce = config.throwingForce;
		this.immersiveDarkness = config.immersiveDarkness;
		this.scene.traverse(object => {
			if (object.type === 'Mesh') object.material.needsUpdate = true;
		});
		this.followSceneLight();
		this.requestDraw();
	}

	followSceneLight(onScene = true) {
		if (!this.diceScene) return;
		const light = this._sceneLight(onScene);
		const held = this.diceScene.sceneLight;
		const changed = light ? !held || light.darkness !== held.darkness || !light.color.equals(held.color) : !!held;
		this.diceScene.setSceneLight(light);
		if (changed) this._redraw();
	}

	_redraw() {
		if (!this.initialized || !this.isVisible) return;
		if (this._looping()) {
			this.requestDraw();
		} else {
			//the dice left on the board after a throw are not drawn by the loop
			//not through this.renderScene: its frame events would get the idle time as delta
			this.renderer.info.reset();
			this._placeTrayDice();
			this.diceScene.renderScene();
		}
	}

	_sceneLight(onScene) {
		const environment = canvas.environment;
		if (!onScene || !this.immersiveDarkness || !canvas.scene || !environment?.colors.ambientDaylight) return null;
		const darkness = environment.darknessLevel ?? 0;
		const day = environment.colors.ambientDaylight.rgb;
		const night = environment.colors.ambientDarkness.rgb;
		const color = new Color().setRGB(...day.map((value, i) => value + (night[i] - value) * darkness), SRGBColorSpace);
		const { base, dark, cycle } = canvas.scene.environment;
		const darkHue = cycle && dark.intensity > 0;
		if (base.intensity > 0 || darkHue) {
			const hue = new Color().setHSL(base.intensity > 0 ? base.hue : dark.hue, 1, 0.5, SRGBColorSpace);
			if (base.intensity > 0 && darkHue) hue.lerp(new Color().setHSL(dark.hue, 1, 0.5, SRGBColorSpace), darkness);
			const strength = cycle ? base.intensity ** 2 + (dark.intensity ** 2 - base.intensity ** 2) * darkness : base.intensity ** 2;
			color.multiply(new Color(1, 1, 1).lerp(hue, strength));
		}
		return { darkness, color };
	}

	//the dice of a throw rest where it was recorded: a change of the roll area waits for its end
	changeRollArea(dimensions) {
		if (!this.initialized || this._preparingThrow || this.throwEngine.rolling) {
			this._heldRollArea = dimensions;
			return;
		}
		this._heldRollArea = null;
		const dice = this._lyingDice();
		const before = dice.map(mesh => {
			const { x, z } = mesh.parent.position;
			return { x, z, place: this.diceScene.worldToArea(x, z), depth: this.diceScene.depthInArea(x, z) };
		});
		this.updateBoundaries(dimensions);
		if (dice.length) this._layDice(dice, before);
		this._redraw();
	}

	applyHeldRollArea() {
		if (this._heldRollArea) this.changeRollArea(this._heldRollArea);
	}

	_lyingDice() {
		const held = this.inputHandler.mouse.constrainedEphemeral;
		const dice = new Set([...this.throwEngine.diceList, ...this.throwEngine.deadDiceList, ...this.persistentDiceList]);
		return [...dice].filter(mesh => mesh.parent && mesh !== held && !mesh.userData.constrained && !mesh.userData.lockedBy);
	}

	_layDice(dice, before) {
		const scene = this.diceScene;
		const reaches = dice.map(mesh => DiceBox._reach(mesh));
		//a die lying against a wall is closer to it than its reach: it must not hop away from it
		const targets = before.map(({ place, depth }, i) => {
			const { x, z } = scene.areaToWorld(place);
			return scene.clampDie(dice[i], x, z, depth < 0 ? reaches[i] : Math.min(reaches[i], depth));
		});
		const gap = (a, b, i, j) => Math.hypot(a.x - b.x, a.z - b.z) - reaches[i] - reaches[j];
		//dice side by side can be closer than their reaches: only the dice the change brings closer, or that an earlier change left on others, are laid out again
		const crowded = new Set();
		for (let i = 0; i < dice.length; i++) {
			for (let j = i + 1; j < dice.length; j++) {
				const after = gap(targets[i], targets[j], i, j);
				const packed = this._packedDice.has(dice[i]) || this._packedDice.has(dice[j]);
				if (after < 0 && (packed || after < gap(before[i], before[j], i, j) - DiceBox.PLACE_EPSILON)) crowded.add(i).add(j);
			}
		}
		const places = targets.map((target, i) => crowded.has(i) ? null : target);
		if (crowded.size) {
			//the grid of the spawn layout over the whole area, half a die apart so a free place can be found between dice
			const walls = scene._areaWalls();
			const size = Math.max(...reaches);
			const spread = Math.max(1, size / (SpawnLayout.COL_SPACING * (walls.right - walls.left)), size / (SpawnLayout.ROW_SPACING * (walls.bottom - walls.top)));
			const side = Math.ceil(1 / (Math.min(SpawnLayout.COL_SPACING, SpawnLayout.ROW_SPACING) * spread)) + 1;
			const cells = Array.from({ length: side * side }, (_, k) => scene.areaToWorld(SpawnLayout.computeSpawnPosition(k, side * side, "center", spread)));
			for (const i of crowded) {
				const inside = scene.insetArea(reaches[i]);
				const spots = cells.map(cell => {
					const [x, z] = RollArea.clamp(inside, cell.x, cell.z);
					return { x, z };
				});
				let nearest = targets[i], nearestDistance = Infinity;
				for (const point of [targets[i], ...spots]) {
					if (places.some((other, j) => other && gap(point, other, i, j) < 0)) continue;
					const distance = Math.hypot(point.x - targets[i].x, point.z - targets[i].z);
					if (distance < nearestDistance) {
						nearest = point;
						nearestDistance = distance;
					}
				}
				places[i] = nearest;
				if (nearestDistance === Infinity) this._packedDice.add(dice[i]);
				else this._packedDice.delete(dice[i]);
			}
		}
		const updates = dice.map((mesh, i) => {
			const container = mesh.parent;
			container.position.x = places[i].x;
			container.position.z = places[i].z;
			return { id: mesh.id, position: { x: places[i].x, y: container.position.y, z: places[i].z } };
		});
		this.physicsWorker.exec("setBodyPositions", { updates });
	}

	//how far a die lying on the table reaches around its center as it lies, a fifth less than its radius for a d6 lying flat
	static _reach(dicemesh) {
		const container = dicemesh.parent;
		const kept = DiceBox._reaches.get(dicemesh);
		if (kept?.body.equals(container.quaternion) && kept.mesh.equals(dicemesh.quaternion)) return kept.reach;
		container.updateWorldMatrix(true, true);
		const center = new Vector3().setFromMatrixPosition(container.matrixWorld);
		const point = new Vector3();
		let reach = 0;
		dicemesh.traverse(node => {
			const position = node.geometry?.getAttribute?.("position");
			if (!position) return;
			for (let i = 0; i < position.count; i++) {
				point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
				reach = Math.max(reach, Math.hypot(point.x - center.x, point.z - center.z));
			}
		});
		DiceBox._reaches.set(dicemesh, { body: container.quaternion.clone(), mesh: dicemesh.quaternion.clone(), reach });
		return reach;
	}

	updateBoundaries(dimensions) {
		if (!this.initialized) return;
		//the walls of a held change of the roll area are the latest ones
		if (this._heldRollArea) {
			this._heldRollArea = dimensions;
			return;
		}
		const newDimensions = this.diceScene.updateBoundaries(dimensions);
		if (this.config.boxType == "board") {
			this.dicefactory.setScale(this.display.scale);
		}

		if (this.physicsWorker) {
			this.physicsWorker.exec('updateBarriers', newDimensions);
			this._setRollShape(dimensions.shape);
		}
		this.tabletopObjects?.layout();
		this.requestDraw();
	}

	//only a roll area with a rectangle has a shape: the whole board keeps its four walls and nothing else
	_setRollShape(shape) {
		const scene = this.diceScene;
		if (!shape && !scene.rollShape) return;
		const walls = scene._areaWalls();
		scene.rollShape = shape;
		scene.areaOutline = RollArea.outline(shape, walls);
		this.physicsWorker.exec('setWallSegments', shape ? { segments: RollArea.wallSegments(shape, walls), outline: scene._areaOutline() } : {});
	}

	updateScale(scale = 100, autoscale = false) {
		this.diceScene.updateScale(scale, autoscale);
		if (this.config.boxType == "board") {
			this.dicefactory.setScale(this.display.scale);
		}
		this.tabletopObjects?.layout();
		this.requestDraw();
	}


	//spawn a persistent die on the tabletop
	async spawnPersistentDie(type, appearance, position = null, diceLibrary = null, opts = {}) {
		if (!this.persistentDiceEnabled) return null;

		const dicemesh = await this.persistentDiceManager.spawnPersistentDie(type, appearance, position, diceLibrary, opts);
		if (!dicemesh) return null;
		this._physicsMovedAt = performance.now();
		this.requestDraw();

		this.startLoop();

		this.isVisible = true;

		if (!this.diceScene.animatedDiceDetected && DiceScene.needsFrames(dicemesh))
			this.diceScene.animatedDiceDetected = true;

		this.renderScene();

		return dicemesh;
	}

	startLoop() {
		if (this.throwEngine.running) return;
		this._addLoop();
	}

	//a loop that was stopped starts its frame events with a delta of 0, not the time the board was idle
	_addLoop() {
		if (!this._stopLoop()) {
			this.last_frame = 0;
			this._lastDiceFrame = 0;
			this._lastParticleUpdate = 0;
			if (this.tabletopObjects) this.tabletopObjects._lastFrame = 0;
			if (this.rollAreaTray) this.rollAreaTray._lastFrame = 0;
			this.throwWatch?.measurePage();
		}
		this._runLoop();
	}

	_runLoop() {
		if (this.frames) this.frames.start();
		else canvas.app.ticker.add(this.animateThrow, this);
	}

	_stopLoop() {
		return this.frames ? this.frames.stop() : Utils.removeTicker(this.animateThrow);
	}

	_looping() {
		return this.frames ? this.frames.running : Utils.hasTicker(this.animateThrow);
	}

	stopLoopIfIdle() {
		if (!this.throwEngine.rolling && !this._preparingThrow && !this._needsLoop())
			this._stopLoop();
	}

	_needsLoop() {
		return this.diceScene.animatedDiceDetected || (this.allowInteractivity && (this.throwEngine.deadDiceList.length + this.throwEngine.diceList.length) > 0) || DiceSFXManager.renderQueue.length > 0 || DiceSFXManager.starting.some(entry => entry.draws) || this.persistentDiceList.length > 0 || this.fadingDice.length > 0 || this._particlesLive();
	}

	async particleRenderer() {
		const { BatchedRenderer } = await import('dice-so-nice-quarks');
		if (!this._particles) {
			this._particles = new BatchedRenderer();
			this.scene.add(this._particles);
		}
		return this._particles;
	}

	_particlesLive() {
		const renderer = this._particles;
		if (!renderer || (!renderer.systemToBatchIndex.size && !this._particlesShown)) return false;
		//a system only used by another one ends its emission when that one is disposed, so we only count its particles
		for (const system of renderer.systemToBatchIndex.keys()) {
			if (!system.paused && (system.particleNum > 0 || !(system.emitEnded || system.onlyUsedByOther))) return true;
		}
		//a batch keeps showing the particles of a disposed system until its next update
		for (const batch of renderer.batches) {
			if (!batch.visible) continue;
			if (!batch.systems.size) return true;
			for (const system of batch.systems) {
				if (!system.paused) return true;
			}
		}
		return false;
	}

	async removePersistentDie(persistentId) {
		if (!this.persistentDiceManager) return;
		await this.persistentDiceManager.removePersistentDie(persistentId);
		this._checkAnimated();

		//clean up if no more dice
		if (this.persistentDiceList.length === 0 && !this.throwEngine.rolling && this.throwEngine.diceList.length === 0 && this.throwEngine.deadDiceList.length === 0 && this.fadingDice.length === 0) {
			if (!this.keepsFrames) this._stopLoop();
			if (!this.keepsCanvas) this.isVisible = false;
		}

		this.renderScene();
	}

	countPersistentDiceByOwner(userId = null, type = null, opts = {}) {
		if (!this.persistentDiceManager) return 0;
		return this.persistentDiceManager.countPersistentDiceByOwner(userId, type, opts);
	}

	findMostRecentPersistentDie(type, userId = null, opts = {}) {
		if (!this.persistentDiceManager) return null;
		return this.persistentDiceManager.findMostRecentPersistentDie(type, userId, opts);
	}

	applyVisibility(mode) {
		if (!this.persistentDiceManager) return;
		this.persistentDiceManager.applyVisibility(mode);
		this.renderScene();
	}

	async clearPersistentDice(opts) {
		if (!this.persistentDiceManager) return;
		await this.persistentDiceManager.clearPersistentDice(opts);
		this._checkAnimated();
		this.renderScene();
	}

	async removeSelectedPersistentDice(onRemoving) {
		if (!this.persistentDiceManager) return 0;
		const removed = await this.persistentDiceManager.removeSelectedPersistentDice(onRemoving);
		this._checkAnimated();
		this.renderScene();
		return removed;
	}

	_seeThrough() {
		let found = false;
		const blobs = this.diceScene.blobShadows?.mesh;
		this.scene.traverseVisible(object => {
			if (found || !object.material || object === this.desk || object === blobs || this.outlines.has(object)) return;
			found = Array.isArray(object.material) ? object.material.some(DiceBox._seeThroughMaterial) : DiceBox._seeThroughMaterial(object.material);
		});
		return found;
	}

	//the materials of the dice are transparent with an opacity of 1
	static _seeThroughMaterial(material) {
		return material.opacity < 1 || material.transmission > 0 || !!material.alphaMap || (material.transparent && material.onBeforeCompile !== ShaderUtils.applyDiceSoNiceShader);
	}

	_checkAnimated() {
		this.diceScene.animatedDiceDetected = this.throwEngine.checkForAnimatedDice() || this.fadingDice.some(entry => DiceScene.needsFrames(entry.mesh));
	}

	//This is the render loop for the board. /!\ Not called in the showcase /!\
	animateThrow() {

		let time = (new Date()).getTime();
		this.last_time = this.last_time || time - (this.throwEngine.framerate * 1000);
		let time_diff = (time - this.last_time) / 1000;
		//time_diff starts at the last step played, not at the last frame: on a screen above 60hz the same time would be counted several times
		let live_diff = DiceBox.LIVE_SPEED * (time - (this.last_frame || time - (this.throwEngine.framerate * 1000))) / 1000;
		this.last_frame = time;

		let neededSteps = Math.floor(time_diff / this.throwEngine.framerate);

		if(this.stats)
			this.stats.update();

		if (this._throwFrames && !this._preparingThrow && this.throwEngine.rolling)
			this._throwFrames.push((this.frames ?? canvas.app.ticker).elapsedMS);

		if (!this._preparingThrow) {
			if(this.throwEngine.iteration == 0) {
				this.throwEngine.addDiceToScene();
			}

			if (this.inputHandler) this.inputHandler.updatePreRoll(live_diff);
			this.persistentDiceManager.updateRemoteAnimations(live_diff);

			const anyPersistentThrowPlaying = this.persistentDiceList.some(d => d.persistentThrow);

			if (neededSteps && this.throwEngine.rolling) {
				if (time > this.throwEngine.playbackStaleAt)
					this.throwEngine.fastForwardPlayback();
				else
					this.throwEngine.updateThrowPlayback(neededSteps);
			} else if (!this.throwEngine.rolling && !anyPersistentThrowPlaying) {
				this.physicsWorker.exec('playStep', {
					time_diff: live_diff,
					hitEvents: DiceEvents.hitsWanted() || this.persistentDiceManager.handHits.size > 0
				}).then((result) => {
					if (!result || !result.ids)
						return;
					const { ids, quaternionsBuffers, positionsBuffers, worldAsleep, diceMoving } = result;
					if (diceMoving)
						this._physicsMovedAt = performance.now();

					if (worldAsleep)
						return;
					const quaternions = new Float32Array(quaternionsBuffers);
					const positions = new Float32Array(positionsBuffers);
					const idToIndex = new Map();
					ids.forEach((id, index) => {
						idToIndex.set(id, index);
					});

					for (const child of this.scene.children) {
						if (!child.children || !child.children.length) continue;
						let dicemesh = child.children[0];
						if (dicemesh.persistentThrow) continue;
						const isEphemeral = dicemesh.sim != undefined && !dicemesh.sim.dead;
						const isPersistent = dicemesh.userData?.persistent;
						if ((isEphemeral || isPersistent) && idToIndex.has(dicemesh.id)) {
							const idx = idToIndex.get(dicemesh.id);
							child.position.fromArray(positions, idx * 3);
							child.quaternion.fromArray(quaternions, idx * 4);
						}
					}
					//the step where the last die falls asleep still moves it
					this._framesWanted ||= 1;
				});
			}
			if (this.throwEngine.rolling)
				this.throwEngine.drawBetweenSteps(time_diff / this.throwEngine.framerate - neededSteps);
		}


		// fade-out update for ephemeral dice
		if (this.fadingDice.length > 0) {
			const now = performance.now();
			for (let i = this.fadingDice.length - 1; i >= 0; i--) {
				const entry = this.fadingDice[i];
				const elapsed = now - entry.startTime;
				const t = Math.min(elapsed / entry.duration, 1);

				for (const [opacity, material] of entry.materials) {
					material.opacity = opacity * (1 - t);
				}
				entry.fade = t;

				if (t >= 1) {
					DiceEvents.despawn(entry.mesh);
					const container = entry.mesh.parent?.type === "Scene" ? entry.mesh : entry.mesh.parent;
					if (container) this.scene.remove(container);
					this.fadingDice.splice(i, 1);
					this.requestDraw();
					this._checkAnimated();
				}
			}

			if (this.fadingDice.length === 0 && this.persistentDiceList.length === 0 && !this.throwEngine.rolling) {
				//one last frame without the faded meshes, otherwise the canvas keeps the half-transparent one
				this.renderScene();
				if (!this.keepsFrames) this._stopLoop();
				if (!this.keepsCanvas) this.isVisible = false;
			}
		}

		if (this.isVisible && (this.throwEngine.rolling || this.pictureChanging)) {
			DiceSFXManager.renderSFX();
			this.renderScene();
			if (this._framesWanted > 0) this._framesWanted--;
		} else {
			//the frame events must not get the idle time as delta when we draw again
			this._lastDiceFrame = 0;
			this._lastParticleUpdate = 0;
			if (this.tabletopObjects) this.tabletopObjects._lastFrame = 0;
			if (this.rollAreaTray) this.rollAreaTray._lastFrame = 0;
		}

		this.last_time = this.last_time + neededSteps * this.throwEngine.framerate * 1000;

		// roll finished
		if (!this._preparingThrow && this.throwEngine.throwFinished()) {
			//if animated dice still on the table, keep animating
			if (this.throwEngine.running) {
				this.throwEngine.fireResultEvents();
				this.throwEngine.handlePersistentThrowCompletion()
					.then(() => this.throwEngine.handleSpecialEffectsInit())
					.then(async () => {
					//clean up sim data so remaining persistent dice return to live physics
					for (const die of this.persistentDiceList) {
						delete die.sim;
						die.die._keepsResult = false;
					}
					//restore collision response and sync body positions while still rolling
					//so playStep doesn't read stale positions from the sim
					if (this.throwEngine._ghostifiedIds?.length > 0) {
						await this.physicsWorker.exec("setCollisionResponse", { ids: this.throwEngine._ghostifiedIds, enabled: true });
						this.throwEngine._ghostifiedIds = [];
					}
					const bodyUpdates = [];
					for (const die of this.persistentDiceList) {
						if (die.parent) {
							bodyUpdates.push({ id: die.id, position: { x: die.parent.position.x, y: die.parent.position.y, z: die.parent.position.z } });
						}
					}
					if (bodyUpdates.length > 0) {
						await this.physicsWorker.exec("setBodyPositions", { updates: bodyUpdates });
					}
					this.throwEngine.rolling = false;
					this.requestDraw();
					if (this._throwFrames) {
						this._throwFrames = null;
						this.throwWatch.landed(new Set([...this.throwEngine.diceList, ...this.throwEngine.deadDiceList, ...this.persistentDiceList]).size, this.throwEngine.speed);
					}
					this.throwEngine.callback(this.throwEngine.throws);
					//a package can set the animated flag of a die during the throw, ex: in a result event
					this.diceScene.animatedDiceDetected = this.throwEngine.checkForAnimatedDice();
					if (!this._needsLoop())
						this._stopLoop();
					this.applyHeldRollArea();
				}).catch(err => {
					//in case of an unexpected failing sfx or worker call, we make sure to unstuck the queue
					console.error("[Dice So Nice] throw completion failed", err);
					this._throwFrames = null;
					if (!this.throwEngine.rolling) return;
					this.throwEngine.rolling = false;
					this.throwEngine.callback(this.throwEngine.throws);
					this.applyHeldRollArea();
				});
			}
			this.throwEngine.running = false;
		}
	}

	prepareLooks(notation) {
		const dice = notation.throws.flatMap(throwData => throwData.dice);
		for (const die of dice) delete die.materialData;
		if (!this.throwEngine || this.rolling || this._preparingThrow) return;
		const next = async i => {
			if (i >= dice.length || this.rolling || this._preparingThrow || this.animationQueue?.box !== this) return;
			await this._prepareDie(dice[i], notation.dsnConfig);
			setTimeout(() => next(i + 1));
		};
		this.view.requestAnimationFrame(() => setTimeout(() => next(0)));
	}

	async _prepareDie(die, { appearance, roleContext, diceLibrary }) {
		const made = await this.throwEngine.createDiceMesh(die.type, this.dicefactory.getAppearanceForDice(appearance, die.type, die, roleContext), diceLibrary, null, null, false);
		if (!made) return [];
		die.materialData = made.dicemesh.material?.userData?.materialData;
		const materials = new Set();
		made.dicemesh.traverse(object => object.isMesh && [object.material].flat().forEach(material => materials.add(material)));
		const keys = this.dicefactory.touchBoardMaterials(materials);
		if ([...materials].some(material => !this.renderer.properties.get(material).currentProgram)) {
			await this.diceScene.prepare([made.dicemesh]);
			await this._gpuDone();
		}
		return keys;
	}

	async _gpuDone() {
		const gl = this.renderer.getContext();
		const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		if (!sync) return;
		gl.flush();
		while (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED)
			await new Promise(resolve => setTimeout(resolve, 10));
		gl.deleteSync(sync);
	}

	prepareUserLook() {
		if (!this.initialized || !this.throwEngine) return;
		this._userLookWanted = true;
		this._userLookBuild ??= this._prepareUserLook().finally(() => this._userLookBuild = null);
	}

	async _prepareUserLook() {
		await this._pageSettled();
		while (this._userLookWanted) {
			this._userLookWanted = false;
			const config = DsnSettings.ALL_CUSTOMIZATION(game.user, this.dicefactory);
			const keys = new Set();
			for (const type of DiceFactory.STANDARD_SET) {
				if (!await this._quietMoment()) return;
				if (this._userLookWanted) break;
				for (const key of await this._prepareDie({ type, options: {} }, config)) keys.add(key);
			}
			if (!this._userLookWanted) this.dicefactory.userLook = keys;
		}
	}

	_pageSettled() {
		if (!PerformanceObserver.supportedEntryTypes.includes("longtask")) return null;
		return new Promise(resolve => {
			let timer;
			const observer = new PerformanceObserver(() => wait());
			const wait = () => {
				clearTimeout(timer);
				timer = setTimeout(() => {
					observer.disconnect();
					resolve();
				}, DiceBox.SETTLED_TIME);
			};
			observer.observe({ type: "longtask" });
			wait();
		});
	}

	async _quietMoment() {
		const current = () => this.animationQueue?.box === this;
		const doc = this.view.document;
		while (current() && DsnSettings.isEnabled()) {
			if (doc.hidden) {
				await new Promise(resolve => doc.addEventListener("visibilitychange", resolve, { once: true }));
			} else if (this.diceAnimating) {
				await this.whenQuiet(current);
			} else {
				await new Promise(resolve => this.view.requestAnimationFrame(() => setTimeout(resolve)));
				if (current() && !doc.hidden && !this.diceAnimating) return true;
			}
		}
		return false;
	}

	async startUnifiedBatch(throws, persistentThrowData, callback) {
		if (this.throwEngine.rolling) return;
		this.isVisible = true;
		this._preparingThrow = true;
		this._throwFrames = this.throwWatch?.watch() ?? null;
		if (this.inputHandler) this.inputHandler.clearPendingThrowDice();
		await this.throwEngine.startUnifiedBatch(throws, persistentThrowData, callback);
		this.dicefactory.trimBoardCache([this.scene, ...this.throwEngine.diceList, ...this.throwEngine.deadDiceList]);
		this._preparingThrow = false;
		//a throw the worker could not simulate never rolls, so no end of throw applies the held roll area
		if (!this.rolling) this.applyHeldRollArea();
		this.isVisible = true;
		this.last_time = 0;
		this._addLoop();
	}

	async clearAll(afterShow = true) {
		if (!this.initialized) return;
		this.cancelFade();
		await this.throwEngine.clearAll();
		this._checkAnimated();
		DiceSFXManager.clearQueue(afterShow);
		if (this._particles) {
			for (const system of [...this._particles.systemToBatchIndex.keys()]) system.dispose();
		}
		//clean up any leaked throw metadata on persistent dice
		for (const die of this.persistentDiceList) {
			delete die.sim;
			delete die.persistentThrow;
			die.die._keepsResult = false;
		}
		//keep ticker alive if persistent dice or fading dice exist
		if (this.persistentDiceList.length === 0 && this.fadingDice.length === 0 && !this.keepsFrames) {
			this._stopLoop();
		}

		this.renderScene();

		//keep canvas visible if persistent dice exist
		if (!this.keepsCanvas) {
			this.isVisible = false;
		}
	}

	hasEphemeralDice() {
		if (!this.throwEngine) return false;
		return this.rolling || this._preparingThrow || this.fadingDice.length > 0 || [...this.throwEngine.diceList, ...this.throwEngine.deadDiceList].some(d => !d.userData?.persistent);
	}

	fadeOutEphemeral(duration, afterShow = true) {
		// collect all ephemeral meshes from diceList and deadDiceList
		const ephemeralFromList = this.throwEngine.diceList.filter(d => !d.userData?.persistent);
		const ephemeralFromDead = this.throwEngine.deadDiceList.filter(d => !d.userData?.persistent);
		const allEphemeral = [...ephemeralFromList, ...ephemeralFromDead];
		if (allEphemeral.length === 0) return;

		const now = performance.now();
		const physicsIds = [];
		for (const mesh of allEphemeral) {
			this._startMeshFade(mesh, duration, now);
			physicsIds.push(mesh.id);
		}

		// remove from throwEngine lists
		this.throwEngine.diceList = this.throwEngine.diceList.filter(d => d.userData?.persistent);
		this.throwEngine.deadDiceList = this.throwEngine.deadDiceList.filter(d => d.userData?.persistent);
		this._checkAnimated();

		// remove physics bodies for fading dice
		if (physicsIds.length > 0 && this.throwEngine.physicsWorker) {
			this.throwEngine.physicsWorker.exec("removeDice", physicsIds);
		}

		DiceSFXManager.clearQueue(afterShow);

		// ensure ticker is running
		this._addLoop();
	}

	get disappearing() {
		return !!this._disappearing;
	}

	async disappear() {
		if (!this.initialized) return true;
		const waiting = this.throwEngine.playDisappear([...this.throwEngine.diceList, ...this.throwEngine.deadDiceList].filter(d => !d.userData?.persistent));
		if (!waiting) return true;
		const step = this._disappearing = {};
		this.startLoop();
		await waiting;
		if (this._disappearing !== step) return false;
		this._disappearing = null;
		return true;
	}

	_startMeshFade(mesh, duration, now) {
		const die = mesh.die;
		die?.isolateMaterial();
		const materials = die?._ownMaterials() ?? [];
		const faded = mesh.material && die?._lookOf(mesh.material);
		for (const [look, own] of materials) {
			if (!own.transparent && look === faded) die._makeTransparent(own);
		}
		this.fadingDice.push({ mesh, startTime: now, duration, materials: materials.filter(([, own]) => own.transparent).map(([, own]) => [own.opacity, own]) });
	}

	async fadeOutPersistentDie(persistentId, duration) {
		const mesh = this.persistentDiceList.find(d => d.userData.persistentId === persistentId);
		if (!mesh) return;
		this._startMeshFade(mesh, duration, performance.now());
		this._addLoop();
		await this.persistentDiceManager.removePersistentDie(persistentId, { keepMesh: true });
		this._checkAnimated();
	}

	cancelFade() {
		this._disappearing = null;
		for (const entry of this.fadingDice) {
			DiceEvents.despawn(entry.mesh);
			const container = entry.mesh.parent?.type === "Scene" ? entry.mesh : entry.mesh.parent;
			if (container) this.scene.remove(container);
		}
		this.fadingDice.length = 0;
	}

	renderScene() {
		if (this.renderer) {
			const now = performance.now();
			this.lastRenderAt = now;
			if (now - this._lastStatsCacheTime > 1000) {
				this.cachedRendererStats = {
					calls: this.renderer.info.render.calls,
					triangles: this.renderer.info.render.triangles,
					textures: this.renderer.info.memory.textures
				};
				this._lastStatsCacheTime = now;
			}
			this.renderer.info.reset();
		}
		if (this.tabletopObjects?.listensFrames) this.tabletopObjects.fireFrame();
		else if (this.tabletopObjects) this.tabletopObjects._lastFrame = 0;
		if (this.rollAreaTray?.listensFrames) this.rollAreaTray.fireFrame();
		else if (this.rollAreaTray) this.rollAreaTray._lastFrame = 0;
		if (this.throwEngine && DiceEvents.framesWanted()) this._fireDiceFrame();
		else this._lastDiceFrame = 0;
		if (this._particlesLive()) this._updateParticles();
		else this._lastParticleUpdate = 0;
		this._placeSpots();
		this._placeTrayDice();
		this.diceScene.renderScene();
	}

	_placeTrayDice() {
		if (this.rollAreaTray?.wantsDice) this.rollAreaTray.placeDice(this.scene.children, this.fadingDice);
	}

	_updateParticles() {
		const now = performance.now();
		this._particles.update(this._lastParticleUpdate ? (now - this._lastParticleUpdate) / 1000 : 0);
		this._lastParticleUpdate = now;
		this._particlesShown = this._particles.batches.some(batch => batch.visible);
	}

	_placeSpots() {
		const spots = this.diceScene.blobShadows;
		const engine = this.throwEngine;
		if (!spots || (!spots.count && !engine?.diceList.length && !engine?.deadDiceList.length && !this.persistentDiceList.length && !this.fadingDice.length)) return;
		spots.begin(this.scene.children.length);
		for (const container of this.scene.children) {
			const dicemesh = container.children[0];
			if (!dicemesh?.die?.onBoard || !container.visible || !dicemesh.visible || !DiceScene.castsShadow(dicemesh)) continue;
			const radius = BlobShadows.radiusOf(dicemesh);
			const fading = this.fadingDice.length ? this.fadingDice.find(entry => entry.mesh === dicemesh) : null;
			spots.place(container.position.x, container.position.z, radius, container.position.y - BlobShadows.REST * radius, 1 - (fading?.fade ?? 0), BlobShadows.scaleOf(dicemesh));
		}
		spots.end();
	}

	_fireDiceFrame() {
		const now = performance.now();
		const delta = this._lastDiceFrame ? (now - this._lastDiceFrame) / 1000 : 0;
		this._lastDiceFrame = now;
		const FRAME = DiceSystem.DICE_EVENT_TYPE.FRAME;
		for (const list of [this.throwEngine.diceList, this.throwEngine.deadDiceList, this.persistentDiceList]) {
			for (const dicemesh of list) {
				if (dicemesh.die?.onBoard) DiceEvents.fire(FRAME, dicemesh, { delta });
			}
		}
		for (const { mesh } of this.fadingDice) {
			if (mesh.die?.onBoard) DiceEvents.fire(FRAME, mesh, { delta });
		}
	}

	clearScene() {
		if (!this.initialized) return;
		for (const mesh of this.persistentDiceList) this.persistentDiceManager._forwardPendingBind(mesh);
		for (const mesh of [...this.throwEngine.diceList, ...this.throwEngine.deadDiceList, ...this.persistentDiceList, ...this.fadingDice.map(entry => entry.mesh)])
			DiceEvents.despawn(mesh);
		this.outlines.dispose();
		//no _afterShow, its hide timer would act on the new board
		this._disappearing = null;
		DiceSFXManager.clearQueue(false);
		this._particles?.dispose();
		this._particles = null;
		this.diceScene.clearScene();
		if (this.stats) this.stats.dom.remove();
		this._throwFrames = null;

		this._stopLoop();
	}

	//facade: delegate input handling to InputHandler
	async onMouseMove(event, ndc) {
		if (this.inputHandler) return this.inputHandler.onMouseMove(event, ndc);
	}

	async onMouseDown(event, ndc) {
		if (this.inputHandler) return this.inputHandler.onMouseDown(event, ndc);
	}

	async onMouseUp(event) {
		if (!this.inputHandler) return;
		if (this.inputHandler.mouse.constraintDown) this._physicsMovedAt = performance.now();
		return this.inputHandler.onMouseUp(event);
	}

	updateSelectionOutlines() {
		this.requestDraw();
		const outlines = this.outlines;
		//hide outlines during pre-roll (chaotic rotation is enough visual signal)
		outlines.selected = this.inputHandler?.mouse.preRoll ? [] : this.persistentDiceManager.getSelectedPersistentDice();
		outlines.remote.clear();
		for (const mesh of this.persistentDiceList) {
			const userId = mesh.userData?.lockedBy;
			const user = userId !== game.user?.id && game.users.get(userId);
			if (user) outlines.remote.set(mesh, user.color.toString());
		}
		outlines.update();
	}

	updateEligibleOutlines(meshes) {
		if (!this.initialized) return;
		this.requestDraw();
		this.outlines.eligible = meshes ?? [];
		this.outlines.update();
	}

	//facade: replay a remote player's persistent dice throw
	replayRemoteThrow(heldDice, launch, forcedByMesh, sfxList = [], quiet = false) {
		return this.persistentDiceManager.replayRemoteThrow(heldDice, launch, forcedByMesh, sfxList, quiet);
	}

}
