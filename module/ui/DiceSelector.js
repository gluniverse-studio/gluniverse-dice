//a field that opens a list of dice types, roles and triggers. Its value has the shape SFXLine.selection reads from a line
//{ types, roles, trigger }, where types and roles are "all" or a Set and trigger is an id or null
export class DiceSelector {

	static WIDTH = 300;
	static _selectors = new WeakMap();
	static _count = 0;

	static of(holder) {
		return DiceSelector._selectors.get(holder) ?? null;
	}

	static _element(tag, className, text = null) {
		const element = document.createElement(tag);
		element.className = className;
		if (text !== null) element.textContent = text;
		return element;
	}

	static _includes(kept, id) {
		return kept === "all" || kept.has(id);
	}

	static _toggled(kept, ids, id) {
		const ticked = new Set(ids.filter(one => DiceSelector._includes(kept, one)));
		if (ticked.has(id)) ticked.delete(id);
		else ticked.add(id);
		return ids.every(one => ticked.has(one)) ? "all" : new Set(ids.filter(one => ticked.has(one)));
	}

	//choices is { types: [id], roles: [{ id, name }], triggers: [{ id, name }] }
	static reading({ types, roles, trigger }, choices) {
		if (trigger) return { text: choices.triggers?.find(one => one.id === trigger)?.name ?? trigger, tooltip: "", none: false };
		const tips = [];
		const allTypes = types === "all" || choices.types.every(type => types.has(type));
		let text;
		if (allTypes) text = game.i18n.localize("DICESONICE.AllDice");
		else if (!types.size) text = game.i18n.localize("DICESONICE.sfxNoDice");
		else if (types.size === 1) text = [...types][0];
		else {
			text = game.i18n.format("DICESONICE.sfxTypeCount", { count: types.size });
			tips.push([...types].join(", "));
		}
		const none = !allTypes && !types.size;
		const roleNames = DiceSelector._roleNames(roles, choices.roles);
		if (!roleNames) return { text, tooltip: tips.map(tip => foundry.utils.escapeHTML(tip)).join("<br>"), none };
		if (roleNames.length > 1) tips.push(roleNames.join(", "));
		return {
			text: game.i18n.format("DICESONICE.sfxDiceRoles", { dice: text, roles: DiceSelector._rolesText(roleNames) }),
			tooltip: tips.map(tip => foundry.utils.escapeHTML(tip)).join("<br>"),
			none: none || !roleNames.length
		};
	}

	static _roleNames(roles, listed) {
		if (roles === "all" || listed.every(role => roles.has(role.id))) return null;
		return [...roles].map(id => listed.find(role => role.id === id)?.name ?? id);
	}

	static _rolesText(names) {
		if (!names) return game.i18n.localize("DICESONICE.sfxAllRoles");
		if (!names.length) return game.i18n.localize("DICESONICE.sfxNoRole");
		return names.length === 1 ? names[0] : game.i18n.format("DICESONICE.sfxRoleCount", { count: names.length });
	}

	constructor(holder, { value, types, roles, triggers = [], id = null, label = "", onChange = null, onOpen = null, onClose = null }) {
		this.choices = { types, roles, triggers };
		this.options = { label, onChange, onOpen, onClose };
		this._value = value;
		this.panel = null;
		DiceSelector._selectors.set(holder, this);

		const button = this.button = DiceSelector._element("button", "dsn-picker-button dsn-dice-button");
		button.type = "button";
		button.id = id ?? `dsn-dice-${++DiceSelector._count}`;
		button.setAttribute("aria-expanded", "false");
		button.append(DiceSelector._element("i", "fa-solid fa-dice-d6"), DiceSelector._element("span", "dsn-picker-value"), DiceSelector._element("i", "fa-solid fa-chevron-down"));
		holder.append(button);
		button.addEventListener("click", () => this.panel ? this.close({ focus: true }) : this.open());
		//keep the focus in the open list, so the click on the field closes it and does not open it again
		button.addEventListener("mousedown", event => {
			if (this.panel) event.preventDefault();
		});
		this.refresh();
	}

	get value() {
		return this._value;
	}

	set value(value) {
		this._value = value;
		this.refresh();
		if (this.panel) this._sync();
	}

	refresh() {
		const reading = DiceSelector.reading(this._value, this.choices);
		const shown = this.button.querySelector(".dsn-picker-value");
		shown.textContent = reading.text;
		shown.classList.toggle("dsn-dice-none", reading.none);
		if (reading.tooltip) this.button.dataset.tooltip = reading.tooltip;
		else delete this.button.dataset.tooltip;
	}

