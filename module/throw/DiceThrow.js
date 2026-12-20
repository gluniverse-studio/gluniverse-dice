import { DiceNotation, COMPOUND_DICE } from '../DiceNotation.js';
import { DsnSettings } from '../settings/DsnSettings.js';

export class DiceThrow {

	static FAIR_SHAPES = ["d4", "d6", "d8", "d10", "d12", "d14", "d16", "d20", "d24", "d30"];

	static _byRoll = new WeakMap();

	static physicsThrow(roll, queue) {
		const claimed = DiceThrow._byRoll.get(roll);
		if (claimed) return claimed;
		const thrown = new DiceThrow(roll, queue);
		const parts = roll.dice.filter(term => Number.isInteger(term.number)).map(term => ({ term, count: term.number }));
		thrown.results = thrown._throw(parts).then(read => read && new Map(roll.dice.map(term => [term, read.get(term) ?? null])));
		return thrown;
	}

	static ofHand(roll, results) {
		const thrown = new DiceThrow(roll, null);
		thrown.results = Promise.resolve(results);
		return thrown;
	}

	constructor(roll, queue) {
		this._queue = queue;
		this._count = 0;

		/**
		 * A promise of the faces read: a Map from each dice term of the roll to the results its dice landed on, in the order of its results.
		 * A term has null when its shape is not fair enough or when it was not thrown. Over the max number of dice, a term has fewer results than dice.
		 * The promise gives null when this client throws nothing.
		 * @type {Promise<Map<DiceTerm, number[]|null>|null>}
		 */
		this.results = null;
		DiceThrow._byRoll.set(roll, this);
		//foundry evaluates each roll of a pool with its own resolver
		if (roll instanceof foundry.dice.terms.PoolTerm)
			for (const sub of roll.rolls) DiceThrow._byRoll.set(sub, this);
	}

	/**
	 * Throw more dice of a term. Useful for an explosion, a reroll, or a term whose number of dice was not known.
	 * @param {DiceTerm} term a dice term of the roll
	 * @param {number} count how many results of the term (default: 1)
	 * @returns {Promise<number[]|null>} the results read, null when nothing was thrown (a shape that is not fair enough, or over the max number of dice)
	 */
	add(term, count = 1) {
		return this._throw([{ term, count }]).then(read => read?.get(term) ?? null);
	}

	async _throw(parts) {
		const box = this._queue?.box;
		if (!DsnSettings.isEnabled() || !box?.initialized || box.view.document.hidden) return null;
		const factory = box.dicefactory;
		const asked = [];
		const types = [];
		for (const { term, count } of parts) {
			const perResult = DiceThrow._types(term, factory);
			//the number of results left under the max number of dice, counted like a chat roll
			const room = Math.min(count, game.settings.get("dice-so-nice", "maxDiceNumber") - 1 - this._count);
			if (!perResult || room <= 0) continue;
			this._count += room;
			asked.push({ term, count: room, perResult });
			for (let i = 0; i < room; i++) types.push(...perResult);
		}
		if (!types.length) return null;

		const thrown = box.throwEngine.simulateUnseen(types);
		//a rebuild of the box ends its worker and waits for the queue, so the queue waits for this throw
		this._queue.hold(Promise.allSettled([thrown]));
		const reads = (await thrown).map((face, i) => factory.get(types[i]).resultOf(face));

		const results = new Map();
		let k = 0;
		for (const { term, count, perResult } of asked) {
			const places = COMPOUND_DICE[term.faces];
			const values = [];
			for (let i = 0; i < count; i++) {
				const digits = reads.slice(k, k += perResult.length);
				values.push(places ? DiceNotation.compoundResult(digits, places) : digits[0]);
			}
			results.set(term, values);
		}
		return results;
	}

	static _types(term, factory) {
		if (term.constructor._dsnCustomTerm || !DiceNotation.SUPPORTED_FACES.includes(term.faces)) return null;
		const types = DiceNotation.typesOf(term);
		return types.every(type => DiceThrow.FAIR_SHAPES.includes(factory.get(type)?.shape)) ? types : null;
	}

	static _readable(term, meshes) {
		return !term.constructor._dsnCustomTerm && meshes.every(mesh => DiceThrow.FAIR_SHAPES.includes(mesh.shape));
	}
}
