import { DiceNotation, COMPOUND_DICE } from '../DiceNotation.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { RollRules } from './RollRules.js';

export class DiceThrow {

	static FAIR_SHAPES = ["d4", "d6", "d8", "d10", "d12", "d14", "d16", "d20", "d24", "d30"];

	static _thrown = new Map();

	//a roll evaluated inside the evaluation of another one joins the same hold. It must not wait for the dice of the first one
	static _open = null;

	static _byRoll = new WeakMap();

	static physicsThrow(roll, messageData, { queue, pipeline, factory }) {
		const claimed = DiceThrow._byRoll.get(roll);
		if (claimed?.roll === roll) return claimed;

		const source = messageData instanceof foundry.abstract.Document ? messageData.toObject() : messageData;
		const author = game.users.get(source.author?.id ?? source.author) ?? game.user;
		const speaker = source.speaker ?? null;
		const owner = RollRules.diceOwner(author, speaker, roll.data?.actorId, RollRules.shouldResolveOwner());
		const thrown = new DiceThrow(roll);
		DiceThrow._byRoll.set(roll, thrown);

		const context = { roll, user: owner.user, users: null, blind: false };
		Hooks.callAll("diceSoNiceRollStart", null, context);
		//when a module swaps the roll in the hook, Foundry's results are kept. The chat message then shows the swapped roll on every screen
		const swapped = !!context.dsnRoll || context.roll !== roll;
		if (context.blind || swapped || !DsnSettings.isEnabled() || !queue.box || queue.box.view.document.hidden) {
			thrown._results(null);
			thrown._land(false);
			return thrown;
		}

		const copy = roll.constructor.fromData(JSON.parse(JSON.stringify(roll)));
		pipeline._stampRole(copy);
		pipeline._stampAppearance(copy);
		if (roll.data?.actorId) {
			for (const term of copy.dice) term.options.dsnActorId ??= roll.data.actorId;
		}
		thrown._copies = new Map(roll.dice.map((term, i) => [term, copy.dice[i]]));
		const actor = ChatMessage.getSpeakerActor(owner.speaker);
		thrown._user = context.user;
		thrown._config = DsnSettings.ALL_CONFIG(context.user, actor);
		thrown._customization = DsnSettings.ALL_CUSTOMIZATION(context.user, factory, actor);
		thrown._launch = foundry.utils.getProperty(source, "flags.dice-so-nice.launch") ?? null;
		thrown._factory = factory;

		const hold = DiceThrow._open ?? new ThrowHold();
		if (!DiceThrow._open) {
			DiceThrow._open = hold;
			queue.enqueueHeld(hold).then(shown => {
				if (!shown) hold.drop();
			});
		}
		hold.join(thrown);
		return thrown;
	}

	static find(term) {
		return DiceThrow._thrown.get(term?.options?.dsnThrowId) ?? null;
	}

	static holdsAll(roll) {
		if (!DiceThrow._thrown.size) return false;
		const dice = roll.dice;
		return dice.length > 0 && dice.every(term => DiceThrow.find(term));
	}

	static thrownHere(notation) {
		if (!DiceThrow._thrown.size) return null;
		const landings = new Set();
		const throws = [];
		for (const group of notation.throws) {
			const dice = group.dice.filter(die => {
				const thrown = DiceThrow._thrown.get(die.options?.dsnThrowId);
				if (!thrown) return true;
				landings.add(thrown._landed);
				thrown._messageId ??= notation.messageId ?? null;
				thrown._effects?.forEach(effect => effect._messageId ??= thrown._messageId);
				return false;
			});
			if (dice.length) throws.push({ ...group, dice });
		}
		if (!landings.size) return null;
		return { throws, landed: Promise.all(landings).then(shown => shown.some(Boolean)) };
	}

	static ofHand(roll, results) {
		const thrown = new DiceThrow(roll);
		DiceThrow._byRoll.set(roll, thrown);
		for (const term of roll.dice) term.options.dsnThrowId = thrown.id;
		DiceThrow._thrown.set(thrown.id, thrown);
		thrown._results(results);
		return thrown;
	}

	constructor(roll) {
		this.id = foundry.utils.randomID();
		this.roll = roll;
		//for each thrown term, the meshes of each result (one mesh per digit for a d100)
		this._dice = new Map();
		this._hold = null;
		this._played = false;

		/**
		 * A promise of the faces read: a Map from each dice term of the roll to the results its dice landed on, in the order of its results.
		 * A term has null when its shape is not fair enough or when it was not thrown. Over the max number of dice, a term has fewer results than dice.
		 * The promise gives null when this client throws nothing.
		 * @type {Promise<Map<DiceTerm, number[]|null>|null>}
		 */
		this.results = new Promise(resolve => this._results = resolve);
		this._landed = new Promise(resolve => this._land = resolve);
		this._asked = new Promise(resolve => this._ask = resolve);
	}