	open() {
		if (this.panel) return;
		const panel = this.panel = DiceSelector._element("div", "dsn-dice-panel");
		panel.tabIndex = -1;
		panel.setAttribute("role", "group");
		if (this.options.label) panel.setAttribute("aria-label", this.options.label);
		const { types, roles, triggers } = this.choices;
		panel.append(this._head("DICESONICE.sfxDiceTypes", "types"), this._grid("type", types.map(id => ({ id, name: id }))));
		panel.append(this._head("DICESONICE.sfxRoles", "roles", true), this._grid("role", roles));
		if (triggers.length) {
			const list = DiceSelector._element("div", "dsn-dice-triggers");
			for (const trigger of triggers) list.append(this._choice("trigger", trigger, "radio"));
			panel.append(this._head("DICESONICE.sfxTriggers"), list);
		}
		this._rolesOpen = !!DiceSelector._roleNames(this._value.roles, roles);
		this._sync();
		this.button.after(panel);
		this.button.setAttribute("aria-expanded", "true");
		this._place();

		panel.addEventListener("click", event => this._onClick(event));
		panel.addEventListener("keydown", event => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			event.stopPropagation();
			this.close({ focus: true });
		});
		panel.addEventListener("focusout", event => {
			if (event.relatedTarget && !panel.contains(event.relatedTarget)) this.close();
		});
		panel.addEventListener("change", event => event.stopPropagation());
		panel.addEventListener("input", event => event.stopPropagation());
		this._outside = event => {
			if (!panel.contains(event.target) && !this.button.contains(event.target)) this.close();
		};
		this.button.ownerDocument.addEventListener("pointerdown", this._outside, true);
		panel.focus({ preventScroll: true });
		this.options.onOpen?.();
	}

	close({ focus = false } = {}) {
		const panel = this.panel;
		if (!panel) return;
		this.panel = null;
		this.button.ownerDocument.removeEventListener("pointerdown", this._outside, true);
		this.button.setAttribute("aria-expanded", "false");
		game.tooltip.deactivate();
		panel.remove();
		if (focus) this.button.focus();
		this.options.onClose?.(this._value);
	}

	_head(title, kind = null, fold = false) {
		const head = DiceSelector._element("div", "dsn-dice-head");
		if (fold) {
			const name = DiceSelector._element("button", "dsn-dice-title dsn-dice-fold");
			name.type = "button";
			name.dataset.dice = "fold";
			name.append(DiceSelector._element("i", "fa-solid fa-chevron-down dsn-dice-chevron"), DiceSelector._element("span", "", game.i18n.localize(title)), DiceSelector._element("span", "dsn-dice-fold-value"));
			head.append(name);
		} else head.append(DiceSelector._element("span", "dsn-dice-title", game.i18n.localize(title)));
		if (kind) {
			for (const [action, text] of [["all", "DICESONICE.All"], ["none", "DICESONICE.None"]]) {
				const button = DiceSelector._element("button", "dsn-dice-action", game.i18n.localize(text));
				button.type = "button";
				button.dataset.dice = `${kind}-${action}`;
				head.append(button);
			}
		}
		return head;
	}

	_grid(kind, entries) {
		const grid = DiceSelector._element("div", "dsn-dice-grid");
		if (kind === "role") grid.dataset.dicePart = "roles";
		for (const entry of entries) grid.append(this._choice(kind, entry));
		return grid;
	}

	_choice(kind, { id, name }, type = "checkbox") {
		const choice = DiceSelector._element("label", "dsn-dice-choice");
		const input = document.createElement("input");
		input.type = type;
		input.value = id;
		input.dataset.dice = kind;
		choice.append(input, name);
		return choice;
	}

	_sync() {
		const { types, roles, trigger } = this._value;
		for (const input of this.panel.querySelectorAll("input[data-dice]")) {
			const kind = input.dataset.dice;
			if (kind === "trigger") input.checked = input.value === trigger;
			else input.checked = DiceSelector._includes(kind === "type" ? types : roles, input.value);
		}
		for (const grid of this.panel.querySelectorAll(".dsn-dice-grid")) grid.classList.toggle("dsn-dice-inactive", !!trigger);
		const fold = this.panel.querySelector(".dsn-dice-fold");
		fold.setAttribute("aria-expanded", String(this._rolesOpen));
		fold.parentElement.classList.toggle("dsn-dice-folded", !this._rolesOpen);
		fold.querySelector(".dsn-dice-fold-value").textContent = DiceSelector._rolesText(DiceSelector._roleNames(roles, this.choices.roles));
		for (const part of this.panel.querySelectorAll('[data-dice="roles-all"], [data-dice="roles-none"], [data-dice-part="roles"]')) part.hidden = !this._rolesOpen;
	}

	_onClick(event) {
		//a click on the name of a choice reaches its input as a click of its own
		const target = event.target.closest("[data-dice]");
		if (!target) return;
		const kind = target.dataset.dice;
		if (kind === "fold") {
			this._rolesOpen = !this._rolesOpen;
			this._sync();
			this._place();
			return;
		}
		this._value = this._apply(kind, target.value);
		this._sync();
		this.refresh();
		this._place();
		this.options.onChange?.(this._value);
	}

	_apply(kind, id) {
		const { types, roles, trigger } = this._value;
		if (kind === "trigger") return { types, roles, trigger: trigger === id ? null : id };
		const value = { types, roles, trigger: null };
		const roleIds = this.choices.roles.map(role => role.id);
		if (kind === "type") value.types = DiceSelector._toggled(types, this.choices.types, id);
		else if (kind === "types-all") value.types = "all";
		else if (kind === "types-none") value.types = new Set();
		else if (kind === "role") value.roles = DiceSelector._toggled(roles, roleIds, id);
		else if (kind === "roles-all") value.roles = "all";
		else if (kind === "roles-none") value.roles = new Set();
		return value;
	}

	_place() {
		const panel = this.panel;
		const base = panel.offsetParent?.getBoundingClientRect();
		if (!base) return;
		const field = this.button.getBoundingClientRect();
		const room = this.button.closest(".window-content")?.getBoundingClientRect() ?? base;
		const width = DiceSelector.WIDTH;
		const left = field.left + width > room.right ? field.right - width : field.left;
		panel.style.maxHeight = "";
		Object.assign(panel.style, { left: `${left - base.left}px`, width: `${width}px` });
		const height = panel.offsetHeight;
		const below = room.bottom - field.bottom - 4;
		const above = field.top - room.top - 4;
		const up = height > below && above > below;
		const shown = Math.min(height, up ? above : below);
		if (shown < height) panel.style.maxHeight = `${shown}px`;
		panel.style.top = `${(up ? field.top - shown - 2 : field.bottom + 2) - base.top}px`;
	}
}
