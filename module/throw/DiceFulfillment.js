import { DiceNotation } from '../DiceNotation.js';
import { DiceThrow } from './DiceThrow.js';
import { RollRules } from './RollRules.js';

export class DiceFulfillment {

	static METHOD = "dice-so-nice";

	//has to be done at init. Chat messages rebuild their rolls when they are loaded and Foundry drops a method that is not registered yet
	static register() {
		CONFIG.Dice.fulfillment.methods[DiceFulfillment.METHOD] = {
			label: "DICESONICE.fulfillmentMethod",
			icon: '<i class="fa-solid fa-dice"></i>',
			interactive: true,
			resolver: DiceResolver
		};
	}

	static methodOf(term) {
		const config = game.settings.get("core", foundry.dice.Roll.DICE_CONFIGURATION_SETTING);
		return config[term.denomination] || config.default || CONFIG.Dice.fulfillment.defaultMethod;
	}
}

class DiceResolver {

	constructor(roll) {
		this.roll = roll;
		this._thrown = null;
		this._window = null;
		this._decided = new Set();
	}

	async awaitFulfillment() {
		const terms = foundry.dice.Roll.defaultImplementation.identifyFulfillableTerms(this.roll.terms);
		const ours = terms.filter(term => DiceFulfillment.methodOf(term) === DiceFulfillment.METHOD);
		//Foundry's window skips a term that has an id, so it only shows the dice of the other methods
		for (const term of ours) term._id ??= foundry.utils.randomID();
		if (terms.length > ours.length) await this._otherWindow().awaitFulfillment();

		const speaker = ChatMessage.getSpeaker();
		if (!this._throws(speaker)) return;
		const decided = ours.filter(term => this._decides(term));
		if (!decided.length) return;
		this._thrown = game.dice3d.physicsThrow(this.roll, { speaker });
		const results = await this._thrown.results;
		if (!results) return;
		for (const term of decided) this._give(term, results.get(term));
	}

	async resolveResult(term, method, options) {
		if (method !== DiceFulfillment.METHOD) {
			//Foundry's window never answers when it is closed while it waits for a result
			//so we play the dice already thrown and the queue goes on
			const other = this._otherWindow();
			const free = () => this._thrown?.play();
			other.addEventListener("close", free, { once: true });
			const result = await other.resolveResult(term, method, options);
			other.removeEventListener("close", free);
			return result;
		}
		if (!this._decided.has(term)) return;
		return (await this._thrown.add(term, 1))?.[0];
	}

	async addTerm(term) {
		const method = DiceFulfillment.methodOf(term);
		if (method !== DiceFulfillment.METHOD) {
			if (foundry.dice.Roll.defaultImplementation.identifyFulfillableTerms([term]).length) return this._otherWindow().addTerm(term);
			return;
		}
		term._id ??= foundry.utils.randomID();
		if (!this._thrown || !this._decides(term)) return;
		this._give(term, await this._thrown.add(term, term.number));
	}

	close() {
		this._window?.close();
		return this._thrown?.play();
	}

	_decides(term) {
		if (term.constructor._dsnCustomTerm || !Number.isInteger(term.number) || term.number <= 0 || !DiceNotation.SUPPORTED_FACES.includes(term.faces)) return false;
		const type = term instanceof foundry.dice.terms.Die ? `d${term.faces}` : `d${term.constructor.DENOMINATION}`;
		return DiceThrow.FAIR_SHAPES.includes(game.dice3d.DiceFactory.get(type)?.shape);
	}

	_throws(speaker) {
		const dice3d = game.dice3d;
		if (!dice3d?.box?.initialized || !dice3d.isEnabled() || dice3d.messageHookDisabled || dice3d.box.view.document.hidden) return false;
		if (game.settings.get("core", "messageMode") === "blind" || RollRules.isHiddenNpc(speaker)) return false;
		return !DiceResolver._fails(this.roll.terms);
	}

	//Foundry stops the evaluation of these rolls after the first results and their throw would never end
	//a string outside a function, an unknown function, more than 999 dice, an endless explosion or reroll
	static _fails(terms, inFunction = false) {
		const { StringTerm, DiceTerm, ParentheticalTerm, PoolTerm, FunctionTerm } = foundry.dice.terms;
		return terms.some(term => {
			if (term instanceof StringTerm) return !inFunction;
			if (term instanceof FunctionTerm) return !term.function || term.rolls.some(roll => DiceResolver._fails(roll.terms, true));
			if (term instanceof DiceTerm) return Math.abs(term.number) > 999 || DiceResolver._endless(term) || [term._number, term._faces].some(inner => inner instanceof foundry.dice.Roll && DiceResolver._fails(inner.terms, inFunction));
			if (term instanceof ParentheticalTerm) return !!term.roll && DiceResolver._fails(term.roll.terms, inFunction);
			if (term instanceof PoolTerm) return term.rolls.some(roll => DiceResolver._fails(roll.terms, inFunction));
			return false;
		});
	}

	//same parsing as Foundry's Die.explode and Die.reroll
	static _endless(term) {
		if (!(term instanceof foundry.dice.terms.Die) || !Number.isInteger(term.faces)) return false;
		return term.modifiers.some(modifier => {
			const match = modifier.match(/^(x|rr)([0-9]+)?([<>=]+)?([0-9]+)?$/i);
			if (!match) return false;
			let [, kind, max, comparison, target] = match;
			if (max && !(target || comparison)) {
				target = max;
				max = null;
			}
			if (max) return false;
			target = Number.isNumeric(target) ? parseInt(target) : (kind.toLowerCase() === "x" ? term.faces : 1);
			return Array.from({ length: term.faces }, (_, i) => term.minValue + i).every(face => foundry.dice.terms.DiceTerm.compareResult(face, comparison || "=", target));
		});
	}

	_give(term, values) {
		if (!values?.length) return;
		//a package that called physicsThrow itself may have already written these faces in the term
		const given = term.results.map(r => r.result);
		if (given.some((result, i) => result !== values[i])) return;
		this._decided.add(term);
		term.results.push(...values.slice(given.length).map(result => ({ result, active: true })));
		term.method = DiceFulfillment.METHOD;
	}

	_otherWindow() {
		return this._window ??= new foundry.applications.dice.RollResolver(this.roll);
	}
}
