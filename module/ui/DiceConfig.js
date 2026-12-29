import { DsnSettings } from '../settings/DsnSettings.js';
import { DiceScene } from '../engine/DiceScene.js';
import { DiceFactory } from '../engine/DiceFactory.js';
import { DiceSFXManager } from '../sfx/DiceSFXManager.js';
import { SFXFormulaMatcher } from '../sfx/SFXFormulaMatcher.js';
import { SFXLine } from '../sfx/SFXLine.js';
import { SFXPacks } from '../sfx/SFXPacks.js';
import { ShowcaseView } from '../rendering/ShowcaseView.js';
import { DiePictures } from '../rendering/DiePictures.js';
import { Utils } from '../Utils.js';
import { DiceNotation, COMPOUND_DICE } from '../DiceNotation.js';
import { DiceColors, DICE_SCALE } from '../engine/DiceColors.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { DiceMaterial } from '../DiceMaterial.js';
import { DiceLabelInk } from '../DiceLabelInk.js';
import { DiceLibraryDialog } from './DiceLibraryDialog.js';
import { DiceEditor } from './DiceEditor.js';
import { WorldRoleScopeTarget } from './WorldRoleScopeTarget.js';
import { PicturePicker } from './PicturePicker.js';
import { DiceSelector } from './DiceSelector.js';
import { TrayTab } from './TrayTab.js';
import { RollRules } from '../throw/RollRules.js';
import SlimSelect from 'slim-select';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * Form application to configure settings of the 3D Dice.
 */
export class DiceConfig extends HandlebarsApplicationMixin(ApplicationV2) {

    static DEFAULT_OPTIONS = {
        tag: "form",
        classes: ["dice-so-nice"],
        form: {
            handler: DiceConfig._onSubmit,
            submitOnChange: false,
            closeOnSubmit: true
        },
        window: {
            contentClasses: ["standard-form"]
        },
        id: "dice-config",
        //foundry caps the height at the screen's
        position: {
            width: 960,
            height: 820
        },
        actions: {
            resetActor: DiceConfig._onResetActor,
            undo: DiceConfig._onUndo
        }
    };

    //not foundry.applications.instances: the user, actor and world role windows share one id and it keeps only the last one
    static _previewWindows = new Set();

    static LOOK_FIELDS = ["colorset", "texture", "material", "font", "labelInk", "system", "libraryDieId", "labelColor", "diceColor", "outlineColor", "edgeColor"];
    static COLOR_FIELDS = DiceFactory.COLOR_FIELDS;
    static COLOR_PICKERS = DiceConfig.COLOR_FIELDS.map(field => `[data-${field}Selector]`).join(",");
    static COLOR_INPUTS = `${DiceConfig.COLOR_FIELDS.map(field => `[data-${field}]`).join(",")},${DiceConfig.COLOR_PICKERS}`;
    static RELIEF_FIELDS = ["textureRelief", "labelRelief"];
    static EMPTY_COLORS = ["outlineColor", "edgeColor"];
    //an empty outline is drawn black
    static CLEARED_COLORS = { outlineColor: "none", edgeColor: "" };
    static UNDO_STEPS = 50;
    static PICTURE_FIELDS = ["system", "colorset", "texture", "material", "font", "labelInk"];
    static THEME_VALUES = { texture: "none", material: "auto", font: "auto", labelInk: "auto" };
    static UNSET_VALUES = { labelInk: "auto", outlineWidth: 1 };
    static LOOK_SETTINGS = {
        material: { registry: DiceMaterial.materials, values: "materialSettings", title: "DICESONICE.MaterialOptions" },
        labelInk: { registry: DiceLabelInk.inks, values: "labelInkSettings", title: "DICESONICE.InkOptions" }
    };
    static COLOR_SETTLE = 300;
    static _customSettings = new WeakMap();
    static SFX_MOMENTS = { throw: "DICESONICE.sfxMomentThrow", collide: "DICESONICE.sfxMomentCollide", result: "DICESONICE.sfxMomentResult", disappear: "DICESONICE.sfxMomentDisappear" };

    static PREVIEW_MIN_HEIGHT = 245;
    static PREVIEW_MAX_PIXEL_RATIO = 1.4;
    static PREVIEW_MAX_SHADOW_MAP = 1024;
    static DRAG_START = 4;

    constructor(options = {}) {
        super(options);
        this.roleId = options.roleId ?? null;
        this.isWorldRole = !!this.roleId;
        this.document = options.document ?? (this.isWorldRole ? new WorldRoleScopeTarget(this.roleId) : game.user);
        this.isUser = !this.isWorldRole && this.document instanceof User;
        this.isActor = !this.isWorldRole && this.document instanceof Actor;
        this.currentRole = this.roleId ?? "basic";
        this._scopes = new Map();
        this._scope = this._openerScope = this._addScope(this.document);
        this._lookSwitching = 0;
        this._undoSteps = [];
        this._liftAt = { pointer: null, focus: null };
        this._hoverShown = false;
        this._lockedFields = new WeakMap();
        this._settingsDialogs = new Map();
        this._sfxPackFields = new WeakMap();
        if (!this.isUser) this.position.width = 760;
        this.trayTab = this.isUser ? new TrayTab(this) : null;

        this.canvas = document.createElement("div");
        this.canvas.id = "dice-configuration-canvas";
        this.dieNames = document.createElement("div");
        this.dieNames.className = "dsn-die-names dsn-appearance-tabs tabs";
        this.dieLoading = document.createElement("div");
        this.dieLoading.className = "dsn-die-loading";
        this.dieLoading.setAttribute("aria-hidden", "true");
        this._listenToPreview();
    }

    get isRoleMode() {
        return this._inherits(this.currentRole);
    }

    _inherits(role) {
        return role !== "basic" || this.roleId === "basic";
    }

    get lookLocked() {
        return this.isUser && DsnSettings.isLookLocked();
    }

    get lookDocument() {
        return this._scope.document;
    }

    get lookUser() {
        if (this.lookDocument instanceof User) return this.lookDocument;
        return RollRules.ownerOf(this.targetActor) ?? game.user;
    }

    get targetActor() {
        return this.lookDocument instanceof Actor ? this.lookDocument : null;
    }

    get _roleBuffers() {
        return this._scope.roleBuffers;
    }

    set _roleBuffers(buffers) {
        this._scope.roleBuffers = buffers;
    }

    get _roleHiddenSlots() {
        return this._scope.roleHiddenSlots;
    }

    set _roleHiddenSlots(slots) {
        this._scope.roleHiddenSlots = slots;
    }

    get _openedDice() {
        return this._scope.openedDice;
    }

    set _openedDice(dice) {
        this._scope.openedDice = dice;
    }

    get _customColors() {
        return this._scope.customColors;
    }

    set _customColors(colors) {
        this._scope.customColors = colors;
    }

    get noScene() {
        return DsnSettings.CONFIG().visibility === "none";
    }

    get hasAppearanceTab() {
        return !this.isUser || (!this.noScene && DsnSettings.canCustomizeDice());
    }

    get title() {
        if (this.isWorldRole) {
            return game.i18n.format("DICESONICE.configTitleWorldRole", { role: this.document.name });
        }
        if (this.isActor) {
            return `${game.i18n.localize("DICESONICE.configTitle")} - ${this.document.name}`;
        }
        return game.i18n.localize("DICESONICE.configTitle");
    }

    get id() {
        if (this.isWorldRole) return `dice-config-role-${this.roleId}`;
        if (this.isActor) return `dice-config-${this.document.id}`;
        return "dice-config";
    }

    static TABS = {
        "dsn-main": {
            tabs: [
                { id: "general", icon: "fa-solid fa-dice-d20", label: "DICESONICE.settingsAppearance" },
                { id: "tray", icon: "fa-solid fa-inbox", label: "DICESONICE.TrayTitle" },
                { id: "sfx", icon: "fa-solid fa-meteor", label: "DICESONICE.settingsSpecialEffects" },
                { id: "performance", icon: "fa-solid fa-desktop", label: "DICESONICE.settingsDisplay" },
                { id: "preferences", icon: "fa-solid fa-cog", label: "DICESONICE.settingsPreferences" },
                { id: "data", icon: "fa-solid fa-database", label: "DICESONICE.settingsProfilesData" }
            ],
            initial: "general"
        },
        "dsn-dice": {
            tabs: [{ id: "global", label: "DICESONICE.AllDice" }],
            initial: "global"
        }
    };

    static PARTS = {
        lookOf: {
            template: "modules/dice-so-nice/templates/dice-config-scope.hbs"
        },
        tabs: {
            template: "templates/generic/tab-navigation.hbs",
        },
        general: {
            template: "modules/dice-so-nice/templates/dice-config-general.hbs",
            scrollable: [""]
        },
        preferences: {
            template: "modules/dice-so-nice/templates/dice-config-preferences.hbs",
            scrollable: [""]
        },
        sfx: {
            template: "modules/dice-so-nice/templates/dice-config-sfx.hbs",
            scrollable: [""]
        },
        performance: {
            template: "modules/dice-so-nice/templates/dice-config-performance.hbs",
            scrollable: [""]
        },
        data: {
            template: "modules/dice-so-nice/templates/dice-config-data.hbs",
            scrollable: [""]
        },
        tray: {
            template: "modules/dice-so-nice/templates/dice-config-tray.hbs",
            scrollable: [""]
        },
        footer: {
            template: "templates/generic/form-footer.hbs"
        }
    };

    async _preparePartContext(partId, context, options) {
        context = await super._preparePartContext(partId, context, options);
        context.tab = context.tabs[partId];
        if (partId === "data") {
            context.isGM = game.user.isGM;
        }
        if (partId === "tray") context.tray = this.trayTab.context();
        return context;
    }

    _configureRenderParts(options) {
        const parts = super._configureRenderParts(options);
        if (this.isActor || this.isWorldRole) {
            for (const key of Object.keys(parts)) {
                if (!["general", "footer"].includes(key)) {
                    delete parts[key];
                }
            }
        } else if (!this.hasAppearanceTab) {
            delete parts.general;
            if (this.tabGroups["dsn-main"] === "general") this.tabGroups["dsn-main"] = "preferences";
        }
        this._looks = this._lookEntries();
        if (!this._looks.size) delete parts.lookOf;
        return parts;
    }

    _lookEntries() {
        if (!this.isUser || !this.hasAppearanceTab || this.lookLocked) return new Map();
        const user = game.user;
        const owner = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
        const byName = (a, b) => a.name.localeCompare(b.name);
        let others;
        if (user.isGM) {
            const players = game.users.filter(other => !other.isGM && !DsnSettings.isLookLocked(other)).sort(byName);
            const actors = game.actors.filter(actor => actor === user.character || DiceConfig._hasOwnDice(actor)).sort(byName);
            others = players.flatMap(player => [player, ...actors.filter(actor => RollRules.ownerOf(actor) === player)])
                .concat(actors.filter(actor => !players.includes(RollRules.ownerOf(actor))));
        } else {
            others = game.actors.filter(actor => actor.ownership[user.id] === owner || (actor === user.character && actor.isOwner)).sort(byName);
        }
        if (others.length < (user.isGM ? 1 : 2)) return new Map();
        return new Map([user, ...others].map(doc => [doc.uuid, doc]));
    }

    static _hasOwnDice(actor) {
        return ["appearance", "roleAppearance"].some(key => !foundry.utils.isEmpty(actor.getFlag("dice-so-nice", key) ?? {}));
    }

    _addScope(document) {
        const scope = { document, roleBuffers: {}, roleHiddenSlots: {}, openedDice: new Set(), customColors: {}, built: {} };
        this._scopes.set(document, scope);
        return scope;
    }

    _getTabsConfig(group) {
        const config = super._getTabsConfig(group);
        if (group !== "dsn-main" || this.hasAppearanceTab) return config;
        return { ...config, tabs: config.tabs.filter(tab => tab.id !== "general") };
    }

