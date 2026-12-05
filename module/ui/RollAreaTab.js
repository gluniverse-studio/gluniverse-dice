import { RollArea } from '../engine/RollArea.js';
import { SoundManager } from '../engine/SoundManager.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { Utils } from '../Utils.js';

//the Roll area tab of the dice settings window: what it edits is previewed on the board, and written when the window is saved
export class RollAreaTab {

    constructor(app) {
        this.app = app;
        const own = DsnSettings.CONFIG().rollArea ?? {};
        //what each target holds while the window is open: the player's own setting, the table tray, and the players a Gamemaster edits
        this.edits = new Map([["own", { mode: own.mode ?? "table", mine: own.mine ?? null }]]);
        if (game.user.isGM) this.edits.set("table", { tray: game.settings.get("dice-so-nice", "tableTray") });
        this.changed = new Set();
        this.target = "own";
        this.placing = null;
    }

    get edit() {
        if (!this.edits.has(this.target)) {
            const user = game.users.get(this.target);
            const setting = user ? DsnSettings.CONFIG(user).rollArea ?? {} : {};
            this.edits.set(this.target, { mode: setting.mode ?? "table", mine: setting.mine ?? null });
        }
        return this.edits.get(this.target);
    }

    get isTable() {
        return this.target === "table";
    }

    //the area the fields show: the table tray, or the player's own
    get area() {
        const edit = this.edit;
        const data = this.isTable ? edit.tray : edit.mine;
        return data ? new RollArea(data) : null;
    }

    //the table tray as this window holds it, saved or not
    get tableTray() {
        return this.edits.has("table") ? this.edits.get("table").tray : game.settings.get("dice-so-nice", "tableTray");
    }

    get editsArea() {
        return this.isTable || this.edit.mode === "mine";
    }

    context() {
        const edit = this.edit;
        const area = this.area ?? new RollArea({ rect: RollArea.DEFAULT_RECT });
        const tray = area.tray ?? RollArea.normalizeTray({});
        const list = (map) => Object.fromEntries([...map.values()].map(entry => [entry.id, game.i18n.localize(entry.name)]));
        const designs = { ...list(RollArea.designs), custom: game.i18n.localize("DICESONICE.RollAreaDesignCustom") };
        return {
            isGM: game.user.isGM,
            targets: game.user.isGM ? {
                own: game.i18n.localize("DICESONICE.RollAreaTargetOwn"),
                table: game.i18n.localize("DICESONICE.RollAreaTargetTable"),
                ...Object.fromEntries(game.users.filter(user => !user.isGM).map(user => [user.id, user.name]))
            } : null,
            target: this.target,
            isTable: this.isTable,
            tableOn: this.isTable && !!edit.tray,
            mode: edit.mode,
            modes: Utils.localize({ table: "DICESONICE.RollAreaModeTable", mine: "DICESONICE.RollAreaModeMine", none: "DICESONICE.RollAreaModeNone" }),
            modeNote: this._modeNote(),
            editsArea: this.editsArea && (!this.isTable || !!edit.tray),
            shapes: [...RollArea.shapes.values()].map(shape => ({ id: shape.id, name: game.i18n.localize(shape.name), icon: shape.icon, checked: shape.id === area.shape })),
            show: area.show,
            shows: Utils.localize({ always: "DICESONICE.RollAreaShowAlways", rolls: "DICESONICE.RollAreaShowRolls" }),
            hasTray: !!area.tray,
            tray,
            surfaces: Object.fromEntries([...SoundManager.surfaces.values()].map(surface => [surface.id, game.i18n.localize(surface.name)])),
            rims: list(RollArea.rims),
            designs,
            customDesign: tray.design === "custom",
            hasDesign: tray.design !== "none",
            isRect: area.shape === "rect",
            designSizePct: Math.round(tray.designSize * 100),
            designOpacityPct: Math.round(tray.designOpacity * 100)
        };
    }

