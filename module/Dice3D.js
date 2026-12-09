import { DiceFactory } from './engine/DiceFactory.js';
import { DsnSettings } from './settings/DsnSettings.js';
import { DiceBox } from './rendering/DiceBox.js';
import { DiceColors, TEXTURELIST, COLORSETS } from './engine/DiceColors.js';
import { DiceMaterial } from './DiceMaterial.js';
import { DiceLabelInk } from './DiceLabelInk.js';
import { SoundManager } from './engine/SoundManager.js';
import { DiceScene } from './engine/DiceScene.js';
import { ShaderUtils } from './engine/ShaderUtils.js';
import { DiceSFXManager } from './sfx/DiceSFXManager.js';
import { Utils } from './Utils.js';
import { ThinFilmFresnelMap } from './libs/ThinFilmFresnelMap.js';
import { Color, Plane, Raycaster, TextureLoader, Vector2, Vector3 } from 'three';
import { DiceTourMain } from './tours/DiceTourMain.js';
import { DiceSFX } from './sfx/DiceSFX.js';
import { DiceSystem } from './DiceSystem.js';
import { TabletopObject } from './TabletopObject.js';
import { DiceLibrary } from './engine/DiceLibrary.js';
import { CustomDiceTerms } from './engine/CustomDiceTerms.js';
import { PendingThrowManager } from './interaction/PendingThrowManager.js';
import { PersistentDice } from './interaction/PersistentDice.js';
import { TabletopObjects } from './interaction/TabletopObjects.js';
import { AnimationQueue } from './throw/AnimationQueue.js';
import { ThrowPipeline } from './throw/ThrowPipeline.js';
import { RollDuration } from './throw/RollDuration.js';
import { RollRules } from './throw/RollRules.js';
import { LEGACY_TO_METERS } from './engine/SceneConstants.js';
import { DiePictures } from './rendering/DiePictures.js';
import { AutoQuality } from './rendering/AutoQuality.js';
import { RollArea } from './engine/RollArea.js';
import { RollAreaTray } from './interaction/RollAreaTray.js';
import { RollAreaWindow } from './ui/RollAreaWindow.js';
/**
 * Main class to handle 3D Dice animations.
 */
export class Dice3D {

    /**
     * Register a new system (legacy)
     * The id is to be used with addDicePreset
     * The name can be a localized string
     * @param {Object} system {id, name, group} or instance of DiceSystem
     * @param {String} mode "default" or "preferred". Kept for compatibility: "preferred" is a basic role default, use DiceSystem.setRoleDefaults("basic") instead.
     * @param {String} group Group to display in the dice selector. Can be any string, like the dice maker name or a brand
     */
    addSystem(system, mode = "default") {
        //retrocompatibility with  API version < 3.1
        if (typeof mode == "boolean") {
            mode = mode ? "preferred" : "default";
        }

        this.DiceFactory.addSystem(system, mode);
    }

    /**
     * Register a new dice preset
     * Type should be a known dice type (d4,d6,d8,d10,d12,d14,d16,d20,d24,d30,d100)
     * Labels contains either strings (unicode) or a path to a texture (png, gif, jpg, webp)
     * The texture file size should be 256*256
     * The system should be a system id already registered
     * @param {Object} dice {type:"",labels:[],system:""}
     */
    addDicePreset(dice, shape = null) {
        this.DiceFactory.addDicePreset(dice, shape);
    }

    /**
     * Register a custom physics shape under a name. Presets with a custom 3D model
     * can then reference it through the `shape` argument of `addDicePreset`, so the
     * die tumbles, lands, and reads on its own collision geometry instead of the
     * standard shape of its die type.
     *
     * @param {Object} bundle - the shape bundle
     * @param {String} bundle.name - unique shape name (prefix with your module id, e.g. "mymodule.rhombic_d12")
     * @param {String} bundle.type - collider type, only "ConvexPolyhedron" is supported for now
     * @param {Array<Array<Number>>} bundle.vertices - [x, y, z] per vertex, as-authored coordinates
     * @param {Array<Array<Number>>} bundle.faces - vertex indices per face, counter-clockwise from outside
     * @param {Boolean} [bundle.skipLastFaceIndex] - true if each face entry carries a trailing face id to ignore
     * @param {Array<Number>} bundle.faceValues - value shown by each face (top read), no 0
     * @param {Object} bundle.rotationCombinations - Euler degrees [x, y, z] keyed "low,high" for every pair of face values
     * @param {Number} [bundle.mass] - overrides the mass inherited from the die type
     * @param {Number} [bundle.inertia] - overrides the inertia inherited from the die type
     * @param {Number} [bundle.scaleModifier] - overrides the default scale modifier of presets using this shape
     * @returns {Boolean} true if the shape was registered, false if the bundle was rejected (see console)
     */
    addDiceShape(bundle) {
        return this.DiceFactory.addDiceShape(bundle);
    }

    /**
     * Register default appearances for damage types. Obsolete, use addRole
     * @param {Object} mapping - map of damage type id to default, shape
     *   `{ <id>: { colorset?: String, preset?: String, label?: String } }`.
     *   `colorset` is a registered colorset/theme id, `preset` a registered system id,
     *   `label` a display name used for new ids
     */
    addDamageTypeDefaults(mapping) {
        this.DiceFactory.addDamageTypeDefaults(mapping);
    }

    /**
     * Register or extend a dice role. Registering an existing id merges into it:
     * detectors are unioned, defaults are merged field by field (the last registration wins).
     * @param {Object} role
     * @param {String} role.id - role id (e.g. "hope", "fire")
     * @param {String} [role.label] - display name, can be a localization key
     * @param {String} [role.group] - group shown in the UIs, can be a localization key
     * @param {Boolean} [role.customizable] - whether players can customize this role in their dice settings
     * @param {Boolean} [role.optional] - whether players can turn this role off with their "Apply optional dice role appearances" preference
     * @param {Array<String>|null} [role.dieTypes] - optional die type whitelist shown in the player settings
     * @param {Array<String>} [role.denominations] - denominations of Die classes from your package (e.g. "w").
     *   Their dice get the role and roll as the regular die of their size
     * @param {Object} [role.defaults] - partial role scope `{ global?: {...}, d4?: {...}, ... }`
     * @param {Object} [role.detectors] - `{ modifiers?: [String], types?: [String] }`. A modifier token must be
     *   declared by a dice term class (Foundry's Die or one in CONFIG.Dice.terms)
     * @param {Object} [options]
     * @param {String} [options.package] - id of the registering package, shown in the Dice Roles table and in warnings
     */
    addRole(role, options = {}) {
        this.DiceFactory.addRole(role, options);
    }

