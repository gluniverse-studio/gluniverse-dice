import { DiceEditorPreview } from '../rendering/DiceEditorPreview.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { DiceColors, TEXTURELIST } from '../engine/DiceColors.js';
import { Utils } from '../Utils.js';
import { DiceLabelInk } from '../DiceLabelInk.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceFactory } from '../engine/DiceFactory.js';
import faIconSet from '../glyph-picker/fa-icon-set.js';
import emojiSet, { emojiNames } from '../glyph-picker/emoji-set.js';
import { DiceConfig } from './DiceConfig.js';
import { PicturePicker } from './PicturePicker.js';
import { DiePictures } from '../rendering/DiePictures.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

//dice editor - create/edit custom dice face-by-face
export class DiceEditor extends HandlebarsApplicationMixin(ApplicationV2) {

    static DEFAULT_OPTIONS = {
        tag: "form",
        classes: ["dice-so-nice", "dice-editor-app"],
        form: {
            handler: DiceEditor._onSubmit,
            submitOnChange: false,
            closeOnSubmit: true
        },
        window: {
            title: "DICESONICE.editorTitle",
            contentClasses: ["standard-form"],
            resizable: false
        },
        id: "dice-editor-{id}",
        //foundry caps the height at the screen's
        position: {
            width: 960,
            height: 690
        },
        actions: {
            copyDocumentId: DiceEditor._onCopyDocumentId,
            readableNumbers: DiceEditor._onReadableNumbers,
            randomColor: DiceEditor._onRandomColor,
            clearColor: DiceEditor._onClearColor,
            allFaces: DiceEditor._onAllFaces,
            undo: DiceEditor._onUndo,
            dropRow: DiceEditor._onDropRow,
            dropFaces: DiceEditor._onDropFaces,
            pickPicture: DiceEditor._onPickPicture,
            removePicture: DiceEditor._onRemovePicture,
            flipPicture: DiceEditor._onFlipPicture,
            tintPicture: DiceEditor._onTintPicture,
            relief: DiceEditor._onRelief,
            textureFile: DiceEditor._onTextureFile,
            clearTexture: DiceEditor._onClearTexture,
            lookSettings: DiceEditor._onLookSettings
        }
    };

    static PARTS = {
        editor: {
            template: "modules/dice-so-nice/templates/dice-editor.hbs",
            scrollable: [".dice-editor-rows"]
        },
        footer: {
            template: "templates/generic/form-footer.hbs"
        }
    };

    //each row writes this field of the die on All faces and this field of every picked face; without one the row is hatched there
    static ROWS = {
        labelText: { face: "labelText" },
        size: { base: "fontScale", face: "fontScale" },
        imagePosition: { base: "fontOffset", face: "fontOffset" },
        font: { base: "font", face: "font" },
        labelInk: { base: "labelInk", face: "labelInk" },
        labelColor: { base: "labelColor", face: "foreground" },
        outlineColor: { base: "outlineColor", face: "outline" },
        outlineWidth: { base: "outlineWidth", face: "outlineWidth" },
        diceColor: { base: "diceColor", face: "background", surface: true },
        texture: { base: "texture", face: "backgroundTexture", surface: true },
        textureComposite: { base: "textureComposite", face: "backgroundTextureComposite", surface: true },
        material: { base: "material" },
        edgeColor: { base: "edgeColor" }
    };

    static PICKER_ROWS = ["font", "labelInk", "texture", "textureComposite", "material"];
    //a relief and the row its stamp button is in
    static RELIEFS = { textureRelief: "texture", labelRelief: "font" };
    static UNDO_STEPS = 50;
    static ICONS = new Map(Object.values(faIconSet).flatMap(category => category.icons.map(icon => [icon.className, icon.glyph])));
    static COLOR_DEFAULTS = { labelColor: "#FFFFFF", diceColor: "#000000", outlineColor: "#000000" };
    static PICTURE_FIELDS = ["labelImage", "labelImageScale", "labelImageFlip", "labelImageTint", "labelImagePosition"];

    static COMPOSITE_OPTIONS = {
        "source-over": "DICESONICE.CompositeSourceOver",
        "multiply": "DICESONICE.CompositeMultiply",
        "destination-in": "DICESONICE.CompositeDestinationIn",
        "difference": "DICESONICE.CompositeDifference",
        "soft-light": "DICESONICE.CompositeSoftLight",
        "hueshift": "DICESONICE.CompositeHueShift"
    };