    _modeNote() {
        if (this.isTable) return game.i18n.localize("DICESONICE.RollAreaTableNote");
        const edit = this.edit;
        if (edit.mode === "table")
            return game.i18n.localize(this.tableTray ? "DICESONICE.RollAreaUsesTable" : "DICESONICE.RollAreaNoTable");
        if (edit.mode === "none") return game.i18n.localize("DICESONICE.RollAreaWholeNote");
        return "";
    }

    activate(element) {
        this.element = element;
        element.addEventListener("change", ev => this._onChange(ev));
        element.addEventListener("input", ev => {
            if (ev.target.matches("input[type=range]")) this._onChange(ev);
        });
        element.querySelector("[data-ra-place]")?.addEventListener("click", ev => {
            ev.preventDefault();
            this.place();
        });
        element.querySelector("[data-ra-window]")?.addEventListener("click", ev => {
            ev.preventDefault();
            game.dice3d.openRollAreaWindow();
        });
        element.querySelector("[data-ra-reset]")?.addEventListener("click", ev => {
            ev.preventDefault();
            this._write({ rect: { ...RollArea.DEFAULT_RECT } });
        });
        this.preview();
    }

    _onChange(ev) {
        const field = ev.target.closest("[data-ra]");
        if (!field) return;
        ev.stopPropagation();
        const key = field.dataset.ra;
        const value = field.type === "checkbox" ? field.checked : field.value;
        const output = field.closest(".form-fields")?.querySelector(".range-value");
        if (output) output.textContent = field.dataset.unit === "%" ? `${Math.round(value * 100)}%` : `${value}${field.dataset.unit ?? ""}`;
        switch (key) {
            case "target":
                this.target = value;
                return this.rerender();
            case "mode":
                this.edit.mode = value;
                this.changed.add(this.target);
                if (value === "mine" && !this.edit.mine) this.edit.mine = { rect: { ...RollArea.DEFAULT_RECT }, tray: RollArea.normalizeTray({}) };
                return this.rerender();
            case "tableOn":
                this.edit.tray = value ? { rect: { ...RollArea.DEFAULT_RECT }, tray: RollArea.normalizeTray({}) } : null;
                this.changed.add(this.target);
                return this.rerender();
            case "shape":
            case "show":
                return this._write({ [key]: value }, key === "shape");
            case "hasTray":
                return this._write({ tray: value ? RollArea.normalizeTray({}) : null }, true);
            case "rim": {
                const color = RollArea.rims.get(value)?.color;
                return this._writeTray(color ? { rim: value, rimColor: color } : { rim: value }, true);
            }
            case "surface": {
                //a surface comes with its own color, the player can change it after
                const color = SoundManager.surfaces.get(value)?.look?.color;
                return this._writeTray(color ? { surface: value, color } : { surface: value }, true);
            }
            default: {
                const number = ["rimWidth", "radius", "designSize", "designOpacity"].includes(key);
                const rerender = ["design"].includes(key);
                return this._writeTray({ [key]: number ? Number(value) : value }, rerender);
            }
        }
    }

    _data() {
        const edit = this.edit;
        if (this.isTable) return edit.tray;
        edit.mine ??= { rect: { ...RollArea.DEFAULT_RECT }, tray: null };
        return edit.mine;
    }

    _write(changes, rerender = false) {
        const data = this._data();
        if (!data) return;
        Object.assign(data, changes);
        this.changed.add(this.target);
        if (rerender) this.rerender();
        else this.preview();
    }

    _writeTray(changes, rerender = false) {
        const data = this._data();
        if (!data) return;
        data.tray = RollArea.normalizeTray({ ...data.tray, ...changes });
        this.changed.add(this.target);
        if (rerender) this.rerender();
        else this.preview();
    }

    rerender() {
        this.app.render({ parts: ["rollArea"] });
    }