	/**
	 * Throw more dice of a term on the same table, while the throw waits for play(). Useful for an explosion, a reroll, or a term whose number of dice was not known.
	 * They are shown after the earlier dice.
	 * @param {DiceTerm} term a dice term of the roll
	 * @param {number} count how many results of the term (default: 1)
	 * @returns {Promise<number[]|null>} the results read, null when nothing was thrown (over the max number of dice, or play() was already called)
	 */
	add(term, count = 1) {
		if (!this._hold || this._played) return Promise.resolve(null);
		return this._hold.simulate(() => this._throw([{ term, count }])).then(results => results?.get(term) ?? null);
	}

	/**
	 * Show the dice. Call it once the roll is evaluated.
	 * A die whose result differs from the face it landed on is turned, and the results that have no die yet get one.
	 * Calling it again returns the same promise.
	 * @returns {Promise<boolean>} resolved when the dice have finished rolling: true if they were shown, false if not
	 */
	play() {
		if (!this._played && this._hold) {
			this._played = true;
			//the chat message can be created before the dice of the last results are simulated, so their terms are marked now
			for (const term of this.roll.dice) {
				if (DiceNotation.SUPPORTED_FACES.includes(term.faces) && term.results.some((result, index) => !result.hidden && !this._dice.get(term)?.[index]))
					term.options.dsnThrowId = this.id;
			}
			DiceThrow._thrown.set(this.id, this);
			this._ask();
			this._hold.asked();
		}
		return this._landed;
	}

	async _first() {
		const parts = [];
		for (const term of this.roll.dice) {
			if (DiceNotation.SUPPORTED_FACES.includes(term.faces) && Number.isInteger(term.number) && term.number > 0)
				parts.push({ term, count: term.number });
		}
		const read = await this._throw(parts);
		this._results(read ? new Map(this.roll.dice.map(term => [term, read.get(term) ?? null])) : null);
	}

	async _throw(parts, forced = false) {
		const hold = this._hold;
		const asked = [];
		for (const { term, count, from = this._dice.get(term)?.length ?? 0 } of parts) {
			const room = Math.min(count, hold.room());
			if (room <= 0) continue;
			hold.count += room;
			asked.push({ term: this._copy(term), from, count: room, termIndex: this.roll.dice.indexOf(term), original: term });
		}
		if (!asked.length) return null;

		const notation = DiceNotation.forTerms(asked, this._config, this._user);
		const throwData = notation.throws[0];
		throwData.dsnConfig = this._customization;
		throwData.rollTotal = null;
		throwData.messageId = null;
		throwData.launch = this._launch;
		throwData.launchSeed = foundry.utils.randomID();
		const hitEvents = Object.values(this._customization.specialEffects ?? {}).some(sfx => sfx.moment === "collide") || asked.some(({ term }) => term.options?.sfx?.moment === "collide");
		const record = await hold.box.throwEngine.simulate([throwData], null, { clear: hold.first, hitEvents });
		hold.first = false;
		if (!record) return null;
		hold.records.push({ thrown: this, record });
		record.read = new Map();
		DiceThrow._thrown.set(this.id, this);

		const meshOf = new Map(record.dice.map(mesh => [mesh.notation, mesh]));
		const results = new Map();
		let k = 0;
		for (const { original: term, from, count } of asked) {
			term.options.dsnThrowId = this.id;
			const perResult = COMPOUND_DICE[term.faces]?.length ?? 1;
			const entries = this._dice.get(term) ?? [];
			this._dice.set(term, entries);
			const thrown = [];
			for (let index = from; index < from + count; index++) {
				entries[index] = throwData.dice.slice(k, k + perResult).map(die => meshOf.get(die.vectors) ?? null);
				thrown.push(entries[index]);
				k += perResult;
			}
			if (forced) continue;
			//a result known before the throw, like a manual one, is not read
			thrown.splice(0, Math.max(0, this._copy(term).results.length - from));
			if (!DiceThrow._readable(term, thrown)) {
				results.set(term, null);
				continue;
			}
			const values = [];
			for (const meshes of thrown) {
				if (meshes.some(mesh => !mesh)) break;
				values.push(this._read(term, meshes, record));
			}
			results.set(term, values);
		}
		return results;
	}

	static _readable(term, thrown) {
		return !term.constructor._dsnCustomTerm && thrown.every(meshes => meshes.every(mesh => !mesh || DiceThrow.FAIR_SHAPES.includes(mesh.shape)));
	}