    /**
     * Get the merged record of a role (builtin, registered and world overrides applied).
     * @param {String} id
     * @returns {Object|undefined}
     */
    getRole(id) {
        return this.DiceFactory.getRole(id);
    }

    /**
     * List roles known to this client.
     * @param {Object} [options]
     * @param {Boolean} [options.customizable] - only roles players can (or cannot) customize
     * @param {Boolean} [options.includeDeleted] - include roles the GM deleted from the table
     * @returns {Array<Object>}
     */
    getRoles(options = {}) {
        return this.DiceFactory.getRoles(options);
    }

    /**
     * Force preload of every dice preset registered under a given system id.
     * Useful for systems/modules that register internal dice presets that
     * users may never select in their appearance settings - without this,
     * those presets load lazily on the first roll and cause visible lag.
     *
     * Call this once after registering your presets (typically from the
     * `diceSoNiceReady` hook).
     *
     * @param {String} systemId - Id of the system whose presets should be preloaded
     * @returns {Promise<void>}
     */
    async preloadPresets(systemId) {
        await this.DiceFactory.forceLoadPresets(systemId);
    }

    /**
     * Add a texture to the list of textures and preload it
     * @param {String} textureID
     * @param {Object} textureData
     * @returns {Promise}
     */
    addTexture(textureID, textureData) {
        if (!textureData.bump)
            textureData.bump = '';
        return new Promise((resolve) => {
            let textureEntry = {};
            textureEntry[textureID] = textureData;
            TEXTURELIST[textureID] = textureData;
            DiceColors.loadTextures(textureEntry, (images) => {
                resolve();
            });
        });
    }

    /**
     * Add a colorset (theme)
     * @param {Object} colorset 
     * @param {String} mode = "default", "preferred". Kept for compatibility: "preferred" is a basic role default, use addRole instead.
     */
    async addColorset(colorset, mode = "default") {
        let defaultValues = {
            foreground: "custom",
            background: "custom",
            outline: "",
            edge: "",
            texture: "custom",
            material: "custom",
            font: "custom",
            visibility: "visible",
            labelComposite: "source-over",
            backgroundComposite: "source-over"
        }
        colorset = foundry.utils.mergeObject(defaultValues, colorset, { applyOperators: true });
        COLORSETS[colorset.name] = colorset;
        DiceColors.initColorSets(colorset);

        if (colorset.font && !foundry.applications.settings.menus.FontConfig.getAvailableFonts().includes(colorset.font)) {
            await foundry.applications.settings.menus.FontConfig.loadFont(colorset.font, { editor: false, fonts: [] });
        }
        //the legacy preferred mode is a basic role default
        if (mode == "preferred")
            this.DiceFactory.addRole({ id: "basic", defaults: { global: { colorset: colorset.name } } }, { package: colorset.name });
    }

    /**
     * Add a material to the list of materials. If the id is already registered, the material is not registered.
     * @param {DiceMaterial} material
     * @returns {Promise} resolved when the images of the material are loaded
     */
    async addMaterial(material) {
        if (!DiceMaterial.register(material) || !material.base) return;
        await DiceFactory.loadMaterialImages(material);
        this.DiceFactory.addMaterialEntry(material);
    }

    /**
     * Add an ink to the list of number inks. If the id is already registered, the ink is not registered.
     * @param {DiceLabelInk} ink
     */
    addLabelInk(ink) {
        DiceLabelInk.register(ink);
    }

    /**
     * Add a set of impact sounds. It can then be used by a dice system, a material or a surface.
     * If the id is already registered, the set is not registered.
     * @param {Object} sounds
     * @param {String} sounds.id - prefix it with your package id, ex: "my-module.wet"
     * @param {Array<Object>} [sounds.dice] - sounds played when two dice hit each other
     * @param {Array<Object>} [sounds.table] - sounds played when a die hits the table
     *   A sound is `{ src, start?, end? }`: an audio file, or a part of it in seconds
     */
    addImpactSounds(sounds) {
        if (SoundManager.addImpactSounds(sounds) && this.box?.soundManager.preloaded)
            this.box.soundManager.addSet(sounds);
    }

    /**
     * Add a table surface to the list of surfaces. If the id is already registered, the surface is not registered.
     * @param {Object} surface
     * @param {String} surface.id - prefix it with your package id
     * @param {String} surface.name - shown in the list, can be a localization key
     * @param {String} surface.sounds - id of a set registered with addImpactSounds
     * @param {String} [surface.group] - group of the surface in the list, ex: the name of your package
     */
    addSurface(surface) {
        SoundManager.addSurface(surface);
    }

    /**
     * Add an environment to the Ambiance list. If the id is already registered, the environment is not registered.
     * @param {Object} environment
     * @param {String} environment.id - prefix it with your package id
     * @param {String} environment.name - shown in the list, can be a localization key
     * @param {String} environment.src - path of an equirectangular HDR image
     * @param {String} [environment.group] - group of the environment in the list, ex: the name of your package
     */
    addEnvironment(environment) {
        DiceScene.addEnvironment(environment);
    }

    /**
     * Add an object to the tabletop. If an object with the same id is already on the tabletop, the object is not added.
     * @param {TabletopObject} object
     * @returns {Promise} resolved when the model of the object is loaded. Called in diceSoNiceInit, before the dice box exists, it is resolved right away and the model is loaded later
     */
    addTabletopObject(object) {
        return this.tabletopObjects.add(object);
    }

    /**
     * Remove an object from the tabletop
     * @param {String} id - the id of the object, ex: "my-module.tower"
     */
    removeTabletopObject(id) {
        this.tabletopObjects.remove(id);
    }

