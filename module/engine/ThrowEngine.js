import { DiceShapeLibrary } from './DiceShapeLibrary.js';
import { DiceSFXManager } from '../sfx/DiceSFXManager.js';
import { DiceSystem } from '../DiceSystem.js';
import { DiceEvents } from './DiceEvents.js';
import { BoardDie } from './BoardDie.js';
import { DiceScene } from './DiceScene.js';
import { SoundManager } from './SoundManager.js';
import { DiceMaterial } from '../DiceMaterial.js';
import { DiceNotation } from '../DiceNotation.js';
import { LEGACY_TO_METERS } from './SceneConstants.js';
import { RollArea } from './RollArea.js';
import { ThrowLaunch } from '../throw/ThrowLaunch.js';
import { simulateThrow } from '../glu/SharedThrow.js'; //GLUniverse Dice: shared tumbles
import {
	Color,
	Euler,
	Group,
	MathUtils,
	Quaternion,
	Vector3
} from 'three';

const SPAWN_HEIGHT_MIN = 200 * LEGACY_TO_METERS;
const SPAWN_HEIGHT_RANGE = 200 * LEGACY_TO_METERS;
const SPAWN_DROP_VELOCITY = -10 * LEGACY_TO_METERS;
const COIN_LIFT_VELOCITY = 3000 * LEGACY_TO_METERS;
const SPAWN_PLANAR_JITTER = 100 * LEGACY_TO_METERS;
const SPAWN_SPREAD = 0.15;
//the gravity of the physics worker
const GRAVITY = 9.8 * 800 * LEGACY_TO_METERS;
//into a tray, in dice sizes: how far apart the dice fly side by side, how far past the rim they start and how far inside the outline they land
const TRAY_LANE = 2;
const TRAY_START_GAP = 1.25;
const TRAY_LAND_INSET = 1.25;
//the longest a die leaving the board waits for its effects on disappear, in ms
const DISAPPEAR_CAP = 3000;
//a die this close to its last pose looks stopped. The distance is a part of its size, the turn is the cosine of half of 1 degree
const REST_DISTANCE = 0.01;
const REST_TURN = Math.cos(Math.PI / 360);

//owns throw orchestration: vector computation, physics simulation, face swapping,
//animation buffer replay, ephemeral dice spawning, SFX triggering on throw completion
export class ThrowEngine {

	constructor(diceScene, physicsWorker, diceFactory, soundManager) {
		this.diceScene = diceScene;
		this.physicsWorker = physicsWorker;
		this.dicefactory = diceFactory;
		this.soundManager = soundManager;

		this.diceList = [];
		this.deadDiceList = [];
		this.iteration = 0;
		this.iterationsNeeded = 0;
		this.playbackStaleAt = Infinity;
		this.minIterations = 0;
		this.detectedCollides = [];
		this.replayHits = [];
		this.hitCursor = 0;
		this._betweenSteps = [0, 0, 0, 1];
		this.meshById = null;
		this.throwDice = null;
		this.peers = null;
		this.framerate = (1 / 60);
		this.speed = 1;
		this.throwingForce = "medium";
		this.nbIterationsBetweenRolls = 15;
		this.rolling = false;
		this.running = false;

		this.throws = null;
		this.callback = null;

		//set by DiceBox to the DiceBox instance - SFX subclasses access box.scene, box.camera, etc.
		this.sfxContext = null;

		//set by DiceBox - reference to PersistentDiceManager for unified batch orchestration
		this.persistentDiceManager = null;

		//set by DiceBox - reference to persistent dice array for simulateThrow
		this.persistentDiceList = [];

		this.objectGroup = null;
		this.trayGroup = null;
	}

	vectorRand({ x, y }) {
		let angle = Math.random() * Math.PI / 5 - Math.PI / 5 / 2;
		let vec = {
			x: x * Math.cos(angle) - y * Math.sin(angle),
			y: x * Math.sin(angle) + y * Math.cos(angle)
		};
		if (vec.x == 0) vec.x = 0.01;
		if (vec.y == 0) vec.y = 0.01;
		return vec;
	}

	getVectors(notationVectors, launch) {
		for (const die of notationVectors.dice)
			die.resolvedAppearance = this.dicefactory.getAppearanceForDice(notationVectors.dsnConfig.appearance, die.type, die, notationVectors.dsnConfig.roleContext);
		return this._vectors(notationVectors, launch, die => this.dicefactory.resolvePreset(die.type, die.resolvedAppearance));
	}

