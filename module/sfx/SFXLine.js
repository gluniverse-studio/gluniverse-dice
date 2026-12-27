import { DiceSFXManager } from './DiceSFXManager.js';

export class SFXLine {

	//types and roles are "all" or a Set, a line on a trigger has no type
	static selection(line) {
		const list = Array.isArray(line.diceType);
		const trigger = !list && DiceSFXManager.EXTRA_TRIGGER_RESULTS[line.diceType] ? line.diceType : null;
		let types = "all";
		if (list) types = new Set(line.diceType);
		else if (line.diceType !== "*") types = new Set(line.diceType && !trigger ? [line.diceType] : []);
		let roles = "all";
		if (Array.isArray(line.roles)) roles = new Set(line.roles);
		else if (line.role) roles = new Set([line.role]);
		return { types, roles, trigger };
	}

	static keys({ types, roles, trigger }) {
		if (trigger) return { diceType: trigger };
		const keys = { diceType: types === "all" ? "*" : SFXLine.diceType([...types]) };
		if (roles !== "all") keys.roles = [...roles];
		return keys;
	}

	static diceType(list) {
		return list.length === 1 ? list[0] : list;
	}

	static includes(selected, id) {
		return selected === "all" || selected.has(id);
	}
}