    /**
     * Add a new type if SFX trigger that can be customized by users.
     * This trigger can then be pulled by a system, a module or a macro
     * @param {String} id : Identifier of the trigger, ex: fate3df
     * @param {String} name : Localized name of the trigger, ex: Fate Roll
     * @param {Array(String|Object)} results : Array of possible results for this trigger, ex: ["-3","3","0"]
     *        A result can also be an object with a localized name, ex: [{id: "hope", name: "With Hope"}]
     */
    addSFXTrigger(id, name, results) {
        if (DiceSFXManager.EXTRA_TRIGGER_RESULTS[id])
            return;
        DiceSFXManager.EXTRA_TRIGGER_TYPE.push({ id: id, name: name });
        DiceSFXManager.EXTRA_TRIGGER_RESULTS[id] = [];
        results.forEach((res) => {
            if (typeof res === "object")
                DiceSFXManager.EXTRA_TRIGGER_RESULTS[id].push({ id: String(res.id), name: res.name ?? String(res.id) });
            else
                DiceSFXManager.EXTRA_TRIGGER_RESULTS[id].push({ id: res, name: res });
        });
    }

    /**
     * Register special effect lines that players without a saved dice setup start with.
     * They show in the player settings as ordinary lines the player can edit or delete.
     * Lines from several packages add up.
     * @param {Array<Object>} lines - `{ diceType, onResult: [String], role?, specialEffect, moment?, options? }`, or
     *   `{ mode: "advanced", formula, specialEffect, moment?, options? }`. diceType is a die type ("d20"), "*" for any die or a trigger id
     *   registered with addSFXTrigger, onResult can contain "*" for any result, role limits the line to the dice of a role, ex: "fire",
     *   specialEffect is a mode id from getSFXModes, moment is "result" (once the die has finished rolling, the default), "throw" or "collide"
     */
    addSFXDefaults(lines) {
        DiceSFXManager.addDefaults(lines);
    }

    /**
     * Registers a new SFX mode class with the DiceSFXManager.
     *
     * @param {DiceSFX} sfxClass - The SFX mode class to be registered.
     * @return {void}
     */
    addSFXMode(sfxClass) {
        DiceSFXManager.registerSFXModeClass(sfxClass);
    }

    /**
     * Get available SFX modes by id -> localized name.
     * @returns {Object<string, string>}
     */
    getSFXModes() {
        const modes = DiceSFXManager.SFX_MODE_LIST || {};
        const localized = {};
        Object.entries(modes).forEach(([id, key]) => {
            localized[id] = game.i18n.localize(key);
        });
        return localized;
    }

    /**
     * Load a save file by its name
     * @param {String} name 
     * @returns {Promise}
     */
    async loadSaveFile(name) {
        if (game.user.getFlag("dice-so-nice", "saves").hasOwnProperty(name))
            await Utils.actionLoadSave(name);
    }

    /**
     * Get Loaded Dice Systems
     * return a map of DiceSystem
     * @returns {Map<systemId, DiceSystem>}
     */
    getLoadedDiceSystems() {
        return this.DiceFactory.systems;
    }

    /**
     * @param {string} selector - CSS selector for the elements to hide during a message update animation (default: ".dice-roll")
     */
    setMessageUpdateHideSelector(selector) {
        this.pipeline.messageUpdateHideSelector = selector;
    }

    /**
     * Set to true to disable the chat message interception on this client.
     */
    get messageHookDisabled() {
        return this.pipeline.messageHookDisabled;
    }

    set messageHookDisabled(value) {
        this.pipeline.messageHookDisabled = value;
    }

    /**
     * Constructor. Create and initialize a new Dice3d.
     */
    constructor() {
        const canvasVisibility = {
            show: () => this._beforeShow(),
            hide: () => this._afterShow(),
            hideNow: () => this._hideCanvas(),
            showInPlace: () => this._showCanvas()
        };
        this._startup = new Promise(resolve => this._startupEnded = resolve);
        this._qualityOverride = null;
        this.pendingThrows = new PendingThrowManager();
        this.queue = new AnimationQueue({ canvasVisibility, pendingThrows: this.pendingThrows });
        //this queue is used by users hiding dices to properly delay chat message from others rolls
        this.heldRolls = new AnimationQueue({ canvasVisibility: { show() {}, hide() {} }, isEnabled: () => !DsnSettings.isPausedByCombat() });
        this.persistent = new PersistentDice({ pendingThrows: this.pendingThrows, canvasVisibility, queue: this.queue });
        this.pipeline = new ThrowPipeline({ queue: this.queue, heldRolls: this.heldRolls, pendingThrows: this.pendingThrows });
        this.tabletopObjects = new TabletopObjects({ canvasVisibility });
        this.rollAreaTray = new RollAreaTray({ canvasVisibility });
        this.pendingThrows.pipeline = this.pipeline;
        this.pendingThrows.persistent = this.persistent;
        this.pictures = new DiePictures({ startup: this._startup, quality: { get: () => this.getQuality(), set: quality => this.setQuality(quality) } });
        this.autoQuality = new AutoQuality({
            queue: this.queue,
            rebuild: () => this._rebuildForQuality(),
            packageQuality: () => !!this._qualityOverride,
            settingsOpen: () => !!this.dice3dRenderers.showcase?.domElement.isConnected
        });

        /**
         * The element of the 3D layer, #dice-box-canvas. It is the same element when the dice box is rebuilt
         * @type {HTMLElement}
         */
        this.canvas = null;

        //the units exist before the hook, its listeners reach the facade delegates
        Hooks.call("diceSoNiceInit", this);
        this.dice3dRenderers = {
            "board": null,
            "showcase": null,
            "editor": null
        };
        //resolved right after the diceSoNiceReady hook returns. /!\ A package that registers something after an await in its hook comes too late for what waits on this, ex: DiceScene._resolveEnvironment /!\
        this._readyHook = new Promise(resolve => this._readyHookCalled = resolve);

        this.exports = {
            "Utils": Utils,
            "DiceColors": DiceColors,
            "TEXTURELIST": TEXTURELIST,
            "COLORSETS": COLORSETS,
            "DiceSystem": DiceSystem,
            "DiceMaterial": DiceMaterial,
            "DiceLabelInk": DiceLabelInk,
            "DiceSFX": DiceSFX,
            "TabletopObject": TabletopObject
        };

        this._iridescenceLookUp = null;
        this._iridescenceNoise = null;
        const self = this;

        this.uniforms = {
            globalBloom: { value: 1 },
            bloomStrength: { value: 1.1 },
            bloomRadius: { value: 0.2 },
            bloomThreshold: { value: 0 },
            //how much glowing numbers send to the glow pass, apart from how bright they are on the die (ShaderUtils.LABEL_GLOW)
            labelGlow: { value: 0.3 },
            iridescenceLookUp: { get value() { return self._iridescenceLookUp ??= new ThinFilmFresnelMap(); }, set value(v) { self._iridescenceLookUp = v; } },
            iridescenceNoise: { get value() { return self._iridescenceNoise ??= new TextureLoader().load("modules/dice-so-nice/textures/noise-thin-film.webp"); }, set value(v) { self._iridescenceNoise = v; } },
            boost: { value: 1.5 },
            time: { value: 0 },
            environmentLight: { value: new Color(1, 1, 1) }
        };

        //dev escape hatch: set game.dice3d.disableAutoRebuild = true to stop the resize handler from rebuilding the box.
        this.disableAutoRebuild = false;
        this._rebuild = Promise.resolve();
        this.defaultShowExtraDice = DsnSettings.DEFAULT_OPTIONS.showExtraDice;
    }