	_vectors(notationVectors, launch, presetOf) {
		//at strength 1: with the strength of the launch, a strength of 0 would give no direction
		const unit = ThrowLaunch.velocity({ direction: launch.direction, strength: 1 }, this.diceScene.display, 1);
		const vector = { x: unit.x, y: unit.z };
		const dist = Math.hypot(vector.x, vector.y);
		const boost = launch.strength * ThrowLaunch.force(this.throwingForce) * dist;
		const walls = launch.from ? { min: this.diceScene.areaToWorld({ x: 0, y: 0 }), max: this.diceScene.areaToWorld({ x: 1, y: 1 }) } : null;
		//the roll area is not centered on 0 when its margins are not the same, like with the chat column on the right
		const center = this.diceScene.areaToWorld({ x: 0.5, y: 0.5 });
		const tray = this._tray();
		const lanes = tray && !launch.from ? this._trayLanes(tray, { x: vector.x / dist, z: vector.y / dist }, notationVectors.dice.length) : null;

		for (let i = 0; i < notationVectors.dice.length; i++) {

			const diceobj = presetOf(notationVectors.dice[i]);

			let vec = this.vectorRand(vector);

			vec.x /= dist;
			vec.y /= dist;

			let W = this.diceScene.display.innerWidth;
			let H = this.diceScene.display.innerHeight;
			let pos;
			if (launch.from) {
				pos = this._startAround(launch.from, launch.direction, walls);
			} else {
				pos = {
					x: W * (vec.x > 0 ? -1 : 1) * 0.9 + (Math.random() * 2 - 1) * SPAWN_PLANAR_JITTER,
					y: Math.random() * SPAWN_HEIGHT_RANGE + SPAWN_HEIGHT_MIN,
					z: H * (vec.y > 0 ? -1 : 1) * 0.9 + (Math.random() * 2 - 1) * SPAWN_PLANAR_JITTER
				};

				let projector = Math.abs(vec.x / vec.y);
				if (projector > 1.0) pos.z /= projector; else pos.x *= projector;
				pos.x += center.x;
				pos.z += center.z;
			}


			let velvec = this.vectorRand(vector);

			velvec.x /= dist;
			velvec.y /= dist;
			let velocity, angle, axis;

			if (diceobj.shape != "d2") {

				velocity = {
					x: velvec.x * boost,
					y: SPAWN_DROP_VELOCITY,
					z: velvec.y * boost
				};

				angle = {
					x: -(Math.random() * vec.y * 5 + diceobj.inertia * vec.y),
					y: 0,
					z: Math.random() * vec.x * 5 + diceobj.inertia * vec.x
				};

				axis = ThrowLaunch.randomPose();
			} else {
				//coin flip
				velocity = {
					x: velvec.x * boost / 10,
					y: COIN_LIFT_VELOCITY,
					z: velvec.y * boost / 10
				};

				angle = {
					x: 12 * diceobj.inertia,
					y: 0,
					z: 1 * diceobj.inertia
				};

				axis = {
					x: 1,
					y: Math.random(),
					z: 1,
					a: Math.random()
				};
			}

			notationVectors.dice[i].vectors = {
				type: diceobj.type,
				role: notationVectors.dice[i].role || "basic",
				pos,
				velocity,
				angle,
				axis
			};
			if (tray) this._intoTray(tray, notationVectors.dice[i].vectors, diceobj.scale * this.diceScene.display.scale, lanes?.[i]);
		}
		return notationVectors;
	}

	_tray() {
		const scene = this.diceScene;
		if (!scene.rollShape) return null;
		const walls = scene._areaWalls();
		const outline = scene._areaOutline();
		return {
			outline,
			//the margin _startAround keeps from the walls: a launch start in a rectangle stays where it is
			inside: RollArea.inset(outline, scene.display.scale),
			center: { x: (walls.left + walls.right) / 2, z: (walls.top + walls.bottom) / 2 },
			rim: scene.rimWidth,
			rimHeight: scene.rimHeight,
			board: { x: scene.display.containerWidth, z: scene.display.containerHeight }
		};
	}

	//side by side along the heading, so the dice don't hit each other before they are inside, in more rows for a narrow tray, each starting higher and landing further
	_trayLanes(tray, heading, count) {
		const across = tray.outline.map(([x, z]) => (x - tray.center.x) * -heading.z + (z - tray.center.z) * heading.x);
		const scale = this.diceScene.display.scale;
		const middle = (Math.max(...across) + Math.min(...across)) / 2;
		const span = Math.max(0, Math.max(...across) - Math.min(...across) - 2 * TRAY_LAND_INSET * scale);
		const perRow = Math.floor(span / (TRAY_LANE * scale)) + 1;
		const shift = Math.random() * 0.5 - 0.25;
		const draws = Array.from({ length: count }, () => Math.random());
		return draws.map(draw => {
			const rank = draws.filter(other => other < draw).length;
			const row = Math.floor(rank / perRow);
			const inRow = Math.min(perRow, count - row * perRow);
			const side = middle + ((rank % perRow + 0.5 + shift) / inRow - 0.5) * span;
			return { heading, x: tray.center.x - heading.z * side, z: tray.center.z + heading.x * side, raise: row * TRAY_LANE * scale };
		});
	}

	_intoTray(tray, vectors, radius, lane) {
		const { pos, velocity } = vectors;
		const [x, z] = RollArea.clamp(tray.inside, pos.x, pos.z);
		const inside = { pos: { x, y: pos.y, z }, velocity: { ...velocity } };
		const start = lane ? this._aimIntoTray(tray, lane, velocity, radius, pos.y + lane.raise + tray.rimHeight) : null;
		if (!start) {
			vectors.pos = inside.pos;
			return;
		}
		vectors.pos = start.pos;
		vectors.velocity = start.velocity;
		//where the worker starts the die if it has to simulate the throw again
		vectors.inside = inside;
	}

