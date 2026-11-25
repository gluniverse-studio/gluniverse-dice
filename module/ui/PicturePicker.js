//a list of pictures over a hidden select that keeps the value: a pick sets it and fires a change, a change of the select redraws the button
export class PicturePicker {

	static FILTER_ABOVE = 20;
	static UNDER_WIDTH = 320;
	static REST_TIME = 400;
	static BACK_TIME = 150;
	static _pickers = new WeakMap();
	static _count = 0;

	static of(select) {
		return PicturePicker._pickers.get(select) ?? null;
	}

	static _element(tag, className, text = null) {
		const element = document.createElement(tag);
		element.className = className;
		if (text !== null) element.textContent = text;
		return element;
	}

	static _image(url) {
		const image = document.createElement("img");
		image.src = url;
		image.alt = "";
		return image;
	}

	static _fill(square, picture) {
		if (picture?.url) square.replaceChildren(PicturePicker._image(picture.url));
		else if (picture?.sign) square.replaceChildren(PicturePicker._element("i", `dsn-picker-sign ${picture.sign}`));
		else square.replaceChildren();
	}

	//picture(entry): { url }, { draw(signal) } that resolves to a url or null, { sign } with the classes of an icon, or null for a name only
	//entries(): [{ value, label, group, part, disabled }], the options of the select by default. a part is a title over the groups that follow
	//extra(entry): { icon, label, run(entry) }, a button over the tile. area(): the rect the open list covers
	//hover(value): the value of the tile the pointer or the focus rests on, null for none, also when the list closes without a pick
	constructor(select, { picture = () => null, entries = null, tooltip = null, area = null, extra = null, hover = null, onOpen = null, onClose = null } = {}) {
		this.select = select;
		this.options = { picture, entries, tooltip, area, extra, hover, onOpen, onClose };
		this.panel = null;
		this._rest = null;
		this._items = new Map();
		this._buttonJob = null;
		PicturePicker._pickers.set(select, this);

		select.classList.add("dsn-picker-select");
		select.tabIndex = -1;
		select.setAttribute("aria-hidden", "true");
		const button = this.button = PicturePicker._element("button", "dsn-picker-button");
		button.type = "button";
		button.id = `dsn-picker-${++PicturePicker._count}`;
		button.setAttribute("aria-expanded", "false");
		button.append(PicturePicker._element("span", "dsn-picker-picture"), PicturePicker._element("span", "dsn-picker-value"), PicturePicker._element("i", "fa-solid fa-chevron-down"));
		select.after(button);
		const label = select.closest(".form-group")?.querySelector(":scope > label");
		if (label) label.htmlFor = button.id;
		this.label = label?.textContent.trim() ?? "";

		button.addEventListener("click", () => this.panel ? this.close({ focus: true }) : this.open());
		//keep the focus in the open list, so the click on the field closes it and does not open it again
		button.addEventListener("mousedown", event => {
			if (this.panel) event.preventDefault();
		});
		select.addEventListener("change", () => this.refresh());
		new MutationObserver(() => this.refresh()).observe(select, { attributes: true, attributeFilter: ["disabled", "aria-disabled"], childList: true, subtree: true });
		this.refresh();
	}

	static selectEntries(select) {
		const entries = [];
		for (const node of select.children) {
			const group = node.tagName === "OPTGROUP" ? node.label : null;
			for (const option of group === null ? [node] : node.children)
				entries.push({ value: option.value, label: option.textContent.trim(), group, disabled: option.disabled || node.disabled });
		}
		return entries;
	}

	entries() {
		return this.options.entries ? this.options.entries() : PicturePicker.selectEntries(this.select);
	}

	get greyed() {
		return this.button.disabled || this.button.ariaDisabled === "true";
	}

