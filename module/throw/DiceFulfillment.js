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

		if (!ours.length || !game.dice3d || game.dice3d.messageHookDisabled) return;
		this._thrown = game.dice3d.physicsThrow(this.roll);
		const results = await this._thrown.results;
		if (!results) return;
		for (const term of ours) this._give(term, results.get(term));
	}

	async resolveResult(term, method, options) {
		if (method !== DiceFulfillment.METHOD) return this._otherWindow().resolveResult(term, method, options);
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
		if (!this._thrown) return;
		this._give(term, await this._thrown.add(term, term.number));
	}

	close() {
		this._window?.close();
	}

	_give(term, values) {
		if (!values?.length) return;
		this._decided.add(term);
		term.results.push(...values.slice(term.results.length).map(result => ({ result, active: true })));
		term.method = DiceFulfillment.METHOD;
	}

	_otherWindow() {
		return this._window ??= new foundry.applications.dice.RollResolver(this.roll);
	}
}