	_aimIntoTray(tray, { heading, x, z, raise }, velocity, radius, height) {
		const [back] = RollArea.chord(tray.outline, x, z, heading.x, heading.z, -(tray.rim + radius * TRAY_START_GAP));
		const start = { x: x + heading.x * back, z: z + heading.z * back };
		if (Math.abs(start.x) > tray.board.x || Math.abs(start.z) > tray.board.z) return null;

		//raised by its size over the rim's height, the die clears the rim, and it touches down after a fall of that height
		const fall = (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * GRAVITY * height)) / GRAVITY;
		let [first, last] = RollArea.chord(tray.outline, x, z, heading.x, heading.z, radius * TRAY_LAND_INSET);
		if (first > last) {
			const [a, b] = RollArea.chord(tray.outline, x, z, heading.x, heading.z);
			first = last = (a + b) / 2;
		}
		const reach = MathUtils.clamp(Math.hypot(velocity.x, velocity.z) * fall + raise, first - back, last - back);
		return {
			pos: { x: start.x, y: height + radius, z: start.z },
			velocity: { x: heading.x * reach / fall, y: velocity.y, z: heading.z * reach / fall }
		};
	}

	_startAround(from, direction, { min, max }) {
		const side = (Math.random() * 2 - 1) * SPAWN_SPREAD / Math.hypot(direction.x, direction.y);
		const start = this.diceScene.areaToWorld({ x: from.x - direction.y * side, y: from.y + direction.x * side });
		const margin = this.diceScene.display.scale;
		return {
			x: MathUtils.clamp(start.x + (Math.random() * 2 - 1) * SPAWN_PLANAR_JITTER, min.x + margin, max.x - margin),
			y: Math.random() * SPAWN_HEIGHT_RANGE + SPAWN_HEIGHT_MIN,
			z: MathUtils.clamp(start.z + (Math.random() * 2 - 1) * SPAWN_PLANAR_JITTER, min.z + margin, max.z - margin)
		};
	}

	// swaps dice faces to match desired result
	swapDiceFace(dicemesh, faceValue) {
		const diceobj = this.dicefactory.get(dicemesh.notation.type);

		let value = parseInt(faceValue);
		let result = diceobj.faceOf(dicemesh.forcedResult);

		if (value == result) return;

		let rotIndex = value > result ? result + "," + value : value + "," + result;
		const shapeDef = DiceShapeLibrary.get(dicemesh.shape);
		if (!shapeDef?.rotationCombinations) {
			console.error(`[Dice So Nice] No rotation table for shape "${dicemesh.shape}" - face swap skipped`);
			return;
		}
		let rotationDegrees = shapeDef.rotationCombinations[rotIndex];
		if (!rotationDegrees) {
			console.log(`[Dice So Nice] No dice rotation found for ${dicemesh.shape} ${value} ${result}`);
			rotationDegrees = [0, 0, 0];
		}
		let eulerAngle = new Euler(MathUtils.degToRad(rotationDegrees[0]), MathUtils.degToRad(rotationDegrees[1]), MathUtils.degToRad(rotationDegrees[2]));
		let quaternion = new Quaternion().setFromEuler(eulerAngle);
		if (value > result)
			quaternion.invert();

		dicemesh.applyQuaternion(quaternion);
	}

	bakeSwapIntoQuaternionBuffer(stepQuaternions, swapQuat, iterations) {
		const tempQuat = new Quaternion();
		for (let i = 0; i <= iterations; i++) {
			const offset = i * 4;
			tempQuat.set(stepQuaternions[offset], stepQuaternions[offset + 1], stepQuaternions[offset + 2], stepQuaternions[offset + 3]);
			tempQuat.multiply(swapQuat);
			stepQuaternions[offset] = tempQuat.x;
			stepQuaternions[offset + 1] = tempQuat.y;
			stepQuaternions[offset + 2] = tempQuat.z;
			stepQuaternions[offset + 3] = tempQuat.w;
		}
	}

	//create a dice mesh (shared setup for ephemeral and persistent)
	async createDiceMesh(type, appearance, diceLibrary = null, scopedTextureCache = null, materialData = null, physics = true) {
		const diceobj = this.dicefactory.resolvePreset(type, appearance);
		if (!diceobj) return null;

		let dicemesh = await this.dicefactory.create(scopedTextureCache || this.diceScene.renderer.scopedTextureCache, diceobj.type, appearance, diceLibrary, null, materialData, physics);
		if (!dicemesh) return null;
		dicemesh.die = new BoardDie(dicemesh, appearance, this);

		//the light of the board, not the factory: the settings window sets the quality of its preview on the same factory
		dicemesh.castShadow = this.diceScene.light.castShadow && DiceScene.castsShadow(dicemesh);
		dicemesh.receiveShadow = this.diceScene.light.castShadow;
		dicemesh.userData.system = appearance.system;
		//3d models have no materialData
		const shownMaterial = dicemesh.material?.userData?.materialData?.material ?? appearance.material;
		const mass = diceobj.mass * (DiceMaterial.materials.get(shownMaterial)?.weight ?? 1);
		const sounds = SoundManager.resolveSounds(this.dicefactory.systems.get(appearance.system), shownMaterial, type === "dc");
		dicemesh.userData.diceSounds = sounds.diceSounds;
		dicemesh.userData.tableSounds = sounds.tableSounds;

		return { dicemesh, diceobj, mass };
	}

	//creates one dicemesh and collects the worker spec for batched physics creation
	async spawnDiceMesh(dicedata, appearance, diceLibrary = null, workerSpecs) {
		let vectordata = dicedata.vectors;
		const result = await this.createDiceMesh(vectordata.type, appearance, diceLibrary, null, dicedata.materialData);
		if (!result) return;
		const { dicemesh, diceobj, mass } = result;

		//todo these should be moved to .userData. old code
		dicemesh.notation = vectordata;
		dicemesh.result = null;
		dicemesh.forcedResult = dicedata.result;
		dicemesh.startAtIteration = dicedata.startAtIteration;
		dicemesh.stopped = 0;
		dicemesh.specialEffects = dicedata.specialEffects;
		dicemesh.options = dicedata.options;
		//todo

		workerSpecs.push({
			id: dicemesh.id,
			shape: diceobj.shape,
			diceSounds: dicemesh.userData.diceSounds,
			tableSounds: dicemesh.userData.tableSounds,
			vectordata: vectordata,
			mass: mass,
			startAtIteration: dicedata.startAtIteration,
			options: dicedata.options
		});

		if (dicemesh.userData.glowingInDarkness) {
			if (canvas.darknessLevel > 0.5) {
				dicemesh.material.emissiveIntensity = 0.3;
				dicemesh.material.emissive = new Color(0xffffff);
			} else {
				dicemesh.material.emissiveIntensity = 0;
				dicemesh.material.emissive = new Color(0x000000);
			}
		}

		let objectContainer = new Group();
		if(dicemesh.userData.modelScale){
			objectContainer.scale.setScalar(dicemesh.userData.modelScale);
		}
		objectContainer.add(dicemesh);

		this.diceList.push(dicemesh);
		return dicemesh;
	}

	//spawns one dicemesh object from a single vectordata object
	async spawnDice(dicedata, appearance, diceLibrary = null) {
		const workerSpecs = [];
		await this.spawnDiceMesh(dicedata, appearance, diceLibrary, workerSpecs);
		if (workerSpecs.length > 0) {
			await this.physicsWorker.exec('createDiceBatch', workerSpecs);
		}
	}

	throwFinished() {
		let stopped = true;
		if (this.iteration <= this.minIterations) return false;
		stopped = this.iteration >= this.iterationsNeeded;
		if (stopped && this.rolling) {
			//Can't await here because of the PIXI ticker. Hopefully it's not needed.
			for (let i = 0, len = this.diceList.length; i < len; ++i) {
				if (!this.diceList[i].sim)
					continue;
				this.diceList[i].sim.stepPositions = new Float32Array(1001 * 3);
				this.diceList[i].sim.stepQuaternions = new Float32Array(1001 * 4);
				if (this.diceList[i].dead > 0)
					this.diceList[i].static = true;
			}
		}
		return stopped;
	}

	_spawnDiceIntoScene(dicemesh) {
		//set initial position from sim to avoid flash at origin
		if (dicemesh.sim && dicemesh.sim.stepPositions) {
			dicemesh.parent.position.fromArray(dicemesh.sim.stepPositions, 0);
			dicemesh.parent.quaternion.fromArray(dicemesh.sim.stepQuaternions, 0);
		}
		this.diceScene.scene.add(dicemesh.parent);
		if (DiceEvents.spawn(dicemesh))
			this.playEffects(dicemesh, "throw");
	}

	isRolling(dicemesh) {
		if (!this.rolling || !this.throwDice?.has(dicemesh) || !dicemesh.sim || dicemesh.userData.constrained) return false;
		dicemesh.sim.rest ??= this._restStep(dicemesh.sim);
		return this.iteration < dicemesh.sim.rest;
	}

	_restStep({ dead, stepPositions, stepQuaternions }) {
		const last = dead && dead < this.iterationsNeeded ? dead : this.iterationsNeeded;
		const end = new Vector3().fromArray(stepPositions, last * 3);
		const endTurn = new Quaternion().fromArray(stepQuaternions, last * 4);
		const position = new Vector3();
		const turn = new Quaternion();
		const distance = REST_DISTANCE * this.dicefactory.baseScale;
		for (let step = last - 1; step >= 0; step--) {
			position.fromArray(stepPositions, step * 3);
			turn.fromArray(stepQuaternions, step * 4);
			if (position.distanceTo(end) > distance || Math.abs(turn.dot(endTurn)) < REST_TURN) return step + 1;
		}
		return 0;
	}

	//the dice that play each effect at each moment, in the order of the throw
	static peersOf(dice) {
		const peers = new Map();
		for (const dicemesh of dice) {
			for (const sfx of dicemesh.specialEffects ?? []) {
				const key = ThrowEngine._peersKey(sfx);
				if (!peers.has(key)) peers.set(key, new Set());
				peers.get(key).add(dicemesh);
			}
		}
		return peers;
	}

	static _peersKey(sfx) {
		return `${sfx.moment ?? "result"}:${sfx.specialEffect}`;
	}

	//the die is not in the list when its effect is added after the start of the throw
	static _peersFor(peers, sfx, dicemesh) {
		const dice = peers?.get(ThrowEngine._peersKey(sfx));
		return dice?.has(dicemesh) ? dice : null;
	}

	playEffects(dicemesh, moment, hit = null, peers = this.peers) {
		return (dicemesh.specialEffects ?? []).filter(sfx => (sfx.moment ?? "result") === moment).map(sfx => DiceSFXManager.playSFX(sfx, this.sfxContext, dicemesh, hit, ThrowEngine._peersFor(peers, sfx, dicemesh)));
	}

	playDisappear(dice) {
		const plays = [];
		const leaving = dice.filter(dicemesh => dicemesh.parent?.visible);
		for (const dicemesh of leaving) {
			if (dicemesh.userData?.persistent && dicemesh.forcedResult == null) this.persistentDiceManager.matchUnthrown(dicemesh);
		}
		const peers = ThrowEngine.peersOf(leaving);
		for (const dicemesh of leaving) {
			if (!dicemesh.specialEffects?.some(sfx => sfx.moment === "disappear")) continue;
			plays.push(...this.playEffects(dicemesh, "disappear", null, peers));
			dicemesh.specialEffects = dicemesh.specialEffects.filter(sfx => sfx.moment !== "disappear");
		}
		return plays.length ? DiceSFXManager.whenEnded(plays, DISAPPEAR_CAP) : null;
	}

	playHit(record) {
		const late = this.iteration - record.step;
		const event = DiceEvents.hit(record, this.meshById, late * this.framerate / this.speed);
		//a slow frame plays many steps at once: the effect of a hit older than 1/15 s would play away from its die, so we skip it
		if (!event || late > 4 * this.speed) return;
		this.playHitEffects(event, dicemesh => this.throwDice.has(dicemesh) ? dicemesh.specialEffects : null, this.peers);
	}

	playHitEffects(event, effectsOf, peers = null) {
		const { dice, type, result, role, delay, ...hit } = event;
		const played = [];
		for (const sfx of effectsOf(dice) ?? []) {
			if (sfx.moment !== "collide") continue;
			DiceSFXManager.playSFX(sfx, this.sfxContext, dice, hit, ThrowEngine._peersFor(peers, sfx, dice));
			played.push(sfx.specialEffect);
		}
		if (!event.other) return;
		for (const sfx of effectsOf(event.other) ?? []) {
			if (sfx.moment === "collide" && !played.includes(sfx.specialEffect))
				DiceSFXManager.playSFX(sfx, this.sfxContext, event.other, { ...hit, other: dice }, ThrowEngine._peersFor(peers, sfx, event.other));
		}
	}

	addDiceToScene() {
		for (let i = 0; i < this.diceList.length; i++) {
			if (this.diceList[i].startAtIteration == this.iteration) {
				this._spawnDiceIntoScene(this.diceList[i]);
			}
		}
	}

	//per-frame: advance iteration, replay buffer positions/quaternions, play collision sounds
	updateThrowPlayback(neededSteps) {
		for (let i = 0; i < neededSteps * this.speed; i++) {
			++this.iteration;
			if (!(this.iteration % this.nbIterationsBetweenRolls)) {
				this.addDiceToScene();
			}
		}
		if (this.iteration > this.iterationsNeeded)
			this.iteration = this.iterationsNeeded;

		for (const child of this.diceScene.scene.children) {
			let dicemesh = child.children && child.children.length && child.children[0].sim != undefined && (!child.children[0].sim.dead || child.children[0].sim.dead > this.iteration) ? child.children[0] : null;

			if (dicemesh && dicemesh.userData?.constrained) continue;

			if (dicemesh && dicemesh.sim.stepPositions[this.iteration * 3]) {
				child.position.fromArray(dicemesh.sim.stepPositions, this.iteration * 3);
				child.quaternion.fromArray(dicemesh.sim.stepQuaternions, this.iteration * 4);
			}
		}

		//Note: if the game is lagging, it means some collisions won't be played. Not sure if it is what we want or not
		if (this.detectedCollides[this.iteration]) {
			this.soundManager.playAudioSprite(...this.detectedCollides[this.iteration]);
		}

		while (this.hitCursor < this.replayHits.length && this.replayHits[this.hitCursor].step <= this.iteration)
			this.playHit(this.replayHits[this.hitCursor++]);
	}

	//part: how far the dice are on their way to the next step, from 0 to 1
	drawBetweenSteps(part) {
		const at = this.iteration + part * this.speed;
		const from = Math.floor(at);
		if (from >= this.iterationsNeeded) return;
		const t = at - from;
		for (const child of this.diceScene.scene.children) {
			const dicemesh = child.children && child.children.length ? child.children[0] : null;
			const sim = dicemesh?.sim;
			if (!sim || dicemesh.userData?.constrained) continue;
			if (sim.dead && sim.dead <= from + 1) continue;
			const positions = sim.stepPositions;
			const a = from * 3, b = a + 3;
			if (!positions[a] || !positions[b]) continue;
			child.position.set(positions[a] + (positions[b] - positions[a]) * t, positions[a + 1] + (positions[b + 1] - positions[a + 1]) * t, positions[a + 2] + (positions[b + 2] - positions[a + 2]) * t);
			Quaternion.slerpFlat(this._betweenSteps, 0, sim.stepQuaternions, from * 4, sim.stepQuaternions, from * 4 + 4, t);
			child.quaternion.fromArray(this._betweenSteps);
		}
	}

	fastForwardPlayback() {
		if (!this.rolling || this.iteration >= this.iterationsNeeded) return;
		for (const dicemesh of this.diceList) {
			if (dicemesh.startAtIteration > this.iteration) this._spawnDiceIntoScene(dicemesh);
		}
		this.iteration = this.iterationsNeeded;
		this.hitCursor = this.replayHits.length;
		for (const child of this.diceScene.scene.children) {
			const dicemesh = child.children && child.children.length ? child.children[0] : null;
			if (!dicemesh?.sim || dicemesh.userData?.constrained) continue;
			const last = dicemesh.sim.dead && dicemesh.sim.dead < this.iteration ? dicemesh.sim.dead : this.iteration;
			if (dicemesh.sim.stepPositions[last * 3] !== undefined) {
				child.position.fromArray(dicemesh.sim.stepPositions, last * 3);
				child.quaternion.fromArray(dicemesh.sim.stepQuaternions, last * 4);
			}
		}
	}

	clearDice() {
		this.running = false;
		this.deadDiceList = this.deadDiceList.concat(this.diceList);
		this.diceList = [];
	}

	async clearAll() {
		this.clearDice();
		const diceToRemove = [];
		let dice;
		while (dice = this.deadDiceList.pop()) {
			DiceEvents.despawn(dice);
			this.diceScene.scene.remove(dice.parent.type == "Scene" ? dice : dice.parent);
			diceToRemove.push(dice.id);
		}

		if (this.physicsWorker)
			await this.physicsWorker.exec("removeDice", diceToRemove);
	}

	//unified batch: handles any mix of ephemeral throws and persistent dice in one sim
	async startUnifiedBatch(throws, persistentThrowData, callback) {
		if (this.rolling) return;
		const record = await this.simulate(throws, persistentThrowData);
		if (!record) {
			callback?.(throws);
			return;
		}
		if (persistentThrowData?.decide) await persistentThrowData.decide(record);
		this.play(record, callback);
	}

	async simulate(throws, persistentThrowData) {
		this.throws = null;
		this.callback = null;
		this.clearDice();
		let minIterations = 0;

		// === EPHEMERAL PREPARE ===

		let countNewDice = 0;
		if (throws && throws.length > 0) {
			for (const notation of throws) {
				notation.resolvedLaunch = ThrowLaunch.complete(notation.launch, notation.launchSeed);
				this.getVectors(notation, notation.resolvedLaunch);
				countNewDice += notation.dice.length;
			}

			let maxDiceNumber = game.settings.get("dice-so-nice", "maxDiceNumber");
			if (this.deadDiceList.length + this.diceList.length + countNewDice > maxDiceNumber) {
				if (this.onClearAll) await this.onClearAll();
			}

			const workerSpecs = [];
			let spawned = 0;
			let lastGroup = 0;
			for (let j = 0; j < throws.length && spawned < maxDiceNumber; j++) {
				let notationVectors = throws[j];
				const made = [];
				for (let i = 0, len = notationVectors.dice.length; i < len && spawned < maxDiceNumber; ++i) {
					notationVectors.dice[i].startAtIteration = j * this.nbIterationsBetweenRolls;
					const dicemesh = await this.spawnDiceMesh(notationVectors.dice[i], notationVectors.dice[i].resolvedAppearance, notationVectors.dsnConfig.diceLibrary, workerSpecs);
					if (dicemesh) made.push([notationVectors.dice[i], dicemesh]);
					spawned++;
					lastGroup = j;
				}
				if (notationVectors.dsnConfig.showsReactions) DiceNotation.matchReactions(made, notationVectors.dice, notationVectors.rollTotal ?? null, { _messageId: notationVectors.messageId });
			}
			//base the stagger floor on groups that actually spawned, so dropped tail groups don't reserve dead iterations
			minIterations = lastGroup * this.nbIterationsBetweenRolls;
			if (workerSpecs.length > 0) {
				await this.physicsWorker.exec('createDiceBatch', workerSpecs);
			}
		}

		// === PERSISTENT PREPARE ===

		let impulses = null;
		const thrownPersistentIds = new Set();
		if (persistentThrowData) {
			const { heldDice, launches } = persistentThrowData;
			for (const d of heldDice) thrownPersistentIds.add(d.id);

			impulses = {};
			for (const group of launches)
				Object.assign(impulses, this.persistentDiceManager.buildImpulseMap(group.heldDice, group.launch));

			const bodyUpdates = [];
			for (const d of heldDice) {
				if (d.parent) {
					bodyUpdates.push({ id: d.id, position: { x: d.parent.position.x, y: d.parent.position.y, z: d.parent.position.z } });
				}
			}
			if (bodyUpdates.length > 0) {
				await this.physicsWorker.exec("setBodyPositions", { updates: bodyUpdates });
			}

			for (const d of heldDice) d.quaternion.set(0, 0, 0, 1);
		}

		// ghostify constrained persistent dice not being thrown
		const ghostifiedIds = [];
		for (const die of this.persistentDiceList) {
			if (die.userData?.constrained && !thrownPersistentIds.has(die.id)) {
				ghostifiedIds.push(die.id);
			}
		}
		if (ghostifiedIds.length > 0) {
			await this.physicsWorker.exec("setCollisionResponse", { ids: ghostifiedIds, enabled: false });
		}

		// === SIMULATE (one unified worker call) ===

		const persistentSfxList = persistentThrowData ? (persistentThrowData.sfxList || this.persistentDiceManager?.sfxListForUser?.(game.user) || []) : [];
		const collides = effects => effects?.some(sfx => sfx.moment === "collide");
		const hitEvents = DiceEvents.hitsWanted()
			|| !!throws?.some(notation => notation.dice.some(dice => collides(dice.specialEffects)))
			|| this.diceList.some(dicemesh => collides(dicemesh.specialEffects))
			|| !!persistentThrowData?.heldDice.some(dicemesh => !persistentThrowData.quietDice?.has(dicemesh) && DiceMaterial.reactingOn(dicemesh)?.reactions.some(reaction => reaction.moment === "collide"))
			|| persistentSfxList.some(line => DiceSFXManager.momentsOf(line).includes("collide"));

		this.rolling = true;

		const simResult = await simulateThrow(this, throws, { //GLUniverse Dice: shared tumbles
			minIterations: minIterations,
			nbIterationsBetweenRolls: this.nbIterationsBetweenRolls,
			framerate: this.framerate,
			canBeFlipped: game.settings.get("dice-so-nice", "diceCanBeFlipped"),
			impulses: impulses,
			hitEvents: hitEvents
		});

		if (!simResult) {
			console.error("[Dice So Nice] startUnifiedBatch: simulateThrow returned no result");
			this.rolling = false;
			if (ghostifiedIds.length > 0) {
				await this.physicsWorker.exec("setCollisionResponse", { ids: ghostifiedIds, enabled: true });
			}
			return null;
		}

		const { ids, quaternionsBuffers, positionsBuffers, hits, deads, iterationsNeeded, faceValues, finalQuaternions } = simResult;
		return {
			throws, persistentThrowData, minIterations, ghostifiedIds, persistentSfxList, hitEvents,
			ids, hits, deads, iterationsNeeded, faceValues, finalQuaternions,
			quaternions: quaternionsBuffers.map(buffer => new Float32Array(buffer)),
			positions: positionsBuffers.map(buffer => new Float32Array(buffer)),
			//mesh => the value read on it. A die whose result is this value is not turned
			read: null
		};
	}

	simulateUnseen(types) {
		const throwData = { dice: types.map(type => ({ type })) };
		this._vectors(throwData, ThrowLaunch.complete(null), die => this.dicefactory.get(die.type));
		const shapes = new Map();
		const specs = throwData.dice.map((die, i) => {
			const diceobj = this.dicefactory.get(die.type);
			shapes.set(diceobj.shape, { name: diceobj.shape, radius: diceobj.scale * this.dicefactory.baseScale, definition: DiceShapeLibrary.getWorkerDefinition(diceobj.shape) });
			return { id: `unseen${i}`, shape: diceobj.shape, vectordata: die.vectors, mass: diceobj.mass, startAtIteration: 0 };
		});
		return this.physicsWorker.exec('simulateUnseen', { shapes: [...shapes.values()], specs, nbIterationsBetweenRolls: this.nbIterationsBetweenRolls, framerate: this.framerate });
	}

	play(record, callback) {
		const { throws, persistentThrowData, ids, quaternions, positions, hits, deads, iterationsNeeded, faceValues, finalQuaternions, ghostifiedIds, persistentSfxList, hitEvents } = record;
		this.minIterations = record.minIterations;
		this._ghostifiedIds = ghostifiedIds;
		this.iterationsNeeded = iterationsNeeded;

		const idToIndex = new Map();
		ids.forEach((id, index) => idToIndex.set(id, index));

		// === POST-SIM: EPHEMERAL DICE ===

		const consumedSimIndices = new Set();
		const ephemeralDiceList = [...this.diceList, ...this.deadDiceList];

		for (const dice of ephemeralDiceList) {
			const index = idToIndex.get(dice.id);
			if (index !== undefined) {
				dice.sim = {
					dead: deads[index],
					stepQuaternions: quaternions[index],
					stepPositions: positions[index]
				};
				consumedSimIndices.add(index);
			} else if (dice.sim) {
				// not tracked in this sim: zero stale buffers so old collisions don't replay
				dice.sim.stepPositions = new Float32Array(1001 * 3);
				dice.sim.stepQuaternions = new Float32Array(1001 * 4);
			}
		}

		for (const dicemesh of this.diceList) {
			if (!dicemesh) continue;
			this.swapDiceFace(dicemesh, faceValues[dicemesh.id]);
		}

		this.diceScene.animatedDiceDetected = this.checkForAnimatedDice();

		for (const dicemesh of this.diceList) {
			if (dicemesh) dicemesh.result = null;
		}

		// === POST-SIM: PERSISTENT THROWN DICE ===

		if (persistentThrowData) {
			const { heldDice, forcedByMesh, roll, primaries } = persistentThrowData;

			const typeLabels = primaries
				? Array.from(new Set(primaries.map(d => d.notation.type.toUpperCase()))).join(", ")
				: "";

			let chatCarrierAssigned = false;
			for (const dicemesh of heldDice) {
				const diceobj = this.dicefactory.get(dicemesh.notation.type);
				if (!diceobj) continue;

				if (!forcedByMesh.has(dicemesh)) {
					console.warn("[Dice So Nice] Held die has no derived face value - skipping", { id: dicemesh.id });
					continue;
				}

				const simIdx = idToIndex.get(dicemesh.id);
				if (simIdx === undefined) {
					console.warn("[Dice So Nice] Thrown die not found in sim payload", { id: dicemesh.id });
					continue;
				}
				consumedSimIndices.add(simIdx);

				const stepPositions = positions[simIdx];
				const stepQuaternions = quaternions[simIdx];

				const rawFinalQuat = finalQuaternions[dicemesh.id];

				dicemesh.quaternion.set(0, 0, 0, 1);
				dicemesh.forcedResult = forcedByMesh.get(dicemesh);
				if (record.read?.get(dicemesh) !== dicemesh.forcedResult) this.swapDiceFace(dicemesh, faceValues[dicemesh.id]);

				const swapQuat = dicemesh.quaternion.clone();
				this.bakeSwapIntoQuaternionBuffer(stepQuaternions, swapQuat, iterationsNeeded);

				dicemesh.quaternion.set(0, 0, 0, 1);
				dicemesh.sim = {
					dead: false,
					stepQuaternions: stepQuaternions,
					stepPositions: stepPositions
				};

				const isChatCarrier = !chatCarrierAssigned;
				dicemesh.persistentThrow = {
					swapQuat: swapQuat.clone(),
					rawQuat: rawFinalQuat,
					roll: isChatCarrier ? roll : null,
					diceType: isChatCarrier ? typeLabels : null,
					ghostifiedIds: isChatCarrier ? ghostifiedIds : null
				};
				delete dicemesh.userData.pendingReplay;
				if (isChatCarrier) chatCarrierAssigned = true;
			}

			if (!chatCarrierAssigned && heldDice.length > 0) {
				console.warn("[Dice So Nice] Persistent batch throw produced no chat carrier");
			}

			const pdm = this.persistentDiceManager;
			if (pdm) {
				pdm.matchSFX(heldDice, persistentSfxList, roll, persistentThrowData.quietDice);
			}

		}

		// === POST-SIM: PERSISTENT BYSTANDERS ===
		// struck bystanders replay via updateThrowPlayback (runs for all throws, not just persistent)
		const pdmBystander = this.persistentDiceManager;
		const meshById = pdmBystander?._buildMeshByIdMap();
		if (pdmBystander) {
			for (let i = 0; i < ids.length; i++) {
				if (consumedSimIndices.has(i)) continue;
				const struckMesh = meshById.get(ids[i]);
				if (!struckMesh || struckMesh.userData?.constrained) continue;
				struckMesh.sim = {
					dead: struckMesh.sim?.dead ?? false,
					stepPositions: positions[i],
					stepQuaternions: quaternions[i]
				};
			}
		}

		// === PLAYBACK SETUP ===

		this.detectedCollides = this.soundManager.generateCollisionSounds(hits);
		this.replayHits = hitEvents ? hits.filter(hit => hit.position) : [];
		this.hitCursor = 0;
		this.meshById = this.replayHits.length ? meshById : null;
		this.throwDice = new Set([...this.diceList, ...(persistentThrowData?.heldDice ?? [])]);
		this.peers = ThrowEngine.peersOf(this.throwDice);
		this.iteration = 0;
		this.rolling = true;
		this.running = (new Date()).getTime();
		this.playbackStaleAt = persistentThrowData?.queuedAt ? persistentThrowData.queuedAt + 10000 : Infinity;
		this.callback = callback;
		this.throws = throws;

		for (const dicemesh of persistentThrowData?.heldDice ?? [])
			this.playEffects(dicemesh, "throw");
	}

	//Check if there's an animated dice to reduce render loop complexity if there's none
	checkForAnimatedDice() {
		for (const list of [this.diceList, this.deadDiceList, this.persistentDiceList]) {
			for (const dicemesh of list) {
				if (dicemesh && DiceScene.needsFrames(dicemesh))
					return true;
			}
		}
		return (!!this.objectGroup?.children.length && DiceScene.needsFrames(this.objectGroup)) || (!!this.trayGroup && DiceScene.needsFrames(this.trayGroup));
	}

	fireResultEvents() {
		for (let i = 0; i < this.diceList.length; i++) {
			DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.RESULT, this.diceList[i]);
		}
	}

	async handlePersistentThrowCompletion() {
		const promises = [];
		const landedBinds = [];
		for (const dicemesh of this.persistentDiceList) {
			const pt = dicemesh.persistentThrow;
			if (!pt) continue;

			if (dicemesh.userData.pendingBind) {
				landedBinds.push(dicemesh.userData.pendingBind);
				delete dicemesh.userData.pendingBind;
			}

			if (dicemesh.sim && dicemesh.parent) {
				const fi = this.iterationsNeeded;
				dicemesh.parent.position.fromArray(dicemesh.sim.stepPositions, fi * 3);
				if (pt.rawQuat) {
					const rq = pt.rawQuat;
					dicemesh.parent.quaternion.set(rq.x, rq.y, rq.z, rq.w);
				} else {
					dicemesh.parent.quaternion.fromArray(dicemesh.sim.stepQuaternions, fi * 4);
				}
			}
			if (pt.swapQuat) {
				dicemesh.quaternion.copy(pt.swapQuat);
			}
			DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.RESULT, dicemesh);

			if (pt.roll) {
				promises.push(
					pt.roll.toMessage({
						flavor: `${pt.diceType} - Persistent Dice`,
						flags: { "dice-so-nice": { persistent: true } }
					}).catch(err => {
						console.error("[Dice So Nice] Failed to create persistent dice chat message:", err);
						if (ui?.notifications) ui.notifications.warn("Dice So Nice: persistent roll failed to post to chat (see console).");
					})
				);
			}

			if (dicemesh.specialEffects) {
				promises.push(...this.playEffects(dicemesh, "result"));
				//die.result is null once the throw is over, so the effects on disappear are kept from this match
				const disappear = dicemesh.specialEffects.filter(sfx => sfx.moment === "disappear");
				if (disappear.length) dicemesh.specialEffects = disappear;
				else delete dicemesh.specialEffects;
			}

			delete dicemesh.sim;
			delete dicemesh.persistentThrow;
			dicemesh.die._keepsResult = true;
		}
		if (landedBinds.length) game.dice3d?.pendingThrows?.noteBindsLanded(landedBinds);
		return Promise.all(promises);
	}

	async handleSpecialEffectsInit() {
		return Promise.all(this.diceList.flatMap(dice => this.playEffects(dice, "result")));
	}
}