    init() {
        this._buildCanvas();
        this._installResizeHandler();
        this._installWelcomeButtons();
        this._installSocket();
        this._installPointerCapture();
        this._buildDiceBox();
        this.diceLibrary = new DiceLibrary();
        DiceSFXManager.init();

        if (DsnSettings.CONFIG().visibility === "none") {
            DiceColors.initColorSets();
            Hooks.call("diceSoNiceReady", this);
            this._readyHookCalled();
            DiceSFXManager.init();
            this._startupEnded();
        } else {
            DiceColors.loadTextures(TEXTURELIST, async (images) => {
                try {
                    DiceColors.initColorSets();

                    Hooks.call("diceSoNiceReady", this);
                    this._readyHookCalled();
                    //again with the default lines packages registered in the hook
                    DiceSFXManager.init();
                    await this.DiceFactory._loadFonts();
                    await this.diceLibrary.load();
                    await CustomDiceTerms.applyDefaultAppearances();
                    await DiceLibrary.preloadAssets();
                    await this.DiceFactory.preloadPresets();
                    await this._preloadActorDocuments();
                    //restore persistent dice from flags
                    await this.persistent.restoreAll();
                } finally {
                    this._startupEnded();
                }
            }).finally(this._readyHookCalled);
        }

        this._startup.then(() => this.box.ready).then(() => this.box.prepareUserLook());

        this._welcomeMessage();
        this._registerTours();
    }

    get canInteract() {
        return !this.box.running || this.box.persistentDiceList.length > 0;
    }

    async _preloadActorDocuments() {
        let preloadList = game.settings.get("dice-so-nice", "documentsForPreload");
        if (!preloadList?.length) return;

        let cleaned = false;
        const validUuids = [];
        for (const uuid of preloadList) {
            const doc = foundry.utils.fromUuidSync(uuid);
            if (!doc) {
                cleaned = true;
                continue;
            }
            validUuids.push(uuid);
            await DiceLibrary.preloadAssets(null, uuid);
            await this.DiceFactory.preloadPresets(false, null, {}, uuid);
        }

        if (cleaned && game.user.isGM) {
            await game.settings.set("dice-so-nice", "documentsForPreload", validUuids);
        }
    }

    /**
     * Create and inject the dice box canvas resizing to the window total size.
     *
     * @private
     */
    _buildCanvas() {
        const config = DsnSettings.CONFIG();
        const bodyTop = parseInt(window.getComputedStyle(document.body).top, 10) || 0;

        const area = {
            left: 0,
            top: 0,
            width: window.innerWidth,
            height: window.innerHeight - 1 - bodyTop
        };

        this.canvas ??= document.createElement("div");
        this.canvas.id = "dice-box-canvas";
        //in the window of the roll area, the 3D layer fills it
        if (this.host) {
            Object.assign(this.canvas.style, { position: "absolute", left: "0px", top: "0px", pointerEvents: "none", zIndex: 0 });
            this.host.element.append(this.canvas);
            this.canvas.style.width = this.host.element.clientWidth + 'px';
            this.canvas.style.height = this.host.element.clientHeight + 'px';
            return;
        }
        Object.assign(this.canvas.style, { position: "absolute", left: `${area.left}px`, top: `${area.top}px`, pointerEvents: "none" });
        if (config.canvasZIndex === "over") {
            this.canvas.style.zIndex = 1000;
            document.body.append(this.canvas);
        } else if (config.canvasZIndex === "auto") {
            this.canvas.style.zIndex = 0;
            document.body.append(this.canvas);
        } else {
            document.getElementById("board").after(this.canvas);
        }
        this.canvas.style.width = area.width + 'px';
        this.canvas.style.height = area.height + 'px';
    }

    _isAutoMode() {
        return DsnSettings.CONFIG().canvasZIndex === 'auto';
    }

    _raiseCanvas() {
        if (!this._isAutoMode()) return;
        const maxZ = foundry.applications?.api?.ApplicationV2?._maxZ;
        if (maxZ == null) {
            this.canvas.style.zIndex = 1000;
        } else {
            this.canvas.style.zIndex = ++foundry.applications.api.ApplicationV2._maxZ;
        }
        if (ui.activeWindow) ui.activeWindow = null;
    }

    /**
     * Build the dicebox.
     *
     * @private
     */
    _buildDiceBox() {
        this.DiceFactory = new DiceFactory();
        CustomDiceTerms.registerPresetsInFactory(this.DiceFactory);
        let config = this._withQuality(DsnSettings.ALL_CONFIG());
        config.boxType = "board";

        this.rollArea = this._hosted(RollArea.forUser());
        config.dimensions = this._computeDimensions(this.rollArea);

        this.box = new DiceBox(this.canvas, this.DiceFactory, config);
        if (config.visibility !== "none") this.box.initialize();

        this.queue.attach(this.box);
        this.heldRolls.attach(RollDuration.timerBox(this.DiceFactory));
        this.persistent.attach(this.box, this.DiceFactory);
        this.pipeline.attach(this.box, this.DiceFactory);
        this.pendingThrows.attach(this.box);
        this.pictures.attach(this.box);
        this.autoQuality.attach(this.box);
        this.tabletopObjects.attach(this.box);
        this.rollAreaTray.area = this.rollArea;
        this.rollAreaTray.attach(this.box);
    }

    _withQuality(config) {
        return { ...config, ...this._qualityOverride };
    }