    constructor(dieType, libraryDie = null, options = {}) {
        super({ ...options, dieKey: libraryDie?.id ? DiceEditor._dieKey(libraryDie, options.owner) : null });
        this.dieType = dieType;
        this.owner = DiceLibrary.isWorldOwner(options.owner) ? DiceLibrary.WORLD_OWNER : null;

        if (libraryDie) {
            this.libraryDie = foundry.utils.deepClone(libraryDie);
            this.isNew = false;
        } else {
            //init from current appearance, prefer live DiceConfig form values over the user settings
            const factory = game.dice3d.box.dicefactory;
            const diceConfig = options.diceConfig || null;
            const showcase = diceConfig ? diceConfig.getShowcaseAppearance() : null;
            const appearances = showcase
                ? showcase.appearance
                : DsnSettings.APPEARANCE(game.user);
            const roleNotation = DsnSettings._roleNotation(showcase?.role);
            let resolved = factory.getAppearanceForDice(appearances, dieType, roleNotation, showcase?.roleContext ?? null);
            let fromLibrary = false;

            //if a library die is already selected, init from its stored appearance
            if (resolved.libraryDieId) {
                const owner = resolved.libraryDieOwner ? DiceLibrary.resolveOwner(resolved.libraryDieOwner) : diceConfig?.lookUser ?? game.user;
                const existingDie = owner ? DiceLibrary.getFromUser(owner, resolved.libraryDieId) : null;
                if (existingDie?.baseAppearance) {
                    const base = existingDie.baseAppearance;
                    resolved = {
                        foreground: base.labelColor || "#FFFFFF",
                        background: base.diceColor || "#000000",
                        outline: base.outlineColor || "",
                        outlineWidth: base.outlineWidth,
                        edge: base.edgeColor || "",
                        texture: base.texture || "none",
                        material: base.material || "plastic",
                        materialSettings: base.materialSettings,
                        font: base.font || "auto",
                        fontOffset: base.fontOffset,
                        labelInk: base.labelInk,
                        labelInkSettings: base.labelInkSettings,
                        textureRelief: base.textureRelief,
                        labelRelief: base.labelRelief,
                        system: base.system || "standard",
                        colorset: "custom"
                    };
                    fromLibrary = true;
                }
            }

            //custom 3D models are not compatible with the dice factory material maker,
            //fall back to standard system appearance
            const preset = factory.getPresetBySystem(dieType, resolved.system || "standard");
            if (preset && preset.modelFile) {
                resolved = factory.getAppearanceForDice({ global: { system: "standard" } }, dieType);
            }
            this.libraryDie = DiceLibrary.createEmptyDie(dieType, `Custom ${dieType.toUpperCase()}`);

            //themes use arrays for random variation, pick one snapshot
            const pick = (val, fallback) => {
                if (Array.isArray(val)) return val.length > 0 ? val[Math.floor(Math.random() * val.length)] : fallback;
                return val || fallback;
            };

            this.libraryDie.baseAppearance.diceColor = pick(resolved.background, "#000000");
            this.libraryDie.baseAppearance.labelColor = pick(resolved.foreground, "#FFFFFF");
            this.libraryDie.baseAppearance.outlineColor = pick(resolved.outline, "");
            const edge = pick(resolved.edge, "");
            //editor forces colorset=custom, so resolve texture from colorset data if needed
            let effectiveTexture = DiceEditor._textureName(resolved.texture);
            if (effectiveTexture === "none" && resolved.colorset && resolved.colorset !== "custom") {
                const colorsetData = DiceColors.getColorSet(resolved.colorset);
                if (colorsetData.texture && colorsetData.texture !== "custom" && colorsetData.texture !== "none") {
                    effectiveTexture = DiceEditor._textureName(colorsetData.texture);
                }
            }
            this.libraryDie.baseAppearance.texture = effectiveTexture;
            //an edge of the dice color is left empty, so it follows a new dice color: only without a texture, where an empty edge draws the same die
            const sameAsDice = edge && DiceColors.toHex(edge) === DiceColors.toHex(this.libraryDie.baseAppearance.diceColor);
            this.libraryDie.baseAppearance.edgeColor = sameAsDice && effectiveTexture === "none" ? "" : edge;
            //resolve "auto" material from texture (e.g. bronze => metal)
            let effectiveMaterial = resolved.material || "plastic";
            if (effectiveMaterial === "auto" && effectiveTexture && effectiveTexture !== "none") {
                const texData = DiceColors.getTexture(effectiveTexture);
                if (texData && texData.material) effectiveMaterial = texData.material;
            }
            this.libraryDie.baseAppearance.material = effectiveMaterial;
            if (effectiveMaterial === resolved.material && !foundry.utils.isEmpty(resolved.materialSettings))
                this.libraryDie.baseAppearance.materialSettings = foundry.utils.deepClone(resolved.materialSettings);
            this.libraryDie.baseAppearance.font = resolved.font || "auto";
            const themeInk = resolved.colorset && resolved.colorset !== "custom" ? DiceColors.themeInk(DiceColors.getColorSet(resolved.colorset)) : null;
            const labelInk = resolved.labelInk && resolved.labelInk !== "auto" ? resolved.labelInk : themeInk;
            if (labelInk) this.libraryDie.baseAppearance.labelInk = labelInk;
            if (labelInk && labelInk === resolved.labelInk && !foundry.utils.isEmpty(resolved.labelInkSettings))
                this.libraryDie.baseAppearance.labelInkSettings = foundry.utils.deepClone(resolved.labelInkSettings);
            //namedSystem first: a pack that doesn't have this die still gives its mesh
            this.libraryDie.baseAppearance.system = resolved.namedSystem || resolved.system || "standard";

            const diceobj = factory.resolvePreset(dieType, { system: resolved.system || "standard" });
            //a copy of a library die keeps the width it saved. The preset of its pack is still used instead when it is drawn
            const outlineWidth = fromLibrary ? resolved.outlineWidth : (diceobj?.outlineWidth ?? resolved.outlineWidth);
            if (outlineWidth !== null && outlineWidth !== undefined) this.libraryDie.baseAppearance.outlineWidth = outlineWidth;
            let fontOffset = resolved.fontOffset;
            if (!fromLibrary) {
                //these offsets are added when the die is drawn, so we don't save them
                const added = diceobj?.fontOffset != null || this.libraryDie.baseAppearance.font === "auto";
                fontOffset = added ? null : DiceFactory.themeOffset(diceobj?.font || resolved.font, resolved.font, resolved, DiceColors.getColorSet(resolved.colorset));
            }
            if (fontOffset) this.libraryDie.baseAppearance.fontOffset = fontOffset;

            for (const field of Object.keys(DiceEditor.RELIEFS)) if (resolved[field] === false) this.libraryDie.baseAppearance[field] = false;

            //a pack with emissive maps (Spectrum, Dot): the die keeps the glow of its pack
            if (diceobj && diceobj.emissive && diceobj.emissive !== 0x000000) this.libraryDie.baseAppearance.emissive = true;

            this.isNew = true;
        }

        this.selectedFaces = new Set();
        this.preview = null;
        this._settingsDialogs = new Map();
        this._undoSteps = [];
        this._undoBase = foundry.utils.deepClone(this.libraryDie);
    }

    static _dieKey(die, owner) {
        return `${DiceLibrary.isWorldOwner(owner) ? DiceLibrary.WORLD_OWNER : game.user.id}-${die.id}`;
    }

    static idOf(die, owner = null) {
        return `dice-editor-${DiceEditor._dieKey(die, owner)}`;
    }

    _initializeApplicationOptions(options) {
        const applicationOptions = super._initializeApplicationOptions(options);
        if (options.dieKey) applicationOptions.uniqueId = options.dieKey;
        return applicationOptions;
    }

    get title() {
        return this.libraryDie?.name ? game.i18n.format("DICESONICE.editorTitleNamed", { name: this.libraryDie.name }) : super.title;
    }