	refresh() {
		const button = this.button;
		button.disabled = this.select.disabled;
		button.ariaDisabled = this.select.getAttribute("aria-disabled") === "true" ? "true" : null;
		if (this.greyed) this.close();
		const entry = this.entries().find(entry => entry.value === this.select.value) ?? null;
		button.querySelector(".dsn-picker-value").textContent = entry?.label ?? "";
		const square = button.querySelector(".dsn-picker-picture");
		const same = !!entry && entry.value === this._shown;
		this._shown = entry?.value;
		const picture = entry ? this.options.picture(entry) : null;
		const previous = this._buttonJob;
		this._buttonJob = null;
		if (picture?.draw && !picture.url) {
			if (!same) square.replaceChildren();
			const job = this._buttonJob = new AbortController();
			picture.draw(job.signal).then(url => {
				if (!job.signal.aborted) PicturePicker._fill(square, { url });
			}, () => {
				if (!job.signal.aborted) square.replaceChildren();
			});
		} else {
			PicturePicker._fill(square, picture);
		}
		previous?.abort();
	}

	open() {
		if (this.panel || this.greyed) return;
		const panel = this.panel = PicturePicker._element("div", "dsn-picker-panel");
		panel.tabIndex = -1;
		const entries = this.entries();
		const top = PicturePicker._element("div", "dsn-picker-top");
		const head = PicturePicker._element("button", "dsn-picker-head");
		head.type = "button";
		head.setAttribute("aria-expanded", "true");
		head.append(PicturePicker._element("span", "dsn-picker-label", this.label), this.button.querySelector(".dsn-picker-picture").cloneNode(true),
			this.button.querySelector(".dsn-picker-value").cloneNode(true), PicturePicker._element("i", "fa-solid fa-chevron-up"));
		top.append(head);
		this.filter = null;
		if (entries.length > PicturePicker.FILTER_ABOVE) {
			const filter = this.filter = PicturePicker._element("input", "dsn-picker-filter");
			filter.type = "text";
			filter.autocomplete = "off";
			filter.placeholder = game.i18n.localize("DICESONICE.Filter");
			filter.setAttribute("aria-label", filter.placeholder);
			top.append(filter);
		}
		const list = this.list = PicturePicker._element("div", "dsn-picker-list");
		let grid = null;
		let group;
		let part;
		let holder = list;
		for (const entry of entries) {
			if (!grid || (entry.part ?? null) !== part) {
				part = entry.part ?? null;
				holder = list;
				grid = null;
				if (part !== null) {
					holder = PicturePicker._element("div", "dsn-picker-part");
					const title = PicturePicker._element("div", "dsn-picker-part-title", part);
					title.ariaHidden = "true";
					holder.append(title);
					list.append(holder);
				}
			}
			if (!grid || (entry.group ?? null) !== group) {
				group = entry.group ?? null;
				const section = PicturePicker._element("div", "dsn-picker-group");
				section.setAttribute("role", "group");
				const name = [part, group].filter(Boolean).join(" - ");
				if (name) section.setAttribute("aria-label", name);
				if (group !== null) section.append(PicturePicker._element("div", "dsn-picker-group-title", group));
				grid = PicturePicker._element("div", "dsn-picker-grid");
				section.append(grid);
				holder.append(section);
			}
			grid.append(this._tile(entry));
		}
		panel.append(top, list);
		this.button.after(panel);
		this.button.setAttribute("aria-expanded", "true");
		this._place();

		panel.addEventListener("keydown", event => this._onKey(event));
		panel.addEventListener("click", event => {
			const tile = event.target.closest(".dsn-picker-tile");
			if (tile) this._pick(tile);
			else if (event.target.closest(".dsn-picker-head")) this.close({ focus: true });
		});
		panel.addEventListener("focusout", event => {
			if (event.relatedTarget && !panel.contains(event.relatedTarget)) this.close();
		});
		panel.addEventListener("input", event => {
			event.stopPropagation();
			this._applyFilter();
		});
		panel.addEventListener("change", event => event.stopPropagation());
		this._outside = event => {
			if (!panel.contains(event.target) && !this.button.contains(event.target)) this.close();
		};
		document.addEventListener("pointerdown", this._outside, true);

		const selected = this._tiles().find(tile => tile.dataset.value === this.select.value);
		if (selected) {
			selected.focus({ preventScroll: true });
			selected.scrollIntoView({ block: "center" });
		} else panel.focus();
		this._observe();
		if (this.options.hover) {
			this._rest = { pointer: null, focus: null, value: null, shown: null, timer: null };
			panel.addEventListener("pointermove", event => {
				if (event.pointerType != "touch") this._restOn("pointer", event.target.closest(".dsn-picker-tile"));
			});
			panel.addEventListener("pointerleave", () => this._restOn("pointer", null));
			panel.addEventListener("focusin", event => this._restOn("focus", event.target.closest(".dsn-picker-tile")));
		}
		this.options.onOpen?.();
	}