    _computeDimensions(rollArea) {
        const dimensions = {
            width: window.innerWidth,
            height: window.innerHeight - 1,
            margin: {
                top: 0,
                right: 0,
                bottom: 0,
                left: 0
            }
        };

        dimensions.shape = rollArea?.shape ?? "rect";
        if (this.host) {
            dimensions.width = this.host.element.clientWidth;
            dimensions.height = this.host.element.clientHeight;
            return dimensions;
        }
        const margin = rollArea?.margins(dimensions.width, dimensions.height);
        if (margin) {
            dimensions.margin = margin;
        } else {
            const sidebarRect = ui.sidebar.element.getBoundingClientRect();
            if (ui.sidebar.expanded) {
                dimensions.margin.right = Math.ceil(window.innerWidth - sidebarRect.left);
            } else {
                const sidebarContent = ui.sidebar.element.querySelector("#sidebar-content");
                dimensions.margin.right = Math.ceil(sidebarContent?.getBoundingClientRect().width || sidebarRect.width);
            }
        }

        return dimensions;
    }

    _installResizeHandler() {
        const resizeHandler = () => {
            if (this.disableAutoRebuild) return;
            //resize ended probably, lets update the canvas once the current animation is complete
            this.resizeAndRebuild();
        }
        window.addEventListener("resize", foundry.utils.debounce(resizeHandler, 1000));
    }

    // Resize the play area
    // Only works if the window size hasn't changed
    resizePlayArea() {
        const dimensions = this._computeDimensions(this.rollArea);
        this.box.updateBoundaries(dimensions);
    }

    /**
     * Read the roll area of this player again and move the walls to it, without a rebuild
     */
    applyRollArea() {
        this.previewRollArea(null);
    }

    /**
     * Show a roll area on the board for a moment, as the settings window does while it is edited
     * @param {RollArea|null} area null goes back to the roll area of this player
     */
    previewRollArea(area) {
        if (!this.box) return;
        this.rollArea = this._hosted(area ?? RollArea.forUser());
        this.resizePlayArea();
        this.rollAreaTray.preview = !!area;
        this.rollAreaTray.set(this.rollArea);
    }

    //Only used after a window resize
    resizeAndRebuild() {
        return this._rebuildBox();
    }

    _rebuildBox(needed = null) {
        this._rebuild = this._rebuild.then(() => this._rebuildNow(needed))
            .catch(err => console.error("[Dice So Nice] dice box rebuild failed", err));
        return this._rebuild;
    }

    async _rebuildNow(needed) {
        await this._startup;
        await this.queue.settled();
        if (!this.box.initialized || (needed && !needed())) return;
        this.persistent.closeForRebuild();
        let reopen;
        try {
            do {
                await this.persistent.settled();
                await this.queue.settled();
            } while (this.persistent.busy());
            if (needed && !needed()) return;
            this.queue.hold(new Promise(resolve => reopen = resolve));
            await this._replaceBox();
        } finally {
            reopen?.();
            this.persistent.openAfterRebuild();
        }
    }

    async _replaceBox() {
        const keptDice = this.persistent.takeDice();
        const oldBox = this.box;

        clearTimeout(this.timeoutHandle);
        this._cancelCanvasFade();
        const { zIndex } = this.canvas.style;
        //packages keep the element of the layer, only the canvas of the old renderer goes
        this.canvas.replaceChildren();
        this.canvas.style.opacity = "";
        //the browser caps the number of WebGL contexts: release the old one now, not when it is garbage collected
        this.dice3dRenderers.board.forceContextLoss();
        this.dice3dRenderers.board.dispose();
        this.dice3dRenderers.board = null;

        //save previous systems and roles
        const systemBackup = this.DiceFactory.systems;
        const roleRegistryBackup = this.DiceFactory.roleRegistry;
        const extraLookSets = this.DiceFactory.extraLookSets;

        this.box.clearScene();
        oldBox.physicsWorker.terminate();
        for (const material of Object.values(this.DiceFactory.baseMaterialCache)) ShaderUtils.freeSettingPictures(material);
        this._buildCanvas();
        this._buildDiceBox();
        this.box.debugMode = oldBox.debugMode;
        this.box.soundManager.preloadSounds();

        // Restore previous systems and roles
        this.DiceFactory.systems = systemBackup;
        this.DiceFactory.roleRegistry = roleRegistryBackup;
        this.DiceFactory.extraLookSets = extraLookSets;

        this.canvas.style.zIndex = zIndex;
        await this.box.ready;
        await this.persistent.putBackDice(keptDice);
        this.canvas.style.display = this.box.keepsCanvas ? "" : "none";
        this.box.prepareUserLook();
    }

    //in its own window, the roll area fills the window: the place on the screen of the main window is left aside
    _hosted(area) {
        return this.host ? new RollArea({ ...area.toObject(), rect: null }) : area;
    }

    /**
     * Open the roll area in a window of its own, detached from Foundry. Call it from a click: the browser blocks a window opened without one
     * @returns {RollAreaWindow}
     */
    openRollAreaWindow() {
        return RollAreaWindow.open();
    }

    /**
     * Move the 3D layer into an element of another window, or back to the board with null. The box is rebuilt at the size of its new place
     * @param {{element: HTMLElement}|null} host
     */
    setBoardHost(host) {
        this.host = host?.element ? host : null;
        if (!this.host) this.canvas.remove();
        return this._rebuildBox();
    }

    resizeBoardHost() {
        if (this.host) return this._rebuildBox();
    }

    _installWelcomeButtons() {
        document.addEventListener("click", (ev) => {
            const target = ev.target.closest(".dice-so-nice-btn-settings");
            if (!target) return;
            ev.preventDefault();
            const menu = game.settings.menus.get(target.dataset.key);
            const app = new menu.type();
            return app.render(true);
        });

        document.addEventListener("click", (ev) => {
            const target = ev.target.closest(".dice-so-nice-btn-tour");
            if (!target) return;
            ev.preventDefault();
            game.tours.get("dice-so-nice.dice-so-nice-tour").start();
        });
    }