    _getHeaderControls() {
        const controls = super._getHeaderControls();
        if (!this.isNew) {
            controls.push({
                icon: "fa-solid fa-id-badge",
                label: game.i18n.localize("DICESONICE.editorCopyId"),
                action: "copyDocumentId"
            });
        }
        return controls;
    }

    static async _onCopyDocumentId() {
        await navigator.clipboard.writeText(this.libraryDie.id);
        ui.notifications.info(game.i18n.localize("DICESONICE.editorCopyIdNotification"));
    }

    //texture may be a name, an array of names, or a texture object whose name is empty
    //when the colorset was registered before its texture finished loading
    static _textureName(val) {
        if (Array.isArray(val)) val = val.length ? val[Math.floor(Math.random() * val.length)] : "none";
        if (typeof val === "object" && val !== null) val = val.name;
        return (typeof val === "string" && val) ? val : "none";
    }

    //a texture file is saved with the mode it was registered with: a reload registers it with that mode
    static _ownComposite(texture) {
        if (!texture || texture === "none") return null;
        if (texture.startsWith("custom:")) return TEXTURELIST[texture]?.composite ?? null;
        return TEXTURELIST[texture]?.composite || "source-over";
    }

    static _defaultComposite(texture) {
        return texture.startsWith("custom:") ? "multiply" : (TEXTURELIST[texture]?.composite || "source-over");
    }

