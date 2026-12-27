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

	static fill(square, picture, signal = new AbortController().signal) {
		if (picture?.draw && !picture.url) return picture.draw(signal).then(url => {
			if (!signal.aborted) PicturePicker.fill(square, { url });
		}, () => {
			if (!signal.aborted) square.replaceChildren();
		});
		if (picture?.url) square.replaceChildren(PicturePicker._image(picture.url));
		else if (picture?.sheet) {
			const { url, column, row, columns, rows } = picture.sheet;
			const tile = PicturePicker._element("span", "dsn-picker-sheet");
			tile.style.backgroundImage = `url("${url}")`;
			tile.style.backgroundSize = `${columns * 100}% ${rows * 100}%`;
			tile.style.backgroundPosition = `${columns > 1 ? column / (columns - 1) * 100 : 0}% ${rows > 1 ? row / (rows - 1) * 100 : 0}%`;
			square.replaceChildren(tile);
		}
		else if (picture?.sign) square.replaceChildren(PicturePicker._element("i", `dsn-picker-sign ${picture.sign}`));
		else if (picture?.text) square.replaceChildren(PicturePicker._element("span", "dsn-picker-text", picture.text));
		else if (picture?.mask) {
			const shape = PicturePicker._element("span", "dsn-picker-mask");
			shape.style.maskImage = `url("${picture.mask}")`;
			shape.style.backgroundColor = picture.color;
			square.replaceChildren(shape);
		} else if (picture?.color) {
			const swatch = PicturePicker._element("span", "dsn-picker-swatch");
			swatch.style.backgroundColor = picture.color;
			square.replaceChildren(swatch);
		} else square.replaceChildren();
	}

	//picture(entry): { url }, { sheet: { url, column, row, columns, rows } } one picture of a grid of pictures, { draw(signal) } that resolves to a url or null, { sign } with the classes of an icon, { text } drawn as text, { mask, color } the alpha of a picture filled with a color, { color } a plain css color, or null for a name only
	//entries(): [{ value, label, group, part, disabled, keywords }], the options of the select by default. a part is a title over the groups that follow,
	//keywords are more words the filter finds the entry by (data-keywords on an option)
	//extra(entry): { icon, label, run(entry) }, a button over the tile. area(): the rect the open list covers
	//across(): the element the list under the field is as wide as, the field when it is not set
	//hover(value): the value of the tile the pointer or the focus rests on, null for none, also when the list closes without a pick
	//compact: small tiles with no name under the picture, the label in their tooltip. keepFilter: the words of the filter stay for the next open. footer: the html of a line under the list
	//shown(): { label, picture } for a closed list that shows something no entry is ("Inherit: Arial", "Mixed"), null to show the entry of the select's value
	constructor(select, { picture = () => null, entries = null, tooltip = null, area = null, across = null, extra = null, hover = null, onOpen = null, onClose = null, compact = false, keepFilter = false, footer = null, shown = null } = {}) {
		this.select = select;
		this.options = { picture, entries, tooltip, area, across, extra, hover, onOpen, onClose, compact, keepFilter, footer, shown };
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
				entries.push({ value: option.value, label: option.textContent.trim(), group, disabled: option.disabled || node.disabled, keywords: option.dataset.keywords });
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
		const shown = this.options.shown?.() ?? null;
		const entry = shown ? null : this.entries().find(entry => entry.value === this.select.value) ?? null;
		button.querySelector(".dsn-picker-value").textContent = shown?.label ?? entry?.label ?? "";
		const square = button.querySelector(".dsn-picker-picture");
		const key = shown ? `shown:${shown.label}` : entry?.value;
		const same = key !== undefined && key === this._shown;
		this._shown = key;
		const picture = shown ? shown.picture : entry ? this.options.picture(entry) : null;
		const previous = this._buttonJob;
		this._buttonJob = null;
		if (picture?.draw && !picture.url) {
			if (!same) square.replaceChildren();
			this._buttonJob = new AbortController();
			PicturePicker.fill(square, picture, this._buttonJob.signal);
		} else {
			PicturePicker.fill(square, picture);
		}
		previous?.abort();
	}

	open() {
		if (this.panel || this.greyed) return;
		const panel = this.panel = PicturePicker._element("div", "dsn-picker-panel");
		panel.tabIndex = -1;
		if (this.options.compact) panel.classList.add("dsn-picker-compact");
		this._words = new Map();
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
			if (this.options.keepFilter) filter.value = this._kept ?? "";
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
		if (this.options.footer) {
			const footer = PicturePicker._element("div", "dsn-picker-footer");
			footer.innerHTML = this.options.footer;
			panel.append(footer);
		}
		if (this.filter?.value) this._applyFilter();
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
		this.button.ownerDocument.addEventListener("pointerdown", this._outside, true);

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
		this.button.ownerDocument.removeEventListener("pointerdown", this._outside, true);
		if (this.options.keepFilter && this.filter) this._kept = this.filter.value;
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
		const tooltip = this.options.tooltip?.(entry) ?? (this.options.compact ? entry.label : null);
		if (tooltip) tile.dataset.tooltip = tooltip;
		const picture = this.options.picture(entry);
		if (picture) {
			const square = PicturePicker._element("span", "dsn-picker-square");
			if (picture.draw && !picture.url) this._items.set(square, { picture, job: null, done: false });
			else PicturePicker.fill(square, picture);
			tile.append(square);
		}
		if (this.options.compact) tile.setAttribute("aria-label", entry.label);
		else tile.append(PicturePicker._element("span", "dsn-picker-name", entry.label));
		this._words.set(cell, [entry.label, entry.value, entry.keywords].flat().filter(Boolean).join("\n").toLowerCase());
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
		PicturePicker.fill(square, item.picture, job.signal).then(() => {
			if (job.signal.aborted) return;
			item.job = null;
			item.done = true;
			this._observer?.unobserve(square);
		});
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
		const row = this.options.across?.().getBoundingClientRect() ?? field;
		const width = Math.max(row.width, PicturePicker.UNDER_WIDTH);
		const left = row.left + width > base.right ? row.right - width : row.left;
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
				cell.hidden = !this._words.get(cell).includes(query);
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