    //the board shows what is edited. The roll area of another player is only previewed when it is their own one
    preview() {
        if (this.editsArea) {
            game.dice3d?.previewRollArea(this.area ?? new RollArea());
        } else if (this.target === "own") {
            const edit = this.edit;
            const table = this.tableTray;
            game.dice3d?.previewRollArea(edit.mode === "table" && table ? new RollArea(table) : new RollArea());
        } else {
            game.dice3d?.previewRollArea(null);
        }
    }

    //a frame over the board to move and resize the area, the window steps aside meanwhile
    place() {
        const data = this._data();
        if (!data || this.placing) return;
        data.rect ??= { ...RollArea.DEFAULT_RECT };
        const app = this.app.element;
        app.style.visibility = "hidden";
        const frame = document.createElement("div");
        frame.className = "dice-so-nice dsn-roll-area-frame";
        frame.innerHTML = `<div class="dsn-roll-area-move"></div>
            ${["nw", "ne", "sw", "se"].map(corner => `<div class="dsn-roll-area-corner" data-corner="${corner}"></div>`).join("")}
            <button type="button" class="dsn-roll-area-done"><i class="fa-solid fa-check"></i> ${game.i18n.localize("DICESONICE.RollAreaPlaceDone")}</button>`;
        document.body.append(frame);
        const board = () => ({ width: window.innerWidth, height: window.innerHeight - 1 });
        const draw = () => {
            const { width, height } = board();
            const px = RollArea.pixels(data.rect, width, height);
            Object.assign(frame.style, { left: `${px.left}px`, top: `${px.top}px`, width: `${px.width}px`, height: `${px.height}px` });
            return px;
        };
        draw();
        const drag = (ev, corner) => {
            ev.preventDefault();
            const start = { x: ev.clientX, y: ev.clientY, ...draw() };
            const move = (e) => {
                const dx = e.clientX - start.x, dy = e.clientY - start.y;
                const r = { left: start.left, top: start.top, width: start.width, height: start.height };
                if (!corner) {
                    r.left += dx;
                    r.top += dy;
                } else {
                    if (corner.includes("w")) { r.left += dx; r.width -= dx; }
                    if (corner.includes("e")) r.width += dx;
                    if (corner.includes("n")) { r.top += dy; r.height -= dy; }
                    if (corner.includes("s")) r.height += dy;
                    r.width = Math.max(RollArea.MIN_SIZE.width, r.width);
                    r.height = Math.max(RollArea.MIN_SIZE.height, r.height);
                }
                const { width, height } = board();
                data.rect = RollArea.fractions(r, width, height);
                draw();
                this.preview();
            };
            const up = () => {
                document.removeEventListener("pointermove", move);
                document.removeEventListener("pointerup", up);
            };
            document.addEventListener("pointermove", move);
            document.addEventListener("pointerup", up);
        };
        frame.querySelector(".dsn-roll-area-move").addEventListener("pointerdown", ev => drag(ev, null));
        frame.querySelectorAll(".dsn-roll-area-corner").forEach(el => el.addEventListener("pointerdown", ev => drag(ev, el.dataset.corner)));
        frame.querySelector(".dsn-roll-area-done").addEventListener("click", () => this.endPlacing());
        this.changed.add(this.target);
        this.placing = frame;
    }

    endPlacing() {
        this.placing?.remove();
        this.placing = null;
        if (this.app.element) this.app.element.style.visibility = "";
    }

    async save() {
        for (const target of this.changed) {
            const edit = this.edits.get(target);
            if (target === "table") {
                await game.settings.set("dice-so-nice", "tableTray", edit.tray ? new RollArea(edit.tray).toObject() : null);
                continue;
            }
            const user = target === "own" ? game.user : game.users.get(target);
            if (!user) continue;
            const rollArea = { mode: edit.mode, mine: edit.mine ? new RollArea(edit.mine).toObject() : null };
            await user.setFlag("dice-so-nice", "settings", { rollArea });
        }
        this.changed.clear();
    }

    //the board goes back to the saved roll area
    close() {
        this.endPlacing();
        game.dice3d?.previewRollArea(null);
    }
}