	_read(term, meshes, record) {
		const reads = meshes.map(mesh => this._factory.get(mesh.notation.type).resultOf(record.faceValues[mesh.id]));
		const places = COMPOUND_DICE[term.faces];
		meshes.forEach((mesh, p) => {
			const read = places ? reads[p] % 10 : reads[p];
			mesh.forcedResult = read;
			record.read.set(mesh, read);
		});
		return places ? DiceNotation.compoundResult(reads, places) : reads[0];
	}

	async _finish() {
		const missing = [];
		for (const term of this.roll.dice) {
			if (!DiceNotation.SUPPORTED_FACES.includes(term.faces)) continue;
			const entries = this._dice.get(term) ?? [];
			const places = COMPOUND_DICE[term.faces];
			term.results.forEach((result, index) => {
				const meshes = entries[index];
				if (!meshes) {
					if (!result.hidden) missing.push({ term, count: 1, from: index });
					return;
				}
				for (const [p, mesh] of meshes.entries()) {
					if (mesh) mesh.forcedResult = places ? DiceNotation.compoundDigit(result.result, places[p]) : result.result;
				}
			});
		}
		for (const { term } of missing) this._copy(term).results = term.results;
		if (missing.length) await this._throw(missing, true);
		this._matchEffects();
	}

	_matchEffects() {
		const terms = this.roll.dice;
		//DiceNotation writes into the results of the terms it gets, so we give it copies
		const finished = terms.map(term => {
			const copy = foundry.dice.terms.RollTerm.fromData(JSON.parse(JSON.stringify(term)));
			copy.options = foundry.utils.deepClone(this._copy(term).options);
			return copy;
		});
		const notation = new DiceNotation({ dice: finished }, this._config, this._user);
		const lines = Object.values(this._customization.specialEffects ?? {});
		const digits = new Map();
		this._effects = [];
		for (const throwData of notation.throws) {
			DiceNotation.matchEffects(throwData.dice, lines, this.roll.total, { _messageId: this._messageId ?? null });
			for (const die of throwData.dice) {
				const key = `${die.termIndex}:${die.resultIndex}`;
				const digit = digits.get(key) ?? 0;
				digits.set(key, digit + 1);
				const mesh = this._dice.get(terms[die.termIndex])?.[die.resultIndex]?.[digit];
				if (mesh) mesh.specialEffects = die.specialEffects;
				this._effects.push(...(die.specialEffects ?? []));
			}
		}
	}

	_copy(term) {
		if (!this._copies.has(term)) this._copies.set(term, foundry.dice.terms.RollTerm.fromData(JSON.parse(JSON.stringify(term))));
		return this._copies.get(term);
	}

	//the registry only keeps the promise, for a chat message of the roll created after the dice finished rolling
	_release(shown) {
		if (DiceThrow._thrown.has(this.id)) DiceThrow._thrown.set(this.id, { _landed: this._landed });
		this._hold = this._factory = this._config = this._customization = this._user = this._launch = null;
		this._dice = this._copies = this._effects = null;
		this.roll = null;
		this._land(shown);
	}
}

class ThrowHold {

	constructor() {
		this.throws = [];
		this.records = [];
		this.box = null;
		this.count = 0;
		this.first = true;
		this._started = new Promise(resolve => this._start = resolve);
		this._simulations = this._started;
	}

	//the number of results left under the max number of dice, counted like a chat roll
	room() {
		return game.settings.get("dice-so-nice", "maxDiceNumber") - 1 - this.count;
	}

	join(thrown) {
		thrown._hold = this;
		this.throws.push(thrown);
		this.simulate(() => thrown._first());
	}

	simulate(task) {
		const done = this._simulations.then(task);
		this._simulations = done;
		return done;
	}

	asked() {
		if (DiceThrow._open === this && this.throws.every(thrown => thrown._played)) DiceThrow._open = null;
	}

	drop() {
		if (DiceThrow._open === this) DiceThrow._open = null;
		for (const thrown of this.throws) {
			thrown._results(null);
			thrown._release(false);
		}
		this.throws = [];
	}

	//each simulation is made on top of the dice of the simulations before it, so they are all played in that order once every roll is finished
	async run(box) {
		this.box = box;
		box.hold(true);
		this._start();
		for (let i = 0; i < this.throws.length; i++) {
			const thrown = this.throws[i];
			await thrown._asked;
			await this.simulate(() => thrown._finish());
		}
		const last = new Map(this.records.map(({ thrown }, i) => [thrown, i]));
		for (const [i, { thrown, record }] of this.records.entries()) {
			await box.playHeld(record);
			if (last.get(thrown) === i) thrown._release(true);
		}
		for (const thrown of this.throws) if (!last.has(thrown)) thrown._release(false);
		this.throws = [];
		this.records = [];
		this.box = null;
		box.hold(false);
	}
}