    async _prepareContext(options) {
        const { auto, ...labelInkList } = Utils.prepareLabelInkList();
        return {
            dieName: this.libraryDie.name,
            dieTypeLabel: this.dieType.toUpperCase(),
            fontList: Utils.prepareFontList("DICESONICE.editorFontDefault"),
            labelInkList,
            textureList: Utils.prepareTextureList("DICESONICE.None"),
            compositeList: Utils.localize(DiceEditor.COMPOSITE_OPTIONS),
            materialList: Utils.prepareMaterialList("DICESONICE.editorTextureMaterial"),
            buttons: [
                { type: "submit", icon: "fa-solid fa-save", label: "DICESONICE.Save" },
                { type: "button", action: "undo", icon: "fa-solid fa-rotate-left", label: "DICESONICE.Undo", disabled: true },
                { type: "button", action: "close", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel" }
            ]
        };
    }

    _onFirstRender(context, options) {
        const el = this.element;
        el.addEventListener("change", event => this._onChange(event));
        el.addEventListener("input", event => this._onInput(event));
        this._attachPickers();
        this._attachGlyphs();
        this._showRows();
        this.preview = new DiceEditorPreview(el.querySelector(".dice-editor-die"), game.dice3d.box.dicefactory);
        this.preview.onFaceSelect = faces => this._onFaceSelect(faces);
        this.preview.init().then(async () => {
            await this._registerCustomTextures();
            this._refreshPreview();
        });
        return super._onFirstRender(context, options);
    }

    _onChange(event) {
        const target = event.target;
        if (target.name === "dieName") {
            this.libraryDie.name = target.value;
            this._recordUndo();
        } else if (target.matches("input[type=color][data-edit]")) {
            const text = this.element.querySelector(`[name=${target.dataset.edit}]`);
            text.value = target.value;
            text.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (target.name in DiceEditor.ROWS) {
            this._onRowChange(target);
        }
    }

    _onInput(event) {
        const target = event.target;
        if (target.name === "dieName") {
            this.libraryDie.name = target.value;
            this.window.title.textContent = this.title;
        } else if (target.matches("input[type=color][data-edit]")) this.element.querySelector(`[name=${target.dataset.edit}]`).value = target.value;
        else if (target.type === "range") target.nextElementSibling.textContent = `${target.value}%`;
    }

    async _onRowChange(control) {
        const value = control.type === "range" ? Number(control.value) : control.tagName === "TEXTAREA" ? control.value : control.value.trim();
        const texture = this._rowState("texture");
        if (control.name === "textureComposite" && value && !texture.follows && !texture.mixed && texture.value.startsWith("custom:")) await DiceColors.registerCustomTexture(texture.value.slice(7), value);
        this._writeRow(control.name, value);
    }

    _onFaceSelect(faces) {
        this.selectedFaces = faces;
        this._showRows();
    }

    _faces() {
        return [...this.selectedFaces].sort((a, b) => a - b).map(shapeFace => this.libraryDie.faces[String(shapeFace)] || {});
    }

    _isD4() {
        return this._preset()?.shape === "d4";
    }

    _writeRow(name, value) {
        this._applyRow(this.libraryDie, name, value);
        this._recordUndo();
        if (name === "texture" && DiceEditor._ownComposite(value)) DiceEditor.flash(this.element.querySelector("[name=textureComposite]"));
        this._showRows();
        this._refreshPreview();
    }

    _applyRow(die, name, value) {
        if (!this.selectedFaces.size) {
            const base = die.baseAppearance;
            if (name === "outlineWidth") base.outlineWidth = value / 100;
            else if (name === "imagePosition") base.fontOffset = (value - 50) / 100;
            else if (name === "texture") Object.assign(base, { texture: value, textureComposite: DiceEditor._ownComposite(value) });
            else {
                const look = DiceConfig.LOOK_SETTINGS[name];
                //null and not delete, see _writeFaces
                if (look && base[look.values] && value !== base[name]) base[look.values] = null;
                base[DiceEditor.ROWS[name].base] = value;
            }
        } else {
            this._writeFaces(face => this._faceFields(name, value, face), die);
        }
    }

    _faceFields(name, value, face) {
        switch (name) {
            //a face at the width or the size it follows keeps none of its own
            case "outlineWidth": return { outlineWidth: value === Math.round(this._dieOutlineWidth() * 100) ? null : value / 100 };
            case "size": return { [face.labelImage ? "labelImageScale" : "fontScale"]: value === (this.libraryDie.baseAppearance.fontScale ?? 100) ? null : value };
            case "imagePosition": {
                const own = value === this._baseValue(name) ? null : value;
                return face.labelImage ? { labelImagePosition: own } : { fontOffset: own === null ? null : (own - 50) / 100 };
            }
            case "texture": return { backgroundTexture: value || null, backgroundTextureComposite: DiceEditor._ownComposite(value) };
            default: return { [DiceEditor.ROWS[name].face]: value || null };
        }
    }

    _writePicked(fields) {
        this._writeFaces(fields);
        this._recordUndo();
        this._showRows();
        this._refreshPreview();
    }

    _writeFaces(fields, die = this.libraryDie) {
        for (const shapeFace of this.selectedFaces) {
            const face = die.faces[String(shapeFace)] || {};
            for (const [field, value] of Object.entries(typeof fields === "function" ? fields(face) : fields)) {
                //null and not delete: the library merges a saved die into the one it keeps, a deleted key would come back
                if (value !== null) face[field] = value;
                else if (field in face) face[field] = null;
            }
            if (Object.keys(face).length > 0) die.faces[String(shapeFace)] = face;
        }
    }

    _recordUndo() {
        if (JSON.stringify(this.libraryDie) !== JSON.stringify(this._undoBase)) {
            this._undoSteps.push({ die: this._undoBase, faces: [...this.selectedFaces] });
            if (this._undoSteps.length > DiceEditor.UNDO_STEPS) this._undoSteps.shift();
        }
        this._undoBase = foundry.utils.deepClone(this.libraryDie);
        this._refreshUndoButton();
    }

    _refreshUndoButton() {
        const button = this.element?.querySelector('.form-footer [data-action="undo"]');
        if (button) button.disabled = !this._undoSteps.length && JSON.stringify(this.libraryDie) === JSON.stringify(this._undoBase);
    }

    static _onUndo() {
        this._recordUndo();
        this._closeSettings();
        const step = this._undoSteps.pop();
        if (!step) return;
        this.libraryDie = foundry.utils.deepClone(step.die);
        this._undoBase = step.die;
        this.selectedFaces = new Set(step.faces);
        this.preview?.select(this.selectedFaces);
        this.element.querySelector("[name=dieName]").value = this.libraryDie.name;
        this.window.title.textContent = this.title;
        this._showRows();
        this._refreshPreview();
        this._refreshUndoButton();
    }

    static flash(element) {
        element.classList.remove("dsn-flash");
        //read the layout so the animation starts again
        void element.offsetWidth;
        element.classList.add("dsn-flash");
        element.addEventListener("animationend", () => element.classList.remove("dsn-flash"), { once: true });
    }

    _baseValue(name) {
        const base = this.libraryDie.baseAppearance;
        const texture = DiceEditor._textureName(base.texture);
        switch (name) {
            case "labelText": return "";
            case "size": return base.fontScale ?? 100;
            case "imagePosition": return DiceEditor._positionOf(base.fontOffset ?? 0);
            case "font": return base.font || "auto";
            case "labelInk": return this._baseInk();
            case "outlineWidth": return this._dieOutlineWidth();
            case "texture": return texture;
            case "textureComposite": return base.textureComposite || DiceEditor._defaultComposite(texture);
            case "material": return base.material || "auto";
            default: return base[DiceEditor.ROWS[name].base] || "";
        }
    }

    static _positionOf(offset) {
        return Math.round(50 + offset * 100);
    }

    _faceValue(name, face) {
        if (name === "labelInk") return this._shownInk(face) || null;
        if (name === "imagePosition") return (face.labelImage ? face.labelImagePosition : face.fontOffset != null ? DiceEditor._positionOf(face.fontOffset) : null) ?? null;
        const value = face[name === "size" && face.labelImage ? "labelImageScale" : DiceEditor.ROWS[name].face];
        return value === undefined || value === "" ? null : value;
    }

    _rowState(name) {
        const faces = this._faces();
        if (!faces.length || !DiceEditor.ROWS[name].face) return { value: this._baseValue(name) };
        const values = faces.map(face => this._faceValue(name, face));
        if (values.some(value => value !== values[0])) return { value: this._baseValue(name), mixed: true };
        return values[0] === null ? { value: this._baseValue(name), follows: true } : { value: values[0] };
    }

    _reliefState(field) {
        const value = this.libraryDie.baseAppearance[field] !== false;
        const values = this._faces().map(face => typeof face[field] === "boolean" ? face[field] : null);
        if (!values.length) return { value };
        if (values.some(own => own !== values[0])) return { value, mixed: true };
        return values[0] === null ? { value, follows: true } : { value: values[0] };
    }

    static _onRelief(event, target) {
        if (target.getAttribute("aria-disabled") === "true") return;
        const field = target.dataset.relief;
        const on = target.getAttribute("aria-pressed") !== "true";
        if (this.selectedFaces.size) return this._writePicked({ [field]: on });
        this.libraryDie.baseAppearance[field] = on;
        this._recordUndo();
        this._showRows();
        this._refreshPreview();
    }

    _showRows() {
        const el = this.element;
        const faces = this._faces();
        const onFaces = faces.length > 0;
        for (const name of Object.keys(DiceEditor.ROWS)) {
            const control = el.querySelector(`[name=${name}]`);
            const state = this._rowState(name);
            if (name === "labelText") this._showLabel(control, state, faces);
            else if (control.tagName === "SELECT") this._showList(control, state);
            else if (control.type === "range") this._showSlider(control, state);
            else this._showColor(control, state);
        }
        for (const button of el.querySelectorAll("[data-relief]")) {
            const { value, follows, mixed } = this._reliefState(button.dataset.relief);
            button.setAttribute("aria-pressed", mixed ? "mixed" : String(value));
            button.classList.toggle("dsn-inherit", !!follows);
        }
        const texture = this._rowState("texture");
        el.querySelector('[data-action="clearTexture"]').hidden = !!texture.mixed || !!texture.follows || !texture.value.startsWith("custom:");
        this._lockRows(faces);
        for (const button of el.querySelectorAll("[data-look-field]")) {
            const owner = this._settingsOwner(button.dataset.lookField);
            button.hidden = onFaces || !owner?.settings.length;
            const open = this._settingsDialogs.get(button.dataset.lookField);
            if (open && open.owner !== owner) open.dialog.close();
        }

        const own = this._ownRows(faces);
        for (const label of el.querySelectorAll(".dice-editor-rows .form-group > label")) {
            const shown = [...label.parentElement.querySelectorAll("[name]")].some(control => own.has(control.name));
            label.classList.toggle("dice-editor-own", shown);
            DiceConfig._lookCross(label, shown);
            const cross = label.querySelector("[data-drop-look]");
            if (cross) cross.dataset.action = "dropRow";
        }
        el.querySelector("[data-own-look]").hidden = !own.size;
        el.querySelector("[data-same-look]").hidden = !onFaces || own.size > 0;
        el.querySelector('[data-action="allFaces"]').hidden = !onFaces;
        const names = el.querySelector("[data-faces-name]");
        names.textContent = this._facesName();
        if (names.scrollWidth > names.clientWidth) names.dataset.tooltipText = names.textContent;
        else delete names.dataset.tooltipText;
        el.querySelector("[data-hint]").textContent = onFaces
            ? game.i18n.format("DICESONICE.editorHintFaces", { key: foundry.helpers.interaction.KeyboardManager.CONTROL_KEY_STRING })
            : game.i18n.localize("DICESONICE.editorHintAllFaces");
    }

    _showList(select, { value, follows, mixed }) {
        if (follows || mixed) select.selectedIndex = -1;
        else select.value = this._listOption(select, value).value;
        PicturePicker.of(select)?.refresh();
    }

    _attachPickers() {
        const pictures = game.dice3d.pictures;
        for (const name of DiceEditor.PICKER_ROWS) {
            const select = this.element.querySelector(`select[name=${name}]`);
            new PicturePicker(select, {
                picture: entry => this._tilePicture(name, entry.value),
                entries: () => this._listEntries(select),
                shown: () => this._shownValue(select),
                hover: value => this._hover(value === null ? null : die => this._applyRow(die, name, value)),
                area: () => this._pickerArea(),
                onOpen: () => pictures.openList(),
                onClose: () => pictures.closeList()
            });
        }
    }

    _tilePicture(name, value) {
        if (!value) return null;
        if (value.startsWith("custom:")) return { url: value.slice(7) };
        if (name === "textureComposite") {
            const { texture, diceColor } = this._blendedSurface();
            return game.dice3d.pictures.tilePicture({ kind: name, id: `${value}|${texture}|${diceColor}`, look: DiePictures.blendLook(value, texture, diceColor) });
        }
        return game.dice3d.pictures.tilePicture({ kind: name, id: value, look: DiePictures.tileLook(name, value) });
    }

    _blendedSurface() {
        const base = this.libraryDie.baseAppearance;
        const face = this._faces()[0] ?? {};
        return { texture: DiceEditor._textureName(face.backgroundTexture || base.texture), diceColor: face.background || base.diceColor || "#000000" };
    }

    //the font a library die is drawn with by default has no meaning on a face
    _listEntries(select) {
        const entries = PicturePicker.selectEntries(select);
        return select.name === "font" && this.selectedFaces.size ? entries.filter(entry => entry.value !== "auto") : entries;
    }

    _shownValue(select) {
        const { value, follows, mixed } = this._rowState(select.name);
        if (mixed) return { label: game.i18n.localize("DICESONICE.editorMixed"), picture: null };
        if (!follows) return null;
        return { label: game.i18n.format("DICESONICE.editorInheritValue", { value: this._optionLabel(select, value) }), picture: this._tilePicture(select.name, value) };
    }

    _pickerArea() {
        const rows = this.element.querySelector(".dice-editor-rows").getBoundingClientRect();
        const footer = this.element.querySelector(".form-footer").getBoundingClientRect();
        return new DOMRect(rows.left, rows.top, rows.width, footer.bottom - rows.top);
    }

    _hover(write) {
        if (!write) return this._refreshPreview();
        const die = foundry.utils.deepClone(this.libraryDie);
        write(die);
        return this._refreshPreview(die, { temporary: true });
    }

    _attachGlyphs() {
        const select = this.element.querySelector("select[data-glyphs]");
        const entries = DiceEditor._glyphEntries();
        select.append(...entries.map(entry => new Option(entry.label, entry.value)));
        select.selectedIndex = -1;
        const picker = new PicturePicker(select, {
            picture: entry => entry.value.startsWith("icon:") ? { sign: `fa-solid ${entry.label}` } : { text: entry.label },
            entries: () => entries,
            compact: true,
            keepFilter: true,
            footer: game.i18n.localize("DICESONICE.glyphPicker.nativeHint"),
            area: () => this._pickerArea(),
            hover: value => this._hover(value === null ? null : die => this._writeFaces(DiceEditor._glyphFields(value), die))
        });
        const button = picker.button;
        button.classList.add("icon", "fa-solid", "fa-icons", "dice-editor-glyphs");
        button.dataset.tooltip = game.i18n.localize("DICESONICE.glyphPicker.openButton");
        button.setAttribute("aria-label", button.dataset.tooltip);
        //the label of the row contains the cross of its dot, a click there must not open the list
        select.closest(".form-group").querySelector(":scope > label").removeAttribute("for");
        select.addEventListener("change", () => {
            this._writePicked(DiceEditor._glyphFields(select.value));
            select.selectedIndex = -1;
            picker.refresh();
        });
    }

    static _glyphEntries() {
        const icons = game.i18n.localize("DICESONICE.glyphPicker.tabIcons");
        const emoji = game.i18n.localize("DICESONICE.glyphPicker.tabEmoji");
        return [
            ...Object.values(faIconSet).flatMap(category => {
                const group = game.i18n.localize(category.label);
                return category.icons.map(icon => ({ value: `icon:${icon.className}`, label: icon.className, group, part: icons, keywords: [icon.className.slice(3).replaceAll("-", " "), group] }));
            }),
            ...Object.entries(emojiSet).flatMap(([id, category]) => {
                const group = game.i18n.localize(`DICESONICE.glyphPicker.emojiCat.${id}`);
                return category.emojis.map(glyph => ({ value: `emoji:${glyph}`, label: glyph, group, part: emoji, keywords: [emojiNames[glyph], group] }));
            })
        ];
    }

    static _glyphFields(value) {
        const id = value.slice(value.indexOf(":") + 1);
        return value.startsWith("icon:") ? { labelText: DiceEditor.ICONS.get(id), font: DiceFactory.FA_PRO_FAMILY } : { labelText: id };
    }

    _listOption(select, value) {
        const option = [...select.options].find(option => option.value === value);
        if (option) return option;
        const added = new Option(value.startsWith("custom:") ? value.split("/").pop() : value.replace(/^"(.*)"$/, "$1"), value);
        select.append(added);
        return added;
    }

    _optionLabel(select, value) {
        return this._listOption(select, value).textContent.trim();
    }

    _showSlider(control, { value, follows, mixed }) {
        const percent = control.name === "outlineWidth" ? Math.round(value * 100) : value;
        control.value = percent;
        control.classList.toggle("dsn-inherit", !!follows);
        const shown = mixed ? "DICESONICE.editorMixed" : follows ? "DICESONICE.Inherit" : null;
        control.nextElementSibling.textContent = shown ? game.i18n.localize(shown) : `${percent}%`;
    }

    _showColor(control, { value, follows, mixed }) {
        const own = !follows && !mixed;
        control.value = own ? value : "";
        control.placeholder = mixed ? game.i18n.localize("DICESONICE.editorMixed") : follows ? game.i18n.localize("DICESONICE.Inherit") : "";
        const base = this.libraryDie.baseAppearance;
        const shown = [own && value, base[control.name], control.name === "edgeColor" && base.diceColor, DiceEditor.COLOR_DEFAULTS[control.name]].find(color => /^#[0-9a-f]{6}$/i.test(color || ""));
        const swatch = control.nextElementSibling;
        swatch.value = shown ?? "#000000";
        swatch.classList.toggle("dsn-inherit", !own || !value || value === "none");
        if (control.name === "outlineColor") this._greyWidth(value === "none" && !mixed);
    }

    _showLabel(text, { value, mixed }, faces) {
        const el = this.element;
        const pictures = faces.length > 0 && faces.every(face => face.labelImage);
        const picture = el.querySelector("[data-picture]");
        text.hidden = el.querySelector("select[data-glyphs] + .dsn-picker-button").hidden = pictures;
        const tint = el.querySelector('[data-action="tintPicture"]');
        for (const shown of [picture, tint, el.querySelector('[data-action="flipPicture"]'), el.querySelector('[data-action="removePicture"]')]) shown.hidden = !pictures;
        if (pictures) {
            const same = faces.every(face => face.labelImage === faces[0].labelImage);
            const image = picture.querySelector("img");
            image.hidden = !same;
            if (same) image.src = faces[0].labelImage;
            picture.querySelector("[data-picture-name]").textContent = same ? faces[0].labelImage.split("/").pop() : game.i18n.localize("DICESONICE.editorMixed");
            //a saved path is text: never read as html in the tooltip
            if (same) picture.dataset.tooltipText = faces[0].labelImage;
            else delete picture.dataset.tooltipText;
            const flipped = faces.every(face => face.labelImageFlip);
            el.querySelector('[data-action="flipPicture"]').setAttribute("aria-pressed", String(flipped));
            image.style.transform = flipped ? "scaleY(-1)" : "";
            tint.setAttribute("aria-pressed", String(faces.every(face => face.labelImageTint)));
        }
        text.value = mixed || !value ? "" : value;
        text.placeholder = mixed ? game.i18n.localize("DICESONICE.editorMixed") : faces.length === 1 ? this._printed([...this.selectedFaces][0]) : "";
        const fonts = new Set(faces.map(face => face.font || this._dieFont()));
        const font = fonts.size === 1 ? [...fonts][0] : "";
        text.style.fontFamily = font;
        text.style.fontWeight = font === DiceFactory.FA_PRO_FAMILY ? "900" : "";
    }

    _dieFont() {
        const materialData = this.preview?.dieMesh?.material.userData.materialData;
        return materialData ? DiceFactory.labelFont(this._preset(), materialData) : "";
    }

    _lockRows(faces) {
        const el = this.element;
        const reasons = {};
        if (!faces.length) {
            reasons.labelText = "DICESONICE.editorSetPerFace";
        } else {
            const d4 = this._isD4();
            reasons.material = reasons.edgeColor = d4 ? "DICESONICE.editorNotPerValue" : "DICESONICE.editorNotPerFace";
            if (faces.every(face => face.labelImage && !face.labelImageTint)) reasons.labelColor = "DICESONICE.editorPictureOwnColors";
            //a value of a d4 is printed on three faces and has no surface of its own
            if (d4) for (const [name, row] of Object.entries(DiceEditor.ROWS)) if (row.surface) reasons[name] = "DICESONICE.editorNotPerValue";
        }
        const base = this.libraryDie.baseAppearance;
        //the blend mode of a face is drawn only over a texture of its own
        const textured = faces.length
            ? faces.every(face => DiceEditor._textureName(face.backgroundTexture) !== "none")
            : DiceEditor._textureName(base.texture) !== "none";
        if (!textured) reasons.textureComposite ??= "DICESONICE.editorNeedsTexture";
        for (const name of Object.keys(DiceEditor.ROWS)) {
            if (name === "outlineWidth") continue;
            DiceConfig._lockRow(el.querySelector(`[name=${name}]`).closest(".form-group"), reasons[name] ? game.i18n.localize(reasons[name]) : null);
        }
        //the three values of a d4 face are drawn in one go: their relief is the die's
        const stamp = el.querySelector('[data-relief="labelRelief"]');
        const perValue = faces.length > 0 && this._isD4();
        if (perValue) stamp.setAttribute("aria-disabled", "true");
        else stamp.removeAttribute("aria-disabled");
        stamp.dataset.tooltip = game.i18n.localize(perValue ? "DICESONICE.editorNotPerValue" : "DICESONICE.LabelRelief");
    }

    _ownRows(faces) {
        const own = new Set(Object.keys(DiceEditor.ROWS).filter(name => DiceEditor.ROWS[name].face
            && faces.some(face => this._faceValue(name, face) !== null || (name === "labelText" && !!face.labelImage))));
        for (const [field, row] of Object.entries(DiceEditor.RELIEFS)) if (faces.some(face => typeof face[field] === "boolean")) own.add(row);
        return own;
    }

    _facesName() {
        const picked = [...this.selectedFaces].sort((a, b) => a - b);
        if (!picked.length) return game.i18n.localize("DICESONICE.editorAllFaces");
        const preview = this.preview;
        if (preview.byValue) {
            const values = new Map(picked.map(face => [preview.facesOfValue(face)[0], preview.facesOfValue(face)]));
            if ([...values.values()].every(group => group.every(face => this.selectedFaces.has(face)))) {
                const labels = [...values.keys()].map(face => this._printed(face));
                if (labels.length === 1) return game.i18n.format("DICESONICE.editorValue", { label: labels[0] });
                return game.i18n.format("DICESONICE.editorValues", { labels: labels.join(", ") });
            }
            if (picked.length === 1) {
                const group = preview.facesOfValue(picked[0]);
                return game.i18n.format("DICESONICE.editorFaceOf", { label: this._printed(picked[0]), n: group.indexOf(picked[0]) + 1, m: group.length });
            }
        }
        const labels = picked.map(face => this._printed(face));
        if (labels.length === 1) return game.i18n.format("DICESONICE.editorFace", { label: labels[0] });
        return game.i18n.format("DICESONICE.editorFaces", { labels: labels.join(", ") });
    }

    _printed(face) {
        return this.preview.labelOf(face).trim() || String(this.preview._shapeToTypeValue[face]);
    }

    static _onAllFaces() {
        this.preview?.select(new Set());
        this._onFaceSelect(new Set());
    }

    static _onDropRow(event, target) {
        //the cross is in the row's label, which would open the row's picture list
        event.preventDefault();
        const names = [...target.closest(".form-group").querySelectorAll("[name]")].map(control => control.name);
        this._writePicked(face => Object.assign({}, ...names.map(name => this._droppedFields(name, face))));
    }

    static _onDropFaces() {
        this._writePicked(face => Object.fromEntries(Object.keys(face).map(field => [field, null])));
    }

    _droppedFields(name, face) {
        switch (name) {
            case "labelText": return Object.fromEntries(["labelText", ...DiceEditor.PICTURE_FIELDS].map(field => [field, null]));
            case "size": return { [face.labelImage ? "labelImageScale" : "fontScale"]: null };
            case "imagePosition": return { [face.labelImage ? "labelImagePosition" : "fontOffset"]: null };
            case "texture": return { backgroundTexture: null, backgroundTextureComposite: null, textureRelief: null };
            case "font": return { font: null, labelRelief: null };
            default: return { [DiceEditor.ROWS[name].face]: null };
        }
    }

    static _onPickPicture() {
        new foundry.applications.apps.FilePicker.implementation({ type: "image", callback: path => this._usePicture(path) }).render(true);
    }

    async _usePicture(path) {
        const still = this._stillPicked();
        await DiceLibrary.loadImage(path);
        if (still()) this._writePicked({ labelImage: path });
    }

    _stillPicked() {
        const picked = [...this.selectedFaces].sort((a, b) => a - b).join();
        return () => this.rendered && [...this.selectedFaces].sort((a, b) => a - b).join() === picked;
    }

    static _onRemovePicture() {
        this._writePicked(Object.fromEntries(DiceEditor.PICTURE_FIELDS.map(field => [field, null])));
    }

    static _onFlipPicture() {
        this._writePicked({ labelImageFlip: !this._faces().every(face => face.labelImageFlip) });
    }

    static _onTintPicture() {
        this._writePicked({ labelImageTint: !this._faces().every(face => face.labelImageTint) });
    }

    static _onTextureFile() {
        new foundry.applications.apps.FilePicker.implementation({ type: "image", callback: path => this._useTextureFile(path) }).render(true);
    }

    async _useTextureFile(path) {
        const still = this._stillPicked();
        const loaded = await DiceLibrary.loadImage(path);
        if (!still()) return;
        const img = loaded.source || loaded;
        if (img.naturalWidth > 1024 || img.naturalHeight > 1024) {
            ui.notifications.warn(game.i18n.localize("DICESONICE.editorCustomTextureSizeWarn"));
        }
        await DiceColors.registerCustomTexture(path, this._rowState("textureComposite").value);
        if (still()) this._writeRow("texture", `custom:${path}`);
    }

    static _onClearTexture() {
        this._writeRow("texture", this.selectedFaces.size ? "" : "none");
    }

    static async _onReadableNumbers() {
        const still = this._stillPicked();
        const look = this._surfaceLook();
        const color = await DiceConfig.readableLabelColor(this.dieType, look);
        if (still() && JSON.stringify(this._surfaceLook()) === JSON.stringify(look)) this._writeRow("labelColor", color);
    }

    static _onRandomColor() {
        this._writeRow("diceColor", DiceColors.randomDiceColor());
    }

    static _onClearColor(event, target) {
        const name = target.dataset.clear;
        const value = DiceConfig.CLEARED_COLORS[name];
        const state = this._rowState(name);
        if (state.value !== value || state.follows || state.mixed) this._writeRow(name, value);
    }

    _surfaceLook() {
        const base = this.libraryDie.baseAppearance;
        return {
            ...DiePictures.NEUTRAL_LOOK,
            ...this._blendedSurface(),
            system: base.system || "standard",
            material: base.material || "auto",
            materialSettings: base.materialSettings ?? {},
            edgeColor: base.edgeColor || "",
            textureComposite: this._rowState("textureComposite").value,
            labelInk: this._rowState("labelInk").value
        };
    }

    //the color beside Width stays in reach: a color typed there brings the outline back
    _greyWidth(greyed) {
        const width = this.element.querySelector("[name=outlineWidth]");
        width.parentElement.classList.toggle("dice-editor-no-outline", greyed);
        if (greyed) width.setAttribute("aria-disabled", "true");
        else width.removeAttribute("aria-disabled");
        width.tabIndex = greyed ? -1 : 0;
    }

    _shownInk(face) {
        if (!face.labelInk) return "";
        return DiceLabelInk.inks.has(face.labelInk) ? face.labelInk : this._materialInk();
    }

    //the ink and the width of a pack's preset are used instead of the die's when it is drawn
    _preset() {
        const factory = game.dice3d.box.dicefactory;
        return factory.resolvePreset(this.dieType, { system: factory.namedPack(this.dieType, this.libraryDie.baseAppearance.system).system });
    }

    //a die made from a pack that glows (Spectrum, Dot) keeps the pack's glow while it has no ink of its own
    _baseInk() {
        const base = this.libraryDie.baseAppearance;
        const ink = [this._preset()?.labelInk, base.labelInk].find(id => id && id != "auto");
        if (ink && DiceLabelInk.inks.has(ink)) return ink;
        return base.emissive && !ink ? "glowing" : this._materialInk();
    }

    _settingsOwner(field) {
        const id = field === "material" ? DiceLibrary.materialOf(this.libraryDie.baseAppearance) : this._baseInk();
        return DiceConfig.LOOK_SETTINGS[field].registry.get(id);
    }

    static _onLookSettings(event, target) {
        const field = target.dataset.lookField;
        const open = this._settingsDialogs.get(field);
        if (open) return open.dialog.bringToFront();
        const { values, title } = DiceConfig.LOOK_SETTINGS[field];
        const owner = this._settingsOwner(field);
        const draw = (element, current) => {
            const holder = element.querySelector(".dsn-settings-dialog");
            holder.innerHTML = DiceConfig._renderLookSettings(field, owner.id, this.dieType, current);
            DiceConfig._fillSettings(holder);
            DiceConfig._activateSettings(holder);
            DiceConfig._refreshShownSettings(holder);
        };
        const picked = () => this.libraryDie.baseAppearance[field] === owner.id;
        const write = element => {
            //the settings are only used when the material or the ink is set on the die, so we set the one that comes from the texture or the material
            if (!picked()) DiceEditor.flash(this.element.querySelector(`[name=${field}]`));
            Object.assign(this.libraryDie.baseAppearance, { [field]: owner.id, [values]: DiceConfig._readLookSettings(field, element, owner.id) });
            this._refreshUndoButton();
            this._showRows();
            this._refreshPreview();
        };
        foundry.applications.api.DialogV2.wait({
            window: { title: `${game.i18n.localize(title)} - ${this.libraryDie.name} - ${game.i18n.localize(owner.name)}` },
            position: { width: 550 },
            content: `<div class="dsn-settings-dialog"></div>`,
            buttons: [
                { action: "reset", type: "button", icon: "fa-solid fa-arrow-rotate-left", label: "DICESONICE.Reset" },
                { action: "ok", icon: "fa-solid fa-check", label: "OK", default: true }
            ],
            render: (event, dialog) => {
                this._settingsDialogs.set(field, { dialog, owner });
                const element = dialog.element;
                element.querySelector('.form-footer [data-action="reset"]').addEventListener("click", ev => {
                    ev.stopPropagation();
                    draw(element, {});
                    if (picked()) write(element);
                });
                draw(element, picked() ? this.libraryDie.baseAppearance[values] : {});
                DiceConfig._listenSettings(element);
                element.addEventListener("change", () => write(element));
            },
            close: () => {
                this._settingsDialogs.delete(field);
                this._recordUndo();
            }
        });
    }

    _closeSettings() {
        for (const { dialog } of this._settingsDialogs.values()) dialog.close();
    }

    _materialInk() {
        return game.dice3d.box.dicefactory.materialInk(DiceLibrary.materialOf(this.libraryDie.baseAppearance));
    }

    _dieOutlineWidth() {
        return this._preset()?.outlineWidth ?? this.libraryDie.baseAppearance.outlineWidth ?? 1;
    }

    async _registerCustomTextures() {
        const promises = [];
        const base = this.libraryDie.baseAppearance;
        if (base.texture && base.texture.startsWith("custom:")) {
            promises.push(DiceColors.registerCustomTexture(base.texture.slice(7), base.textureComposite || "multiply"));
        }
        for (const [, faceData] of Object.entries(this.libraryDie.faces || {})) {
            if (faceData.backgroundTexture && faceData.backgroundTexture.startsWith("custom:")) {
                const path = faceData.backgroundTexture.slice(7);
                promises.push(DiceColors.registerCustomTexture(path, faceData.backgroundTextureComposite || base.textureComposite || "multiply"));
            }
        }
        await Promise.all(promises);
    }

    _buildAppearance(die) {
        const base = die.baseAppearance;
        const { system, namedSystem, mesh } = game.dice3d.box.dicefactory.namedPack(this.dieType, base.system);
        return {
            colorset: base.colorset || "custom",
            foreground: base.labelColor || "#FFFFFF",
            background: base.diceColor || "#000000",
            outline: base.outlineColor || "",
            edge: base.edgeColor || "",
            texture: base.texture || "none",
            material: base.material || "plastic",
            font: base.font || "auto",
            system,
            namedSystem,
            mesh,
            systemSettings: {},
            libraryDieId: die.id || null
        };
    }

    async _refreshPreview(die = this.libraryDie, { temporary = false } = {}) {
        if (!this.preview) return;
        const appearance = this._buildAppearance(die);
        const tempLibrary = die.id ? [die] : [{ ...die, id: "__editor_temp__" }];
        if (!die.id) appearance.libraryDieId = "__editor_temp__";
        await this.preview.refresh(this.dieType, appearance, tempLibrary, { temporary });
    }

    static async _onSubmit(event, form, formData) {
        this.libraryDie.name = form.querySelector("[name=dieName]").value || `Custom ${this.dieType.toUpperCase()}`;

        let saved;
        if (this.owner === DiceLibrary.WORLD_OWNER) {
            saved = await DiceLibrary.saveWorldDie(this.libraryDie);
            if (!saved) return;
        } else {
            const library = game.dice3d.diceLibrary;
            saved = this.isNew ? await library.add(this.libraryDie) : await library.update(this.libraryDie.id, this.libraryDie);
        }

        game.dice3d.box.dicefactory.disposeLibraryDie(saved.id);
        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id });
        for (const app of foundry.applications.instances.values()) if (app instanceof DiceConfig && app.rendered) app.refreshLibraryDropdown();

        //the library on screen, which may have been opened again since this editor was
        foundry.applications.instances.get("dice-library-dialog")?.showSaved(saved);

        ui.notifications.info(game.i18n.localize("DICESONICE.editorSaved"));
    }

    close(options) {
        this._closeSettings();
        for (const select of this.element?.querySelectorAll(".dsn-picker-select") ?? []) PicturePicker.of(select)?.destroy();
        if (this.preview) {
            this.preview.dispose();
            this.preview = null;
        }
        return super.close(options);
    }
}