    async _prepareContext(options) {
        let data = foundry.utils.mergeObject({
            fxList: Utils.localize({
                "none": "DICESONICE.None",
                "fadeOut": "DICESONICE.FadeOut"
            }),
            speedList: Utils.localize({
                "1": "DICESONICE.NormalSpeed",
                "2": "DICESONICE.2xSpeed",
                "3": "DICESONICE.3xSpeed"
            }),
            speedForced: game.settings.get("dice-so-nice", "globalAnimationSpeed") !== "0",
            textureList: Utils.prepareTextureList("DICESONICE.TextureTheme"),
            materialList: Utils.prepareMaterialList("DICESONICE.MaterialTheme"),
            fontList: Utils.prepareFontList("DICESONICE.FontTheme"),
            labelInkList: Utils.prepareLabelInkList(),
            colorsetList: Utils.prepareColorsetList(),
            imageQualityList: Utils.localize({
                "auto": "DICESONICE.Automatic",
                "low": "DICESONICE.Low",
                "medium": "DICESONICE.Medium",
                "high": "DICESONICE.High",
                "custom": "DICESONICE.Custom"
            }),
            shadowQualityList: Utils.localize({
                "none": "DICESONICE.None",
                "low": "DICESONICE.Low",
                "medium": "DICESONICE.Medium",
                "high": "DICESONICE.High"
            }),
            antialiasingList: Utils.localize({
                "none": "DICESONICE.None",
                "smaa": "DICESONICE.SMAA",
                "msaa": "DICESONICE.MSAA"
            }),
            soundsSurfaceList: Utils.prepareSurfaceList(),
            ambianceList: Utils.prepareEnvironmentList(),
            canvasZIndexList: Utils.localize({
                "auto": "DICESONICE.CanvasZIndexAuto",
                "over": "DICESONICE.CanvasZIndexOver",
                "under": "DICESONICE.CanvasZIndexUnder",
            }),
            throwingForceList: Utils.localize({
                "weak": "DICESONICE.ThrowingForceWeak",
                "medium": "DICESONICE.ThrowingForceMedium",
                "strong": "DICESONICE.ThrowingForceStrong"
            }),
            spawnLocationList: Utils.localize({
                "center": "DICESONICE.SpawnCenter",
                "topLeft": "DICESONICE.SpawnTopLeft",
                "topRight": "DICESONICE.SpawnTopRight",
                "bottomLeft": "DICESONICE.SpawnBottomLeft",
                "bottomRight": "DICESONICE.SpawnBottomRight"
            }),
            visibilityList: Utils.localize({
                "all": "DICESONICE.visibilityAll",
                "mine": "DICESONICE.visibilityMine",
                "none": "DICESONICE.visibilityNone"
            }),
            interactiveThrowsUserList: Utils.localize({
                "default": "DICESONICE.interactiveThrowsUserDefault",
                "disabled": "DICESONICE.interactiveThrowsUserDisabled",
                "off": "DICESONICE.interactiveThrowsUserOff",
                "on": "DICESONICE.interactiveThrowsUserOn"
            }),
            interactiveThrowsAvailable: DsnSettings.interactiveThrowsAvailable() && game.settings.get("dice-so-nice", "interactiveThrows") !== "0"
        },
            this.reset ? DsnSettings.ALL_DEFAULT_OPTIONS() : DsnSettings.ALL_CONFIG(game.user, this.isActor ? this.document : null)
        );
        delete data.sfxLine;
        if (this.isActor) data.appearance = DsnSettings.APPEARANCE(this.lookUser, this.document);

        data.isUser = this.isUser;
        const ofPlayer = doc => doc instanceof Actor && game.user.isGM && this._looks.has(RollRules.ownerOf(doc)?.uuid);
        const lookOf = ([key, doc]) => ({ key, name: ofPlayer(doc) ? `\u00a0\u00a0\u2514 ${doc.name}` : doc.name, selected: doc === this.lookDocument });
        const [own, ...others] = this._looks ?? [];
        data.lookOf = own ? {
            id: `${this.id}-look-of`,
            own: lookOf(own),
            groups: [["PLAYERS.Title", doc => doc instanceof User || ofPlayer(doc)], ["DOCUMENT.Actors", doc => doc instanceof Actor && !ofPlayer(doc)]].map(([label, listed]) => ({
                label: game.i18n.localize(label),
                entries: others.filter(([, doc]) => listed(doc)).map(lookOf)
            })).filter(group => group.entries.length),
            disabled: !!this.reset
        } : null;
        data.autoQualityHint = DiceConfig._autoQualityHint(DsnSettings.autoQuality());

        //remove MSAA if not supported
        if (game.canvas.app.renderer.context.webGLVersion < 2) {
            delete data.antialiasingList.msaa;
        }

        this.diceFactory = game.dice3d.box.dicefactory;
        this.currentRole = this.roleId ?? (this.hasAppearanceTab && this.lookLocked ? DsnSettings.customizableRoles()[0].id : "basic");
        let initialAppearance = data.appearance;
        if (this.isRoleMode) {
            if (this.reset) this._roleBuffers = { basic: data.appearance, [this.currentRole]: { global: {} } };
            else if (!this.isWorldRole) this._getRoleBuffer("basic");
            initialAppearance = this._getRoleBuffer(this.currentRole);
        }

        this.navOrder = {};
        let i = 0;
        const diceTypes = ShowcaseView.dieTypes(this.diceFactory, {
            showExtraDice: data.showExtraDice,
            dieTypes: this._getRoleDieTypes(this.roleId ?? "basic"),
            ownLook: Object.keys(initialAppearance).filter(type => type !== "global")
        });
        diceTypes.forEach(diceType => this.navOrder[diceType] = i++);
        let specialEffects = this.reset ? DsnSettings.DEFAULT_SFX() : DsnSettings.SFX_LIST();
        this._prepareSFXChoices();

        //Filter out the SFX that are not registered (skip advanced entries, they have no diceType)
        //filtered before the loop so the ids have no gap: a new line takes the number of lines as its id
        let specialEffectsList = [];
        this._sfxUnavailable = [];
        if (specialEffects) {
            const listed = new Set(["*", ...this.sfxDice.types, ...this.sfxDice.triggers.map(trigger => trigger.id)]);
            const available = sfx => (sfx.mode === 'advanced' || [sfx.diceType].flat().some(type => listed.has(type))) && DiceSFXManager.SFX_MODE_LIST[sfx.specialEffect];
            this._sfxUnavailable = specialEffects.filter(sfx => !available(sfx));
            specialEffects = specialEffects.filter(available);
            specialEffectsList = await Promise.all(specialEffects.map((sfx, index) => {
                let dialogContent = DiceSFXManager.SFX_MODE_CLASS[sfx.specialEffect].getDialogContent(sfx, index);
                let hdbsTemplate = Handlebars.compile(dialogContent.content);
                return foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/partial-sfx.hbs", {
                    ...this._sfxLineData(sfx, index),
                    options: hdbsTemplate(dialogContent.data)
                });
            }));
        }
        data.specialEffectsList = specialEffectsList.join("");
        if (this.isUser) {
            this._sfxPacksStored = this.reset ? [] : DsnSettings.SFX_PACKS(game.user);
            this._sfxPacksRemoved = new Set();
            this._sfxPacksAdded = new Set();
            const packs = SFXPacks.on(this._sfxPacksStored).filter(entry => SFXPacks.playable(SFXPacks.packs.get(entry.id)).length);
            this._sfxPacksStart = new Map(packs.map(entry => [entry.id, entry]));
            data.sfxPacksList = (await Promise.all(packs.map(entry => this._sfxRenderPack(entry)))).join("");
            data.sfxPackChoices = this._sfxPackEntries();
        }

        this.initializationData = data;
        data.roleSwitcher = this.isWorldRole ? null : this._prepareRoleSwitcher();

        if (this.hasAppearanceTab) data.tabsAppearance = await this._buildAppearanceTabs(initialAppearance, this.currentRole);

        this.lastActiveAppearanceTab = this.tabGroups["dsn-dice"] = "global";

        this.currentGlobalAppearance = initialAppearance.global ?? {};
        this.sfxDialogList = [];
        this.systemSettingsDialogList = [];

        this.slimSelectInstances = new Map();

        data.tabs = this._prepareTabs("dsn-main");
        data.tabClasses = "vertical";

        data.buttons = [
            { type: "submit", icon: "fa-solid fa-save", label: "DICESONICE.Save" },
            { type: "button", action: "test", icon: "fa-solid fa-dice", label: "DICESONICE.TestRoll" },
            { type: "button", action: "close", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel" }
        ];
        if (this.hasAppearanceTab)
            data.buttons.splice(2, 0, { type: "button", action: "undo", icon: "fa-solid fa-rotate-left", label: "DICESONICE.Undo", disabled: true, hidden: this.tabGroups["dsn-main"] !== "general" });

        if (this.isActor) {
            data.buttons.unshift({ type: "button", action: "resetActor", icon: "fa-solid fa-undo", label: "DICESONICE.Reset" });
        }

        if (this.isWorldRole) {
            data.buttons.unshift({ type: "button", action: "loadRoleSave", icon: "fa-solid fa-box-open", label: "DICESONICE.RoleLoadFromSave" });
        }

        return data;
    }

    addTitleToOptions(htmlString, selectorString) {
        // Initialize a DOMParser to parse the HTML string
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlString, 'text/html');

        // Select all <option> elements within elements that have the 'data-colorset' attribute
        const options = doc.querySelectorAll(selectorString);

        // Iterate over each <option> and set its 'title' attribute to its 'value'
        options.forEach(option => {
            // Ensure the 'value' attribute exists
            if (option.hasAttribute('value')) {
                const value = option.getAttribute('value');
                option.setAttribute('title', value);
            }
        });

        // Serialize the modified DOM back to an HTML string
        return doc.documentElement.outerHTML;
    }

    _prepareRoleSwitcher() {
        const roles = DsnSettings.customizableRoles();
        if (!roles.length) return null;
        const loc = (str) => game.i18n.localize(str ?? "");
        const ungrouped = [];
        const groups = new Map();
        for (const role of roles) {
            const entry = { id: role.id, label: loc(role.label) || role.id, selected: role.id === this.currentRole };
            if (!role.group) {
                ungrouped.push(entry);
                continue;
            }
            const key = loc(role.group);
            if (!groups.has(key)) groups.set(key, { label: key, roles: [] });
            groups.get(key).roles.push(entry);
        }
        return {
            basicLabel: this.lookLocked ? null : loc("DICESONICE.RoleBasic"),
            basicSelected: this.currentRole === "basic",
            ungrouped,
            groups: [...groups.values()],
            disabled: !!this.reset
        };
    }

    _getRoleDieTypes(role) {
        const dieTypes = this.diceFactory.getRole(role)?.dieTypes;
        return Array.isArray(dieTypes) && dieTypes.length ? dieTypes : null;
    }

    _basicGlobal() {
        if (this.roleId === "basic") return DsnSettings.DEFAULT_APPEARANCE().global;
        if (this.isWorldRole) return DsnSettings.APPEARANCE(game.user).global;
        return this._roleBuffers.basic?.global ?? this.currentGlobalAppearance ?? DsnSettings.APPEARANCE(this.lookUser, this.targetActor).global;
    }

    _buildRoleContext(role, buffer) {
        const context = DsnSettings.ROLE_CONTEXT(this.lookUser, this.targetActor);
        if (this.roleId === "basic") context.basic = { defaults: DsnSettings.PACKAGE_APPEARANCE() };
        if (!context[role]) return context;
        const scope = this._prepareRoleScope(buffer, { keepHidden: false });
        if (this.isWorldRole) {
            context[role].world = Utils.sanitizeRoleScopes({ [role]: scope })[role] ?? {};
            context[role].player = {};
        } else {
            context[role].player = Utils.sanitizeRoleScopes({ [role]: scope }, this.lookUser)[role] ?? {};
        }
        return context;
    }

    _resolveRoleLook(role, dieType, buffer, context = this._buildRoleContext(role, buffer)) {
        const slot = this.diceFactory.resolveRoleSlot(context, role, dieType) ?? {};
        const basicGlobal = this._basicGlobal() ?? {};
        return Object.fromEntries(DiceConfig.LOOK_FIELDS.map(field => [field, slot[field] || basicGlobal[field] || ""]));
    }

    _resolveInheritColors(role, dieType, buffer) {
        const fallback = { labelColor: "#FFFFFF", diceColor: "#000000", outlineColor: "", edgeColor: "" };
        const look = this._resolveRoleLook(role, dieType, buffer);
        const theme = look.colorset && look.colorset != "custom" ? DiceColors.getCustomCopy(look.colorset) : null;
        const out = {};
        for (const field of Object.keys(fallback)) {
            out[field] = (theme ? theme[field] : look[field]) || fallback[field];
        }
        return out;
    }

    async _renderAppearanceTab(diceType, appearance, role, systemSettingsHtml, buffer = null) {
        const lists = this.initializationData;
        const isPerDie = diceType !== "global";
        const roleMode = this._inherits(role);
        if (roleMode) {
            const filled = {};
            for (const field of ["system", "colorset", "texture", "material", "font", "labelInk", "labelColor", "diceColor", "outlineColor", "edgeColor"])
                filled[field] = appearance[field] ?? "";
            appearance = { ...appearance, ...filled };
        } else {
            const theme = DiceColors.getCustomCopy(appearance.colorset);
            if (theme) appearance = { ...appearance, ...Object.fromEntries([...DiceConfig.COLOR_FIELDS, "outlineWidth"].map(field => [field, theme[field]])) };
        }
        const outlineWidth = appearance.outlineWidth ?? 1;
        const colors = roleMode ? this._resolveInheritColors(role, diceType, buffer ?? { global: {} }) : appearance;
        const preview = {};
        const inheritCls = {};
        for (const field of DiceConfig.COLOR_FIELDS) {
            preview[field] = appearance[field] || colors[field] || "";
            inheritCls[field] = roleMode && !appearance[field] ? "dsn-inherit" : "";
        }
        if (!roleMode) {
            for (const field of DiceConfig.EMPTY_COLORS) {
                if (appearance[field]) continue;
                preview[field] = appearance.diceColor;
                inheritCls[field] = "dsn-inherit";
            }
        }
        inheritCls.outlineWidth = roleMode && appearance.outlineWidth == null ? "dsn-inherit" : "";
        const look = roleMode ? this._resolveRoleLook(role, diceType, buffer ?? { global: {} }) : appearance;
        const [materialSettingsHtml, labelInkSettingsHtml] = Object.entries(DiceConfig.LOOK_SETTINGS).map(([field, { values }]) => {
            const id = this._lookSettingsOwner(field, appearance[field], look);
            return DiceConfig._renderLookSettings(field, id, diceType, id === appearance[field] ? appearance[values] : {});
        });
        let html = await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/partial-appearance.hbs", {
            dicetype: diceType,
            isPerDie: isPerDie,
            dieLabel: diceType.toUpperCase(),
            appearance: appearance,
            roleMode: roleMode,
            inheritLabel: game.i18n.localize("DICESONICE.Inherit"),
            preview: preview,
            inheritCls: inheritCls,
            relief: Object.fromEntries(DiceConfig.RELIEF_FIELDS.map(field => [field, appearance[field] !== false])),
            systemList: Utils.prepareSystemList(role, appearance.system),
            colorsetList: lists.colorsetList,
            textureList: lists.textureList,
            materialList: lists.materialList,
            fontList: lists.fontList,
            labelInkList: lists.labelInkList,
            outlineWidth,
            outlineWidthPercent: DiceConfig._percent(outlineWidth),
            showLibrary: isPerDie && DiceLibrary.getFullDieTypes().includes(diceType),
            libraryDiceGroups: isPerDie ? DiceLibrary.buildLibraryDiceGroups(diceType, appearance, null, { worldOnly: this.isWorldRole, user: this.lookUser }) : [],
            systemSettings: systemSettingsHtml ?? '',
            systemSettingsVisible: systemSettingsHtml ? '' : 'dsn-hidden',
            materialSettings: materialSettingsHtml,
            materialSettingsVisible: materialSettingsHtml ? '' : 'dsn-hidden',
            labelInkSettings: labelInkSettingsHtml,
            labelInkSettingsVisible: labelInkSettingsHtml ? '' : 'dsn-hidden'
        });
        //We add a "title" attribute to all colorsets to give a way to users to see the colorset id
        //However the FVTT Hdlb helper does not provide such functionnality so we have to do it ourselves
        return this.addTitleToOptions(html, '[data-colorset] option');
    }

    _renderSystemSettings(system, diceType, role, values = null) {
        if (!system || !this.diceFactory.systems.has(system)) return '';
        const sys = this.diceFactory.systems.get(system);
        if (!sys.settings.length) return '';
        const dialogContent = values
            ? sys._buildSettingsContent(diceType, { ...sys.getDefaultSettings(), ...values }, "systemSettings", "data-systemSettings")
            : sys.getSettingsDialogContent(diceType, role);
        if (dialogContent.content == "") return '';
        return Handlebars.compile(dialogContent.content)(dialogContent.data);
    }

    _lookSettingsOwner(field, own, look) {
        const named = value => !!value && value != "auto";
        if (named(own)) return own;
        if (named(look[field])) return null;
        const theme = DiceColors.getColorSet(look.colorset || "custom");
        //a theme with a list of textures gives each die one at random, and the window cannot know which
        const texture = DiceFactory.themeTexture(DiceColors.getTexture(look.texture || "none"), theme, () => NaN);
        const material = named(look.material) ? look.material : DiceFactory.themeMaterial(theme, texture ?? {});
        return field == "material" ? material : this.diceFactory.resolveInk(null, theme, material);
    }

    static _renderLookSettings(field, id, diceType, values = {}) {
        const { registry, values: group } = DiceConfig.LOOK_SETTINGS[field];
        const owner = registry.get(id);
        if (!owner?.settings.length) return '';
        const current = {};
        for (const setting of owner.settings)
            current[setting.id] = values?.[setting.id] ?? setting.defaultValue;
        const dialogContent = owner._buildSettingsContent(diceType, current, group, `data-${group}`);
        return Handlebars.compile(dialogContent.content)(dialogContent.data);
    }

    async _buildAppearanceTabs(appearance, role) {
        const roleMode = this._inherits(role);
        const tabsList = Object.keys(appearance).filter(scope => appearance.hasOwnProperty(scope));
        if (!tabsList.includes("global")) tabsList.unshift("global");
        const tabsAppearance = [];
        for (const diceType of tabsList) {
            const slot = appearance[diceType] ?? {};
            //sparse slots (package defaults, custom term sync) must show what they inherit or a save writes the select defaults
            if (!roleMode && diceType != "global") {
                const inheritsSystem = !slot.system;
                const inherited = Object.keys(DiceConfig.LOOK_SETTINGS).filter(field => !slot[field]);
                for (const field of ["system", "colorset", "texture", "material", "font", "labelInk", "labelColor", "diceColor", "outlineColor", "edgeColor"]) {
                    if (!slot[field]) slot[field] = appearance.global[field];
                }
                for (const field of [...DiceConfig.RELIEF_FIELDS, "outlineWidth"]) slot[field] ??= appearance.global[field];
                if (inheritsSystem && !slot.systemSettings && appearance.global.systemSettings)
                    slot.systemSettings = foundry.utils.deepClone(appearance.global.systemSettings);
                for (const field of inherited) {
                    const values = DiceConfig.LOOK_SETTINGS[field].values;
                    if (appearance.global[values]) slot[values] = foundry.utils.deepClone(appearance.global[values]);
                }
            }
            if (slot.system && slot.systemSettings && this.diceFactory.systems.has(slot.system))
                this.diceFactory.systems.get(slot.system).updateSettings(diceType, slot.systemSettings, role);
            const systemSettings = this._renderSystemSettings(slot.system, diceType, role);
            tabsAppearance.push(await this._renderAppearanceTab(diceType, slot, role, systemSettings, appearance));
        }
        return tabsAppearance.join("");
    }

    _readFormAppearance() {
        const appearance = {};
        this.element.querySelectorAll(".tabAppearance").forEach(element => {
            const tab = element.dataset.tab;
            appearance[tab] = {
                labelColor: element.querySelector("[data-labelColor]")?.value,
                diceColor: element.querySelector("[data-diceColor]")?.value,
                outlineColor: element.querySelector("[data-outlineColor]")?.value,
                edgeColor: element.querySelector("[data-edgeColor]")?.value,
                colorset: element.querySelector("[data-colorset]")?.value,
                texture: element.querySelector("[data-texture]")?.value,
                material: element.querySelector("[data-material]")?.value,
                font: element.querySelector("[data-font]")?.value,
                labelInk: element.querySelector("[data-labelInk]")?.value,
                system: element.querySelector("[data-system]")?.value,
                libraryDieId: element.querySelector("[data-libraryDie]")?.value || ""
            };
            for (const field of DiceConfig.RELIEF_FIELDS) {
                const lit = element.querySelector(`[data-${field}]`)?.value !== "false";
                if (!lit || !this.isRoleMode) appearance[tab][field] = lit;
            }
            //in a role, 100 % is the inherited width, like a lit relief
            const width = Number(element.querySelector("[data-outlineWidth]")?.value ?? 1);
            if (width != 1 || !this.isRoleMode) appearance[tab].outlineWidth = width;

            const systemSettings = this._readSystemSettings(element, appearance[tab].system);
            if (systemSettings) appearance[tab].systemSettings = systemSettings;

            for (const [field, { values }] of Object.entries(DiceConfig.LOOK_SETTINGS)) {
                const read = DiceConfig._readLookSettings(field, element);
                if (read) appearance[tab][values] = read;
            }
        });
        return appearance;
    }

    _readSystemSettings(element, systemId) {
        const systemSettingsRaw = {};
        const systemSettingsContainer = element.querySelector("[data-systemsettings]");
        if (systemSettingsContainer) {
            systemSettingsContainer.querySelectorAll("[name]").forEach(field => {
                let name = field.getAttribute("name");
                name = name.substring(name.lastIndexOf("[") + 1, name.lastIndexOf("]"));
                systemSettingsRaw[name] = DiceConfig._settingValue(field);
            });
        }

        const system = this.diceFactory.systems.get(systemId);
        if (!(system && system.settings.length > 0)) return null;
        const systemSettingsIDs = system.settings.map(setting => setting.id);
        return Object.fromEntries(Object.entries(systemSettingsRaw).filter(([key]) => systemSettingsIDs.includes(key)));
    }

    static _readLookSettings(field, element, id = element.querySelector(`[data-${field}]`)?.value) {
        const { registry, values: group } = DiceConfig.LOOK_SETTINGS[field];
        const owner = registry.get(id);
        const container = element.querySelector(`[data-${group}]`);
        if (!owner?.settings.length || !container) return null;
        const ids = owner.settings.map(setting => setting.id);
        const values = {};
        container.querySelectorAll("[name]").forEach(field => {
            let name = field.getAttribute("name");
            name = name.substring(name.lastIndexOf("[") + 1, name.lastIndexOf("]"));
            if (!ids.includes(name)) return;
            values[name] = DiceConfig._settingValue(field);
        });
        return values;
    }

    static _settingValue(field) {
        if (field.type === "checkbox") return field.checked;
        //a file picker that was never in the page has its value in its attribute only
        const value = field.value ?? field.getAttribute("value");
        return ["number", "range"].includes(field.type) || field.dataset.dtype === "Number" ? Number(value) : value;
    }

    static _fillSettings(root) {
        for (const field of root.querySelectorAll("[data-setting-field]")) {
            const group = field.dataset.settingField;
            const ownerId = field.closest(`[data-${group}]`)?.getAttribute(`data-${group}`);
            const owner = group === "systemSettings" ? game.dice3d.DiceFactory.systems.get(ownerId) : Object.values(DiceConfig.LOOK_SETTINGS).find(kind => kind.values === group)?.registry.get(ownerId);
            const name = field.dataset.settingName;
            const setting = owner?.settings.find(one => one.id === name.substring(name.lastIndexOf("[") + 1, name.lastIndexOf("]")));
            delete field.dataset.settingField;
            if (!setting) continue;
            const drawn = owner.renderSetting(setting, { name, value: JSON.parse(field.dataset.settingValue), label: game.i18n.localize(setting.name) });
            if (drawn instanceof Element) field.append(drawn);
            else if (drawn) field.insertAdjacentHTML("beforeend", drawn);
            DiceConfig._customSettings.set(field, [owner, setting]);
        }
    }

    static _activateSettings(root) {
        for (const field of root.querySelectorAll("[data-setting-name]")) {
            const custom = DiceConfig._customSettings.get(field);
            if (!custom) continue;
            DiceConfig._customSettings.delete(field);
            custom[0].activateSetting(custom[1], field);
        }
    }

    _getRoleBuffer(role) {
        if (this._roleBuffers[role]) return this._roleBuffers[role];
        let buffer;
        if (!this._inherits(role)) {
            buffer = DsnSettings.APPEARANCE(this.lookUser, this.targetActor);
            for (const slot of Object.values(buffer)) {
                if (!slot.libraryDieId || !slot.libraryDieOwner) continue;
                if (slot.libraryDieOwner !== this.lookUser.id) slot.libraryDieId = `${slot.libraryDieOwner}:${slot.libraryDieId}`;
                delete slot.libraryDieOwner;
            }
        } else {
            const stored = this.isWorldRole
                ? (Utils.sanitizeRoleScopes(this.document.getFlag("dice-so-nice", "roleAppearance") ?? {})[role] ?? {})
                : (DsnSettings.ROLE_APPEARANCE(this.lookUser, this.targetActor)[role] ?? {});
            const dieTypes = this._getRoleDieTypes(role);
            buffer = { global: stored.global ?? {} };
            const hidden = {};
            for (const [dieType, slot] of Object.entries(stored)) {
                if (dieType === "global") continue;
                if (dieTypes && !dieTypes.includes(dieType)) hidden[dieType] = slot;
                else buffer[dieType] = slot;
            }
            this._roleHiddenSlots[role] = hidden;
        }
        this._roleBuffers[role] = buffer;
        return buffer;
    }

    async _switchRole(role) {
        await Promise.allSettled([this._saving]);
        if (role === this.currentRole) return;
        if (!this.element.querySelector(".tabAppearance")) return;
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        const buffer = this._readFormAppearance();
        for (const type of this._sameLookDice(buffer, [this.lastActiveAppearanceTab])) delete buffer[type];
        this._roleBuffers[this.currentRole] = buffer;
        this.currentRole = role;
        const resetButton = this.element.querySelector("[data-role-reset]");
        if (resetButton) resetButton.hidden = role === "basic";
        await this._rebuildAppearanceTabs(this._getRoleBuffer(role));
        this.onApply();
        this._undoBase = this._undoState();
    }

    async _rebuildAppearanceTabs(appearance) {
        const built = await this._buildAppearanceTabs(appearance, this.currentRole);
        this.lastActiveAppearanceTab = "global";
        this.currentGlobalAppearance = appearance.global ?? {};

        this._closePickers();
        this.element.querySelector("#dsn-appearance-content").innerHTML = built;
        DiceConfig._fillSettings(this.element);

        this.changeTab("global", "dsn-dice", { force: true });
        this.toggleCustomization();
        this.filterSystems();
        this._attachPickers();
        this.setPosition();
        this._renderDieNames();
        this._scope.built[this.currentRole] ??= this._savedForm(this.currentRole, this._readFormAppearance());
    }

    async _showLook(key) {
        await Promise.allSettled([this._lookChange, this._saving]);
        const document = this._looks.get(key);
        if (!document || document === this.lookDocument || !this.element.querySelector(".tabAppearance")) return this._refreshLookOf();
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        this._leaveLook(this._scopes.get(document) ?? this._addScope(document));
        if (this.tabGroups["dsn-main"] !== "general") this.changeTab("general", "dsn-main");
        if (this.isRoleMode) this._getRoleBuffer("basic");
        await this._rebuildAppearanceTabs(this._getRoleBuffer(this.currentRole));
        this.onApply();
        this._undoBase = this._undoState();
    }

    //the opener's other tabs keep their fields in the form while another document is shown, so a save still writes them
    _leaveLook(scope) {
        const buffer = this._readFormAppearance();
        for (const type of this._sameLookDice(buffer, [this.lastActiveAppearanceTab])) delete buffer[type];
        this._roleBuffers[this.currentRole] = buffer;
        this._setScope(scope);
        for (const el of this.element.querySelectorAll('nav.tabs [data-group="dsn-main"], .tab[data-group="dsn-main"]')) {
            if (el.dataset.tab != "general") el.hidden = scope !== this._openerScope;
        }
        this._refreshLookOf();
    }

    _refreshLookOf() {
        const select = this.element.querySelector("[data-look-of]");
        if (select) select.value = this.lookDocument.uuid;
    }

    _loadSystemSettings() {
        for (const system of this.diceFactory.systems.values()) system.loadSettings(this.lookUser);
    }

    _setScope(scope) {
        this._scope = scope;
        this._loadSystemSettings();
    }

    _savedForm(role, buffer) {
        if (this._inherits(role)) return JSON.stringify(this._prepareRoleScope(buffer, { role }));
        const appearance = foundry.utils.deepClone(buffer);
        for (const type of this._sameLookDice(appearance, Object.keys(appearance), "basic")) delete appearance[type];
        return JSON.stringify(Object.keys(appearance).sort().map(type => [type, this._prepareAppearanceScope(appearance[type], { sparse: false })]));
    }

    _changedRoles() {
        return Object.keys(this._scope.built).filter(role => this._savedForm(role, this._roleBuffers[role] ?? {}) !== this._scope.built[role]);
    }

    _refreshInheritPreviews() {
        if (!this.isRoleMode) return this._refreshEmptyColors();
        const buffer = this._readFormAppearance();
        this.element.querySelectorAll(".tabAppearance").forEach(element => {
            const dieType = element.dataset.tab;
            const colors = this._resolveInheritColors(this.currentRole, dieType, buffer);
            for (const field of DiceConfig.COLOR_FIELDS) {
                const text = element.querySelector(`[data-${field}]`);
                const picker = element.querySelector(`[data-${field}Selector]`);
                if (!text || !picker) continue;
                if (text.value) {
                    picker.classList.remove("dsn-inherit");
                } else {
                    picker.classList.add("dsn-inherit");
                    picker.value = colors[field] || "#000000";
                }
            }
        });
    }

    _refreshEmptyColors() {
        this.element.querySelectorAll(".tabAppearance").forEach(element => {
            for (const field of DiceConfig.EMPTY_COLORS) {
                const picker = element.querySelector(`[data-${field}Selector]`);
                const empty = !element.querySelector(`[data-${field}]`).value;
                picker.classList.toggle("dsn-inherit", empty);
                if (empty) picker.value = element.querySelector("[data-diceColorSelector]").value;
            }
        });
    }

    _prepareAppearanceScope(slot, { sparse, actorOwner = false, worldOwner = false }) {
        const out = foundry.utils.deepClone(slot ?? {});
        if (out.libraryDieId) {
            const parsed = DiceConfig._parseLibraryDieValue(out.libraryDieId);
            out.libraryDieId = parsed.libraryDieId || "";
            if (worldOwner) out.libraryDieOwner = DiceLibrary.WORLD_OWNER;
            else if (parsed.libraryDieOwner) out.libraryDieOwner = parsed.libraryDieOwner;
            else if (actorOwner) out.libraryDieOwner = this.lookUser.id;
            else delete out.libraryDieOwner;
        } else {
            delete out.libraryDieId;
            delete out.libraryDieOwner;
        }

        if (out.colorset != "custom") {
            delete out.labelColor;
            delete out.diceColor;
            delete out.outlineColor;
            delete out.edgeColor;
        }

        const system = out.system ? this.diceFactory.systems.get(out.system) : null;
        if (system && system.settings.length > 0) {
            const systemSettingsIDs = system.settings.map(setting => setting.id);
            out.systemSettings = Object.fromEntries(Object.entries(out.systemSettings ?? {}).filter(([key]) => systemSettingsIDs.includes(key)));
        } else {
            delete out.systemSettings;
        }
        DiceConfig._filterLookSettings(out);

        if (sparse) {
            for (const [key, value] of Object.entries(out)) {
                if (value === "" || value === null || value === undefined) delete out[key];
                else if ((key === "systemSettings" || key === "materialSettings" || key === "labelInkSettings") && foundry.utils.isEmpty(value)) delete out[key];
            }
        }
        return out;
    }

    //an ink or a width the dice get anyway is left out, so a look nobody touched keeps the shape it had
    static _dropInherited(appearance, under = {}) {
        const global = appearance.global ?? {};
        for (const [field, unset] of Object.entries(DiceConfig.UNSET_VALUES)) {
            const fallback = under.global?.[field] ?? unset;
            const dropped = (global[field] ?? fallback) === fallback && (field != "labelInk" || foundry.utils.equals(global.labelInkSettings ?? {}, under.global?.labelInkSettings ?? {}));
            if (dropped) delete global[field];
            for (const [scope, slot] of Object.entries(appearance)) {
                const inherited = under[scope]?.[field] ?? global[field] ?? fallback;
                if (scope == "global" || (slot[field] ?? inherited) !== inherited) continue;
                if (field == "labelInk") {
                    const inheritedValues = (under[scope]?.labelInk ? under[scope] : global).labelInkSettings;
                    if (!foundry.utils.equals(slot.labelInkSettings ?? {}, inheritedValues ?? {})) continue;
                    delete slot.labelInkSettings;
                }
                delete slot[field];
            }
            if (dropped && field == "labelInk") delete global.labelInkSettings;
        }
        return appearance;
    }

    static _filterLookSettings(slot) {
        for (const [field, { registry, values }] of Object.entries(DiceConfig.LOOK_SETTINGS)) {
            const owner = registry.get(slot[field]);
            if (owner?.settings.length && slot[values]) {
                const ids = owner.settings.map(setting => setting.id);
                slot[values] = Object.fromEntries(Object.entries(slot[values]).filter(([key]) => ids.includes(key)));
            } else {
                delete slot[values];
            }
        }
    }

    _prepareRoleScope(buffer, { keepHidden = true, role = this.currentRole } = {}) {
        const scope = {};
        for (const [dieType, slot] of Object.entries(buffer ?? {})) {
            const prepared = this._prepareAppearanceScope(slot, { sparse: true, actorOwner: !!this.targetActor, worldOwner: this.isWorldRole });
            if (!foundry.utils.isEmpty(prepared)) scope[dieType] = prepared;
        }
        if (keepHidden) {
            for (const [dieType, slot] of Object.entries(this._roleHiddenSlots[role] ?? {})) {
                if (!scope[dieType]) scope[dieType] = foundry.utils.deepClone(slot);
            }
        }
        return scope;
    }

    //read-modify-write of the target's roleAppearance flag
    async _writeRoleAppearance() {
        const visited = Object.keys(this._roleBuffers).filter(role => role !== "basic");
        if (!visited.length) return new Set();
        const stored = foundry.utils.deepClone(this.lookDocument.getFlag("dice-so-nice", "roleAppearance") ?? {});
        const systemsInUse = new Set();
        for (const role of visited) {
            const scope = this._prepareRoleScope(this._roleBuffers[role], { role });
            if (foundry.utils.isEmpty(scope)) delete stored[role];
            else stored[role] = scope;
            for (const slot of Object.values(scope)) {
                if (slot.system && this.diceFactory.systems.has(slot.system)) systemsInUse.add(slot.system);
            }
        }
        await this.lookDocument.unsetFlag("dice-so-nice", "roleAppearance");
        if (!foundry.utils.isEmpty(stored)) await this.lookDocument.setFlag("dice-so-nice", "roleAppearance", stored);
        return systemsInUse;
    }

    async _resetCurrentRole() {
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        const before = this._undoState();
        const role = this.currentRole;
        this._roleBuffers[role] = { global: {} };
        this._roleHiddenSlots[role] = {};
        await this._rebuildAppearanceTabs(this._roleBuffers[role]);
        this.onApply();
        this._recordUndo(before);
    }

    _undoState() {
        if (!this.element?.querySelector(".tabAppearance")) return null;
        return {
            document: this.lookDocument,
            role: this.currentRole,
            die: this.lastActiveAppearanceTab,
            appearance: this._readFormAppearance(),
            buffers: foundry.utils.deepClone(this._roleBuffers),
            hidden: foundry.utils.deepClone(this._roleHiddenSlots)
        };
    }

    _recordUndo(before = this._undoBase) {
        const now = this._undoState();
        const top = this._undoSteps.at(-1);
        //two settings dialogs closed by one change both record the state they were opened on
        const again = before && top && top.document === before.document && top.role === before.role && JSON.stringify([top.appearance, top.buffers, top.hidden]) == JSON.stringify([before.appearance, before.buffers, before.hidden]);
        if (before && now && !again && JSON.stringify([before.appearance, before.hidden]) != JSON.stringify([now.appearance, now.hidden])) {
            this._undoSteps.push(before);
            if (this._undoSteps.length > DiceConfig.UNDO_STEPS) this._undoSteps.shift();
        }
        this._undoBase = now;
        this._colorDrag = null;
        this._refreshUndoButton();
    }

    _resetUndo() {
        this._undoSteps = [];
        this._undoBase = this._undoState();
        this._colorDrag = null;
        this._refreshUndoButton();
    }

    _refreshUndoButton() {
        const button = this.element?.querySelector('.form-footer [data-action="undo"]');
        if (!button) return;
        button.disabled = !this._undoSteps.length || !!this._undoing;
        button.hidden = this.tabGroups["dsn-main"] !== "general";
    }

    static async _onUndo() {
        await this._undo();
    }

    async _undo() {
        if (this._undoing) return;
        this._undoing = true;
        this._refreshUndoButton();
        try {
            await this._lookChange;
            await Promise.allSettled([this._saving]);
            await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
            const step = this._undoSteps.pop();
            if (!step || !this.rendered) return;
            if (step.document !== this.lookDocument) this._leaveLook(this._scopes.get(step.document));
            this._roleBuffers = foundry.utils.deepClone(step.buffers);
            this._roleHiddenSlots = foundry.utils.deepClone(step.hidden);
            this.currentRole = step.role;
            const switcher = this.element.querySelector("[data-role-switcher]");
            if (switcher) switcher.value = step.role;
            const resetButton = this.element.querySelector("[data-role-reset]");
            if (resetButton) resetButton.hidden = step.role === "basic";
            await this._rebuildAppearanceTabs(foundry.utils.deepClone(step.appearance));
            if (this.element.querySelector(`.tabAppearance[data-tab="${step.die}"]`)) this.changeTab(step.die, "dsn-dice");
            const saved = this.lookDocument.getFlag("dice-so-nice", "appearance") ?? {};
            this._dropSameLooks([...this.element.querySelectorAll(".tabAppearance")].map(block => block.dataset.tab).filter(type => type != step.die && (this.isRoleMode || this._openedDice.has(type) || !(type in saved))));
            this._refreshInheritPreviews();
            this.onApply();
        } finally {
            this._undoing = false;
            this._undoBase = this._undoState();
            this._refreshUndoButton();
        }
    }

    //a window with the same id replaces the open one in the page and foundry never closes it: its tray preview leaves the board. A detached one is not replaced
    async _preFirstRender(context, options) {
        await super._preFirstRender(context, options);
        const replaced = foundry.applications.instances.get(this.id);
        if (replaced?.rendered && !replaced.window.windowId) replaced.trayTab?.close();
    }

    async _onRender(context, options) {
        if (this.isUser) {
            this.toggleVisibility();
            this.toggleHideAfterRoll();
            this.toggleSounds();
        }
        this.toggleCustomization();
        this.filterSystems();
        this._attachPickers();

        this._attachDiceSelectors();
        this._initSlimSelects();
        this._attachEffectPickers();
        this.element.querySelectorAll(".sfx-line").forEach(line => {
            this._sfxRefreshMoment(line);
            this._sfxRefreshSummary(line);
        });
        if (this.isUser) {
            this._attachPackPicker();
            for (const block of this.element.querySelectorAll("[data-sfx-pack]")) this._attachPack(block, this._sfxPacksStart.get(block.dataset.sfxPack));
            this._sfxRefreshMaterials();
        }

        if (!this.reset) {
            this.element.addEventListener("change", (ev) => {
                const target = ev.target;
                if (target.matches("[data-role-switcher]")) {
                    this._switchRole(target.value);
                    return;
                } else if (target.matches("[data-look-of]")) {
                    this._lookSwitching++;
                    this._lookChange = this._showLook(target.value).finally(() => this._lookSwitching--);
                    return;
                } else if (target.matches("[data-visibility]")) {
                    this.toggleVisibility();
                } else if (target.matches("[data-hideAfterRoll]")) {
                    this.toggleHideAfterRoll(ev);
                } else if (target.matches("[data-sounds]")) {
                    this.toggleSounds(ev);
                } else if (target.matches("[data-colorset]")) {
                    this.toggleCustomColors(target.dataset.dicetype);
                    if (!this.isRoleMode) this._onThemeChange(target.closest(".tabAppearance"));
                    this._refreshThemeSettings(target.closest(".tabAppearance"));
                } else if (target.matches("[data-texture]")) {
                    this._refreshThemeSettings(target.closest(".tabAppearance"));
                } else if (target.matches(DiceConfig.COLOR_INPUTS) && target.closest(".tabAppearance")) {
                    this._colorEditAt = performance.now();
                    this._onColorChange(target);
                    PicturePicker.of(target.closest(".tabAppearance").querySelector("[data-colorset]"))?.refresh();
                } else if (target.matches("[data-outlineWidth]")) {
                    this._showWidth(target);
                    this._copyTheme(target.closest(".tabAppearance"), "outlineWidth");
                } else if (target.matches("[data-libraryDie]")) {
                    this.toggleCustomization(target.dataset.dicetype);
                } else if (target.matches("[data-system]")) {
                    this.diceFactory.systems.get(target.value)?.dice.forEach(preset => preset.forgetFailure());
                    this.toggleCustomization(target.dataset.dicetype == "global" ? null : target.dataset.dicetype);
                    const systemSettingsContainer = target.closest(".tabAppearance").querySelector("[data-systemsettings-hidden]");
                    this._takeBackSettings(systemSettingsContainer);
                    systemSettingsContainer.innerHTML = "";
                    const optionsBtn = target.closest(".form-group").querySelector("[data-system-options]");
                    const html = this._renderSystemSettings(target.value, target.dataset.dicetype, this.currentRole);
                    if (html) {
                        if (optionsBtn) optionsBtn.classList.remove("dsn-hidden");
                        systemSettingsContainer.insertAdjacentHTML("beforeend", html);
                        DiceConfig._fillSettings(systemSettingsContainer);
                    } else {
                        if (optionsBtn) optionsBtn.classList.add("dsn-hidden");
                    }
                } else if (target.matches("[data-material],[data-labelInk]")) {
                    const block = target.closest(".tabAppearance");
                    const field = target.matches("[data-material]") ? "material" : "labelInk";
                    this._refreshLookSettings(block, field);
                    if (this.isRoleMode) this._refreshThemeSettings(block, [field]);
                    if (field == "material") this._refreshThemeSettings(block, ["labelInk"]);
                } else if (target.matches("[data-sfx-pack-add]")) {
                    const id = target.value;
                    target.value = "";
                    if (id) this._sfxAddPack(id);
                } else if (target.matches("[data-sfx-pack-tick]")) {
                    this._sfxRefreshPack(target.closest("[data-sfx-pack]"));
                } else if (target.matches("[data-sfx-specialeffect]")) {
                    this.sfxDialogList.forEach((dialog) => { dialog.close(); });
                    this.sfxDialogList = [];
                    let sfxLine = target.closest(".sfx-line");
                    let ID = Array.from(sfxLine.parentElement.querySelectorAll(".sfx-line")).indexOf(sfxLine);
                    let sfxClass = DiceSFXManager.SFX_MODE_CLASS[target.value];
                    let dialogContent = sfxClass.getDialogContent({}, ID);
                    let hdbsTemplate = Handlebars.compile(dialogContent.content);
                    sfxLine.querySelector(".sfx-hidden [data-sfx-hidden-options]").innerHTML = hdbsTemplate(dialogContent.data);
                    this._sfxRefreshMoment(sfxLine);
                } else if (target.matches("[data-imageQuality]")) {
                    //selecting automatic again starts it over on this computer: the stored level is removed on save
                    this._autoQualityPicked = target.value === "auto";
                    const quality = target.value === "auto" ? DsnSettings.autoStartQuality() : DsnSettings.qualityPreset(target.value) ?? DsnSettings.qualityPreset("high");
                    const hint = this.element.querySelector("[data-auto-quality-hint]");
                    hint.hidden = target.value !== "auto";
                    if (target.value === "auto") hint.textContent = DiceConfig._autoQualityHint(quality);
                    this.element.querySelector("[data-bumpMapping]").checked = quality.bumpMapping;
                    this.element.querySelector("[data-shadowQuality]").value = quality.shadowQuality;
                    this.element.querySelector("[data-glow]").checked = quality.glow;
                    this.element.querySelector("[data-antialiasing]").value = quality.antialiasing;
                    this.element.querySelector("[data-useHighDPI]").checked = quality.useHighDPI;
                    this.element.querySelector("[data-advancedGlass]").checked = quality.advancedGlass;
                } else if (target.matches("[data-bumpMapping],[data-shadowQuality],[data-glow],[data-antialiasing],[data-useHighDPI],[data-advancedGlass]")) {
                    this.element.querySelector("[data-imageQuality]").value = "custom";
                    this.element.querySelector("[data-auto-quality-hint]").hidden = true;
                    this._autoQualityPicked = false;
                }
                if (target.matches("[data-imageQuality],[data-bumpMapping],[data-shadowQuality],[data-glow],[data-antialiasing],[data-useHighDPI],[data-advancedGlass]"))
                    this._previewStale = true;

                const sfxLine = target.closest(".sfx-line");
                if (sfxLine) this._sfxRefreshSummary(sfxLine);

                if (target.matches("input,select") && target.closest('[data-tab="general"]')) {
                    if (target.matches("[data-labelColor],[data-diceColor],[data-outlineColor],[data-edgeColor],[data-colorset],[data-system],[data-libraryDie],[data-outlineWidth]"))
                        this._refreshInheritPreviews();
                    this.onApply(ev);
                    if (target.closest(".tabAppearance") && !this.systemSettingsDialogList.length) {
                        if (this._colorDrag !== target) this._recordUndo();
                        else {
                            this._colorDrag = null;
                            this._undoBase = this._undoState();
                        }
                    }
                }
            });

            this.element.addEventListener("input", (ev) => {
                const target = ev.target;
                if (target.matches(DiceConfig.COLOR_PICKERS) && target.closest(".tabAppearance")) {
                    this._colorEditAt = performance.now();
                    this._onColorDrag(target);
                } else if (target.matches("[data-outlineWidth]")) {
                    this._showWidth(target);
                } else if (target.matches("[data-sfx-formula]")) {
                    const { valid, error, warning } = SFXFormulaMatcher.validate(target.value);
                    const errorIcon = target.parentElement.querySelector("[data-sfx-formula-error]");
                    const hasText = !!target.value.trim();
                    target.classList.toggle("sfx-formula-invalid", hasText && !valid);
                    target.classList.toggle("sfx-formula-warning", hasText && valid && !!warning);
                    if (errorIcon) {
                        const message = hasText ? (valid ? warning : error) : null;
                        errorIcon.classList.toggle("visible", !!message);
                        errorIcon.classList.toggle("warning", !!message && valid);
                        errorIcon.title = message || '';
                    }
                    this._sfxRefreshSummary(target.closest(".sfx-line"));
                }
            });
            this.element.querySelectorAll("[data-sfx-formula]").forEach(field => field.dispatchEvent(new Event("input", { bubbles: true })));

            const lookField = target => {
                const group = target?.closest?.('.tabAppearance[data-tab="global"] .dsn-appearance-grid > .form-group');
                return group ? DiceFactory.REACH_FIELDS.find(field => group.querySelector(`[data-${field}]`)) : null;
            };
            this.element.addEventListener("pointerover", ev => this._liftOn("pointer", lookField(ev.target)));
            this.element.addEventListener("pointerleave", () => this._liftOn("pointer", null));
            this.element.addEventListener("focusin", ev => this._liftOn("focus", lookField(ev.target)));
            this.element.addEventListener("focusout", ev => {
                if (!this.element.contains(ev.relatedTarget)) this._liftOn("focus", null);
            });

            this.element.addEventListener("keydown", (ev) => {
                if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches("[data-sfx-summary]")) {
                    ev.preventDefault();
                    this._sfxOpenLine(ev.target.closest(".sfx-line"));
                } else if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches("[data-sfx-pack-fold]")) {
                    ev.preventDefault();
                    this._sfxTogglePack(ev.target.closest("[data-sfx-pack]"));
                } else if ((ev.key === "Enter" || ev.key === " ") && ev.target.matches("[data-sfx-material]")) {
                    ev.preventDefault();
                    this._sfxGoToMaterial(ev.target.dataset.role, ev.target.dataset.type);
                }
                //foundry handles Tab as a keybinding when the focus is on a link or a div, like the result list, so the focus gets stuck there
                if (ev.key === "Tab") ev.stopPropagation();
            });

            //the names under the dice are foundry tabs: the cross of a name must not reach foundry's click on the tab
            this.dieNames.addEventListener("click", ev => {
                const cross = ev.target.closest("[data-drop-look]");
                if (!cross) return;
                ev.stopPropagation();
                this.closeAppearanceTab(cross.parentElement.dataset.tab);
            });

            this.element.addEventListener("click", (ev) => {
                const target = ev.target;
                let actionTarget;

                if (target.closest("[data-role-reset]")) {
                    this._resetCurrentRole();
                } else if (target.closest("[data-reset]")) {
                    this.onReset(ev);
                } else if (target.closest("[data-cancel]")) {
                    this.close();
                } else if (target.closest("[data-close-tab]")) {
                    this.closeAppearanceTab(target.closest(".tabAppearance").dataset.tab);
                } else if (target.closest("[data-readable]")) {
                    this._pickReadable(target.closest(".tabAppearance"));
                } else if (target.closest("[data-random]")) {
                    this._pickRandom(target.closest(".tabAppearance"));
                } else if (target.closest("[data-theme-values]")) {
                    this._resetToTheme(target.closest(".tabAppearance"));
                } else if ((actionTarget = target.closest("[data-relief]"))) {
                    this._toggleRelief(actionTarget);
                } else if ((actionTarget = target.closest("[data-clear]"))) {
                    this._clearColor(actionTarget);
                } else if ((actionTarget = target.closest("[data-library-manage]"))) {
                    ev.preventDefault();
                    const libraryOptions = { diceType: actionTarget.dataset.dicetype, diceConfig: this };
                    if (this.isWorldRole) libraryOptions.worldOnly = true;
                    new DiceLibraryDialog(libraryOptions).render(true);
                } else if (target.closest("[data-action=loadRoleSave]")) {
                    this._onLoadRoleSave();
                } else if (target.closest("[data-action=test]")) {
                    this._testRoll(this.getShowcaseSFX(), true);
                } else if (target.closest("[data-sfx-try]")) {
                    this._sfxTry(target.closest(".sfx-line"));
                } else if (target.closest("[data-sfx-pack-try]")) {
                    this._testRoll(SFXPacks.entryLines(this._sfxPackEntry(target.closest("[data-sfx-pack]"))), false);
                } else if ((actionTarget = target.closest("[data-sfx-pack-remove]"))) {
                    this._sfxRemovePack(actionTarget.closest("[data-sfx-pack]"));
                } else if ((actionTarget = target.closest("[data-sfx-pack-fold]"))) {
                    this._sfxTogglePack(actionTarget.closest("[data-sfx-pack]"));
                } else if ((actionTarget = target.closest("[data-sfx-pack-reset]"))) {
                    this._sfxResetPack(actionTarget.closest("[data-sfx-pack]"));
                } else if ((actionTarget = target.closest("[data-sfx-pack-options]"))) {
                    const block = actionTarget.closest("[data-sfx-pack]");
                    this._sfxOptionsDialog(this._sfxPackFields.get(block), () => this._sfxRefreshPack(block));
                } else if ((actionTarget = target.closest("[data-sfx-material]"))) {
                    this._sfxGoToMaterial(actionTarget.dataset.role, actionTarget.dataset.type);
                } else if (target.closest("[data-sfx-create]")) {
                    let ID = this.element.querySelectorAll(".sfx-line").length;
                    foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/partial-sfx.hbs", this._sfxLineData({ diceType: "*", onResult: ["*"], specialEffect: "" }, ID)).then((html) => {
                        this.element.querySelector("#sfxs-list").insertAdjacentHTML("beforeend", html);
                        const sfxLine = this.element.querySelector("#sfxs-list .sfx-line:last-child");
                        this._attachDiceSelectors(sfxLine);
                        this._initSlimSelects();
                        this._attachEffectPickers(sfxLine);
                        this._sfxRefreshMoment(sfxLine);
                        this._sfxRefreshSummary(sfxLine);
                        this._sfxOpenLine(sfxLine);
                    });
                } else if (target.closest("[data-sfx-mode-toggle]")) {
                    let sfxLine = target.closest(".sfx-line");
                    let currentMode = sfxLine.dataset.sfxMode || 'basic';
                    if (currentMode === 'basic') {
                        this._sfxToggleToAdvanced(sfxLine);
                    } else {
                        this._sfxToggleToBasic(sfxLine);
                    }
                } else if (target.closest("[data-sfx-delete]")) {
                    let sfxLine = target.closest(".sfx-line");
                    let selectEl = sfxLine.querySelector("[data-sfx-result]");
                    if (selectEl && this.slimSelectInstances.has(selectEl)) {
                        this.slimSelectInstances.get(selectEl).destroy();
                        this.slimSelectInstances.delete(selectEl);
                    }
                    const hadFocus = sfxLine.contains(document.activeElement);
                    const nextFocus = (sfxLine.nextElementSibling ?? sfxLine.previousElementSibling)?.querySelector("[data-sfx-summary]") ?? this.element.querySelector("[data-sfx-create]");
                    PicturePicker.of(sfxLine.querySelector("[data-sfx-specialeffect]"))?.close();
                    DiceSelector.of(sfxLine.querySelector("[data-sfx-dice]"))?.close();
                    sfxLine.remove();
                    this.element.querySelectorAll(".sfx-line").forEach((line, index) => {
                        line.querySelectorAll("[name]").forEach(input => {
                            let name = input.getAttribute("name");
                            input.setAttribute("name", name.replace(/(\w+\[)(\d+)(\]\[\w+\])/, "$1" + index + "$3"));
                        });
                    });
                    this.setPosition();
                    if (hadFocus) nextFocus.focus();
                } else if (target.closest("[data-sfx-done]")) {
                    const sfxLine = target.closest(".sfx-line");
                    this._sfxCloseLine(sfxLine);
                    sfxLine.querySelector("[data-sfx-summary]").focus();
                } else if (target.closest("[data-sfx-summary]")) {
                    this._sfxOpenLine(target.closest(".sfx-line"));
                } else if (target.closest("[data-sfx-options]")) {
                    let sfxLine = target.closest(".sfx-line");
                    let sfxLineOptions = sfxLine.querySelector("[data-sfx-hidden-options]");
                    if (!sfxLineOptions) return;
                    this._sfxOptionsDialog(sfxLineOptions, () => this._sfxRefreshSummary(sfxLine));
                } else if (target.closest("[data-system-options],[data-material-options],[data-labelInk-options]") && this._settingsDialogs.has(DiceConfig._settingsHolder(target))) {
                    this._settingsDialogs.get(DiceConfig._settingsHolder(target)).dialog.bringToFront();
                } else if (target.closest("[data-system-options]")) {
                    const tabAppearance = target.closest(".tabAppearance");
                    const systemSelected = tabAppearance.querySelector("[data-system]").value;
                    const system = this.diceFactory.systems.get(systemSelected);
                    this._openSettingsDialog("DICESONICE.SystemOptions", system.name, tabAppearance.querySelector("[data-systemSettings-hidden]"), {
                        defaults: () => this._renderSystemSettings(systemSelected, tabAppearance.dataset.tab, this.currentRole, system.getDefaultSettings())
                    });
                } else if (target.closest("[data-material-options],[data-labelInk-options]")) {
                    const tabAppearance = target.closest(".tabAppearance");
                    const field = target.closest("[data-material-options]") ? "material" : "labelInk";
                    const { registry, values, title } = DiceConfig.LOOK_SETTINGS[field];
                    const container = tabAppearance.querySelector(`[data-${values}-hidden]`);
                    const owner = registry.get(container.firstElementChild.getAttribute(`data-${values}`));
                    this._openSettingsDialog(title, game.i18n.localize(owner.name), container, { field, defaults: () => DiceConfig._renderLookSettings(field, owner.id, tabAppearance.dataset.tab) });
                } else if (target.closest("[data-saveas]")) {
                    this._onSaveAs();
                } else if (target.closest("[data-load]")) {
                    this._onLoad();
                } else if (target.closest("[data-import]")) {
                    this._onImport();
                } else if (target.closest("[data-export]")) {
                    const filename = `fvtt-dicesonice-${Date.now()}.json`;
                    this.actionExportToJSON().then((json) => {
                        foundry.utils.saveDataToFile(json, "text/json", filename);
                    });
                } else if (target.closest("[data-exportSFX]")) {
                    const filename = `fvtt-dicesonice-SFX-${Date.now()}.json`;
                    this.actionExportSFXToJSON().then((json) => {
                        foundry.utils.saveDataToFile(json, "text/json", filename);
                    });
                } else if (target.closest("[data-exportLibrary]")) {
                    const filename = `fvtt-dicesonice-Library-${Date.now()}.json`;
                    const json = this.actionExportLibraryToJSON();
                    foundry.utils.saveDataToFile(json, "text/json", filename);
                } else if (target.closest("[data-gm-push]")) {
                    this._onGMPush();
                }
            });
        }

        DiceConfig._fillSettings(this.element);
        this.activateDialogListeners(this.element);
        this._scope.built = this.element.querySelector(".tabAppearance") ? { [this.currentRole]: this._savedForm(this.currentRole, this._readFormAppearance()) } : {};
        this._resetUndo();
        if (options.parts.includes("tray")) this.trayTab.activate(this.element.querySelector('.tab[data-tab="tray"]'));

        const container = this.element.querySelector("#dice-configuration-canvas-container");
        if (!container) return;
        //foundry needs a tab element for every die it opens, preview or not
        container.append(this.dieLoading, this.dieNames);
        this._renderDieNames();
        this.changeTab(this.tabGroups["dsn-dice"], "dsn-dice", { force: true });
        if (!this.noScene) {
            container.prepend(this.canvas);
            await this._buildPreview();
        }
    }

    async _buildPreview() {
        this._disposePreview();
        if (!this._previewShown()) {
            this._previewStale = true;
            return;
        }
        this._previewStale = false;
        //foundry applies the window size and the die tab change only after the render events, and both decide the room left
        this.setPosition();
        this.element.querySelector(`.tabAppearance[data-tab="${this.tabGroups["dsn-dice"]}"]`)?.classList.add("active");
        const container = this.element.querySelector("#dice-configuration-canvas-container");
        const width = container.clientWidth;
        const height = Math.max(DiceConfig.PREVIEW_MIN_HEIGHT, container.clientHeight);
        container.style.flex = `0 0 ${height}px`;
        Object.assign(this.canvas.style, { width: `${width}px`, height: `${height}px` });

        const config = {
            ...(this.reset ? DsnSettings.ALL_DEFAULT_OPTIONS() : DsnSettings.ALL_CONFIG(game.user, this.isActor ? this.document : null)),
            ...this.getShowcaseAppearance(),
            dimensions: { width, height }
        };
        const materialQuality = `${this.diceFactory.realisticLighting}|${this.diceFactory.advancedGlass}`;
        this.diceFactory.setQualitySettings(game.dice3d._withQuality(config));
        if (`${this.diceFactory.realisticLighting}|${this.diceFactory.advancedGlass}` !== materialQuality) {
            //the materials are cached without their quality in the key
            this.diceFactory.initializeMaterials();
            this.diceFactory.disposeCachedMaterials("showcase");
        }
        const diceScene = new DiceScene(this.canvas, this.diceFactory, {
            rendererCacheKey: "showcase",
            dimensions: config.dimensions,
            diceSize: config.diceSize,
            maxPixelRatio: DiceConfig.PREVIEW_MAX_PIXEL_RATIO,
            maxShadowMapSize: DiceConfig.PREVIEW_MAX_SHADOW_MAP
        });
        const build = this._previewBuild = {};
        await diceScene.initialize();
        if (build !== this._previewBuild) return diceScene.clearScene();
        this.diceScene = diceScene;
        //a window opened with the same element id replaced the older one in the page
        for (const app of DiceConfig._previewWindows) {
            if (app.element.isConnected) continue;
            app._disposePreview();
            DiceConfig._previewWindows.delete(app);
        }
        DiceConfig._previewWindows.add(this);
        diceScene.setupBloomPipeline();

        const showcaseView = this.showcaseView = new ShowcaseView(diceScene, this.diceFactory);
        showcaseView.canDraw = () => this._previewShown() && this._ownsRenderer();
        showcaseView.freeMaterials = () => DiceConfig._freePreviewMaterials(this.diceFactory);
        showcaseView.onTurnEnd = () => this._renderDieNames();
        showcaseView.onDiceChanged = () => {
            this._renderDieNames();
            for (const select of this.element.querySelectorAll(".tabAppearance [data-system]")) PicturePicker.of(select)?.refresh();
        };
        const look = this.getShowcaseAppearance();
        this._setPreviewDice(look);
        await showcaseView.showcase(look);
        this._refreshLift();
    }

    _setPreviewDice(config) {
        this.showcaseView.showExtraDice = config.showExtraDice;
        this.showcaseView.openType = this.lastActiveAppearanceTab === "global" ? null : this.lastActiveAppearanceTab;
    }

    static _freePreviewMaterials(diceFactory) {
        const views = [...DiceConfig._previewWindows].map(app => app.showcaseView).filter(Boolean);
        if (views.some(view => view.building)) return;
        const used = new Set();
        for (const view of views) view.collectMaterials(used);
        diceFactory.disposeCachedMaterials("showcase", used);
    }

    _disposePreview() {
        this._previewBuild = null;
        this.showcaseView?.stop();
        this.diceScene?.clearScene();
        this.diceScene = null;
        this.showcaseView = null;
    }

    _previewShown() {
        return this.rendered && this.element.isConnected && !this.minimized && this.tabGroups["dsn-main"] === "general";
    }

    _ownsRenderer() {
        return !!this.diceScene && this.diceScene.renderer.domElement.parentElement === this.canvas;
    }

    _onPreviewShown() {
        if (!this._previewShown()) return;
        if (this._previewStale) this._buildPreview();
        else this.showcaseView?.requestDraw();
    }

    _takeRenderer() {
        if (!this.diceScene) return;
        if (this.diceScene.renderer.getContext().isContextLost()) return this._buildPreview();
        this.diceScene.attach();
        this.diceScene.updateRenderSettings();
        this.showcaseView.requestDraw();
    }

    _renderDieNames() {
        const view = this.showcaseView;
        const anchors = new Map((view?.nameAnchors() ?? []).map(anchor => [anchor.type, anchor]));
        const back = view?.backAnchor();
        if (back) anchors.set("global", back);
        const types = [...new Set(["global", ...(view?.types.length ? view.types : Object.keys(this.navOrder ?? {})), ...[...this.element.querySelectorAll(".tabAppearance")].map(block => block.dataset.tab)])];
        const buttons = new Map([...this.dieNames.children].map(button => [button.dataset.tab, button]));
        for (const [type, button] of buttons) {
            if (!types.includes(type)) button.remove();
        }
        types.forEach((type, index) => {
            let button = buttons.get(type);
            if (!button) {
                button = document.createElement("button");
                button.type = "button";
                Object.assign(button.dataset, { action: "tab", group: "dsn-dice", tab: type });
                button.textContent = type === "global" ? game.i18n.localize("DICESONICE.AllDice") : type.toUpperCase();
            }
            if (this.dieNames.children[index] !== button) this.dieNames.insertBefore(button, this.dieNames.children[index] ?? null);
            const anchor = anchors.get(type);
            button.hidden = !anchor;
            if (anchor) {
                button.style.left = `${anchor.x}px`;
                button.style.top = `${anchor.y}px`;
            }
            const active = type === this.lastActiveAppearanceTab;
            button.classList.toggle("active", active);
            button.ariaPressed = `${active}`;
        });
        this._refreshOwnLook();
        this._renderPlaceholders(view?.placeholders() ?? []);
    }

    _renderPlaceholders(places) {
        const signs = new Map([...this.dieLoading.children].map(sign => [sign.dataset.place, sign]));
        for (const place of places) {
            const key = `${place.type}${place.large ? "-large" : ""}`;
            let sign = signs.get(key);
            signs.delete(key);
            if (!sign) {
                sign = document.createElement("span");
                sign.innerHTML = `<i class="fa-solid fa-dice-d20"></i><i class="fa-solid fa-circle-notch fa-spin"></i>`;
                sign.dataset.place = key;
                this.dieLoading.append(sign);
            }
            Object.assign(sign.style, { left: `${place.x}px`, top: `${place.y}px`, fontSize: `${Math.round(place.size * 0.3)}px` });
        }
        for (const sign of signs.values()) sign.remove();
    }

    _listenToPreview() {
        let press = null;
        const pointer = event => {
            const rect = this.canvas.getBoundingClientRect();
            return { x: (event.clientX - rect.left) / rect.width * 2 - 1, y: -(event.clientY - rect.top) / rect.height * 2 + 1 };
        };
        const drawing = () => !!this.showcaseView?.canDraw();
        this.canvas.addEventListener("pointerdown", event => {
            if (event.button !== 0 || !drawing()) return;
            press = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, drag: false };
            this.canvas.setPointerCapture(event.pointerId);
            this.showcaseView.grab();
        });
        this.canvas.addEventListener("pointermove", event => {
            if (!drawing()) return;
            if (press?.id !== event.pointerId) return this.showcaseView.pointAt(pointer(event));
            if (!press.drag) {
                if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DiceConfig.DRAG_START) return;
                press.drag = true;
                this.canvas.classList.add("dsn-dragging");
                this.showcaseView.pointAt(null);
            }
            this.showcaseView.turn(event.clientX - press.lastX, event.clientY - press.lastY, event.timeStamp);
            press.lastX = event.clientX;
            press.lastY = event.clientY;
        });
        const release = event => {
            if (press?.id !== event.pointerId) return;
            const click = !press.drag && event.type === "pointerup";
            const turned = press.drag;
            press = null;
            this.canvas.classList.remove("dsn-dragging");
            if (click && drawing()) this._onCanvasClick(event);
            else if (turned && this.showcaseView) this.showcaseView.letGo(event.timeStamp);
        };
        this.canvas.addEventListener("pointerup", release);
        this.canvas.addEventListener("pointercancel", release);
        this.canvas.addEventListener("pointerleave", () => {
            if (!press && drawing()) this.showcaseView.pointAt(null);
        });
    }

    _openSettingsDialog(titleKey, name, container, { field = null, defaults }) {
        const before = this._undoState();
        let settingsElement = container.firstElementChild;
        let given = false;
        const giveBack = () => {
            if (given) return;
            given = true;
            container.append(settingsElement);
        };
        const block = container.closest(".tabAppearance");
        const reset = dialog => {
            const holder = document.createElement("div");
            holder.innerHTML = defaults();
            DiceConfig._fillSettings(holder);
            const fresh = holder.firstElementChild;
            settingsElement.replaceWith(fresh);
            settingsElement = fresh;
            DiceConfig._activateSettings(fresh);
            DiceConfig._refreshShownSettings(dialog.element);
        };
        const tab = this.lastActiveAppearanceTab;
        const die = tab === "global" ? game.i18n.localize("DICESONICE.AllDice") : tab.toUpperCase();
        foundry.applications.api.DialogV2.wait({
            window: { title: `${game.i18n.localize(titleKey)} - ${die} - ${name}` },
            position: { width: 550 },
            content: `<div class="dsn-settings-dialog"></div>`,
            buttons: [
                { action: "reset", type: "button", icon: "fa-solid fa-arrow-rotate-left", label: "DICESONICE.Reset" },
                { action: 'ok', icon: 'fa-solid fa-check', label: 'OK', default: true }
            ],
            render: (event, dialog) => {
                //every button of a foundry dialog closes it, so we stop the click before foundry sees it
                dialog.element.querySelector('.form-footer [data-action="reset"]').addEventListener("click", ev => {
                    ev.stopPropagation();
                    reset(dialog);
                });
                this.systemSettingsDialogList.push(dialog);
                this._settingsDialogs.set(container, { dialog, giveBack });
                dialog.element.querySelector(".dsn-settings-dialog").append(settingsElement);
                DiceConfig._activateSettings(settingsElement);
                DiceConfig._refreshShownSettings(dialog.element);
                this.activateDialogListeners(dialog.element);
                if (field) dialog.element.addEventListener("change", () => this._claimLookSettings(block, field, settingsElement));
            },
            close: (event, dialog) => {
                giveBack();
                this._settingsDialogs.delete(container);
                this.systemSettingsDialogList = this.systemSettingsDialogList.filter(d => dialog.appId != d.appId);
                this.onApply();
                this._recordUndo(before);
            }
        });
    }

    static _settingsHolder(cog) {
        const group = cog.closest("[data-material-options]") ? "materialSettings" : cog.closest("[data-labelInk-options]") ? "labelInkSettings" : "systemSettings";
        return cog.closest(".tabAppearance").querySelector(`[data-${group}-hidden]`);
    }

    //the settings a dialog shows come back to their holder before it is drawn again, or the dialog would put the old ones back beside the new ones when it closes
    _takeBackSettings(holder) {
        const open = this._settingsDialogs.get(holder);
        if (!open) return;
        open.giveBack();
        open.dialog.close();
    }

    _claimLookSettings(block, field, settingsElement) {
        const select = block.querySelector(`[data-${field}]`);
        const id = settingsElement.getAttribute(`data-${DiceConfig.LOOK_SETTINGS[field].values}`);
        if (select.value === id) return;
        select.value = id;
        PicturePicker.of(select)?.refresh();
        DiceEditor.flash(select);
        if (this.isRoleMode) this._refreshThemeSettings(block, [field]);
    }

    activateDialogFilePicker(el) {
        el.addEventListener("click", (event) => {
            const btn = event.target.closest("button.file-picker");
            if (!btn) return;
            const filePicker = foundry.applications.apps.FilePicker.implementation.fromButton(btn);
            filePicker.render(true);
        });
    }

    static _refreshShownSettings(el) {
        for (const line of el.querySelectorAll("[data-show-if]")) {
            line.hidden = !Object.entries(JSON.parse(line.dataset.showIf)).every(([id, wanted]) => {
                const input = line.parentElement.querySelector(`[name$="[${id}]"]`);
                const value = input.type == "checkbox" ? input.checked : input.value;
                return [wanted].flat().some(one => typeof one == "boolean" ? one === value : String(one) == value);
            });
        }
    }

    activateDialogListeners(el) {
        DiceConfig._listenSettings(el, () => this._refreshInheritPreviews());
    }

    static _listenSettings(el, onColor = null) {
        el.addEventListener("change", (event) => {
            DiceConfig._refreshShownSettings(el);
            const target = event.target;
            if (target.matches("input[type=range]:not([data-outlineWidth], [data-tray-field])") && target.nextElementSibling?.matches("span.range-value")) {
                target.nextElementSibling.textContent = target.value;
            } else if (target.matches("span.range-value")) {
                target.previousElementSibling.value = target.textContent;
            } else if (target.matches("input[type=color][data-edit]")) {
                target.previousElementSibling.value = target.value;
                target.classList.remove("dsn-inherit");
                onColor?.();
            } else if (target.matches("[data-colorpicker]")) {
                target.nextElementSibling.value = target.value;
            }
        });
    }

    async actionSaveAs(name) {
        await this.submit({ ownOnly: true });

        Utils.actionSaveAs(name);
    }

    async actionDeleteSave(name) {
        await Utils.actionDeleteSave(name);
    }

    async actionLoadSave(name) {
        await Utils.actionLoadSave(name);
    }

    //library die refs pointing at another owner should not ref between users
    static _stripForeignLibraryRefs(scope) {
        for (const key in scope) {
            if (!scope.hasOwnProperty(key)) continue;
            if (scope[key]?.libraryDieOwner) {
                delete scope[key].libraryDieId;
                delete scope[key].libraryDieOwner;
            }
        }
        return scope;
    }

    static _stripForeignLibraryRefsInRoles(roleScopes) {
        for (const role in roleScopes) {
            if (!roleScopes.hasOwnProperty(role) || !roleScopes[role]) continue;
            DiceConfig._stripForeignLibraryRefs(roleScopes[role]);
        }
        return roleScopes;
    }

    //other users can't find a library die that has no owner, so set the owner
    static _pinLibraryRefs(scope, ownerId) {
        for (const key in scope) {
            if (!scope.hasOwnProperty(key)) continue;
            if (scope[key]?.libraryDieId && !scope[key].libraryDieOwner)
                scope[key].libraryDieOwner = ownerId;
        }
        return scope;
    }

    async actionExportToJSON() {

        //save current settings first
        await this.submit({ ownOnly: true });

        //strip cross-user library die refs (not portable)
        const appearance = DiceConfig._stripForeignLibraryRefs(foundry.utils.deepClone(DsnSettings.PROFILE_APPEARANCE() ?? {}));
        const roleAppearance = DiceConfig._stripForeignLibraryRefsInRoles(foundry.utils.deepClone(game.user.getFlag("dice-so-nice", "roleAppearance") || {}));

        const saves = foundry.utils.deepClone(game.user.getFlag("dice-so-nice", "saves") || {});
        for (const saveName in saves) {
            if (!saves.hasOwnProperty(saveName)) continue;
            if (saves[saveName]?.appearance) DiceConfig._stripForeignLibraryRefs(saves[saveName].appearance);
            if (saves[saveName]?.roleAppearance) DiceConfig._stripForeignLibraryRefsInRoles(saves[saveName].roleAppearance);
        }

        let data = {
            appearance: appearance,
            roleAppearance: roleAppearance,
            sfxList: game.user.getFlag("dice-so-nice", "sfxList"),
            sfxPacks: DsnSettings.SFX_PACKS(game.user),
            settings: game.user.getFlag("dice-so-nice", "settings"),
            saves: saves,
            diceLibrary: game.user.getFlag("dice-so-nice", "diceLibrary")
        };

        return JSON.stringify(data, null, 2);
    }

    async actionExportSFXToJSON() {

        //save current settings first
        await this.submit({ ownOnly: true });
        let data = {
            sfxList: game.user.getFlag("dice-so-nice", "sfxList"),
            sfxPacks: DsnSettings.SFX_PACKS(game.user)
        };

        return JSON.stringify(data, null, 2);
    }

    actionExportLibraryToJSON() {
        return game.dice3d.diceLibrary.exportAll();
    }

    async actionImportFromJSON(json) {
        let data = JSON.parse(json);

        //library-only export
        if (data.dsnLibraryExport && Array.isArray(data.dice)) {
            await this._importLibraryDice(data.dice);
            return;
        }

        if (data.appearance) {
            await game.user.unsetFlag("dice-so-nice", "appearance");
            await game.user.setFlag("dice-so-nice", "appearance", data.appearance);
        }
        if (data.roleAppearance && typeof data.roleAppearance === "object") {
            await game.user.unsetFlag("dice-so-nice", "roleAppearance");
            if (!foundry.utils.isEmpty(data.roleAppearance))
                await game.user.setFlag("dice-so-nice", "roleAppearance", data.roleAppearance);
        }
        if (data.sfxList) {
            await game.user.unsetFlag("dice-so-nice", "sfxList");
            await game.user.setFlag("dice-so-nice", "sfxList", data.sfxList);
        }
        if (data.sfxPacks) {
            await game.user.unsetFlag("dice-so-nice", "sfxPacks");
            await game.user.setFlag("dice-so-nice", "sfxPacks", data.sfxPacks);
        }
        if (data.settings) {
            await game.user.unsetFlag("dice-so-nice", "settings");
            await game.user.setFlag("dice-so-nice", "settings", Utils.convertDiceSize(data.settings));
        }
        if (data.saves) {
            for (const save of Object.values(data.saves)) DiceLibrary.glowToInkAll(save?.diceLibrary);
            await game.user.unsetFlag("dice-so-nice", "saves");
            await game.user.setFlag("dice-so-nice", "saves", data.saves);
        }
        if (data.diceLibrary) {
            await this._importLibraryDice(data.diceLibrary);
        }
        await DsnSettings.markSaved(game.user, { appearance: !!data.appearance, sfx: !!data.sfxList });
        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id });
    }

    async actionGMPushConfig(parts) {
        if (!game.user.isGM) return;

        //collect the GM's effective values once, package defaults included - offline users get written the same payload
        const payload = {};
        if (parts.appearance) {
            //library dice stay in their owner's library, players reference them from there
            payload.appearance = DiceConfig._pinLibraryRefs(DsnSettings.APPEARANCE(game.user), game.user.id);
            const roleAppearance = DsnSettings.ROLE_APPEARANCE(game.user);
            for (const role of Object.values(roleAppearance)) DiceConfig._pinLibraryRefs(role, game.user.id);
            payload.roleAppearance = roleAppearance;
        }
        if (parts.sfxList) {
            payload.sfxList = DsnSettings.SFX_LIST(game.user);
            payload.sfxPacks = DsnSettings.SFX_PACKS(game.user);
        }
        if (parts.settings) {
            payload.settings = foundry.utils.deepClone(game.user.getFlag("dice-so-nice", "settings") || {});
        }

        //write directly to each non-GM user's flags - works for offline users too, since GMs have permission
        const targets = game.users.filter(u => !u.isGM && u.id !== game.user.id);
        const pushedIds = [];
        for (const user of targets) {
            try {
                for (const key of Object.keys(payload)) {
                    let value = payload[key];
                    if (key === "settings") {
                        //the board is not pushed, the default board for players is there for that
                        const own = user.getFlag("dice-so-nice", "settings") ?? {};
                        value = { ...value };
                        for (const k of [...DsnSettings.BOARD_KEYS, ...Utils.OLD_DICE_SIZE, "rollingArea"]) {
                            delete value[k];
                            if (k in own) value[k] = own[k];
                        }
                    }
                    await user.unsetFlag("dice-so-nice", key);
                    await user.setFlag("dice-so-nice", key, value);
                }
                await DsnSettings.markSaved(user, { appearance: !!parts.appearance, sfx: !!parts.sfxList });
                pushedIds.push(user.id);
            } catch (err) {
                console.error(`[Dice So Nice] Failed to push config to ${user.name}:`, err);
            }
        }

        //notify connected targets so they reload their in-memory state without a page reload
        game.socket.emit("module.dice-so-nice", {
            type: "gmPush",
            user: game.user.id,
            targets: pushedIds
        });

        ui.notifications.info(game.i18n.format("DICESONICE.GMPushSuccess", { count: pushedIds.length }));
    }

    async _importLibraryDice(diceArray) {
        const { imported, skipped } = await game.dice3d.diceLibrary.importArray(diceArray);
        ui.notifications.info(game.i18n.format("DICESONICE.ImportLibrarySuccess", { count: imported, skipped: skipped }));
    }

    async useLibraryDie(diceType, value) {
        if (this.tabGroups["dsn-main"] !== "general") this.changeTab("general", "dsn-main");
        await this._openDie(diceType);
        const select = this.element.querySelector(`.tabAppearance[data-tab="${diceType}"] [data-libraryDie]`);
        if (value && !select.querySelector(`option[value="${CSS.escape(value)}"]`)) this.refreshLibraryDropdown(diceType);
        select.value = value;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        DiceEditor.flash(select);
        if (this.minimized) await this.maximize();
        this.bringToFront();
    }

    _libraries() {
        return [...foundry.applications.instances.values()].filter(app => app instanceof DiceLibraryDialog && app.diceConfig === this);
    }

    activateAppearanceTab(diceType) {
        this.changeTab(diceType, "dsn-dice");
    }

    closeAppearanceTab(diceType) {
        if (diceType == "global")
            return;
        if (this.systemSettingsDialogList.length)
            return Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close())).then(() => this.closeAppearanceTab(diceType));
        const before = this._undoState();
        const block = this.element.querySelector(`.tabAppearance[data-tab="${diceType}"]`);
        const focused = !!block?.contains(document.activeElement);
        block?.remove();
        for (const library of this._libraries()) library.refreshUseFor();
        if (this.lastActiveAppearanceTab == diceType) this.changeTab("global", "dsn-dice");
        else this.onApply();
        this._recordUndo(before);
        if (focused) this.dieNames.querySelector(`button[data-tab="${diceType}"]`)?.focus();
    }

    changeTab(tab, group, options = {}) {
        if (group == "dsn-dice" && this.rendered && tab != this.lastActiveAppearanceTab
            && (this.systemSettingsDialogList.length || !this.element.querySelector(`.tabAppearance[data-tab="${tab}"]`)))
            return this._openDie(tab);
        const wasDeferred = options._deferred;
        super.changeTab(tab, group, options);
        //since 14.370, foundry queues the change while a render is running and calls back again once done
        if (options._deferred && !wasDeferred) return;
        if (group == "dsn-main") {
            this._onPreviewShown();
            this._refreshUndoButton();
            if (tab == "sfx") this._sfxRefreshMaterials();
        }
        if (group == "dsn-dice") {
            const left = this.lastActiveAppearanceTab;
            this.lastActiveAppearanceTab = tab;
            if (tab != "global" && !this.isRoleMode) this._openedDice.add(tab);
            if (left == tab) return;
            const focused = this.dieNames.contains(document.activeElement);
            if (left && left != "global") this._dropSameLooks([left]);
            this.onApply();
            this._undoBase = this._undoState();
            if (focused) {
                const name = this.dieNames.querySelector(`button[data-tab="${tab == "global" ? left : tab}"]:not([hidden])`);
                (name ?? this.dieNames.querySelector("button:not([hidden])"))?.focus();
            }
        }
    }

    async _openDie(diceType) {
        if (diceType == this.lastActiveAppearanceTab) return;
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        if (diceType != "global" && !this.element.querySelector(`.tabAppearance[data-tab="${diceType}"]`)) await this._addDieBlock(diceType);
        if (this.rendered) this.changeTab(diceType, "dsn-dice");
    }

    async _addDieBlock(diceType) {
        const formAppearance = this._readFormAppearance();
        const global = formAppearance.global;
        const seed = this.isRoleMode ? {} : { ...global, libraryDieId: "" };
        const systemSettings = this.isRoleMode ? '' : this._renderSystemSettings(global.system, diceType, this.currentRole, global.systemSettings ?? {});
        const html = await this._renderAppearanceTab(diceType, seed, this.currentRole, systemSettings, this.isRoleMode ? formAppearance : null);
        if (!this.rendered || this.element.querySelector(`.tabAppearance[data-tab="${diceType}"]`)) return;
        const template = document.createElement("template");
        template.innerHTML = html;
        const next = [...this.element.querySelectorAll(".tabAppearance")].find(block => this.navOrder[block.dataset.tab] >= this.navOrder[diceType]);
        const block = template.content.firstElementChild;
        this.element.querySelector("#dsn-appearance-content").insertBefore(block, next ?? null);
        DiceConfig._fillSettings(block);
        this.toggleCustomization(diceType);
        this.filterSystems(diceType);
        this._attachPickers(block);
        this._renderDieNames();
    }

    static _ownLook(slot, global, roleMode) {
        if (roleMode) return DiceConfig.LOOK_FIELDS.some(field => slot[field]) || DiceConfig.RELIEF_FIELDS.some(field => slot[field] === false) || slot.outlineWidth != null;
        const custom = slot.colorset == "custom";
        return DiceConfig.LOOK_FIELDS.some(field => {
            if (DiceConfig.COLOR_FIELDS.includes(field)) return custom && (slot[field] ?? "").toLowerCase() != (global[field] ?? "").toLowerCase();
            return (slot[field] ?? "") != (global[field] ?? "");
        }) || DiceConfig.RELIEF_FIELDS.some(field => ((slot[field] ?? global[field]) !== false) != (global[field] !== false))
            || custom && (slot.outlineWidth ?? global.outlineWidth ?? 1) != (global.outlineWidth ?? 1)
            || !foundry.utils.equals(slot.systemSettings ?? {}, global.systemSettings ?? {})
            || !foundry.utils.equals(slot.materialSettings ?? {}, global.materialSettings ?? {})
            || !foundry.utils.equals(slot.labelInkSettings ?? {}, global.labelInkSettings ?? {});
    }

    //a custom die term with a default die of the gamemaster keeps its entry, or the next load writes that die back
    _sameLookDice(appearance, dieTypes, role = this.currentRole) {
        const terms = game.settings.get("dice-so-nice", "customDiceTerms") ?? {};
        return dieTypes.filter(type => type != "global" && appearance[type]
            && !(!this._inherits(role) && terms[type.slice(1)]?.defaultDieId && terms[type.slice(1)]?.defaultDieOwner)
            && !DiceConfig._ownLook(appearance[type], appearance.global ?? {}, this._inherits(role)));
    }

    _dropSameLooks(dieTypes) {
        const dropped = this._sameLookDice(this._readFormAppearance(), dieTypes);
        for (const type of dropped) this.element.querySelector(`.tabAppearance[data-tab="${type}"]`)?.remove();
        if (dropped.includes(this.lastActiveAppearanceTab)) this.changeTab("global", "dsn-dice");
        return dropped;
    }

    _sameLooksAtSave(appearance) {
        const saved = this.lookDocument.getFlag("dice-so-nice", "appearance") ?? {};
        return this._sameLookDice(appearance, Object.keys(appearance).filter(type => this._openedDice.has(type) || !(type in saved)), "basic");
    }

    _refreshOwnLook() {
        const appearance = this._readFormAppearance();
        const own = new Set(Object.keys(appearance).filter(type => type != "global" && DiceConfig._ownLook(appearance[type], appearance.global, this.isRoleMode)));
        for (const block of this.element.querySelectorAll('.tabAppearance:not([data-tab="global"])')) {
            block.querySelector("[data-own-look]").hidden = !own.has(block.dataset.tab);
            block.querySelector("[data-same-look]").hidden = own.has(block.dataset.tab);
        }
        for (const name of this.dieNames.children) {
            name.classList.toggle("dsn-own-look", own.has(name.dataset.tab));
            DiceConfig._lookCross(name, own.has(name.dataset.tab));
        }
    }

    static _lookCross(name, shown) {
        const cross = name.querySelector("[data-drop-look]");
        if (!shown) cross?.remove();
        else if (!cross) {
            const element = document.createElement("span");
            element.className = "dsn-drop-look fa-solid fa-xmark";
            element.dataset.dropLook = "";
            element.dataset.tooltip = game.i18n.localize("DICESONICE.RemoveCustomization");
            element.setAttribute("aria-hidden", "true");
            name.append(element);
        }
    }

    toggleVisibility() {
        this.element.querySelector("[data-delayHiddenRolls]").disabled = this.element.querySelector("[data-visibility]").value === "all";
    }

    toggleHideAfterRoll() {
        let hideAfterRoll = this.element.querySelector("[data-hideAfterRoll]").checked;
        this.element.querySelector("[data-timeBeforeHide]").disabled = !hideAfterRoll;
        this.element.querySelector("[data-hideFX]").disabled = !hideAfterRoll;
    }

    toggleSounds() {
        let sounds = this.element.querySelector("[data-sounds]").checked;
        this.element.querySelector("[data-soundsSurface]").disabled = !sounds;
        this.element.querySelector("[data-sound-try]").disabled = !sounds;
        this.element.querySelector("[data-soundsVolume]").disabled = !sounds;
    }

    toggleCustomColors(dicetype) {
        let selector = ".tabAppearance";
        if (dicetype) selector += `[data-tab="${dicetype}"]`;
        this.element.querySelectorAll(selector).forEach(element => {
            const themeValues = element.querySelector("[data-theme-values]");
            if (themeValues) themeValues.disabled = element.querySelector("[data-colorset]").value == "custom";
            const libraryDieVal = element.querySelector("[data-libraryDie]")?.value;
            if (libraryDieVal) return;

            const colorset = this._shownLook(element).colorset || "custom";
            const disabled = element.querySelector("[data-colorset]").disabled || (colorset !== "custom" && !DiceColors.getCustomCopy(colorset));
            element.querySelectorAll(`${DiceConfig.COLOR_INPUTS},[data-readable],[data-random],[data-clear]`).forEach(el => el.disabled = disabled);
            element.querySelector("[data-outlineWidth]").disabled = disabled || !!this._lockedFields.get(element)?.has("outlineWidth");
            this._hatchRows(element);
        });
    }

    _shownLook(block) {
        if (this.isRoleMode) return this._resolveRoleLook(this.currentRole, block.dataset.tab, this._readFormAppearance());
        return Object.fromEntries(["colorset", "texture", "material", "font", "labelInk"].map(field => [field, block.querySelector(`[data-${field}]`).value]));
    }

    _onThemeChange(block) {
        const tab = block.dataset.tab;
        const select = block.querySelector("[data-colorset]");
        if ((select.dataset.previous ?? [...select.options].find(option => option.defaultSelected)?.value) == "custom")
            this._customColors[tab] = { ...Object.fromEntries(DiceConfig.COLOR_FIELDS.map(field => [field, block.querySelector(`[data-${field}]`).value])), outlineWidth: Number(block.querySelector("[data-outlineWidth]").value) };
        const colorset = select.dataset.previous = select.value;
        const colors = colorset == "custom" ? this._customColors[tab] : DiceColors.getCustomCopy(colorset);
        if (colors) {
            for (const field of DiceConfig.COLOR_FIELDS) this._writeColor(block, field, colors[field]);
            this._writeWidth(block, colors.outlineWidth);
        }
        if (colorset == "custom") PicturePicker.of(block.querySelector("[data-colorset]"))?.refresh();
    }

    _writeColor(block, field, value) {
        block.querySelector(`[data-${field}]`).value = value;
        block.querySelector(`[data-${field}Selector]`).value = DiceColors.toHex(value) ?? "#000000";
    }

    _writeWidth(block, width) {
        const range = block.querySelector("[data-outlineWidth]");
        range.value = width ?? 1;
        this._showWidth(range);
    }

    _showWidth(range) {
        range.parentElement.querySelector(".range-value").textContent = `${DiceConfig._percent(range.value)}%`;
        if (this.isRoleMode) range.classList.toggle("dsn-inherit", Number(range.value) == 1);
    }

    static _percent(width) {
        return Math.round(Number(width) * 100);
    }

    _copyTheme(block, edited) {
        const look = this._shownLook(block);
        const theme = look.colorset && look.colorset != "custom" ? DiceColors.getCustomCopy(look.colorset) : null;
        const select = block.querySelector("[data-colorset]");
        if (!theme) {
            //the colors are not saved if the theme stays on Inherit, even when the inherited one is custom
            if (!select.value) {
                select.value = select.dataset.previous = "custom";
                this.toggleCustomColors(block.dataset.tab);
                PicturePicker.of(select)?.refresh();
            }
            return false;
        }
        const written = ["colorset"];
        select.value = select.dataset.previous = "custom";
        for (const field of DiceConfig.COLOR_FIELDS) {
            if (field == edited) continue;
            const empty = this.isRoleMode && field == "edgeColor" ? block.querySelector("[data-diceColor]").value : "";
            this._writeColor(block, field, theme[field] || empty);
        }
        if (edited != "outlineWidth") this._writeWidth(block, theme.outlineWidth);
        for (const [field, own] of Object.entries(DiceConfig.THEME_VALUES)) {
            if (!theme[field] || (look[field] || own) != own) continue;
            block.querySelector(`[data-${field}]`).value = theme[field];
            written.push(field);
        }
        for (const field of Object.keys(DiceConfig.LOOK_SETTINGS))
            if (written.includes(field)) this._refreshLookSettings(block, field);
        this.toggleCustomColors(block.dataset.tab);
        for (const field of written) {
            const el = block.querySelector(`[data-${field}]`);
            PicturePicker.of(el)?.refresh();
            DiceEditor.flash(el);
        }
        return true;
    }

    _onColorChange(input) {
        const block = input.closest(".tabAppearance");
        const field = DiceConfig.COLOR_FIELDS.find(name => input.matches(`[data-${name}],[data-${name}Selector]`));
        if (input.type == "color") {
            block.querySelector(`[data-${field}]`).value = input.value;
            input.classList.remove("dsn-inherit");
        } else {
            const hex = DiceColors.toHex(input.value);
            if (hex) block.querySelector(`[data-${field}Selector]`).value = hex;
        }
        if (this._colorDrag !== input) this._copyTheme(block, field);
    }

    _onColorDrag(picker) {
        const block = picker.closest(".tabAppearance");
        const field = DiceConfig.COLOR_FIELDS.find(name => picker.matches(`[data-${name}Selector]`));
        block.querySelector(`[data-${field}]`).value = picker.value;
        if (this._colorDrag === picker || this.systemSettingsDialogList.length) return;
        const before = this._undoBase;
        if (!this._copyTheme(block, field)) return;
        this._refreshInheritPreviews();
        this.onApply();
        this._recordUndo(before);
        this._colorDrag = picker;
    }

    async _pickReadable(block) {
        const text = block.querySelector("[data-labelColor]");
        const tab = block.dataset.tab;
        const form = this._readFormAppearance();
        const look = { ...form.global, ...form[tab], ...this._shownLook(block), colorset: "custom", ...this._blockColors(block) };
        const dice = DiceColors.toHex(block.querySelector("[data-diceColor]").value) ?? block.querySelector("[data-diceColorSelector]").value;
        const color = await DiceConfig.readableLabelColor(tab == "global" ? "d20" : tab, look, dice);
        if (!block.isConnected) return;
        text.value = color;
        text.dispatchEvent(new Event("change", { bubbles: true }));
    }

    //a light color is dark on metal, and a texture changes it too: we measure a picture of the die, not the color of the field
    static async readableLabelColor(dieType, look, dice = look.diceColor) {
        const drawn = await DiceConfig._drawnLuminance(dieType, look);
        const black = drawn === null ? DiceColors.wcagContrastRatio(dice, "#000000") >= DiceColors.wcagContrastRatio(dice, "#ffffff") : (drawn + 0.05) / 0.05 >= 1.05 / (drawn + 0.05);
        return black ? "#000000" : "#ffffff";
    }

    static async _drawnLuminance(dieType, look) {
        //the numbers get the color of the die, to count as little as possible
        look = { ...look, labelColor: look.diceColor, outlineColor: "", libraryDieId: "" };
        const size = 64;
        const url = await game.dice3d.pictures.render(dieType, { global: look }, { size });
        if (!url) return null;
        const image = new Image();
        image.src = url;
        await image.decode();
        const context = new OffscreenCanvas(size, size).getContext("2d");
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, size, size).data;
        //the median: on metal a few very bright reflections would hide that most of the die is dark
        const drawn = [];
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] >= 128) drawn.push(DiceColors.luminance(pixels[i], pixels[i + 1], pixels[i + 2]));
        }
        return drawn.length ? drawn.sort((a, b) => a - b)[drawn.length >> 1] : null;
    }

    async _resetToTheme(block) {
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        const before = this._undoState();
        const changed = [];
        for (const [field, value] of Object.entries(DiceConfig.THEME_VALUES)) {
            const select = block.querySelector(`[data-${field}]`);
            if (select.disabled || select.value === value) continue;
            select.value = value;
            changed.push(select);
        }
        for (const field of DiceConfig.RELIEF_FIELDS) {
            const button = block.querySelector(`[data-relief="${field}"]`);
            if (button.getAttribute("aria-pressed") == "true") continue;
            block.querySelector(`[data-${field}]`).value = "true";
            button.setAttribute("aria-pressed", "true");
            changed.push(button);
        }
        this._refreshThemeSettings(block);
        for (const el of changed) {
            PicturePicker.of(el)?.refresh();
            DiceEditor.flash(el);
        }
        this.onApply();
        this._recordUndo(before);
    }

    _pickRandom(block) {
        const text = block.querySelector("[data-diceColor]");
        text.value = DiceColors.randomDiceColor();
        text.dispatchEvent(new Event("change", { bubbles: true }));
    }

    _clearColor(button) {
        const block = button.closest(".tabAppearance");
        const field = button.dataset.clear;
        const value = DiceConfig.CLEARED_COLORS[field];
        const text = block.querySelector(`[data-${field}]`);
        if (text.value === value) return;
        this._writeColor(block, field, value);
        text.dispatchEvent(new Event("change", { bubbles: true }));
    }

    _toggleRelief(button) {
        const input = button.closest(".tabAppearance").querySelector(`[data-${button.dataset.relief}]`);
        input.value = String(input.value == "false");
        button.setAttribute("aria-pressed", input.value);
        input.dispatchEvent(new Event("change", { bubbles: true }));
    }

    _refreshThemeSettings(block, fields = Object.keys(DiceConfig.LOOK_SETTINGS)) {
        for (const one of this.isRoleMode ? this.element.querySelectorAll(".tabAppearance") : [block]) {
            for (const field of fields) {
                const value = one.querySelector(`[data-${field}]`).value;
                if (!value || value == "auto") this._refreshLookSettings(one, field);
            }
        }
    }

    _refreshLookSettings(block, field) {
        const select = block.querySelector(`[data-${field}]`);
        const html = DiceConfig._renderLookSettings(field, this._lookSettingsOwner(field, select.value, this._shownLook(block)), select.dataset.dicetype);
        const holder = block.querySelector(`[data-${DiceConfig.LOOK_SETTINGS[field].values}-hidden]`);
        this._takeBackSettings(holder);
        holder.innerHTML = html;
        DiceConfig._fillSettings(holder);
        block.querySelector(`[data-${field}-options]`)?.classList.toggle("dsn-hidden", !html);
    }

    _attachPickers(root = this.element) {
        const pictures = game.dice3d.pictures;
        for (const field of DiceConfig.PICTURE_FIELDS) {
            for (const select of root.querySelectorAll(`.tabAppearance [data-${field}]`)) {
                if (PicturePicker.of(select)) continue;
                const block = select.closest(".tabAppearance");
                const pack = field == "system";
                const picker = new PicturePicker(select, {
                    picture: entry => this._tilePicture(field, entry.value, block),
                    entries: pack ? () => this._packEntries(select) : null,
                    tooltip: field == "colorset" ? entry => entry.value : null,
                    extra: pack ? entry => entry.disabled ? null : this._loadPreview(entry.value) : null,
                    hover: value => this._hover(select, value),
                    area: () => this._pickerArea(block),
                    onOpen: () => {
                        pictures.openList();
                        this.showcaseView?.pin();
                    },
                    onClose: () => {
                        pictures.closeList();
                        this._hoverShown = false;
                        this.showcaseView?.unpin();
                    }
                });
                //a row hatched before its list was made
                picker.button.inert = select.inert;
            }
        }
    }

    _hover(select, value) {
        const view = this.showcaseView;
        if (!view) return;
        const form = this._readFormAppearance();
        const config = value === null || value === select.value ? null : this.getShowcaseAppearance(this._hoverLook(select, value, foundry.utils.deepClone(form)));
        const waiting = config && view.unloadedModels(this.getShowcaseAppearance(form));
        if (config && [...view.unloadedModels(config)].every(preset => waiting.has(preset))) {
            this._hoverShown = true;
            view.refresh(config, { temporary: true });
        } else if (this._hoverShown) {
            this._hoverShown = false;
            view.refresh(this.getShowcaseAppearance());
        }
    }

    _hoverLook(select, value, appearance) {
        const tab = select.dataset.dicetype;
        const field = DiceConfig.PICTURE_FIELDS.find(name => select.matches(`[data-${name}]`));
        const slot = appearance[tab];
        slot[field] = value;
        const holder = document.createElement("div");
        if (field == "colorset" && !this.isRoleMode) {
            const colors = value == "custom" ? this._customColors[tab] : DiceColors.getCustomCopy(value);
            if (colors) for (const name of [...DiceConfig.COLOR_FIELDS, "outlineWidth"]) slot[name] = colors[name];
        } else if (DiceConfig.LOOK_SETTINGS[field]) {
            holder.innerHTML = DiceConfig._renderLookSettings(field, value, tab);
            DiceConfig._fillSettings(holder);
            slot[DiceConfig.LOOK_SETTINGS[field].values] = DiceConfig._readLookSettings(field, holder, value);
        } else if (field == "system") {
            holder.innerHTML = this._renderSystemSettings(value, tab, this.currentRole);
            DiceConfig._fillSettings(holder);
            slot.systemSettings = this._readSystemSettings(holder, value);
        }
        return appearance;
    }

    _closePickers() {
        for (const select of this.element?.querySelectorAll(".dsn-picker-select") ?? []) PicturePicker.of(select)?.destroy();
        for (const holder of this.element?.querySelectorAll("[data-sfx-dice], [data-sfx-pack-dice]") ?? []) DiceSelector.of(holder)?.close();
    }

    _pickerArea(block) {
        const fields = block.getBoundingClientRect();
        const preview = this.element.querySelector("#dice-configuration-canvas-container")?.getBoundingClientRect();
        const footer = this.element.querySelector(".form-footer").getBoundingClientRect();
        const top = Math.max(fields.top, preview?.bottom ?? fields.top);
        const left = Math.min(fields.left, footer.left);
        return new DOMRect(left, top, Math.max(fields.right, footer.right) - left, footer.bottom - top);
    }

    _tilePicture(field, value, block) {
        if (value === "") return null;
        if (field == "system") return this._packPicture(value);
        if (DiceConfig.THEME_VALUES[field] === value) return { sign: "fa-solid fa-palette" };
        if (field == "colorset" && value == "custom") return this._customPicture(block);
        return game.dice3d.pictures.tilePicture({ kind: field, id: value, look: DiePictures.tileLook(field, value) });
    }

    _packPicture(id) {
        const system = this.diceFactory.systems.get(id);
        if (!system) return null;
        if (system.picture) return { url: system.picture };
        if (this._unloadedModel(id)) return { sign: "fa-solid fa-dice-d20" };
        return game.dice3d.pictures.tilePicture({ kind: "system", id, look: DiePictures.tileLook("system", id) });
    }

    _unloadedModel(id) {
        const preset = this.diceFactory.packDie(this.diceFactory.packPictureDie(id), id)?.preset;
        return preset?.modelFile && !preset.modelLoaded ? preset : null;
    }

    _loadPreview(id) {
        const preset = this._unloadedModel(id);
        if (!preset || this.diceFactory.systems.get(id)?.picture) return null;
        return {
            icon: "fa-solid fa-eye",
            label: game.i18n.localize("DICESONICE.LoadPreview"),
            run: () => {
                preset.forgetFailure();
                this.showcaseView?.watchModel(preset);
                return preset.loadModel(this.diceFactory.loaderGLTF);
            }
        };
    }

    _packEntries(select) {
        const parts = [game.i18n.localize("DICESONICE.CustomizableDice"), game.i18n.localize("DICESONICE.DesignerDice")];
        const entries = PicturePicker.selectEntries(select);
        const own = new Set();
        for (const entry of entries) {
            if (!this.diceFactory.systems.has(entry.value)) continue;
            entry.part = parts[Number(this.diceFactory.designerPack(entry.value))];
            if (entry.value == "standard" || entry.group == "Dice So Nice!") {
                if (entry.part === parts[0]) entry.group = null;
                own.add(entry);
            }
        }
        entries.sort((a, b) => own.has(b) - own.has(a));
        return [...entries.filter(entry => !entry.part), ...parts.flatMap(part => entries.filter(entry => entry.part === part))];
    }

    _customPicture(block) {
        const colors = this._blockColors(block);
        return game.dice3d.pictures.tilePicture({
            kind: "colorset",
            id: `custom:${DiceConfig.COLOR_FIELDS.map(field => colors[field]).join(",")}`,
            look: { ...DiePictures.NEUTRAL_LOOK, ...colors },
            wait: signal => this._colorsSettled(signal)
        });
    }

    _blockColors(block) {
        const inherited = this.isRoleMode ? this._resolveInheritColors(this.currentRole, block.dataset.tab, this._readFormAppearance()) : {};
        return Object.fromEntries(DiceConfig.COLOR_FIELDS.map(field => [field, block.querySelector(`[data-${field}]`).value || inherited[field] || ""]));
    }

    async _colorsSettled(signal) {
        while (!signal.aborted) {
            const wait = DiceConfig.COLOR_SETTLE - (performance.now() - (this._colorEditAt ?? -Infinity));
            if (wait <= 0 && !this._colorDrag) return;
            await new Promise(resolve => setTimeout(resolve, Math.max(wait, 50)));
        }
    }

    //on a die, the fields its pack or library die ignores are disabled. never on All dice: a save does not read a disabled field
    toggleCustomization(diceType = null) {
        let selector = ".tabAppearance";
        if (diceType) selector += `[data-tab="${diceType}"]`;
        const reached = new Map();
        this._reached ??= new WeakMap();
        const appearance = this._readFormAppearance();
        for (const block of this.element.querySelectorAll(selector)) {
            const reach = this._reach(block.dataset.tab, appearance);
            const fields = new Set([...reach.dice.values()].flatMap(set => [...set]));
            reached.set(block, { fields, library: reach.library });
            this._reached.set(block, { fields, library: reach.library });
            if (block.dataset.tab == "global") continue;
            const locked = new Set(DiceFactory.REACH_FIELDS.filter(field => reach.disable && !fields.has(field)));
            this._lockedFields.set(block, locked);
            for (const field of DiceFactory.REACH_FIELDS) {
                const off = locked.has(field);
                const controls = DiceConfig.COLOR_FIELDS.includes(field) ? `[data-${field}],[data-${field}Selector],[data-clear="${field}"]${field == "labelColor" ? ",[data-readable]" : field == "diceColor" ? ",[data-random]" : ""}` : `[data-${field}]`;
                for (const el of block.querySelectorAll(controls)) if (el.disabled !== off) el.disabled = off;
            }
        }
        this.toggleCustomColors(diceType);
        for (const [block, { fields, library }] of reached) {
            DiceConfig._lockFields(block.querySelector(".dsn-appearance-grid"), fields.size ? null : game.i18n.localize(library ? "DICESONICE.SetByLibraryDie" : "DICESONICE.SetByPack"));
            this._hatchRows(block);
        }
        for (const library of this._libraries()) library.refreshUseFor();
    }

    //fields that change none of the dice shown stay in place, greyed as a whole. inert, not disabled: a save still reads them
    static _lockFields(grid, reason) {
        grid.classList.toggle("dsn-locked", !!reason);
        if (reason) grid.dataset.tooltip = reason;
        else delete grid.dataset.tooltip;
        for (const group of grid.children) group.inert = !!reason;
    }

    static _lockRow(group, reason, keep = null) {
        group.classList.toggle("dsn-locked", !!reason);
        if (reason) group.dataset.tooltip = reason;
        else delete group.dataset.tooltip;
        for (const el of group.querySelectorAll(":scope > label, :scope > .form-fields > *")) el.inert = !!reason && !(keep && el.matches(keep));
    }

    _hatchRows(block) {
        const reach = this._reached?.get(block);
        if (!reach) return;
        const set = game.i18n.localize(reach.library ? "DICESONICE.SetByLibraryDie" : "DICESONICE.SetByPack");
        const theme = game.i18n.localize("DICESONICE.SetByTheme");
        for (const field of DiceFactory.REACH_FIELDS) {
            const control = block.querySelector(`[data-${field}]`);
            const group = control.closest(".form-group");
            let reason = null;
            if (reach.fields.size) reason = !reach.fields.has(field) ? set : control.disabled ? theme : null;
            DiceConfig._lockRow(group, reason, "[data-relief]");
            //the colors left in a field are kept for a return to custom, but they are not the colors of the theme
            group.classList.toggle("dsn-theme-set", reason === theme && DiceConfig.COLOR_FIELDS.includes(field));
        }
    }

    filterSystems(diceType = null) {
        let selector = ".tabAppearance";
        if (diceType) selector += `[data-tab="${diceType}"]`;
        this.element.querySelectorAll(`${selector} [data-system]`).forEach(element => {
            const type = element.dataset.dicetype;
            if (type == "global") return;
            for (const option of element.options) {
                if (option.value && option.value != "standard" && this.diceFactory.systems.has(option.value) && !this.diceFactory.packDie(type, option.value)?.offered)
                    option.disabled = true;
            }
        });
    }

    _reach(tab = this.lastActiveAppearanceTab, appearance = this._readFormAppearance()) {
        const context = this.isRoleMode ? this._buildRoleContext(this.currentRole, appearance) : null;
        const look = type => {
            const slot = this.isRoleMode ? this._resolveRoleLook(this.currentRole, type, appearance, context)
                : { system: appearance[type]?.system || appearance.global?.system, libraryDieId: appearance[type]?.libraryDieId };
            return { system: slot.system || "standard", libraryDieId: slot.libraryDieId || "" };
        };
        const types = tab == "global" ? this._shownDice(appearance) : [tab];
        const dice = new Map(types.map(type => [type, this.diceFactory.lookFields(type, { ...look(type), own: tab == "global" ? appearance[type] : null })]));
        const scope = look(tab);
        return { system: scope.system, dice, library: !!scope.libraryDieId, disable: tab != "global" && (!!scope.libraryDieId || !!this.diceFactory.packDie(tab, scope.system)?.makes) };
    }

    _shownDice(appearance) {
        const extra = this.element.querySelector("[data-showExtraDice]");
        return ShowcaseView.dieTypes(this.diceFactory, {
            showExtraDice: extra ? extra.checked : DsnSettings.CONFIG().showExtraDice,
            dieTypes: this._getRoleDieTypes(this.currentRole),
            ownLook: Object.keys(appearance).filter(type => type !== "global")
        });
    }

    _liftOn(kind, field) {
        if (this._liftAt[kind] === field) return;
        this._liftAt[kind] = field;
        this._refreshLift();
    }

    _refreshLift() {
        const view = this.showcaseView;
        if (!view) return;
        const field = this._liftAt.pointer ?? this._liftAt.focus;
        let lifted = [];
        if (field && this.lastActiveAppearanceTab == "global") {
            const { system, dice } = this._reach("global");
            if ([...dice.keys()].some(type => this.diceFactory.packDie(type, system)?.fixed))
                lifted = [...dice].filter(([, fields]) => fields.has(field)).map(([type]) => type);
        }
        view.raise(lifted);
    }

    static _autoQualityHint(quality) {
        return game.i18n.format("DICESONICE.imageQualityAutoHint", { level: DsnSettings.autoQualityLabel(quality) });
    }

    //"userId:dieId" => {libraryDieId, libraryDieOwner}
    static _parseLibraryDieValue(val) {
        if (!val) return {};
        if (val.includes(":")) {
            const [owner, id] = val.split(":", 2);
            return { libraryDieId: id, libraryDieOwner: owner };
        }
        return { libraryDieId: val };
    }

    getShowcaseAppearance(look = null) {
        let config;
        if (this.isActor || this.isWorldRole) {
            let userConfig = DsnSettings.ALL_CONFIG();
            config = foundry.utils.mergeObject(userConfig, {
                diceSize: 80,
                appearance: {}
            });
        } else {
            const q = (sel) => this.element.querySelector(sel);
            config = {
                diceSize: 80,
                shadowQuality: q("[data-shadowQuality]").value,
                imageQuality: q("[data-imageQuality]").value,
                antialiasing: q("[data-antialiasing]").value,
                bumpMapping: q("[data-bumpMapping]").checked,
                glow: q("[data-glow]").checked,
                sounds: q("[data-sounds]").checked,
                throwingForce: q("[data-throwingForce]").value,
                useHighDPI: q("[data-useHighDPI]").checked,
                advancedGlass: q("[data-advancedGlass]").checked,
                showExtraDice: q("[data-showExtraDice]")?.checked ?? DsnSettings.CONFIG().showExtraDice,
                muteSoundSecretRolls: q("[data-muteSoundSecretRolls]").checked,
                enableFlavorColorset: q("[data-enableFlavorColorset]").checked,
                immersiveDarkness: q("[data-immersiveDarkness]").checked,
                appearance: {}
            };
        }

        let formAppearance = look ?? this._readFormAppearance();
        if (!formAppearance.global) formAppearance = DsnSettings.APPEARANCE(this.lookUser, this.targetActor);
        const parseLibrary = (scope) => {
            const out = {};
            for (const [tab, slot] of Object.entries(scope)) {
                const { libraryDieId, ...rest } = slot;
                out[tab] = { ...rest, ...DiceConfig._parseLibraryDieValue(libraryDieId) };
            }
            return out;
        };
        config.role = this.currentRole;
        config.dieTypes = this._getRoleDieTypes(this.currentRole);
        config.ownLook = Object.keys(formAppearance).filter(type => type !== "global");
        if (this.roleId === "basic") {
            config.appearance = DsnSettings.START_APPEARANCE(game.user, this._prepareRoleScope(formAppearance));
            config.roleContext = DsnSettings.ROLE_CONTEXT();
        } else if (this.isRoleMode) {
            config.appearance = parseLibrary(this._getRoleBuffer("basic"));
            config.roleAppearance = formAppearance;
            config.roleContext = this._buildRoleContext(this.currentRole, formAppearance);
        } else {
            config.appearance = parseLibrary(formAppearance);
            config.roleContext = DsnSettings.ROLE_CONTEXT(this.lookUser, this.targetActor);
        }
        //a die made in the Dice Editor from this look keeps no width nobody set
        DiceConfig._dropInherited(config.appearance);

        config.diceLibrary = DiceLibrary.getLibraryForUser(this.lookUser);
        if (!look) this.currentGlobalAppearance = formAppearance.global;
        return config;
    }

    refreshLibraryDropdown(dieType = null) {
        const selector = dieType
            ? `.tabAppearance[data-tab="${dieType}"]`
            : '.tabAppearance:not([data-tab="global"])';

        this.element.querySelectorAll(selector).forEach(element => {
            const tab = element.dataset.tab;
            const select = element.querySelector("[data-libraryDie]");
            if (!select) return;
            const currentVal = select.value || "";
            const groups = DiceLibrary.buildLibraryDiceGroups(tab, null, currentVal, { worldOnly: this.isWorldRole, user: this.lookUser });
            const text = foundry.utils.escapeHTML;
            let html = `<option value="">${game.i18n.localize("DICESONICE.None")}</option>`;
            for (const group of groups) {
                html += `<optgroup label="${text(group.label)}">`;
                for (const d of group.dice) {
                    const sel = d.value === currentVal ? " selected" : "";
                    html += `<option value="${text(d.value)}"${sel}>${text(d.name)}</option>`;
                }
                html += `</optgroup>`;
            }
            select.innerHTML = html;
        });
    }

    getShowcaseSFX() {
        const formData = this.parseInputs(new foundry.applications.ux.FormDataExtended(this.element).object);
        const own = formData.sfxLine ? DiceConfig._sfxListFromForm(formData.sfxLine) : [];
        return this.isUser ? [...own, ...SFXPacks.lines(this._sfxPackChoices())] : own;
    }

    _testRoll(specialEffects, showsReactions) {
        if (this.noScene) return;
        let config = this.getShowcaseAppearance();
        let denominationList = [];
        const shownTypes = ShowcaseView.dieTypes(this.diceFactory, config);
        const showcaseTypes = new Set(shownTypes);
        const compoundSubTypes = new Set();
        for (const [, places] of Object.entries(COMPOUND_DICE)) {
            if (showcaseTypes.has(places[0].type)) {
                for (let p = 1; p < places.length; p++) {
                    if (!showcaseTypes.has(places[p].type) || !COMPOUND_DICE[parseInt(places[p].type.slice(1))])
                        compoundSubTypes.add(places[p].type);
                }
            }
        }
        shownTypes.forEach((type) => {
            if (!compoundSubTypes.has(type))
                denominationList.push(type);
        });
        new Roll(denominationList.join("+")).evaluate().then(roll => this._throwTest(roll, config, specialEffects, null, showsReactions));
    }

    static _sfxListFromForm(sfxLine) {
        sfxLine = Object.values(sfxLine);
        for (const line of sfxLine) {
            if (Array.isArray(line.diceType)) line.diceType = SFXLine.diceType(line.diceType);
        }
        sfxLine = sfxLine.filter(line => DiceConfig._sfxLineComplete(line));
        for (const line of sfxLine) {
            if (!line.moment || line.moment === "result") delete line.moment;
        }
        //Remove duplicate lines
        let dataArr = sfxLine.map(item => {
            return [JSON.stringify(item), item]
        });
        let mapArr = new Map(dataArr);

        return [...mapArr.values()];
    }

    static _sfxLineComplete(line) {
        if (line.mode === 'advanced')
            return !!line.formula && !!line.specialEffect && SFXFormulaMatcher.validate(line.formula).valid;
        const kept = list => !Array.isArray(list) || list.length > 0;
        return !!line.diceType && kept(line.diceType) && kept(line.roles) && line.onResult != "" && !!line.specialEffect && !Array.isArray(line.specialEffect);
    }

    onApply(event = null) {
        if (event)
            event.preventDefault();
        this._refreshOwnLook();
        this.toggleCustomization("global");
        if (this.noScene || !this.showcaseView) return;
        const config = this.getShowcaseAppearance();
        this._setPreviewDice(config);
        this._refreshLift();
        return this.showcaseView.refresh(config);
    }

    async _onSaveAs() {
        let saves = game.user.getFlag("dice-so-nice", "saves");
        let saveList = new Map();
        if (saves) saveList = new Map(Object.entries(saves));

        foundry.applications.api.DialogV2.wait({
            classes: ["dice-so-nice"],
            window: { title: "DICESONICE.SaveAs" },
            position: { width: 550 },
            content: await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/dialog-saveas.hbs", { saveList: saveList.keys() }),
            buttons: [{ action: "cancel", icon: "fa-solid fa-ban", label: "Cancel", default: true }],
            render: (event, dialog) => {
                const el = dialog.element;
                if (saveList.size) {
                    el.addEventListener("click", (ev) => {
                        if (ev.target.closest("[data-overwrite]")) {
                            let name = el.querySelector("[data-save-list]").value;
                            this.actionSaveAs(name);
                            dialog.close();
                        } else if (ev.target.closest("[data-delete]")) {
                            let name = el.querySelector("[data-save-list]").value;
                            this.actionDeleteSave(name).then(() => {
                                saveList.delete(name);
                                el.querySelector("[data-save-list] option:checked")?.remove();
                                if (!saveList.size) {
                                    const ow = el.querySelector("[data-overwrite]");
                                    const del = el.querySelector("[data-delete]");
                                    if (ow) ow.disabled = true;
                                    if (del) del.disabled = true;
                                }
                            });
                        } else if (ev.target.closest("[data-add-new]")) {
                            let name = el.querySelector("[data-save-name]").value;
                            if (name) {
                                if (saveList.has(name)) {
                                    ui.notifications.error(game.i18n.localize("DICESONICE.SaveAsErrorAlreadyExist"));
                                } else {
                                    this.actionSaveAs(name);
                                    dialog.close();
                                }
                            } else {
                                ui.notifications.error(game.i18n.localize("DICESONICE.SaveAsErrorName"));
                            }
                        }
                    });
                } else {
                    const ow = el.querySelector("[data-overwrite]");
                    const del = el.querySelector("[data-delete]");
                    if (ow) ow.disabled = true;
                    if (del) del.disabled = true;

                    el.addEventListener("click", (ev) => {
                        if (ev.target.closest("[data-add-new]")) {
                            let name = el.querySelector("[data-save-name]").value;
                            if (name) {
                                if (saveList.has(name)) {
                                    ui.notifications.error(game.i18n.localize("DICESONICE.SaveAsErrorAlreadyExist"));
                                } else {
                                    this.actionSaveAs(name);
                                    dialog.close();
                                }
                            } else {
                                ui.notifications.error(game.i18n.localize("DICESONICE.SaveAsErrorName"));
                            }
                        }
                    });
                }
            }
        });
    }

    async _onLoad() {
        let saves = game.user.getFlag("dice-so-nice", "saves");
        let saveList = [];
        if (saves) saveList = new Map(Object.entries(saves));

        foundry.applications.api.DialogV2.wait({
            window: { title: "DICESONICE.Load" },
            position: { width: 550 },
            content: await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/dialog-load.hbs", { saveList: saveList.keys() }),
            buttons: [{
                action: "load", icon: "fa-solid fa-box-open", label: "DICESONICE.Load",
                callback: async (event, button, dialog) => {
                    let name = dialog.element.querySelector("[data-save-list]").value;
                    await this.actionLoadSave(name);
                    this.close();
                }
            }, {
                action: "no", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel", default: true
            }],
            render: (event, dialog) => {
                if (!saveList.size) {
                    const btn = dialog.element.querySelector('[data-button="load"]');
                    if (btn) btn.disabled = true;
                }
            }
        });
    }

    async _onLoadRoleSave() {
        const saves = game.user.getFlag("dice-so-nice", "saves") ?? {};
        const saveList = new Map(Object.entries(saves));

        foundry.applications.api.DialogV2.wait({
            window: { title: "DICESONICE.RoleLoadFromSave" },
            position: { width: 550 },
            content: await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/dialog-load.hbs", { saveList: saveList.keys() }),
            buttons: [{
                action: "load", icon: "fa-solid fa-box-open", label: "DICESONICE.Load",
                callback: async (event, button, dialog) => {
                    const name = dialog.element.querySelector("[data-save-list]").value;
                    await this._loadRoleSave(name, saves[name]);
                }
            }, {
                action: "no", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel", default: true
            }],
            render: (event, dialog) => {
                if (!saveList.size) {
                    const btn = dialog.element.querySelector('[data-button="load"]');
                    if (btn) btn.disabled = true;
                }
            }
        });
    }

    async _loadRoleSave(name, save) {
        if (!save) return;
        const roleScope = save.roleAppearance?.[this.roleId];
        const hasRoleScope = roleScope && !foundry.utils.isEmpty(roleScope);
        const hasBasic = save.appearance && !foundry.utils.isEmpty(save.appearance);
        if (!hasRoleScope && !hasBasic) {
            ui.notifications.warn(game.i18n.format("DICESONICE.RoleLoadNothing", { name }));
            return;
        }

        let source;
        if (hasRoleScope && hasBasic) {
            const choice = await foundry.applications.api.DialogV2.wait({
                window: { title: game.i18n.localize("DICESONICE.RoleLoadFromSave") },
                content: `<p>${game.i18n.format("DICESONICE.RoleLoadWhich", { name, role: this.document.name })}</p>`,
                buttons: [
                    { action: "role", icon: "fa-solid fa-masks-theater", label: game.i18n.format("DICESONICE.RoleLoadRoleChoice", { role: this.document.name }) },
                    { action: "basic", icon: "fa-solid fa-dice-d20", label: "DICESONICE.RoleLoadBasicChoice" },
                    { action: "cancel", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel", default: true }
                ]
            });
            if (choice !== "role" && choice !== "basic") return;
            source = choice === "role" ? roleScope : save.appearance;
        } else {
            source = hasRoleScope ? roleScope : save.appearance;
        }

        const scope = await this._importScopeToWorld(foundry.utils.deepClone(source), save);
        await this._applyLoadedScope(scope);
        ui.notifications.info(game.i18n.format("DICESONICE.loadMessage", { name }));
    }

    //a world scope can only reference world dice, so we copy it
    async _importScopeToWorld(scope, save) {
        for (const data of Object.values(scope)) {
            if (!data?.libraryDieId) continue;
            if (DiceLibrary.isWorldOwner(data.libraryDieOwner)) {
                if (!DiceLibrary.getFromUser(DiceLibrary.WORLD_OWNER, data.libraryDieId)) {
                    delete data.libraryDieId;
                    delete data.libraryDieOwner;
                }
                continue;
            }
            //the save snapshots the library
            const snapshot = Array.isArray(save.diceLibrary) ? save.diceLibrary.find(d => d.id === data.libraryDieId) : null;
            const die = snapshot ?? DiceLibrary.getFromUser(data.libraryDieOwner || game.user.id, data.libraryDieId);
            if (!die) {
                delete data.libraryDieId;
                delete data.libraryDieOwner;
                continue;
            }
            const existing = DiceLibrary.getByNameAndTypeForUser(DiceLibrary.WORLD_OWNER, die.name, die.dieType);
            const copy = existing ?? await DiceLibrary.saveWorldDie({ ...foundry.utils.deepClone(die), id: undefined });
            if (copy) {
                data.libraryDieId = copy.id;
                data.libraryDieOwner = DiceLibrary.WORLD_OWNER;
            } else {
                delete data.libraryDieId;
                delete data.libraryDieOwner;
            }
        }
        return scope;
    }

    async _applyLoadedScope(scope) {
        const role = this.roleId;
        Utils.sanitizeRoleScopes({ [role]: scope });
        const dieTypes = this._getRoleDieTypes(role);
        const buffer = { global: scope.global ?? {} };
        const hidden = {};
        for (const [dieType, slot] of Object.entries(scope)) {
            if (dieType === "global") continue;
            if (dieTypes && !dieTypes.includes(dieType)) hidden[dieType] = slot;
            else buffer[dieType] = slot;
        }
        this._roleHiddenSlots[role] = hidden;
        this._roleBuffers[role] = buffer;
        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        await this._rebuildAppearanceTabs(buffer);
        this.onApply();
        this._resetUndo();
    }

    async _onImport() {
        foundry.applications.api.DialogV2.wait({
            window: { title: "DICESONICE.Import" },
            position: { width: 400 },
            content: await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/dialog-import.hbs"),
            buttons: [{
                action: "import", icon: "fa-solid fa-file-import", label: "DICESONICE.Import",
                callback: async (event, button, dialog) => {
                    const form = dialog.element.querySelector("form");
                    if (!form.data.files.length) return ui.notifications.error(game.i18n.localize("DICESONICE.ImportNoFile"));
                    foundry.utils.readTextFromFile(form.data.files[0]).then(async json => {
                        await this.actionImportFromJSON(json);
                        this.close();
                    });
                },
                default: true
            }, {
                action: "no", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel"
            }]
        });
    }

    async _onGMPush() {
        if (!game.user.isGM) return;

        foundry.applications.api.DialogV2.wait({
            classes: ["dice-so-nice"],
            window: { title: "DICESONICE.GMPushDialogTitle" },
            position: { width: 500 },
            content: await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/dialog-gm-push.hbs"),
            buttons: [{
                action: "push", icon: "fa-solid fa-share-square", label: "DICESONICE.GMPushConfirm",
                callback: async (event, button, dialog) => {
                    const form = dialog.element.querySelector("form");
                    const parts = {
                        appearance: form.elements.appearance.checked,
                        sfxList: form.elements.sfxList.checked,
                        settings: form.elements.settings.checked
                    };
                    if (!parts.appearance && !parts.sfxList && !parts.settings) {
                        ui.notifications.warn(game.i18n.localize("DICESONICE.GMPushNone"));
                        return;
                    }
                    await this.submit({ ownOnly: true });
                    await this.actionGMPushConfig(parts);
                }
            }, {
                action: "cancel", icon: "fa-solid fa-ban", label: "DICESONICE.Cancel", default: true
            }]
        });
    }

    _onCanvasClick(event) {
        let rect = this.canvas.getBoundingClientRect();
        let x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        if (x > 1) x = 1;
        let y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        let pos = { x: x, y: y };
        let dice = this.showcaseView.findShowcaseDie(pos);
        if (dice) this._openDie(this.showcaseView.findRootObject(dice.object).userData);
    }

    onReset() {
        if (this._scope !== this._openerScope) this._leaveLook(this._openerScope);
        this.reset = true;
        this.trayTab.load(true);
        this._roleBuffers = {};
        this._roleHiddenSlots = {};
        this.render();
        this.changeTab(this.hasAppearanceTab ? "general" : "preferences", "dsn-main", { force: true });
    }

    parseInputs(data) {
        var ret = {};
        retloop:
        for (var input in data) {
            var val = data[input];

            var parts = input.split('[');
            var last = ret;

            for (var i in parts) {
                var part = parts[i];
                if (part.substring(part.length - 1) == ']') {
                    part = part.substring(0, part.length - 1);
                }

                if (i == parts.length - 1) {
                    last[part] = val;
                    continue retloop;
                } else if (!last.hasOwnProperty(part)) {
                    last[part] = {};
                }
                last = last[part];
            }
        }
        return ret;
    }

    async _writeOtherLooks() {
        for (const scope of this._scopes.values()) {
            if (scope === this._openerScope || !scope.document.collection?.has(scope.document.id)) continue;
            this._setScope(scope);
            const changed = this._changedRoles();
            if (!changed.length) continue;
            let appearance = null;
            if (changed.includes("basic")) {
                appearance = foundry.utils.deepClone(this._getRoleBuffer("basic"));
                for (const type of this._sameLooksAtSave(appearance)) delete appearance[type];
            }
            if (this.targetActor) await this._updateActorAppearance({ appearance }, { notify: false });
            else await this._writeUserLook({ appearance });
        }
    }

    async _writeUserLook(formData) {
        const user = this.lookUser;
        if (!game.user.isGM || user === game.user) return;
        await this._writeRoleAppearance();
        if (formData.appearance) {
            const { appearance } = this._appearanceFlag(formData, user);
            await user.unsetFlag("dice-so-nice", "appearance");
            await user.setFlag("dice-so-nice", "appearance", appearance);
            await DsnSettings.markSaved(user, { appearance: true });
        }
    }

    _appearanceFlag(formData, user) {
        let scopedAppearance = Object.keys(formData.appearance ?? {});
        let systemsInUse = new Set();
        for (let scope of scopedAppearance) {
            if (formData.appearance[scope].libraryDieId) {
                const parsed = DiceConfig._parseLibraryDieValue(formData.appearance[scope].libraryDieId);
                formData.appearance[scope].libraryDieId = parsed.libraryDieId || "";
                if (parsed.libraryDieOwner) {
                    formData.appearance[scope].libraryDieOwner = parsed.libraryDieOwner;
                } else {
                    delete formData.appearance[scope].libraryDieOwner;
                }
            } else {
                delete formData.appearance[scope].libraryDieId;
                delete formData.appearance[scope].libraryDieOwner;
            }

            if (formData.appearance[scope].colorset != "custom") {
                delete formData.appearance[scope].labelColor;
                delete formData.appearance[scope].diceColor;
                delete formData.appearance[scope].outlineColor;
                delete formData.appearance[scope].edgeColor;
                delete formData.appearance[scope].outlineWidth;
            }

            // filter form system settings based on the system settings to remove helpers and selectors
            systemsInUse.add(formData.appearance[scope].system);
            const system = this.diceFactory.systems.get(formData.appearance[scope].system);
            if (system && system.settings.length > 0) {
                const systemSettingsList = system.settings;
                const systemSettingsIDs = systemSettingsList.map(setting => setting.id);

                //Only keep settings form entries that are in the system settings id list. systemSettings is an object with the ids as keys
                formData.appearance[scope].systemSettings = Object.fromEntries(Object.entries(formData.appearance[scope].systemSettings ?? {}).filter(([key]) => systemSettingsIDs.includes(key)));
            }
            DiceConfig._filterLookSettings(formData.appearance[scope]);
        }

        //system settings won't be merged here because insertValues is false
        //merge on the plain defaults: a die type tab from a package default that the player removed must not come back
        let appearance = foundry.utils.mergeObject(DsnSettings.DEFAULT_APPEARANCE(user), formData.appearance, { insertKeys: true, insertValues: false, applyOperators: true });

        //add back system and material settings, ink, width and library die refs (mergeObject drops them)
        for (let scope of scopedAppearance) {
            if (formData.appearance[scope].systemSettings) {
                appearance[scope].systemSettings = formData.appearance[scope].systemSettings;
            }
            for (const { values } of Object.values(DiceConfig.LOOK_SETTINGS)) {
                if (formData.appearance[scope][values]) appearance[scope][values] = formData.appearance[scope][values];
            }
            for (const field of Object.keys(DiceConfig.UNSET_VALUES)) {
                if (formData.appearance[scope][field] != null) appearance[scope][field] = formData.appearance[scope][field];
            }
            if (formData.appearance[scope].libraryDieId) {
                appearance[scope].libraryDieId = formData.appearance[scope].libraryDieId;
                if (formData.appearance[scope].libraryDieOwner) {
                    appearance[scope].libraryDieOwner = formData.appearance[scope].libraryDieOwner;
                }
            } else {
                delete appearance[scope].libraryDieId;
                delete appearance[scope].libraryDieOwner;
            }
        }

        //a relief that is the inherited one is not saved, so that a look nobody touched is saved as it was
        for (const field of DiceConfig.RELIEF_FIELDS) {
            const lit = appearance.global[field] !== false;
            for (const [scope, slot] of Object.entries(appearance)) {
                if (scope != "global" && (slot[field] ?? lit) === lit) delete slot[field];
            }
            if (lit) delete appearance.global[field];
        }
        DiceConfig._dropInherited(appearance);

        return { appearance, systemsInUse };
    }

    async _updateObject(event, formData, { ownOnly = false } = {}) {
        formData = this.parseInputs(formData.object);
        let withAppearance = !!formData.appearance;

        await Promise.all(this.systemSettingsDialogList.map((dialog) => dialog.close()));
        const formOfOpener = this._scope === this._openerScope;
        if (this.isRoleMode || !formOfOpener) {
            this._roleBuffers[this.currentRole] = this._readFormAppearance();
        } else {
            this._roleBuffers[this.currentRole] = formData.appearance;
        }
        if (this.isWorldRole) {
            return this._updateWorldRoleScope();
        }
        //the other documents first: a reload asked by the opener's settings cannot happen between two writes of one of them
        if (!ownOnly) await this._writeOtherLooks();
        if (this._scope !== this._openerScope) this._setScope(this._openerScope);
        if (withAppearance) {
            formData.appearance = foundry.utils.deepClone(this._getRoleBuffer("basic"));
            const basic = this.isRoleMode || !formOfOpener ? this._getRoleBuffer("basic") : this._readFormAppearance();
            for (const type of this._sameLooksAtSave(basic)) delete formData.appearance[type];
            if (this.isUser) {
                const built = this._scope.built.basic;
                const edited = this._savedForm("basic", basic);
                withAppearance = !this.lookLocked && !!built && built !== edited;
                if (withAppearance) this._scope.built.basic = edited;
            }
        }

        if (this.isActor) {
            return this._updateActorAppearance(formData);
        }

        if (this.reset) {
            return this._clearUserRecord();
        }

        //Remove custom settings if custom isn't selected to prevent losing them in the user save
        let sfxLine = formData.sfxLine;
        if (sfxLine) {
            sfxLine = DiceConfig._sfxListFromForm(sfxLine);
            delete formData.sfxLine;
        }

        const { appearance, systemsInUse } = withAppearance ? this._appearanceFlag(formData, game.user) : { systemsInUse: new Set() };
        let currentSettings = DsnSettings.CONFIG();

        const roleSystemsInUse = await this._writeRoleAppearance();
        for (const system of roleSystemsInUse) systemsInUse.add(system);
        const sfxPacks = SFXPacks.merge(DsnSettings.SFX_PACKS(game.user), this._sfxPackChoices());

        //required
        await game.user.unsetFlag("dice-so-nice", "sfxList");
        await game.user.unsetFlag("dice-so-nice", "sfxPacks");
        if (withAppearance) await game.user.unsetFlag("dice-so-nice", "appearance");
        await game.user.unsetFlag("dice-so-nice", "settings");

        delete formData.appearance;
        let settings = foundry.utils.mergeObject(DsnSettings.CONFIG(), formData, { insertKeys: false, insertValues: false, applyOperators: true });

        //disabled inputs are not submitted and some settings have no field here: keep the saved value
        for (const key of Object.keys(settings))
            if (!(key in formData)) settings[key] = currentSettings[key];
        if (currentSettings.rollingArea) settings.rollingArea = currentSettings.rollingArea;
        Object.assign(settings, this.trayTab.ownOptions());

        await game.user.setFlag('dice-so-nice', 'settings', settings);
        await this.trayTab.save();
        if (this._autoQualityPicked && settings.imageQuality === "auto")
            await game.settings.set("dice-so-nice", "autoQuality", {});
        if (withAppearance) await game.user.setFlag("dice-so-nice", "appearance", appearance);
        await game.user.setFlag("dice-so-nice", "sfxList", [...(sfxLine ?? []), ...this._sfxUnavailable]);
        await game.user.setFlag("dice-so-nice", "sfxPacks", sfxPacks);
        //an object flag is merged: without the appearance part, saved.appearance stays as it is
        await game.user.setFlag("dice-so-nice", "saved", withAppearance ? { appearance: true, sfx: true } : { sfx: true });

        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id });
        DiceSFXManager.init();
        for (let system of systemsInUse) {
            this.diceFactory.systems.get(system)?.loadSettings();
        }
        ui.notifications.info(game.i18n.localize("DICESONICE.saveMessage"));

        let reloadRequired = Utils.RELOAD_REQUIRED_IF_MODIFIED.some(setting => settings[setting] != currentSettings[setting]);

        if (reloadRequired) {
            foundry.applications.settings.SettingsConfig.reloadConfirm();
        } else if (DsnSettings.qualityChanged(settings, currentSettings)) {
            game.dice3d.setQuality(null).then(() => game.dice3d.update(settings));
        } else {
            game.dice3d.update(settings);
        }
    }

    //save after a reset: clear the player's settings so they start from the package defaults again
    async _clearUserRecord() {
        const currentSettings = DsnSettings.CONFIG();
        const savedKeys = Object.keys(game.user.getFlag("dice-so-nice", "settings") ?? {});
        for (const key of ["saved", "sfxList", "sfxPacks", "appearance", "roleAppearance", "settings"])
            await game.user.unsetFlag("dice-so-nice", key);
        //no field in this form for these
        const kept = {};
        if (currentSettings.rollingArea) kept.rollingArea = currentSettings.rollingArea;
        if (currentSettings.protectPersistent) kept.protectPersistent = currentSettings.protectPersistent;
        const tray = this.trayTab.ownOptions();
        for (const key of DsnSettings.TRAY_KEYS)
            if (savedKeys.includes(key) || this.trayTab.changed(key)) kept[key] = tray[key];
        for (const key of DsnSettings.TABLE_OPTIONS)
            if (tray[key] !== null) kept[key] = tray[key];
        if (!foundry.utils.isEmpty(kept))
            await game.user.setFlag("dice-so-nice", "settings", kept);
        await this.trayTab.save();
        await game.settings.set("dice-so-nice", "autoQuality", {});

        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id });
        DiceSFXManager.init();
        for (const system of this.diceFactory.systems.values())
            system.loadSettings();
        ui.notifications.info(game.i18n.localize("DICESONICE.saveMessage"));

        const settings = DsnSettings.CONFIG();
        if (Utils.RELOAD_REQUIRED_IF_MODIFIED.some(setting => settings[setting] != currentSettings[setting])) {
            foundry.applications.settings.SettingsConfig.reloadConfirm();
        } else if (DsnSettings.qualityChanged(settings, currentSettings)) {
            game.dice3d.setQuality(null).then(() => game.dice3d.update(settings));
        } else {
            game.dice3d.update(settings);
        }
    }

    async _updateActorAppearance(formData, { notify = true } = {}) {
        let scopedAppearance = Object.keys(formData.appearance ?? {});
        for (let scope of scopedAppearance) {
            if (formData.appearance[scope].libraryDieId) {
                const parsed = DiceConfig._parseLibraryDieValue(formData.appearance[scope].libraryDieId);
                formData.appearance[scope].libraryDieId = parsed.libraryDieId || "";
                formData.appearance[scope].libraryDieOwner = parsed.libraryDieOwner || this.lookUser.id;
            } else {
                delete formData.appearance[scope].libraryDieId;
                delete formData.appearance[scope].libraryDieOwner;
            }

            if (formData.appearance[scope].colorset != "custom") {
                delete formData.appearance[scope].labelColor;
                delete formData.appearance[scope].diceColor;
                delete formData.appearance[scope].outlineColor;
                delete formData.appearance[scope].edgeColor;
                delete formData.appearance[scope].outlineWidth;
            }

            const system = this.diceFactory.systems.get(formData.appearance[scope].system);
            if (system && system.settings.length > 0) {
                const systemSettingsIDs = system.settings.map(s => s.id);
                formData.appearance[scope].systemSettings = Object.fromEntries(
                    Object.entries(formData.appearance[scope].systemSettings ?? {}).filter(([key]) => systemSettingsIDs.includes(key))
                );
            }
            DiceConfig._filterLookSettings(formData.appearance[scope]);
        }
        //the look of a character is merged over the look of the player
        if (formData.appearance) DiceConfig._dropInherited(formData.appearance, DsnSettings.APPEARANCE(this.lookUser, null, { global: DsnSettings.WORLD_APPEARANCE().global }));

        await this._writeRoleAppearance();

        if (formData.appearance) {
            await this.lookDocument.unsetFlag("dice-so-nice", "appearance");
            await this.lookDocument.setFlag("dice-so-nice", "appearance", formData.appearance);
        }

        const uuid = this.lookDocument.uuid;
        if (game.user.isGM) {
            let preloadList = game.settings.get("dice-so-nice", "documentsForPreload");
            if (!preloadList.includes(uuid)) {
                preloadList = [...preloadList, uuid];
                await game.settings.set("dice-so-nice", "documentsForPreload", preloadList);
            }
        }

        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id, document: uuid });
        if (notify) ui.notifications.info(game.i18n.localize("DICESONICE.saveMessage"));
    }

    async _updateWorldRoleScope() {
        const scope = this._prepareRoleScope(this._roleBuffers[this.roleId], { role: this.roleId });
        await this.document.setFlag("dice-so-nice", "roleAppearance", { [this.roleId]: scope });

        DiceLibrary.preloadAssets();
        this.diceFactory.preloadPresets(false);

        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id, role: this.roleId });
        ui.notifications.info(game.i18n.localize("DICESONICE.saveMessage"));
    }

    static async _onResetActor() {
        if (!this.isActor) return;

        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: game.i18n.localize("DICESONICE.Reset") },
            content: game.i18n.localize("DICESONICE.ResetActorConfirm")
        });
        if (!confirmed) return;

        await this.document.unsetFlag("dice-so-nice", "roleAppearance");
        await this.document.unsetFlag("dice-so-nice", "appearance");

        const uuid = this.document.uuid;
        if (game.user.isGM) {
            let preloadList = game.settings.get("dice-so-nice", "documentsForPreload");
            preloadList = preloadList.filter(u => u !== uuid);
            await game.settings.set("dice-so-nice", "documentsForPreload", preloadList);
        }

        game.socket.emit("module.dice-so-nice", { type: "update", user: game.user.id, document: uuid });
        this.close();
    }

    //d1000 and d10000 have too many faces to list
    _prepareSFXChoices() {
        const standard = this.diceFactory.systems.get("standard");
        const hidden = this.diceFactory.getHiddenDieTypes();
        this.sfxDice = {
            types: [...standard.dice.keys()].filter(type => !hidden.has(type)),
            roles: this.diceFactory.getRoles().map(role => ({ id: role.id, name: game.i18n.localize(role.label ?? "") || role.id })),
            triggers: DiceSFXManager.EXTRA_TRIGGER_TYPE.map(trigger => ({ id: trigger.id, name: trigger.name }))
        };
        const unlisted = new Set(Object.entries(COMPOUND_DICE).filter(([faces]) => parseInt(faces) > 100).map(([, places]) => places[0].type));
        this.sfxFaces = {};
        for (const type of this.sfxDice.types) {
            if (unlisted.has(type)) continue;
            const preset = standard.dice.get(type);
            const termClass = Object.values(CONFIG.Dice.terms).find(term => term.name == preset.term) || foundry.dice.terms.Die;
            const term = new termClass({});
            const values = type == "d100" ? Array.from({ length: 100 }, (_, i) => i + 1) : preset.values;
            this.sfxFaces[type] = values.map(value => ({ id: String(value), name: String(term.getResultLabel({ result: value })) }));
        }
        this.sfxSpecialResults = [
            { id: "*", name: game.i18n.localize("DICESONICE.sfxAnyResult") },
            { id: "max", name: game.i18n.localize("DICESONICE.sfxHighestFace") },
            { id: "min", name: game.i18n.localize("DICESONICE.sfxLowestFace") }
        ];
        this.sfxModifiers = [
            { id: "kh", name: "Keep Highest / Advantage" },
            { id: "kl", name: "Keep Lowest / Disadvantage" },
            { id: "dh", name: "Drop Highest" },
            { id: "dl", name: "Drop Lowest" },
            { id: "cs", name: "Counting Success" },
            { id: "cf", name: "Counting Failure" },
            { id: "x", name: "Exploded" },
            { id: "r", name: "Rerolled" }
        ];
        this.sfxModifierIds = new Set(this.sfxModifiers.map(modifier => modifier.id));
        this.sfxMomentList = Object.entries(DiceConfig.SFX_MOMENTS).map(([id, name]) => ({ id, name: game.i18n.localize(name) }));
    }

    _sfxFacesOf(selection) {
        if (selection.trigger || selection.types === "all" || selection.types.size !== 1) return null;
        return this.sfxFaces[[...selection.types][0]] ?? null;
    }

    static _faceText(face) {
        return face.name === face.id ? face.id : `${face.name} (${face.id})`;
    }

    //a saved result that the list does not have (a package line on "*" with a number) is added, or a save would drop it
    _sfxResultData(selection, selected, saved = false) {
        const chosen = new Set(selected);
        const option = (value, text, more = {}) => ({ text, value, selected: chosen.has(value), ...more });
        const data = [];
        if (selection.trigger) {
            for (const result of DiceSFXManager.EXTRA_TRIGGER_RESULTS[selection.trigger] ?? []) data.push(option(String(result.id), String(result.name)));
        } else {
            for (const result of this.sfxSpecialResults) data.push(option(result.id, result.name));
            const faces = this._sfxFacesOf(selection);
            if (faces) data.push({
                label: game.i18n.localize("DICESONICE.sfxFaces"),
                selectAll: true,
                selectAllText: game.i18n.localize(faces.every(face => chosen.has(face.id)) ? "DICESONICE.DeselectAll" : "DICESONICE.SelectAll"),
                options: faces.map(face => option(face.id, DiceConfig._faceText(face)))
            });
            this.sfxModifiers.forEach((modifier, index) => data.push(option(modifier.id, `${modifier.name} (${modifier.id})`, index ? {} : { class: "dsn-sfx-split" })));
        }
        if (saved) {
            const listed = new Set(data.flatMap(entry => entry.options ?? [entry]).map(entry => entry.value));
            for (const value of chosen)
                if (!listed.has(value)) data.push(option(value, this.sfxSpecialResults.find(result => result.id === value)?.name ?? value));
        }
        return data;
    }

    //slim select writes the same text on the select all of a group, even once every face is ticked
    static _sfxFacesAction(instance) {
        for (const action of instance.render.content.list.querySelectorAll(".ss-selectall"))
            action.firstElementChild.textContent = game.i18n.localize(action.classList.contains("ss-selected") ? "DICESONICE.DeselectAll" : "DICESONICE.SelectAll");
    }

    _sfxFormulaRolesHint() {
        const roles = game.dice3d?.DiceFactory?.getRoles?.().map(role => role.id) ?? [];
        return game.i18n.format("DICESONICE.sfxFormulaRolesHint", { roles: roles.join(", ") });
    }

    //slim select opens its list in the page, outside the window, and puts the class of the select on it too
    _initSlimSelects() {
        for (const selectEl of this.element.querySelectorAll("[data-sfx-result]")) {
            if (this.slimSelectInstances.has(selectEl)) continue;
            const sfxLine = selectEl.closest(".sfx-line");
            const currentSelected = Array.from(selectEl.selectedOptions).map(o => o.value);
            let before = currentSelected;
            const instance = new SlimSelect({
                select: selectEl,
                settings: {
                    showSearch: false,
                    closeOnSelect: false,
                    allowDeselect: true,
                    contentLocation: selectEl.ownerDocument.body,
                    placeholderText: game.i18n.localize("DICESONICE.sfxSummaryNoResult")
                },
                events: {
                    afterChange: () => {
                        const values = instance.getSelected();
                        if (values.includes("*") && values.length > 1) instance.setSelected(before.includes("*") ? values.filter(value => value !== "*") : ["*"], false);
                        before = instance.getSelected();
                        DiceConfig._sfxFacesAction(instance);
                        this.setPosition();
                    }
                }
            });
            instance.setData(this._sfxResultData(this._sfxSelectionOf(sfxLine), currentSelected, true));
            this.slimSelectInstances.set(selectEl, instance);
        }
    }

    _destroySlimSelects() {
        for (const [selectEl, instance] of this.slimSelectInstances) {
            instance.destroy();
        }
        this.slimSelectInstances.clear();
    }

    _sfxSelectionOf(sfxLine) {
        return SFXLine.selection(this._sfxDiceKeys(sfxLine.querySelector("[data-sfx-dice]")));
    }

    _sfxDiceKeys(holder) {
        const list = select => [...select.options].map(option => option.value);
        const roles = holder.querySelector("[data-sfx-roles]");
        return { diceType: SFXLine.diceType(list(holder.querySelector("[data-sfx-dicetype]"))), roles: roles.disabled ? undefined : list(roles) };
    }

    _sfxWriteDice(holder, keys) {
        const options = list => list.map(value => new Option("", value, true, true));
        holder.querySelector("[data-sfx-dicetype]").replaceChildren(...options([keys.diceType].flat()));
        const roles = holder.querySelector("[data-sfx-roles]");
        roles.disabled = !keys.roles;
        roles.replaceChildren(...options(keys.roles ?? []));
    }

    _attachDiceSelectors(root = this.element) {
        for (const holder of root.querySelectorAll("[data-sfx-dice]")) {
            if (DiceSelector.of(holder)) continue;
            const sfxLine = holder.closest(".sfx-line");
            const results = () => sfxLine.querySelector("[data-sfx-result]");
            const value = SFXLine.selection(this._sfxDiceKeys(holder));
            if (value.trigger) value.types = "all";
            let held = [];
            new DiceSelector(holder, {
                ...this.sfxDice,
                value,
                id: holder.dataset.sfxDice,
                label: sfxLine.querySelector(`label[for="${holder.dataset.sfxDice}"]`)?.textContent.trim() ?? "",
                onOpen: () => held = [...results().selectedOptions].map(option => option.value),
                onChange: selection => {
                    this._sfxWriteDice(holder, SFXLine.keys(selection));
                    this.slimSelectInstances.get(results())?.setData(this._sfxResultData(selection, held));
                    this._sfxRefreshSummary(sfxLine);
                }
            });
        }
    }

    _sfxRefreshMoment(sfxLine) {
        const effect = sfxLine.querySelector("[data-sfx-specialeffect]").value;
        const sfxClass = DiceSFXManager.SFX_MODE_CLASS[effect];
        const choice = !!sfxClass?.momentChoice;
        const select = sfxLine.querySelector("[data-sfx-moment]");
        select.disabled = !choice;
        if (choice) {
            for (const option of select.options) option.hidden = option.disabled = !sfxClass.moments.includes(option.value);
            if (select.selectedOptions[0]?.disabled) select.value = DiceSFXManager.momentsOf({ specialEffect: effect })[0];
        }
        select.classList.toggle("dsn-hidden", !choice);
        const text = sfxLine.querySelector("[data-sfx-moment-text]");
        text.classList.toggle("dsn-hidden", choice);
        text.textContent = sfxClass && !choice ? this._sfxMomentsText(effect) : "";
        sfxLine.querySelector("[data-sfx-moment-label]").classList.toggle("sfx-label-empty", !sfxClass);
    }

    _sfxMomentsText(effect, moment) {
        return game.i18n.getListFormatter().format(DiceSFXManager.momentsOf({ specialEffect: effect, moment }).map(moment => game.i18n.localize(DiceConfig.SFX_MOMENTS[moment] ?? moment)));
    }

    _sfxToggleToAdvanced(sfxLine) {
        const { types, roles, trigger } = this._sfxSelectionOf(sfxLine);
        const one = kept => kept !== "all" && kept.size === 1 ? [...kept][0] : null;
        let formula = "";
        if (!trigger) {
            const die = (one(types) ?? "d*") + (one(roles) ? "[" + one(roles) + "]" : "");
            const selected = Array.from(sfxLine.querySelector("[data-sfx-result]").selectedOptions).map(o => o.value);
            const numericResults = selected.filter(v => !this.sfxModifierIds.has(v));

            if (selected.includes("kh") || selected.includes("kl") || selected.includes("dh") || selected.includes("dl")) {
                const mod = selected.find(v => ["kh", "kl", "dh", "dl"].includes(v));
                formula = '!discarded(' + die + mod + ')';
            } else if (selected.includes("cs")) {
                formula = 'success(' + die + 'cs)';
            } else if (selected.includes("cf")) {
                formula = 'failure(' + die + 'cf)';
            } else if (selected.includes("x")) {
                formula = 'exploded(' + die + ')';
            } else if (selected.includes("r")) {
                formula = 'rerolled(' + die + ')';
            } else {
                formula = die;
                if (numericResults.length > 0 && !selected.includes("*")) {
                    formula += ' == ' + numericResults.join(',');
                }
            }
        }

        this._sfxRebuildEditor(sfxLine, { mode: "advanced", formula });
    }

    async _sfxToggleToBasic(sfxLine) {
        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: { title: game.i18n.localize("DICESONICE.sfxModeConfirmTitle") },
            content: `<p>${game.i18n.localize("DICESONICE.sfxModeConfirmContent")}</p>`
        });
        if (!confirmed) return;
        this._sfxRebuildEditor(sfxLine, { mode: "basic", diceType: "*", onResult: ["*"] });
    }

    //only the fields are replaced: the line keeps its options, which can be in an open Options dialog
    async _sfxRebuildEditor(sfxLine, sfx) {
        const ID = sfxLine.querySelector("[data-sfx-mode-input]").name.match(/\[(\d+)\]/)[1];
        sfx.moment = sfxLine.querySelector("[data-sfx-moment]").value;
        sfx.specialEffect = sfxLine.querySelector("[data-sfx-specialeffect]").value;
        const html = await foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/partial-sfx.hbs", this._sfxLineData(sfx, ID));
        const template = document.createElement("template");
        template.innerHTML = html;

        const resultSelect = sfxLine.querySelector("[data-sfx-result]");
        if (resultSelect && this.slimSelectInstances.has(resultSelect)) {
            this.slimSelectInstances.get(resultSelect).destroy();
            this.slimSelectInstances.delete(resultSelect);
        }
        PicturePicker.of(sfxLine.querySelector("[data-sfx-specialeffect]"))?.close();
        DiceSelector.of(sfxLine.querySelector("[data-sfx-dice]"))?.close();
        sfxLine.querySelector(".sfx-editor").replaceWith(template.content.querySelector(".sfx-editor"));
        sfxLine.dataset.sfxMode = sfx.mode;
        sfxLine.querySelector("[data-sfx-mode-input]").value = sfx.mode;

        this._attachDiceSelectors(sfxLine);
        this._initSlimSelects();
        this._attachEffectPickers(sfxLine);
        this._sfxRefreshMoment(sfxLine);
        sfxLine.querySelector("[data-sfx-formula]")?.dispatchEvent(new Event("input", { bubbles: true }));
        this._sfxRefreshSummary(sfxLine);
        this.setPosition();
        sfxLine.querySelector("[data-sfx-mode-toggle]").focus();
    }

    _sfxLineData(sfx, id) {
        const isAdvanced = sfx.mode === "advanced";
        const roles = Array.isArray(sfx.roles) ? sfx.roles : sfx.role ? [sfx.role] : null;
        return {
            id,
            uid: `dsn-sfx-${foundry.utils.randomID()}`,
            isAdvanced,
            formula: isAdvanced ? (sfx.formula || "") : "",
            diceType: [sfx.diceType ?? []].flat(),
            roles: roles ?? [],
            noRoles: !roles,
            onResult: [sfx.onResult ?? []].flat(),
            moment: sfx.moment ?? "result",
            momentList: this.sfxMomentList,
            specialEffect: sfx.specialEffect,
            noEffect: sfx.specialEffect ? undefined : "",
            specialEffectsMode: Utils.prepareSFXList(),
            formulaRolesHint: this._sfxFormulaRolesHint()
        };
    }

    _sfxOpenLine(sfxLine) {
        for (const line of this.element.querySelectorAll(".sfx-line.open"))
            if (line !== sfxLine) this._sfxCloseLine(line);
        sfxLine.classList.add("open");
        sfxLine.querySelector("[data-sfx-summary]").setAttribute("aria-expanded", "true");
        this.setPosition();
        sfxLine.scrollIntoView({ block: "nearest" });
        (DiceSelector.of(sfxLine.querySelector("[data-sfx-dice]"))?.button ?? sfxLine.querySelector("[data-sfx-formula]"))?.focus({ preventScroll: true });
    }

    _sfxCloseLine(sfxLine) {
        DiceSelector.of(sfxLine.querySelector("[data-sfx-dice]"))?.close();
        sfxLine.classList.remove("open");
        sfxLine.querySelector("[data-sfx-summary]").setAttribute("aria-expanded", "false");
        this.setPosition();
    }

    //the words come from the translation so a language can put them in its own order
    _sfxRefreshSummary(sfxLine) {
        const field = name => sfxLine.querySelector(`[data-sfx-${name}]`);
        const escape = foundry.utils.escapeHTML;
        const summary = sfxLine.querySelector("[data-sfx-summary]");
        const advanced = sfxLine.dataset.sfxMode === "advanced";
        const results = advanced ? [] : [...field("result").selectedOptions].map(option => option.value);
        let dice;
        if (advanced) {
            const formula = field("formula").value.trim();
            if (!formula) {
                dice = `<em>${game.i18n.localize("DICESONICE.sfxSummaryNoFormula")}</em>`;
            } else {
                const invalid = !SFXFormulaMatcher.validate(formula).valid;
                dice = game.i18n.format("DICESONICE.sfxSummaryFormula", { formula: `<code${invalid ? ' class="sfx-formula-invalid"' : ""}>${escape(formula)}</code>` });
            }
        } else {
            const selection = this._sfxSelectionOf(sfxLine);
            const reading = DiceSelector.reading(selection, this.sfxDice);
            const names = results.map(value => this._sfxResultLabel(selection, value));
            dice = game.i18n.format("DICESONICE.sfxSummaryDice", {
                dice: reading.none ? `<em>${escape(reading.text)}</em>` : `<strong${reading.tooltip ? ` data-tooltip="${escape(reading.tooltip)}"` : ""}>${escape(reading.text)}</strong>`,
                results: names.length
                    ? `<span class="sfx-summary-value">${escape(game.i18n.getListFormatter({ type: "disjunction" }).format(names))}</span>`
                    : `<em>${game.i18n.localize("DICESONICE.sfxSummaryNoResult")}</em>`
            });
        }
        const forAll = escape(game.i18n.localize("DICESONICE.sfxForAllPlayers"));
        const global = sfxLine.querySelector('[data-sfx-hidden-options] input[name$="[isGlobal]"]')?.checked ? `<i class="fa-solid fa-globe sfx-summary-global" data-tooltip="${forAll}" aria-label="${forAll}"></i>` : "";
        summary.querySelector("[data-sfx-summary-dice]").innerHTML = global + dice;
        const effect = field("specialeffect");
        const sfxClass = DiceSFXManager.SFX_MODE_CLASS[effect.value];
        const chosen = sfxClass?.momentChoice ? field("moment").value : null;
        const moment = summary.querySelector("[data-sfx-summary-moment]");
        moment.textContent = !sfxClass ? "" : chosen ? field("moment").selectedOptions[0]?.textContent.trim() ?? "" : this._sfxMomentsText(effect.value);
        moment.classList.toggle("sfx-summary-default", !chosen || chosen === "result");
        summary.querySelector("[data-sfx-summary-effect]").innerHTML = sfxClass ? escape(effect.selectedOptions[0]?.textContent.trim() ?? "") : `<em>${game.i18n.localize("DICESONICE.sfxSummaryNoEffect")}</em>`;
        sfxLine.querySelector("[data-sfx-try]").classList.toggle("dsn-hidden", !DiceConfig._sfxLineComplete({
            mode: sfxLine.dataset.sfxMode,
            formula: field("formula")?.value,
            ...(advanced ? {} : this._sfxDiceKeys(field("dice"))),
            onResult: results,
            specialEffect: effect.value
        }));
    }

    _attachEffectPickers(root = this.element) {
        for (const select of root.querySelectorAll("[data-sfx-specialeffect]")) {
            if (PicturePicker.of(select)) continue;
            const picker = new PicturePicker(select, {
                picture: entry => DiceConfig._effectPicture(entry.value),
                entries: () => this._effectEntries(select),
                across: () => select.closest(".dsn-sfx-section"),
                shown: () => select.value ? null : { label: "", picture: DiceConfig._effectPicture("") }
            });
            const label = select.closest(".sfx-editor").querySelector(`label[for="${select.id}"]`);
            label.htmlFor = picker.button.id;
            picker.label = label.textContent.trim();
        }
    }

    _effectEntries(select) {
        const moments = Object.keys(DiceConfig.SFX_MOMENTS);
        const parts = [...Object.values(DiceConfig.SFX_MOMENTS), "DICESONICE.sfxMomentChosen"].map(name => game.i18n.localize(name));
        const groups = [];
        const ranked = PicturePicker.selectEntries(select).filter(entry => entry.value !== "").map((entry, index) => {
            const first = DiceSFXManager.momentsOf({ specialEffect: entry.value })[0];
            const rank = DiceSFXManager.SFX_MODE_CLASS[entry.value]?.momentChoice ? moments.length : moments.indexOf(moments.includes(first) ? first : "result");
            if (entry.group !== null && !groups.includes(entry.group)) groups.push(entry.group);
            return { entry: { ...entry, part: parts[rank] }, rank, index };
        });
        const group = entry => entry.group === null ? -1 : groups.indexOf(entry.group);
        return ranked.sort((a, b) => a.rank - b.rank || group(a.entry) - group(b.entry) || a.index - b.index).map(item => item.entry);
    }

    static _effectPicture(id) {
        const picture = DiceSFXManager.SFX_MODE_CLASS[id]?.picture;
        return picture ? { url: picture } : { sign: "fa-solid fa-wand-magic-sparkles" };
    }

    static _sfxPackPicture(id) {
        const picture = SFXPacks.packs.get(id)?.picture;
        return picture ? { url: picture } : { sign: "fa-solid fa-wand-magic-sparkles" };
    }

    _sfxOptionsDialog(fields, onClose) {
        const open = this.sfxDialogList.find(dialog => dialog.element.contains(fields));
        if (open) return open.bringToFront();
        const home = fields.parentElement;
        foundry.applications.api.DialogV2.wait({
            classes: ["dice-so-nice"],
            window: { title: "DICESONICE.Options", contentClasses: ["standard-form"] },
            position: { width: 680 },
            content: `<form class="standard-form" autocomplete="off" onsubmit="event.preventDefault();"></form>`,
            buttons: [{ action: "ok", icon: "fa-solid fa-check-circle", label: "OK", default: true }],
            render: (event, dialog) => {
                dialog.element.querySelector(".dialog-content").append(fields);
                this.activateDialogFilePicker(fields);
                this.sfxDialogList.push(dialog);
            },
            close: (event, dialog) => {
                home.append(fields);
                this.sfxDialogList = this.sfxDialogList.filter(d => dialog.appId != d.appId);
                onClose();
            }
        });
    }

    _sfxPackEntries() {
        const on = new Set([...this.element?.querySelectorAll("[data-sfx-pack]") ?? []].map(block => block.dataset.sfxPack));
        return SFXPacks.entries().filter(entry => SFXPacks.playable(SFXPacks.packs.get(entry.value)).length).map(entry => ({ ...entry, disabled: on.has(entry.value) }));
    }

    _attachPackPicker() {
        const select = this.element.querySelector("[data-sfx-pack-add]");
        if (PicturePicker.of(select)) return;
        const picker = new PicturePicker(select, {
            picture: entry => DiceConfig._sfxPackPicture(entry.value),
            entries: () => this._sfxPackEntries(),
            shown: () => ({ label: game.i18n.localize("DICESONICE.sfxPackAdd"), picture: { sign: "fa-solid fa-plus" } })
        });
        picker.label = game.i18n.localize("DICESONICE.sfxPacks");
    }

    _sfxRenderPack(entry) {
        const pack = SFXPacks.packs.get(entry.id);
        const escape = foundry.utils.escapeHTML;
        const off = new Set((entry.lines ?? []).filter(choice => choice.off).map(choice => choice.id));
        const lines = SFXPacks.playable(pack).map(line => {
            let dice;
            if (line.mode === "advanced") {
                dice = game.i18n.format("DICESONICE.sfxSummaryFormula", { formula: `<code>${escape(line.formula ?? "")}</code>` });
            } else {
                const selection = SFXLine.selection(line);
                const reading = DiceSelector.reading(selection, this.sfxDice);
                const names = [line.onResult ?? []].flat().map(value => this._sfxResultLabel(selection, String(value)));
                dice = game.i18n.format("DICESONICE.sfxSummaryDice", {
                    dice: SFXPacks.customizable(line) ? `<span class="dsn-sfx-pack-dice" data-sfx-pack-dice></span>`
                        : `<strong class="dsn-sfx-pack-fixed"${reading.tooltip ? ` data-tooltip="${escape(reading.tooltip)}"` : ""}>${escape(reading.text)}</strong>`,
                    results: `<span class="sfx-summary-value">${escape(game.i18n.getListFormatter({ type: "disjunction" }).format(names))}</span>`
                });
            }
            return { dice, moment: this._sfxMomentsText(line.specialEffect, line.moment), effect: game.i18n.localize(DiceSFXManager.SFX_MODE_LIST[line.specialEffect]), on: !off.has(line.id) };
        });
        let source = null;
        if (pack.package === game.system.id) source = game.i18n.format("DICESONICE.sfxPackSystem", { system: game.system.title });
        else if (pack.package && pack.package !== "dice-so-nice") source = SFXPacks.packageTitle(pack.package);
        return foundry.applications.handlebars.renderTemplate("modules/dice-so-nice/templates/partial-sfx-pack.hbs", {
            id: pack.id,
            uid: `dsn-sfx-pack-${foundry.utils.randomID()}`,
            name: game.i18n.localize(pack.name),
            source,
            lines,
            isGM: game.user.isGM,
            isGlobal: !!entry.options?.isGlobal,
            muteSound: !!entry.options?.muteSound
        });
    }

    _attachPack(block, entry) {
        PicturePicker.fill(block.querySelector(".dsn-sfx-pack-row .dsn-picker-picture"), DiceConfig._sfxPackPicture(entry.id));
        this._sfxPackFields.set(block, block.querySelector("[data-sfx-pack-fields]"));
        const packLines = SFXPacks.playable(SFXPacks.packs.get(entry.id));
        const chosen = new Map((entry.lines ?? []).map(choice => [choice.id, choice]));
        for (const holder of block.querySelectorAll("[data-sfx-pack-dice]")) {
            const choice = chosen.get(packLines[Number(holder.closest("[data-sfx-pack-line]").dataset.sfxPackLine)].id);
            new DiceSelector(holder, {
                types: this.sfxDice.types,
                roles: this.sfxDice.roles,
                value: { ...SFXLine.selection({ diceType: choice?.diceType ?? "*", roles: choice?.roles }), trigger: null },
                label: game.i18n.localize("DICESONICE.sfxDice"),
                onChange: () => this._sfxRefreshPack(block)
            });
        }
        this._sfxRefreshPack(block);
    }

    _sfxPackEntry(block) {
        const id = block.dataset.sfxPack;
        const packLines = SFXPacks.playable(SFXPacks.packs.get(id));
        const lines = [];
        for (const line of block.querySelectorAll("[data-sfx-pack-line]")) {
            const choice = { id: packLines[Number(line.dataset.sfxPackLine)].id };
            if (!line.querySelector("[data-sfx-pack-tick]").checked) choice.off = true;
            const dice = DiceSelector.of(line.querySelector("[data-sfx-pack-dice]"))?.value;
            if (dice && dice.types !== "all") choice.diceType = SFXLine.diceType([...dice.types]);
            if (dice && dice.roles !== "all") choice.roles = [...dice.roles];
            if (Object.keys(choice).length > 1) lines.push(choice);
        }
        const option = name => !!this._sfxPackFields.get(block).querySelector(`[data-sfx-pack-option="${name}"]`)?.checked;
        return { id, on: true, lines, options: { muteSound: option("muteSound"), isGlobal: option("isGlobal") } };
    }

    _sfxPackChoices() {
        const stored = new Map(this._sfxPacksStored.map(entry => [entry.id, entry]));
        const shown = new Map([...this.element.querySelectorAll("[data-sfx-pack]")].map(block => {
            const entry = this._sfxPackEntry(block);
            if (!this._sfxPacksAdded.has(entry.id)) {
                const rows = new Set(SFXPacks.playable(SFXPacks.packs.get(entry.id)).map(line => line.id));
                entry.lines.push(...(stored.get(entry.id)?.lines ?? []).filter(choice => !rows.has(choice.id)));
            }
            return [entry.id, entry];
        }));
        const choices = [];
        for (const entry of this._sfxPacksStored) {
            if (!SFXPacks.packs.has(entry.id) || this._sfxPacksAdded.has(entry.id)) continue;
            choices.push(shown.get(entry.id) ?? (this._sfxPacksRemoved.has(entry.id) ? { id: entry.id, on: false } : entry));
        }
        const listed = new Set(choices.map(entry => entry.id));
        for (const [id, entry] of shown) {
            const asItComes = SFXPacks.packs.get(id).enabledByDefault && !this._sfxPacksAdded.has(id) && !entry.lines.length && !entry.options.muteSound && !entry.options.isGlobal;
            if (!listed.has(id) && !asItComes) choices.push(entry);
        }
        for (const id of this._sfxPacksRemoved) if (!listed.has(id)) choices.push({ id, on: false });
        return choices;
    }

    _sfxRefreshPack(block) {
        const entry = this._sfxPackEntry(block);
        for (const line of block.querySelectorAll("[data-sfx-pack-line]")) line.classList.toggle("dsn-sfx-pack-off", !line.querySelector("[data-sfx-pack-tick]").checked);
        for (const shown of block.querySelectorAll("[data-sfx-pack-customized], [data-sfx-pack-reset]")) shown.hidden = !entry.lines.length;
        block.querySelector("[data-sfx-pack-global]").hidden = !entry.options.isGlobal;
    }

    _sfxTogglePack(block, open = !block.classList.contains("open")) {
        if (!open) for (const holder of block.querySelectorAll("[data-sfx-pack-dice]")) DiceSelector.of(holder).close();
        block.classList.toggle("open", open);
        block.querySelector("[data-sfx-pack-fold]").setAttribute("aria-expanded", String(open));
    }

    async _sfxAddPack(id) {
        this._sfxPacksRemoved.delete(id);
        this._sfxPacksAdded.add(id);
        for (const block of this.element.querySelectorAll("[data-sfx-pack].open")) this._sfxTogglePack(block, false);
        const list = this.element.querySelector("[data-sfx-pack-list]");
        list.insertAdjacentHTML("beforeend", await this._sfxRenderPack({ id }));
        const block = list.lastElementChild;
        this._attachPack(block, { id });
        this._sfxTogglePack(block, true);
        block.scrollIntoView({ block: "nearest" });
        block.querySelector("[data-sfx-pack-fold]").focus({ preventScroll: true });
    }

    _sfxRemovePack(block) {
        const fields = this._sfxPackFields.get(block);
        for (const dialog of this.sfxDialogList) if (dialog.element.contains(fields)) dialog.close();
        this._sfxTogglePack(block, false);
        const focused = block.contains(document.activeElement);
        this._sfxPacksRemoved.add(block.dataset.sfxPack);
        block.remove();
        if (focused) PicturePicker.of(this.element.querySelector("[data-sfx-pack-add]")).button.focus();
    }

    _sfxResetPack(block) {
        for (const tick of block.querySelectorAll("[data-sfx-pack-tick]")) tick.checked = true;
        for (const holder of block.querySelectorAll("[data-sfx-pack-dice]")) DiceSelector.of(holder).value = { types: "all", roles: "all", trigger: null };
        this._sfxRefreshPack(block);
        block.querySelector("[data-sfx-pack-fold]").focus();
    }

    _sfxMaterialLooks() {
        if (!this.hasAppearanceTab || !this.element.querySelector(".tabAppearance")) return [];
        const looks = [];
        const add = (role, type, id, values) => {
            const material = DiceMaterial.materials.get(id);
            if (material?.reactions.length) looks.push({ role, type, material, on: values?.reactions !== false });
        };
        const roles = [...(this.lookLocked ? [] : ["basic"]), ...DsnSettings.customizableRoles().map(role => role.id)];
        for (const role of roles) {
            if (role === this.currentRole) {
                const blocks = [...this.element.querySelectorAll(".tabAppearance")];
                const same = new Set(this._sameLookDice(this._readFormAppearance(), blocks.map(block => block.dataset.tab)));
                for (const block of blocks) {
                    if (same.has(block.dataset.tab) || (role !== "basic" && !block.querySelector("[data-material]").value && !block.querySelector("[data-colorset]").value)) continue;
                    const holder = block.querySelector("[data-materialSettings-hidden]");
                    const shown = this._settingsDialogs.get(holder)?.dialog.element ?? holder;
                    const id = shown.querySelector("[data-materialSettings]")?.getAttribute("data-materialSettings");
                    add(role, block.dataset.tab, id, DiceConfig._readLookSettings("material", shown, id));
                }
                continue;
            }
            const buffer = this._roleBuffers[role] ?? (role === "basic" ? DsnSettings.APPEARANCE(game.user) : DsnSettings.ROLE_APPEARANCE(game.user)[role]) ?? {};
            for (const [type, slot] of Object.entries(buffer)) {
                if (role !== "basic" && !slot.material && !slot.colorset) continue;
                const look = role === "basic" ? { ...buffer.global, ...slot } : this._resolveRoleLook(role, type, buffer);
                add(role, type, this._lookSettingsOwner("material", slot.material, look), slot.materialSettings);
            }
        }
        const order = look => this.navOrder[look.type] ?? -1;
        return looks.sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role) || order(a) - order(b));
    }

    _sfxRefreshMaterials() {
        const holder = this.element.querySelector("[data-sfx-materials]");
        if (!holder) return;
        const escape = foundry.utils.escapeHTML;
        const roles = new Map(this.diceFactory.getRoles().map(role => [role.id, game.i18n.localize(role.label ?? "") || role.id]));
        const settings = escape(game.i18n.localize("DICESONICE.MaterialOptions"));
        const looks = this._sfxMaterialLooks();
        holder.innerHTML = looks.map(({ role, type, material, on }) => {
            const where = [role !== "basic" ? roles.get(role) : null, type !== "global" ? type : null].filter(Boolean).join(" ");
            const source = where ? game.i18n.format("DICESONICE.sfxMaterialFor", { appearance: where }) : game.i18n.localize("DICESONICE.material");
            return `<div class="dsn-sfx-pack dsn-sfx-material${on ? "" : " dsn-sfx-material-off"}">
                <div class="dsn-sfx-pack-row" data-sfx-material data-role="${escape(role)}" data-type="${escape(type)}" tabindex="0" role="button">
                    <span class="dsn-sfx-pack-chevron"></span>
                    <span class="dsn-picker-picture"></span>
                    <span class="dsn-sfx-pack-name">${escape(game.i18n.localize(material.name))}</span>
                    <span class="dsn-sfx-pack-source">${escape(source)}</span>
                    <span class="dsn-sfx-pack-controls" aria-hidden="true"><a class="sfx-control" title="${settings}"><i class="fas fa-gear"></i></a></span>
                </div>
            </div>`;
        }).join("");
        holder.querySelectorAll(".dsn-picker-picture").forEach((square, index) => PicturePicker.fill(square, this._tilePicture("material", looks[index].material.id)));
    }

    async _sfxGoToMaterial(role, type) {
        this.changeTab("general", "dsn-main");
        if (role !== this.currentRole) {
            const switcher = this.element.querySelector("[data-role-switcher]");
            if (switcher) switcher.value = role;
            await this._switchRole(role);
        }
        await this._openDie(type);
        this.element.querySelector(`.tabAppearance[data-tab="${type}"] [data-material-options]`).click();
    }

    async _sfxTry(sfxLine) {
        if (this.noScene) return;
        await Promise.all(this.sfxDialogList.map(dialog => dialog.close()));
        const id = sfxLine.querySelector("[data-sfx-mode-input]").name.match(/\[(\d+)\]/)[1];
        const line = this.parseInputs(new foundry.applications.ux.FormDataExtended(this.element).object).sfxLine[id];
        const type = [line.diceType].flat()[0];
        const diceType = line.mode !== "advanced" && this.diceFactory.systems.get("standard").dice.has(type) ? type : "d20";
        const faces = (this.sfxFaces[diceType] ?? []).map(face => Number(face.id));
        const extremes = { max: Math.max(...faces), min: Math.min(...faces) };
        const result = [line.onResult ?? []].flat().map(value => extremes[value] ?? Number(value)).find(value => faces.includes(value));
        const roll = await new Roll(diceType).evaluate();
        const term = roll.dice[0];
        if (result !== undefined) term.results[0].result = result;
        term.options.sfx = { specialEffect: line.specialEffect, moment: line.moment, options: line.options ?? {} };
        const once = DiceSFXManager.SFX_MODE_CLASS[line.specialEffect]?.PLAY_ONLY_ONCE_PER_MESH;
        this._throwTest(roll, this.getShowcaseAppearance(), [], notation => {
            if (once) for (const die of notation.throws.flatMap(item => item.dice)) if (die.compositeType && die.type !== die.compositeType) delete die.options.sfx;
            for (const die of notation.throws.flatMap(item => item.dice)) if (die.options.sfx) DiceSFXManager.tried.add(die.options.sfx.options);
        });
    }

    _throwTest(roll, config, specialEffects, edit = null, showsReactions = false) {
        if (this.isRoleMode) {
            for (const term of roll.dice) term.options.dsnRole = this.currentRole;
        }
        const notation = new DiceNotation(roll);
        edit?.(notation);
        game.dice3d.queue.enqueue(notation, { appearance: config.appearance, specialEffects, showsReactions, diceLibrary: config.diceLibrary, roleContext: config.roleContext });
    }

    _sfxResultLabel(selection, id) {
        const summary = { "*": "DICESONICE.sfxSummaryAnyResult", max: "DICESONICE.sfxSummaryHighestFace", min: "DICESONICE.sfxSummaryLowestFace" }[id];
        if (summary) return game.i18n.localize(summary);
        const named = selection.trigger ? DiceSFXManager.EXTRA_TRIGGER_RESULTS[selection.trigger]?.find(result => String(result.id) === id) : this.sfxModifiers.find(modifier => modifier.id === id);
        if (named) return String(named.name);
        const face = this._sfxFacesOf(selection)?.find(face => face.id === id);
        return face ? DiceConfig._faceText(face) : id;
    }

    async maximize() {
        await super.maximize();
        this._onPreviewShown();
    }

    close(options) {
        this._closePickers();
        this.trayTab?.close();
        this._destroySlimSelects();
        this._undoSteps = [];
        this._undoBase = null;
        if (this._scopes.size > 1 || this.roleId === "basic") this._setScope(this._openerScope);
        const closing = super.close(options);
        closing.then(() => this._libraries().forEach(library => library.render()));
        const heldRenderer = this._ownsRenderer();
        this._disposePreview();
        DiceConfig._previewWindows.delete(this);
        if (!this.noScene) {
            DiceConfig._freePreviewMaterials(this.diceFactory);
            //a save does not wait for the rebuild: the board may still use the quality it was built with
            this.diceFactory.setQualitySettings({ ...DsnSettings.CONFIG(), ...game.dice3d.getQuality() });
            //a renderer made while this window was open builds the material table with the quality of the preview
            this.diceFactory.initializeMaterials();
        }
        if (heldRenderer) {
            const next = [...DiceConfig._previewWindows].filter(app => app.diceScene);
            (next.find(app => app._previewShown()) ?? next[0])?._takeRenderer();
        }
        if (this.isWorldRole) this.options.onScopeSaved?.(this.roleId);
        return closing;
    }

    static _onSubmit(event, form, formData, options) {
        this._saving ??= this._save(event, formData, options).finally(() => this._saving = null);
        return this._saving;
    }

    async _save(event, formData, { ownOnly = false } = {}) {
        //the options an open dialog shows are back in the form only once it is closed
        const dialogs = [...this.sfxDialogList, ...this.systemSettingsDialogList];
        if (dialogs.length) {
            await Promise.all(dialogs.map((dialog) => dialog.close()));
            formData = new foundry.applications.ux.FormDataExtended(this.form);
        }

        if (this._lookSwitching) {
            await this._lookChange;
            formData = new foundry.applications.ux.FormDataExtended(this.form);
        }
        const shown = this._scope;
        try {
            await this._updateObject(event, formData, { ownOnly });
        } finally {
            if (this._scope !== shown) this._setScope(shown);
        }
        this._resetUndo();
    }
}