    _installSocket() {
        game.socket.on('module.dice-so-nice', (request) => {
            switch (request.type) {
                case "show":
                    //"only my dice" is a choice of this client, the caller can't know it
                    if ((!request.users || request.users.includes(game.user.id)) && !RollRules.isHiddenUser(game.users.get(request.user)))
                        this.pipeline.show(request.data, game.users.get(request.user), false, null, false, request.speaker);
                    break;
                case "animateRoll":
                    this.pipeline.showAnimateRoll(request);
                    break;
                case "update":
                    if (request.role) {
                        DiceLibrary.preloadAssets();
                        this.DiceFactory.preloadPresets(false);
                    } else if (request.document) {
                        DiceLibrary.preloadAssets(null, request.document);
                        this.DiceFactory.preloadPresets(false, null, {}, request.document);
                        if (game.user.isGM) {
                            let preloadList = game.settings.get("dice-so-nice", "documentsForPreload");
                            if (!preloadList.includes(request.document)) {
                                preloadList = [...preloadList, request.document];
                                game.settings.set("dice-so-nice", "documentsForPreload", preloadList);
                            }
                        }
                    } else {
                        if (request.user == game.user.id || DsnSettings.CONFIG().showOthersSFX)
                            DiceSFXManager.init();
                        if (request.user != game.user.id) {
                            DiceLibrary.preloadAssets(request.user);
                            this.DiceFactory.preloadPresets(false, request.user);
                        }
                    }
                    break;
                case "gmPush":
                    //GM overwrote my flags - reload my own state so new config takes effect without a reload
                    if (request.targets && request.targets.includes(game.user.id)) {
                        DiceSFXManager.init();
                        this.update(DsnSettings.CONFIG());
                        ui.notifications.info(game.i18n.localize("DICESONICE.GMPushReceived"));
                    }
                    break;
                case "customTermSync":
                    CustomDiceTerms.sync(request.definitions || {}, this.DiceFactory);
                    CustomDiceTerms.applyDefaultAppearances();
                    break;
                case "persistent-create":
                case "persistent-remove":
                case "persistent-clear":
                case "persistent-pickup":
                case "persistent-move":
                case "persistent-release":
                case "persistent-preroll":
                case "persistent-throw":
                    if (request.user !== game.user.id)
                        this.persistent.handleMessage(request)
                            .then(() => this.pendingThrows?.onTableEvent(request.type.slice("persistent-".length), request.user))
                            .catch(err =>
                                console.error("[Dice So Nice] Persistent sync error:", err));
                    break;
            }
        });
    }

    _installPointerCapture() {
        const hideCanvasAndClear = () => {
            const config = DsnSettings.CONFIG();
            if (!config.hideAfterRoll && this.canvas.style.display !== "none" && !this.box.rolling) {
                if (!this.box.keepsCanvas) {
                    this.canvas.style.display = "none";
                }
                this.box.clearAll();
            }
        }

        const mouseNDC = (event) => {
            let rect = this.canvas.getBoundingClientRect();
            let x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            if (x > 1)
                x = 1;
            let y = - ((event.clientY - rect.top) / rect.height) * 2 + 1;
            return { x: x, y: y };
        }

        if (game.settings.get("dice-so-nice", "allowInteractivity")) {
            //pointer events + setPointerCapture to avoid dropped drags
            //capture phase on window so nothing downstream can stopPropagation
            //TODO: touch/pen input not supported yet for persistent dice
            this._dsnPointerDown = async (event) => {
                if (event.pointerType && event.pointerType !== "mouse") return;
                if (!this.canInteract) return;
                //temporarily flip pointer-events to auto so elementsFromPoint can see the canvas,
                //then restore immediately. respects stacking order (modals, dialogs, etc.)
                //look up fresh each time in case _buildCanvas recreated the div
                const dsnEl = document.getElementById("dice-box-canvas");
                if (dsnEl && typeof document.elementFromPoint === "function") {
                    const prevPE = dsnEl.style.pointerEvents;
                    let topmost;
                    dsnEl.style.pointerEvents = "auto";
                    try {
                        topmost = document.elementFromPoint(event.clientX, event.clientY);
                    } finally {
                        dsnEl.style.pointerEvents = prevPE;
                    }
                    if (topmost && topmost !== dsnEl && !dsnEl.contains(topmost)) {
                        return;
                    }
                }
                let hit = await this.box.onMouseDown(event, mouseNDC(event));
                if (hit) {
                    try {
                        document.documentElement.setPointerCapture?.(event.pointerId);
                    } catch (e) { /* capture is best-effort */ }
                    this._beforeShow();
                } else {
                    hideCanvasAndClear();
                }
            };
            this._dsnPointerMove = async (event) => {
                if (event.pointerType && event.pointerType !== "mouse") return;
                if (!this.canInteract) return;
                await this.box.onMouseMove(event, mouseNDC(event));
            };
            this._dsnPointerUp = async (event) => {
                if (event.pointerType && event.pointerType !== "mouse") return;
                if (!this.canInteract) return;
                let hit = await this.box.onMouseUp(event);
                if (hit) this._afterShow();
            };
            //no removeEventListener needed, init runs once per session
            window.addEventListener("pointerdown", this._dsnPointerDown, true);
            window.addEventListener("pointermove", this._dsnPointerMove, true);
            window.addEventListener("pointerup", this._dsnPointerUp, true);
            //pointercancel = OS took the pointer, treat as release
            window.addEventListener("pointercancel", this._dsnPointerUp, true);
        } else {
            document.addEventListener("mousedown", async (event) => {
                hideCanvasAndClear();
            });
        }
    }

    /**
     * Show a private message to new players
     */
    _welcomeMessage() {
        if (!game.user.getFlag("dice-so-nice", "welcomeMessageShown")) {
            const content = [`
            <div class="dice-so-nice">
                <h3 class="nue">${game.i18n.localize("DICESONICE.WelcomeTitle")}</h3>
                <p class="nue">${game.i18n.localize("DICESONICE.WelcomeMessage1")}</p>
                <p class="nue">${game.i18n.localize("DICESONICE.WelcomeMessage2")}</p>
                <p>
                    <button type="button" class="dice-so-nice-btn-settings" data-key="dice-so-nice.dice-so-nice">
                        <i class="fas fa-dice-d20"></i> ${game.i18n.localize("DICESONICE.configTitle")}
                    </button>
                </p>
                <p class="nue">${game.i18n.localize("DICESONICE.WelcomeMessage3")}</p>
                <p class="nue">${game.i18n.localize("DICESONICE.WelcomeMessageTour")}</p>
                <p>
                    <button type="button" class="dice-so-nice-btn-tour" data-tour="dice-so-nice-tour">
                        <i class="fas fa-hiking"></i> ${game.i18n.localize("DICESONICE.WelcomeMessageTourBtn")}
                    </button>
                </p>
                <p class="nue">${game.i18n.localize("DICESONICE.WelcomeMessage4")}</p>
                <footer class="nue">${game.i18n.localize("NUE.FirstLaunchHint")}</footer>
            </div>
            `];
            const chatData = content.map(c => {
                return {
                    whisper: [game.user.id],
                    speaker: { alias: "Dice So Nice!" },
                    flags: { core: { canPopout: true } },
                    content: c
                };
            });
            ChatMessage.implementation.createDocuments(chatData);
            game.user.setFlag("dice-so-nice", "welcomeMessageShown", true);
        }
    }

