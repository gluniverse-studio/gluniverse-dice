import { DiceMaterial } from '../DiceMaterial.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { RollArea } from '../engine/RollArea.js';
import { SoundManager } from '../engine/SoundManager.js';
import { TrayPreview } from '../rendering/TrayPreview.js';
import { RollAreaTray } from '../interaction/RollAreaTray.js';
import { PicturePicker } from './PicturePicker.js';
import { Utils } from '../Utils.js';

//the Dice Tray tab of the dice settings window: shown on this screen while the window is open, written when it is saved
export class TrayTab {

    static LISTS = ["model", "shape", "surface", "rimMaterial", "design"];
    static COLORS = ["surfaceColor", "rimColor", "designColor"];

    constructor(app) {
        this.app = app;
        this.view = game.user.isGM ? "table" : "own";
        this.element = null;
        this.preview = null;
        this._previewing = false;
        this.load();
    }

    //a copy of the settings: the table's tray, the state of this device and the player's own options. A reset keeps only the tray options, so the dice size and the dice sound are the table's again
    load(reset = false) {
        const config = DsnSettings.OWN_CONFIG();
        this.table = foundry.utils.deepClone(DsnSettings.TABLE_TRAY());
        this.state = DsnSettings.TRAY_WINDOW().state;
        this.own = Object.fromEntries(DsnSettings.BOARD_KEYS.map(key => [key, foundry.utils.deepClone(config[key])]));
        //a saved value that is the table's follows the table, as one the player picks does
        for (const key of DsnSettings.TABLE_OPTIONS) if (this.own[key] === this.table[key]) this.own[key] = null;
        this.saved = foundry.utils.deepClone({ table: this.table, state: this.state, own: this.own });
        if (reset) for (const key of DsnSettings.TABLE_OPTIONS) this.own[key] = null;
    }

    context() {
        const none = game.i18n.localize("DICESONICE.None");
        return {
            isGM: game.user.isGM,
            noScene: this.app.noScene,
            shows: Utils.localize({ off: "DICESONICE.TrayShowOff", always: "DICESONICE.TrayShowAlways", rolling: "DICESONICE.TrayShowRolling" }),
            models: Utils._localizeList(RollArea.models),
            shapes: { none, ...Utils._localizeList(RollArea.shapes) },
            surfaces: Utils._localizeList(new Map([...SoundManager.surfaces].filter(([, surface]) => surface.look))),
            rimMaterials: { none, ...Utils._localizeList(RollArea.rimMaterials) },
            designs: { none, ...Utils._localizeList(RollArea.designs), custom: "" },
            designMaterials: { none, ...Utils._localizeList(new Map([...DiceMaterial.materials].filter(([, material]) => material.trayDesign))) }
        };
    }

    activate(element) {
        this.preview?.dispose();
        this.element = element;
        this.preview = this.app.noScene ? null : new TrayPreview(element.querySelector(".dsn-tray-preview"), this.app.diceFactory);
        for (const kind of TrayTab.LISTS) {
            const select = element.querySelector(`[data-tray-field="${kind}"]`);
            new PicturePicker(select, {
                picture: entry => this._picture(kind, entry.value),
                entries: kind === "design" ? () => PicturePicker.selectEntries(select).filter(entry => entry.value !== "custom") : null,
                shown: kind === "design" ? () => this._ownPicture() : null,
                hover: value => this._showPreview(value === null ? this.appearance : { ...this.appearance, ...this._pick(kind, value) }),
                area: () => this._pickerArea()
            });
        }
        element.addEventListener("click", event => this._onClick(event));
        element.addEventListener("change", event => this._onChange(event));
        element.addEventListener("input", event => {
            const key = event.target.dataset.trayColor;
            if (key) this._edit({ [key]: event.target.value }, { board: false });
            else if (event.target.dataset.trayField === "diceSize") {
                this._setOption("diceSize", event.target.valueAsNumber);
                this.refresh({ board: false });
            }
        });
        this.refresh();
    }

    get appearance() {
        return this.view === "table" ? this.table.appearance : DsnSettings.TRAY(this._settings()).appearance;
    }

    get _tableShow() {
        return this.table.enabled ? this.table.show : "off";
    }

    get _show() {
        return this.view === "table" ? this._tableShow : DsnSettings.TRAY(this._settings()).show;
    }

    _settings() {
        return { table: this.table, state: this.state, own: this.own };
    }

    _option(key) {
        return this.view === "table" || this.own[key] === null ? this.table[key] : this.own[key];
    }

    _onClick(event) {
        const target = event.target;
        let button;
        if ((button = target.closest("[data-tray-view]"))) {
            this.view = button.dataset.trayView;
            this.refresh();
        } else if ((button = target.closest("[data-tray-back]"))) {
            const back = button.dataset.trayBack;
            if (back === "show") this.state = "follow";
            else if (back === "look") this.own.trayAppearanceFrom = "table";
            else if (this.view === "table") this.table[back] = DsnSettings.DEFAULT_TABLE_TRAY[back];
            else this.own[back] = null;
            this.refresh();
        } else if ((button = target.closest("[data-tray-clear]"))) {
            this._edit({ [button.dataset.trayClear]: "" });
        } else if (target.closest("[data-tray-file]")) {
            new foundry.applications.apps.FilePicker.implementation({ type: "image", current: this.appearance.designImage, callback: path => this._edit({ design: "custom", designImage: path, designColor: "" }) }).render(true);
        } else if (target.closest("[data-sound-try]")) {
            this._trySound();
        }
    }