	close({ focus = false, picked = false } = {}) {
		const panel = this.panel;
		if (!panel) return;
		this.panel = null;
		const rest = this._rest;
		this._rest = null;
		if (rest) clearTimeout(rest.timer);
		this._observer?.disconnect();
		this._observer = null;
		for (const item of this._items.values()) item.job?.abort();
		this._items.clear();
		document.removeEventListener("pointerdown", this._outside, true);
		this.button.setAttribute("aria-expanded", "false");
		//the tooltip of a tile would stay
		game.tooltip.deactivate();
		panel.remove();
		if (focus) this.button.focus();
		if (rest?.shown != null && !picked) this.options.hover(null);
		this.options.onClose?.();
	}

	destroy() {
		this.close();
		this._buttonJob?.abort();
		this._buttonJob = null;
	}

	_restOn(kind, tile) {
		const rest = this._rest;
		if (!rest || (kind == "pointer" && tile === rest.pointer)) return;
		rest[kind] = tile;
		const target = tile ?? rest[kind == "pointer" ? "focus" : "pointer"];
		const value = target && !target.disabled ? target.dataset.value : null;
		if (value === rest.value) return;
		rest.value = value;
		clearTimeout(rest.timer);
		rest.timer = setTimeout(() => {
			if (value === rest.shown) return;
			rest.shown = value;
			this.options.hover(value);
		}, value === null ? PicturePicker.BACK_TIME : PicturePicker.REST_TIME);
	}

	_tile(entry) {
		const cell = PicturePicker._element("div", "dsn-picker-cell");
		const tile = PicturePicker._element("button", "dsn-picker-tile");
		tile.type = "button";
		tile.disabled = !!entry.disabled;
		tile.dataset.value = entry.value;
		tile.ariaCurrent = entry.value === this.select.value ? "true" : null;
		const tooltip = this.options.tooltip?.(entry);
		if (tooltip) tile.dataset.tooltip = tooltip;
		const picture = this.options.picture(entry);
		if (picture) {
			const square = PicturePicker._element("span", "dsn-picker-square");
			if (picture.draw && !picture.url) this._items.set(square, { picture, job: null, done: false });
			else PicturePicker._fill(square, picture);
			tile.append(square);
		}
		tile.append(PicturePicker._element("span", "dsn-picker-name", entry.label));
		cell.append(tile);
		const extra = this.options.extra?.(entry);
		if (extra) {
			const button = PicturePicker._element("button", "dsn-picker-extra");
			button.type = "button";
			button.append(PicturePicker._element("i", extra.icon));
			button.dataset.tooltip = extra.label;
			button.setAttribute("aria-label", extra.label);
			button.addEventListener("click", () => this._runExtra(cell, entry, extra));
			cell.append(button);
		}
		return cell;
	}