    /**
     * Register the tours to the Tour Manager
     */
    _registerTours() {
        game.tours.register("dice-so-nice", "dice-so-nice-tour", new DiceTourMain());
    }

    /**
     * Check if 3D simulation is enabled from the settings.
     */
    isEnabled() {
        return DsnSettings.isEnabled();
    }

    /**
     * Update the DiceBox with fresh new settgins.
     *
     * @param settings
     */
    update(settings) {
        this.box.update(this._withQuality(settings));
    }

    /**
     * Show the 3D Dice animation for the Roll made by the User.
     *
     * @param roll an instance of Roll class to show 3D dice animation.
     * @param user the user who made the roll (game.user by default).
     * @param synchronize if the animation needs to be sent and played for each players (true/false).
     * @param users list of users or userId who can see the roll, leave it empty if everyone can see.
     * @param blind if the roll is blind for the current user
     * @param messageID ChatMessage related to this roll (default: null)
     * @param speaker Object based on the ChatSpeakerData data schema related to this roll. Useful to fully support DsN settings like "hide npc rolls". (Default: null)
     * @param options Object with 2 booleans: ghost (default: false) and secret (default: false)
     * @returns {Promise<boolean>} when resolved true if the animation was displayed, false if not.
     */
    showForRoll(roll, user = game.user, synchronize, users = null, blind, messageID = null, speaker = null, options = { ghost: false, secret: false }) {
        return this.pipeline.showForRoll(roll, user, synchronize, users, blind, messageID, speaker, options);
    }

    /**
     * Animate the 3D dice of a roll without a chat message, on every connected client.
     * Works like roll.toMessage: each client shows real dice, ghost dice or nothing, with the same rules as a chat roll.
     *
     * @param {Roll} roll an evaluated Roll, or an object whose dice are Foundry dice terms
     * @param {ChatMessage|Object} messageData only author, speaker, whisper, blind and the launch flag (flags["dice-so-nice"].launch) are read (default: the current user, no speaker)
     * @param {Object} options
     * @param {string} options.messageMode a chat message mode like "public", "gm", "blind" or "self" (default: the whisper and blind of messageData, else the current chat mode)
     * @returns {Promise<boolean>} resolved when the animation ends on this client, true if it showed the dice, false if not.
     */
    animateRoll(roll, messageData = {}, { messageMode } = {}) {
        return this.pipeline.animateRoll(roll, messageData, messageMode);
    }

    /**
     * Show the 3D Dice animation based on data configuration made by the User.
     *
     * @param data data containing the dice info.
     * @param user the user who made the roll (game.user by default).
     * @param synchronize
     * @param users list of users or userId who can see the roll, leave it empty if everyone can see.
     * @param blind if the roll is blind for the current user
     * @returns {Promise<boolean>} when resolved true if the animation was displayed, false if not.
     */
    show(data, user = game.user, synchronize = false, users = null, blind, speaker = null) {
        return this.pipeline.show(data, user, synchronize, users, blind, speaker);
    }

    /**
     * Change the default value of the showExtraDice settings
     * @param {Boolean} show 
     */
    showExtraDiceByDefault(show = true) {
        this.defaultShowExtraDice = show;
    }

    /**
     * enableDebugMode
     */
    enableDebugMode() {
        if(this.box)
            this.box.debugMode = true;
    }

    /**
     * Project a die mesh to screen space
     * @param {Object3D} dicemesh A die mesh, as received by a macro special effect or a dice event, or the model of a tabletop object
     * @returns {{x: Number, y: Number}|null} Viewport coordinates in CSS pixels, null when the 3D box is not ready
     */
    getScreenPosition(dicemesh) {
        const camera = this.box?.camera;
        if (!camera || !dicemesh?.isObject3D) return null;
        //the mesh is in a scaled container, so we read the world position
        const projected = dicemesh.getWorldPosition(new Vector3()).project(camera);
        const rect = this._canvasRect();
        return {
            x: rect.left + (projected.x + 1) / 2 * rect.width,
            y: rect.top + (1 - projected.y) / 2 * rect.height
        };
    }