    _onChange(event) {
        const target = event.target;
        const key = target.dataset.trayField ?? target.dataset.trayColor;
        if (!key) return;
        if (key === "show") this._setShow(target.value);
        else if (DsnSettings.TABLE_OPTIONS.includes(key)) this._setOption(key, target.type === "range" ? target.valueAsNumber : target.value);
        else if (TrayTab.LISTS.includes(key)) return this._edit(this._pick(key, target.value));
        else if (target.type === "checkbox") return this._edit({ [key]: target.checked });
        else if (target.tagName === "SELECT") return this._edit({ [key]: target.value });
        else if (!target.value || /^#[0-9a-f]{6}$/i.test(target.value)) return this._edit({ [key]: target.value.toLowerCase() });
        this.refresh();
    }

    _pick(kind, value) {
        const appearance = this.appearance;
        switch (kind) {
            case "model": {
                const model = RollArea.models.get(value);
                return appearance.transparent || RollArea.supports(model, appearance.shape) ? { model: value } : { model: value, shape: model.shapes[0] };
            }
            case "shape":
                return value === "none" ? { transparent: true, shape: "rect" } : { transparent: false, shape: value };
            case "design":
                return { design: value, designImage: "" };
            default:
                return { [kind]: value };
        }
    }

    _setShow(value) {
        if (this.view === "table") {
            this.table.enabled = value !== "off";
            if (value !== "off") this.table.show = value;
        } else if (value === this._tableShow) {
            this.state = "follow";
        } else if (value === "off") {
            this.state = "closed";
        } else {
            this.state = "open";
            this.own.trayShow = value;
        }
    }

    _setOption(key, value) {
        if (this.view === "table") this.table[key] = value;
        else this.own[key] = value === this.table[key] ? null : value;
    }

    //an own appearance that is the table's again follows the table
    _edit(changes, { board = true } = {}) {
        if (this.view === "table") Object.assign(this.table.appearance, changes);
        else {
            const appearance = { ...this.appearance, ...changes };
            this.own.trayAppearanceFrom = foundry.utils.equals(appearance, this.table.appearance) ? "table" : "own";
            this.own.trayAppearance = appearance;
        }
        this.refresh({ board });
    }

    _ownPicture() {
        const { design, designImage } = this.appearance;
        if (design !== "custom") return null;
        return { label: designImage.split("/").pop(), picture: { url: designImage } };
    }

    _picture(kind, value) {
        const appearance = this.appearance;
        switch (kind) {
            case "model":
                return TrayTab._tile(RollArea.models.get(value));
            case "shape":
                return value === "none" ? { sign: "fa-regular fa-square-dashed" } : TrayTab._tile(RollArea.shapes.get(value));
            case "surface": {
                const surface = SoundManager.surfaces.get(value);
                if (surface?.picture) return { url: surface.picture };
                const color = value === appearance.surface ? RollAreaTray.colors(appearance).surfaceColor : surface?.look?.color;
                return color ? { color } : null;
            }
            case "rimMaterial":
                return value === "none" ? { color: RollAreaTray.colors({ ...appearance, rimMaterial: value }).rimColor } : TrayTab._tile(RollArea.rimMaterials.get(value));
            case "design": {
                if (value === "none") return { sign: "fa-solid fa-ban" };
                const design = RollArea.designs.get(value);
                const url = design?.picture ?? design?.src;
                return url ? { mask: url, color: RollAreaTray.colors(appearance).designColor } : null;
            }
        }
    }

    static _tile(entry) {
        return entry?.picture ? { url: entry.picture } : entry?.icon ? { sign: entry.icon } : null;
    }

    //an open list covers the fields and the footer, under the preview, which shows the tile under the pointer
    _pickerArea() {
        const fields = this.element.querySelector(".dsn-tray-look").getBoundingClientRect();
        const preview = this.element.querySelector(".dsn-tray-preview").getBoundingClientRect();
        const footer = this.app.element.querySelector(".form-footer").getBoundingClientRect();
        const top = preview.height ? preview.bottom : fields.top;
        const left = Math.min(fields.left, footer.left);
        return new DOMRect(left, top, Math.max(fields.right, footer.right) - left, footer.bottom - top);
    }

    refresh({ board = true } = {}) {
        const element = this.element;
        if (!element) return;
        const own = this.view === "own";
        const appearance = this.appearance;
        const show = this._show;
        const fixed = appearance.transparent || !!RollArea.shapes.get(appearance.shape)?.fixed;
        const noDesign = appearance.design === "none";
        const ownShow = this.state !== "follow";
        const ownLook = this.own.trayAppearanceFrom === "own";
        const ownOptions = DsnSettings.TABLE_OPTIONS.filter(key => this.own[key] !== null);

        for (const button of element.querySelectorAll("[data-tray-view]")) button.ariaPressed = `${button.dataset.trayView === this.view}`;
        element.querySelector('[data-tray-view="own"]')?.classList.toggle("dsn-own-dot", ownShow || ownLook || ownOptions.length > 0);
        element.querySelector('[data-tray-own="show"]').hidden = !own || !ownShow;
        element.querySelector('[data-tray-own="look"]').hidden = !own || !ownLook;
        element.querySelector('[data-tray-own="soundsSurface"]').hidden = !own || !ownOptions.includes("soundsSurface");
        element.querySelector("[data-tray-same]").hidden = !own || ownLook;

        element.querySelector('[data-tray-field="show"]').value = show;
        const model = RollArea.modelOf(appearance);
        for (const option of element.querySelector('[data-tray-field="shape"]').options) option.disabled = option.value !== "none" && !RollArea.supports(model, option.value);
        for (const kind of TrayTab.LISTS) {
            const select = element.querySelector(`[data-tray-field="${kind}"]`);
            select.value = kind === "shape" && appearance.transparent ? "none" : appearance[kind];
            PicturePicker.of(select)?.refresh();
        }
        //a colour the player did not change shows the one it follows
        const colors = RollAreaTray.colors(appearance);
        for (const key of TrayTab.COLORS) {
            element.querySelector(`[data-tray-field="${key}"]`).value = appearance[key];
            const picker = element.querySelector(`[data-tray-color="${key}"]`);
            picker.value = colors[key];
            picker.classList.toggle("dsn-inherit", !appearance[key]);
        }
        element.querySelector('[data-tray-field="designMaterial"]').value = appearance.designMaterial;
        element.querySelector('[data-tray-field="designRelief"]').checked = appearance.designRelief;
        const diceSize = this._option("diceSize");
        const slider = element.querySelector('[data-tray-field="diceSize"]');
        slider.value = diceSize;
        slider.nextElementSibling.textContent = `${diceSize}%`;
        element.querySelector('[data-tray-back="diceSize"]').disabled = own ? !ownOptions.includes("diceSize") : diceSize === DsnSettings.DEFAULT_TABLE_TRAY.diceSize;
        element.querySelector('[data-tray-field="soundsSurface"]').value = this._option("soundsSurface");

        const setByShape = fixed ? game.i18n.localize("DICESONICE.SetByShape") : null;
        this.app.constructor._lockRow(element.querySelector("[data-tray-model]"), setByShape);
        this.app.constructor._lockFields(element.querySelector(".dsn-tray-grid"), setByShape);
        const setByModel = model.customizable ? null : game.i18n.localize("DICESONICE.SetByModel");
        for (const row of element.querySelectorAll("[data-tray-rim]")) this.app.constructor._lockRow(row, setByModel);
        for (const control of element.querySelector(".dsn-tray-look").querySelectorAll("select, input, button")) {
            //going back to the table's value is not locked by Off
            control.disabled = (show === "off" && !control.dataset.trayBack) || (noDesign && !!control.closest("[data-tray-design-color], [data-tray-design-material], [data-tray-design-relief]"));
        }

        this._showPreview(appearance);
        if (board) this._showOnBoard();
    }

    _showPreview(appearance) {
        this.preview?.show(this._show === "off" ? null : appearance, this._option("diceSize"));
    }

    //a tray open on this screen shows the appearance the window holds, and the settings again once it holds nothing else. It opens and closes on save only: a window opened now would come over this one
    _showOnBoard() {
        const stored = DsnSettings.TRAY();
        const tray = { show: stored.show, appearance: DsnSettings.TRAY(this._settings()).appearance };
        const previewing = !foundry.utils.equals(tray, stored);
        if (!previewing && !this._previewing) return;
        this._previewing = previewing;
        game.dice3d._previewTray(previewing ? foundry.utils.deepClone(tray) : null);
    }

    _trySound() {
        let surface = this.element.querySelector("[data-soundsSurface]").value;
        if (surface === "auto") {
            surface = DsnSettings.ROLL_AREA(null, { show: this._show, appearance: this.appearance }).appearance?.surface;
            if (!SoundManager.surfaces.has(surface)) surface = SoundManager.DEFAULT_SURFACE;
        }
        game.dice3d.box.soundManager.playSurface(surface);
    }

    ownOptions() {
        return foundry.utils.deepClone(this.own);
    }

    changed(key) {
        return !foundry.utils.equals(this.own[key], this.saved.own[key]);
    }

    //the table's tray is the Gamemaster's to write, the state of this device is this device's
    async save() {
        if (game.user.isGM && !foundry.utils.equals(this.table, this.saved.table)) await game.settings.set("dice-so-nice", "tableTray", this.table);
        if (this.state !== this.saved.state) await DsnSettings.saveTrayWindow({ state: this.state });
    }

    close() {
        this.preview?.dispose();
        this.preview = null;
        this.element = null;
        if (this._previewing) game.dice3d._previewTray(null);
        this._previewing = false;
    }
}