	async _runExtra(cell, entry, extra) {
		const button = cell.querySelector(".dsn-picker-extra");
		if (button.classList.contains("dsn-picker-running")) return;
		button.classList.add("dsn-picker-running");
		button.firstElementChild.className = "fa-solid fa-spinner fa-spin";
		await extra.run(entry);
		if (!this.panel || !cell.isConnected) return;
		const focused = cell.contains(document.activeElement);
		const square = cell.querySelector(".dsn-picker-square");
		this._items.get(square)?.job?.abort();
		this._items.delete(square);
		this._observer?.unobserve(square);
		const renewed = this._tile(entry);
		cell.replaceWith(renewed);
		const drawn = renewed.querySelector(".dsn-picker-square");
		if (this._items.has(drawn)) this._observer?.observe(drawn);
		if (focused) renewed.firstElementChild.focus();
	}

	_observe() {
		this._observer = new IntersectionObserver(records => {
			for (const record of records) {
				const item = this._items.get(record.target);
				if (!item || item.done) continue;
				if (record.isIntersecting && !item.job) this._ask(record.target, item);
				else if (!record.isIntersecting && item.job) {
					item.job.abort();
					item.job = null;
				}
			}
		}, { root: this.list });
		for (const square of this._items.keys()) this._observer.observe(square);
	}

	_ask(square, item) {
		const job = item.job = new AbortController();
		const done = url => {
			if (job.signal.aborted) return;
			item.job = null;
			item.done = true;
			this._observer?.unobserve(square);
			if (url) PicturePicker._fill(square, { url });
		};
		item.picture.draw(job.signal).then(done, () => done(null));
	}

	_place() {
		const panel = this.panel;
		const base = panel.offsetParent?.getBoundingClientRect();
		if (!base) return;
		const area = this.options.area?.();
		if (area) {
			Object.assign(panel.style, { left: `${area.left - base.left}px`, top: `${area.top - base.top}px`, width: `${area.width}px`, height: `${area.height}px` });
			return;
		}
		const field = this.button.getBoundingClientRect();
		const width = Math.max(field.width, PicturePicker.UNDER_WIDTH);
		const left = field.left + width > base.right ? field.right - width : field.left;
		Object.assign(panel.style, {
			left: `${left - base.left}px`,
			top: `${field.bottom - base.top + 2}px`,
			width: `${width}px`,
			maxHeight: `${base.bottom - field.bottom - 8}px`
		});
	}

	_tiles() {
		return [...this.list.querySelectorAll(".dsn-picker-tile")].filter(tile => !tile.disabled && !tile.closest("[hidden]"));
	}

	_onKey(event) {
		if (event.key === "Escape") this.close({ focus: true });
		else if (event.key === "Enter" && event.target === this.filter) {
			//the filter is a text field of the form: left alone, Enter would submit the form
			const first = this._tiles()[0];
			if (first) this._pick(first);
		} else return;
		event.preventDefault();
		event.stopPropagation();
	}

	_applyFilter() {
		game.tooltip.deactivate();
		const query = this.filter.value.trim().toLowerCase();
		for (const section of this.list.querySelectorAll(".dsn-picker-group")) {
			let shown = 0;
			for (const cell of section.querySelectorAll(".dsn-picker-cell")) {
				const tile = cell.firstElementChild;
				const text = `${tile.querySelector(".dsn-picker-name").textContent}\n${tile.dataset.value}`.toLowerCase();
				cell.hidden = !text.includes(query);
				if (!cell.hidden) shown++;
			}
			section.hidden = !shown;
		}
		for (const part of this.list.querySelectorAll(".dsn-picker-part")) part.hidden = !part.querySelector(".dsn-picker-group:not([hidden])");
	}

	_pick(tile) {
		if (tile.disabled) return;
		const value = tile.dataset.value;
		this.close({ focus: true, picked: this.select.value !== value });
		if (this.select.value === value) return;
		this.select.value = value;
		this.select.dispatchEvent(new Event("change", { bubbles: true }));
	}
}