    /**
     * Get the place of a point of the screen in the roll area, as used by TabletopObject.setPosition and the launch flag
     * @param {{x: Number, y: Number}} point Viewport coordinates in CSS pixels, like the clientX and clientY of a pointer event
     * @returns {{x: Number, y: Number}|null} x from 0 (left wall) to 1 (right wall), y from 0 (top wall) to 1 (bottom wall), below 0 or above 1 outside the walls. null when the 3D box is not ready
     */
    getAreaPosition({ x, y }) {
        const camera = this.box?.camera;
        if (!camera) return null;
        const rect = this._canvasRect();
        const raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), camera);
        const point = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), new Vector3());
        return point && this.box.diceScene.worldToArea(point.x, point.z);
    }

    //a hidden element has no size, so we measure it shown for a moment. Nothing is painted in between
    _canvasRect() {
        if (this.canvas.style.display !== "none") return this.canvas.getBoundingClientRect();
        const { visibility } = this.canvas.style;
        Object.assign(this.canvas.style, { visibility: "hidden", display: "" });
        const rect = this.canvas.getBoundingClientRect();
        Object.assign(this.canvas.style, { visibility, display: "none" });
        return rect;
    }

    /**
     * Get a picture of a die, as the dice of this player look on the board
     * @param {String} dieType - a die type, ex: "d20"
     * @param {Object} [appearance] - `{ global?: {...}, d20?: {...} }`, same fields as a player appearance. The fields you omit come from the global look of the player
     * @param {Object} [options]
     * @param {Number} [options.size] - width and height of the picture in pixels (default: 128)
     * @param {Number} [options.face] - value the die shows (default: the highest value of the die)
     * @returns {Promise<String|null>} a data URL (webp, or png on a browser that can't write webp), null when the 3D dice are hidden on this client
     */
    renderDieImage(dieType, appearance = {}, options = {}) {
        return this.pictures.render(dieType, appearance, options);
    }

    /**
     * Render the pictures of a dice pack and download them in a zip named after its id: picture.webp, the picture of its tile in the Dice Pack list (see DiceSystem.setPicture),
     * and one picture per die the pack makes. They are 128 px with a transparent background, drawn at the High quality. Meant to be typed in the console
     * @param {String} systemId - id of the dice system, ex: "my-dice"
     * @returns {Promise} resolved once the zip is downloaded. Nothing is downloaded when the 3D dice are hidden on this client
     */
    downloadPackPictures(systemId) {
        return this.pictures.downloadPack(systemId);
    }

    /**
     * Change the display quality of this client for the session. Nothing is saved: it ends on reload, with setQuality(null),
     * or when the player saves a quality change in the Display tab. When dice are rolling, the change waits until the roll is finished
     * @param {String|Object|null} quality - "low", "medium" or "high", an object with some settings of getQuality, ex: { glow: false }, or null to go back to the player's settings
     * @returns {Promise} resolved once the dice box uses this quality
     */
    async setQuality(quality) {
        if (quality === null || typeof quality === "string") {
            this._qualityOverride = quality && DsnSettings.qualityPreset(quality);
        } else {
            this._qualityOverride = { ...this._qualityOverride };
            for (const key of DsnSettings.QUALITY_KEYS) {
                if (key in quality) this._qualityOverride[key] = quality[key];
            }
        }
        await this._rebuildForQuality();
    }

    _rebuildForQuality() {
        if (!this.box?.ready) return;
        const changed = () => DsnSettings.qualityChanged(this._withQuality(DsnSettings.CONFIG()), this.box.config);
        if (changed()) return this._rebuildBox(changed);
    }

    /**
     * Get the display quality of this client
     * @returns {Object} `{ imageQuality, bumpMapping, shadowQuality, glow, antialiasing, useHighDPI, advancedGlass, temporary, automatic }`.
     *   imageQuality is the Image Quality of the player's settings, or the one used on this computer when the player selected Automatic. While a quality of setQuality is used, it is "low", "medium" or "high" when the values are the ones of that preset, "custom" otherwise.
     *   temporary is true while a quality of setQuality is used
     *   automatic is true when the player selected Automatic
     */
    getQuality() {
        const config = this.box?.config ?? this._withQuality(DsnSettings.CONFIG());
        const quality = {};
        for (const key of DsnSettings.QUALITY_KEYS) quality[key] = config[key];
        let imageQuality = config.imageQuality;
        if (this._qualityOverride || imageQuality === "auto") {
            imageQuality = DsnSettings.AUTO_LEVELS.find(name => {
                const preset = DsnSettings.qualityPreset(name);
                return DsnSettings.QUALITY_KEYS.every(key => preset[key] === quality[key]);
            });
        }
        //not a preset: high without uhd
        if (!imageQuality) imageQuality = this._qualityOverride ? "custom" : DsnSettings.autoStartQuality().imageQuality;
        return { imageQuality, ...quality, temporary: !!this._qualityOverride, automatic: DsnSettings.CONFIG().imageQuality === "auto" };
    }

    /**
     * Helper function to detect the end of a 3D animation for a message
     * @param {ChatMessage.ID} targetMessageId 
     * @returns Promise<boolean>
     */
    async waitFor3DAnimationByMessageID(targetMessageId) {
        //let the other createChatMessage hooks run first, ours sets _dice3danimating
        await null;
        function buildHook(resolve) {
            Hooks.once('diceSoNiceRollComplete', (messageId) => {
                if (targetMessageId === messageId)
                    resolve(true);
                else
                    buildHook(resolve)
            });
        }
        return new Promise((resolve, reject) => {
            if (game.dice3d && !game.settings.get("dice-so-nice", "immediatelyDisplayChatMessages")) {
                const message = game.messages.get(targetMessageId);
                if (message?._dice3danimating) {
                    buildHook(resolve);
                } else {
                    resolve(true);
                }
            } else {
                resolve(true);
            }
        });
    }


    /**
     *
     * @private
     */
    _beforeShow() {
        if (this.timeoutHandle) {
            clearTimeout(this.timeoutHandle);
        }
        this.box.cancelFade();
        this._cancelCanvasFade();
        this.canvas.style.display = "";
        this.canvas.style.opacity = "";
        this._raiseCanvas();
    }

    /**
     *
     * @private
     */
    _afterShow() {
        if (DsnSettings.CONFIG().hideAfterRoll) {
            if (DiceSFXManager.renderQueue.length) {
                clearTimeout(this.timeoutHandle);
                return;
            } else {
                clearTimeout(this.timeoutHandle);
                this.timeoutHandle = setTimeout(() => {
                    if (!this.box.rolling) {
                        const hasPersistentDice = this.box.keepsCanvas;
                        if (DsnSettings.CONFIG().hideFX === 'none') {
                            if (!hasPersistentDice) {
                                this.canvas.style.display = "none";
                            }
                            this.box.clearAll();
                        }
                        if (DsnSettings.CONFIG().hideFX === 'fadeOut') {
                            if (hasPersistentDice) {
                                this.box.fadeOutEphemeral(1000);
                            } else {
                                this._fadeOutCanvas(1000, () => {
                                    this.box.clearAll();
                                });
                            }
                        }
                    }
                }, DsnSettings.CONFIG().timeBeforeHide);
            }
        }
    }

    /**
     * Fade the canvas out over `duration` ms, then call `complete`.
     * @private
     */
    _fadeOutCanvas(duration, complete) {
        this._cancelCanvasFade();
        this.canvas.style.transition = `opacity ${duration}ms ease`;
        this.canvas.style.opacity = "0";
        this._canvasFadeTimer = setTimeout(() => {
            if (!this.box.keepsCanvas) this.canvas.style.display = "none";
            this.canvas.style.transition = "";
            this.canvas.style.opacity = "";
            this._canvasFadeTimer = null;
            if (complete) complete();
        }, duration);
    }

    /**
     * Cancel any in-progress canvas fade animation.
     * @private
     */
    _cancelCanvasFade() {
        if (this._canvasFadeTimer) {
            clearTimeout(this._canvasFadeTimer);
            this._canvasFadeTimer = null;
        }
        this.canvas.style.transition = "";
    }

    _hideCanvas() {
        if (this.canvas && this.canvas.style.display !== "none") {
            this.canvas.style.display = "none";
        }
    }

    _showCanvas() {
        if (this.canvas.style.display === "none") {
            this.canvas.style.display = "";
            this.canvas.style.opacity = "";
        }
    }
}
