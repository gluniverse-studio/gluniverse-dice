import { Utils } from '../Utils.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { CustomDiceTerms } from '../engine/CustomDiceTerms.js';
import { DiceSFXManager } from '../sfx/DiceSFXManager.js';
import { SFXPacks } from '../sfx/SFXPacks.js';
import { RollArea } from '../engine/RollArea.js';
import { TrayFrame } from '../ui/TrayFrame.js';

//resolves the effective dsn settings of a user: options, appearance, role scopes and special effects
//reads game.dice3d lazily for the factory defaults and the box, so it works before the facade exists
export class DsnSettings {

    static get DEFAULT_OPTIONS() {
        const quality = DsnSettings.performanceQuality();
        return {
            visibility: "all",
            delayHiddenRolls: true,
            protectPersistent: false,
            showExtraDice: game.dice3d && game.dice3d.hasOwnProperty("defaultShowExtraDice") ? game.dice3d.defaultShowExtraDice : false,
            hideAfterRoll: true,
            timeBeforeHide: 2000,
            hideFX: 'fadeOut',
            speed: 1,
            imageQuality: "auto",
            shadowQuality: quality.shadowQuality,
            bumpMapping: quality.bumpMapping,
            sounds: true,
            soundsSurface: null,
            soundsVolume: 0.5,
            canvasZIndex: 'auto',
            throwingForce: 'medium',
            useHighDPI: quality.useHighDPI,
            antialiasing: quality.antialiasing,
            glow: quality.glow,
            advancedGlass: quality.advancedGlass,
            ambiance: "foyer_1k",
            showOthersSFX: true,
            immersiveDarkness: true,
            muteSoundSecretRolls: false,
            enableFlavorColorset: true,
            skipAnimationOnInactiveTab: false,
            trayAppearanceFrom: "table",
            trayAppearance: { ...RollArea.DEFAULT_APPEARANCE },
            trayShow: "always",
            diceSize: null,
            persistentDiceSpawnLocation: "center",
            interactiveThrowsUser: "default",
            interactiveThrowsAutoSpawn: false
        };
    }

    //world setting tableTray: the table tray switch, how it shows ("always" or "rolling"), and what the players who follow the table get: the appearance, the dice size in percent, the dice sound
    static get DEFAULT_TABLE_TRAY() {
        return { enabled: false, show: "always", appearance: { ...RollArea.DEFAULT_APPEARANCE }, diceSize: 100, soundsSurface: "auto" };
    }

    //client setting trayWindow: state is "follow" until the player opens or closes the tray on this device, position is the tray window in css pixels { left, top, width, height }
    static get DEFAULT_TRAY_WINDOW() {
        return { state: "follow", position: null };
    }

    static QUALITY_KEYS = ["bumpMapping", "shadowQuality", "glow", "antialiasing", "useHighDPI", "advancedGlass"];

    static TRAY_KEYS = ["trayAppearanceFrom", "trayAppearance", "trayShow"];

    //options a player leaves to the table's tray while they are null
    static TABLE_OPTIONS = ["diceSize", "soundsSurface"];

    static BOARD_KEYS = [...new Set([...DsnSettings.TRAY_KEYS, ...DsnSettings.TABLE_OPTIONS])];

    static AUTO_LEVELS = ["low", "medium", "high"];

    static performanceQuality(mode = game.settings.get("core", "performanceMode")) {
        const level = ["low", "medium", "high", "high"][mode];
        return level ? { imageQuality: level, ...DsnSettings.qualityPreset(level) } : {};
    }

    static autoStartQuality() {
        return DsnSettings.performanceQuality(DsnSettings.softwareRenderer() ? 0 : undefined);
    }

    static autoQuality() {
        const start = DsnSettings.autoStartQuality();
        const { level, gpu, uhd } = game.settings.get("dice-so-nice", "autoQuality") ?? {};
        const levels = DsnSettings.AUTO_LEVELS;
        const lowered = levels.indexOf(start.imageQuality) - levels.indexOf(level);
        if (gpu !== DsnSettings.rendererInfo() || !levels.includes(level) || lowered < 0)
            return start;
        if (lowered > 0)
            return { imageQuality: level, ...DsnSettings.qualityPreset(level) };
        return uhd === false ? { ...start, useHighDPI: false } : start;
    }

    static autoQualityLabel(quality = DsnSettings.autoQuality()) {
        if (quality.imageQuality === "high" && !quality.useHighDPI)
            return game.i18n.localize("DICESONICE.HighWithoutUHD");
        return DsnSettings.qualityLabel(quality.imageQuality);
    }

    //quality values saved without an Image Quality are not automatic, the defaults of the performance mode stay under them
    static _resolveAutoQuality(config, saved) {
        if (config.imageQuality !== "auto") return config;
        if (!("imageQuality" in saved) && DsnSettings.QUALITY_KEYS.some(key => key in saved))
            return { ...config, imageQuality: DsnSettings.performanceQuality().imageQuality };
        return { ...config, ...DsnSettings.autoQuality(), imageQuality: "auto" };
    }

    static rendererInfo() {
        if (DsnSettings._rendererInfo !== undefined) return DsnSettings._rendererInfo;
        const gl = game.canvas?.app?.renderer?.gl;
        if (!gl) return "";
        try {
            DsnSettings._rendererInfo = foundry.applications.sidebar.apps.SupportDetails.getWebGLRendererInfo(gl) ?? "";
        } catch (e) {
            DsnSettings._rendererInfo = "";
        }
        return DsnSettings._rendererInfo;
    }

    static softwareRenderer() {
        return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(DsnSettings.rendererInfo());
    }

    static qualityLabel(level) {
        return game.i18n.localize(`DICESONICE.${level.capitalize()}`);
    }

    static qualityChanged(a, b) {
        return DsnSettings.QUALITY_KEYS.some(key => key in a && a[key] != b[key]);
    }

    static qualityPreset(name) {
        switch (name) {
            case "low":
                return { bumpMapping: false, shadowQuality: "low", glow: false, antialiasing: "none", useHighDPI: false, advancedGlass: false };
            case "medium":
                return { bumpMapping: true, shadowQuality: "medium", glow: false, antialiasing: "none", useHighDPI: false, advancedGlass: false };
            case "high":
                return {
                    bumpMapping: true, shadowQuality: "high", glow: true,
                    antialiasing: game.canvas.app.renderer.context.webGLVersion === 2 ? "msaa" : "smaa",
                    useHighDPI: true, advancedGlass: true
                };
        }
    }

    //3d dice are enabled from the settings and not paused by a combat
    static isEnabled() {
        return DsnSettings.CONFIG().visibility !== "none" && !DsnSettings.isPausedByCombat();
    }

    static isPausedByCombat() {
        return !!game.combat?.started && game.settings.get("dice-so-nice", "disabledDuringCombat");
    }

    static persistentDiceAvailable() {
        return game.settings.get("dice-so-nice", "allowInteractivity") && game.settings.get("dice-so-nice", "persistentDice");
    }

    static interactiveThrowsAvailable() {
        return DsnSettings.persistentDiceAvailable() &&
            !game.settings.get("dice-so-nice", "immediatelyDisplayChatMessages") &&
            !!game.dice3d?.box &&
            DsnSettings.CONFIG().visibility !== "none";
    }

    //effective interactive-throws state for the current user: "disabled", "off" or "on"
    //"disabled" cannot be overridden; "off" needs a per-roll request; "on" is interactive by default
    static interactiveThrowsState() {
        if (!DsnSettings.interactiveThrowsAvailable()) return "disabled";
        const world = game.settings.get("dice-so-nice", "interactiveThrows");
        if (world === "0") return "disabled";
        const user = DsnSettings.CONFIG().interactiveThrowsUser;
        if (user === "default") return world === "2" ? "on" : "off";
        return user;
    }

    static chatMessageDelay() {
        if (game.settings.get("dice-so-nice", "immediatelyDisplayChatMessages")) return 0;
        return game.settings.get("dice-so-nice", "chatMessageDelay") * 1000;
    }

    static hasInlineRoll(message) {
        return game.settings.get("dice-so-nice", "animateInlineRoll") && !!message.content?.includes("inline-roll");
    }

    //the rolls dsn animates for a message: its own rolls, plus the inline rolls of its content merged into one pool
    static rollsFromMessage(message) {
        const rolls = message.isRoll ? message.rolls : [];
        if (!DsnSettings.hasInlineRoll(message)) return rolls;
        const temp = document.createElement("div");
        temp.innerHTML = message.content;
        const sequenceInlineRolls = !game.settings.get("dice-so-nice", "enabledSimultaneousRollForMessage");
        let maxRollOrder = message.isRoll ? 0 : -1;
        const inlineRolls = [];
        temp.querySelectorAll(".inline-roll.inline-result:not(.inline-dsn-hidden)").forEach(el => {
            //the core fromJSON rebuilds the saved Roll class (eg: HeXXen), even a core Roll the system removed from CONFIG.Dice.rolls
            const roll = foundry.dice.Roll.fromJSON(unescape(el.dataset.roll));
            if (sequenceInlineRolls) {
                maxRollOrder++;
                roll.dice.forEach(term => {
                    if (!term.options.hasOwnProperty("rollOrder"))
                        term.options.rollOrder = maxRollOrder;
                });
            }
            inlineRolls.push(roll);
        });
        if (!inlineRolls.length) return rolls;
        const pool = foundry.dice.terms.PoolTerm.fromRolls([...rolls, ...inlineRolls]);
        return [CONFIG.Dice.rolls[0].fromTerms([pool])];
    }

    static DEFAULT_APPEARANCE(user = game.user) {
        return {
            global: {
                labelColor: Utils.contrastOf(user.color.toString()),
                diceColor: user.color.toString(),
                outlineColor: user.color.toString(),
                edgeColor: user.color.toString(),
                texture: "none",
                material: "auto",
                font: "auto",
                colorset: "custom",
                system: "standard",
                textureRelief: true,
                labelRelief: true
            }
        };
    }

    //what a player without a saved setup gets, shown by the settings reset
    static ALL_DEFAULT_OPTIONS(user = game.user) {
        let options = foundry.utils.mergeObject(DsnSettings.DEFAULT_OPTIONS, { appearance: DsnSettings.START_APPEARANCE(user) }, { applyOperators: true });
        options.specialEffects = DsnSettings.DEFAULT_SFX();
        return DsnSettings._resolveAutoQuality(options, {});
    }

    //did the player save their own look and their own sfx lines? what is not saved comes from the package defaults
    static SAVED(user = game.user) {
        const marker = user.getFlag("dice-so-nice", "saved");
        return { appearance: !!marker?.appearance, sfx: !!marker?.sfx };
    }

    static async markSaved(user, { appearance = false, sfx = false } = {}) {
        if (!appearance && !sfx) return;
        const saved = DsnSettings.SAVED(user);
        await user.setFlag("dice-so-nice", "saved", { appearance: saved.appearance || appearance, sfx: saved.sfx || sfx });
    }

    //basic role defaults registered by packages
    static PACKAGE_APPEARANCE(user = game.user) {
        const defaults = game.dice3d?.DiceFactory?.getRole("basic")?.defaults;
        if (!defaults || foundry.utils.isEmpty(defaults)) return {};
        return Utils.sanitizeAppearance(foundry.utils.duplicate(defaults), user);
    }

    static WORLD_APPEARANCE() {
        return Utils.sanitizeAppearance(foundry.utils.deepClone(game.settings.get("dice-so-nice", "roleScopes")?.basic ?? {}));
    }

    static START_APPEARANCE(user = game.user, world = DsnSettings.WORLD_APPEARANCE()) {
        const appearance = foundry.utils.mergeObject(DsnSettings.DEFAULT_APPEARANCE(user), DsnSettings.PACKAGE_APPEARANCE(user), { applyOperators: true });
        const { global = {}, ...dice } = world;
        for (const slot of Object.values(appearance)) Object.assign(slot, foundry.utils.deepClone(global));
        for (const [dieType, fields] of Object.entries(dice)) {
            const slot = appearance[dieType] = { ...appearance[dieType], ...foundry.utils.deepClone(fields) };
            //getAppearanceForDice doesn't fall back to the global outline and edge for a die with custom colors
            for (const field of ["outlineColor", "edgeColor"]) slot[field] ??= appearance.global[field];
        }
        return appearance;
    }

    //we don't read getRole("basic") here because a package can register it as not customizable, and only the GM can lock
    static isLookLocked(user = game.user) {
        return !user.isGM && game.settings.get("dice-so-nice", "roles")?.basic?.customizable === false;
    }

    static canCustomizeDice() {
        return !DsnSettings.isLookLocked() || DsnSettings.customizableRoles().length > 0;
    }

    static customizableRoles() {
        return game.dice3d.DiceFactory.getRoles({ customizable: true }).filter(role => role.id !== "basic");
    }

    static PROFILE_APPEARANCE(user = game.user) {
        return DsnSettings.SAVED(user).appearance ? user.getFlag("dice-so-nice", "appearance") : DsnSettings.APPEARANCE(user);
    }

    static DEFAULT_SFX() {
        return foundry.utils.deepClone(DiceSFXManager.DEFAULT_LINES);
    }

    static CONFIG(user = game.user) {
        const config = DsnSettings.OWN_CONFIG(user);
        if (DsnSettings.TABLE_OPTIONS.some(key => config[key] === null)) {
            const table = DsnSettings.TABLE_TRAY();
            for (const key of DsnSettings.TABLE_OPTIONS) config[key] ??= table[key];
        }
        return config;
    }

    //the options as the player saved them, with null where they follow the table's tray
    static OWN_CONFIG(user = game.user) {
        let userSettings = user.getFlag("dice-so-nice", "settings") ? foundry.utils.duplicate(user.getFlag("dice-so-nice", "settings")) : {};
        let config = foundry.utils.mergeObject(DsnSettings.DEFAULT_OPTIONS, userSettings, { applyOperators: true });
        delete config.appearance;
        delete config.sfxLine;
        return DsnSettings._resolveAutoQuality(config, userSettings);
    }

    //the tray when it is shown on this device, else the whole board: its window less the rim, where it is on screen (live) or where it was left
    static ROLL_AREA(live = null, tray = DsnSettings.TRAY()) {
        if (DsnSettings.CONFIG().visibility === "none" || tray.show === "off") return new RollArea();
        return TrayFrame.rollArea(live ?? DsnSettings.TRAY_PLACE(), tray.appearance);
    }

    //how it shows ("off", "always" or "rolling") and its appearance, from the settings or from what the settings window holds
    static TRAY({ table = DsnSettings.TABLE_TRAY(), state = DsnSettings.TRAY_WINDOW().state, own = DsnSettings.CONFIG() } = {}) {
        const tableShow = table.enabled ? table.show : "off";
        return {
            show: state === "follow" ? tableShow : state === "closed" ? "off" : own.trayShow,
            appearance: own.trayAppearanceFrom === "own" ? own.trayAppearance : table.appearance
        };
    }

    static TABLE_TRAY() {
        return foundry.utils.mergeObject(DsnSettings.DEFAULT_TABLE_TRAY, game.settings.get("dice-so-nice", "tableTray"));
    }

    static TRAY_WINDOW() {
        return foundry.utils.mergeObject(DsnSettings.DEFAULT_TRAY_WINDOW, game.settings.get("dice-so-nice", "trayWindow"));
    }

    static saveTrayWindow(changes) {
        return game.settings.set("dice-so-nice", "trayWindow", { ...DsnSettings.TRAY_WINDOW(), ...changes });
    }

    static TRAY_PLACE() {
        return DsnSettings.TRAY_WINDOW().position ?? TrayFrame.defaultPosition();
    }

    static APPEARANCE(user = game.user, actor = null, world = DsnSettings.WORLD_APPEARANCE()) {
        const actorAppearance = foundry.utils.deepClone(actor?.getFlag("dice-so-nice", "appearance") ?? {});
        //or the d20 of the GM would replace the one of a character with its own look
        if (actorAppearance.global) world = { global: world.global };
        const locked = DsnSettings.isLookLocked(user);
        const userAppearance = locked ? CustomDiceTerms.defaultAppearances() : foundry.utils.deepClone(user.getFlag("dice-so-nice", "appearance") ?? {});
        let appearance = DsnSettings.SAVED(user).appearance && !locked ? DsnSettings.DEFAULT_APPEARANCE(user) : DsnSettings.START_APPEARANCE(user, world);
        appearance = foundry.utils.mergeObject(appearance, userAppearance, { applyOperators: true });
        delete appearance.dimensions;
        appearance = foundry.utils.mergeObject(appearance, actorAppearance, { applyOperators: true });
        return Utils.sanitizeAppearance(appearance, user);
    }

    static ROLE_APPEARANCE(user = game.user, actor = null) {
        const userScopes = user.getFlag("dice-so-nice", "roleAppearance");
        let scopes = userScopes ? foundry.utils.duplicate(userScopes) : {};
        if (actor) {
            const actorScopes = actor.getFlag("dice-so-nice", "roleAppearance");
            if (actorScopes) {
                scopes = foundry.utils.mergeObject(scopes, foundry.utils.duplicate(actorScopes), { applyOperators: true });
            }
        }
        return Utils.sanitizeRoleScopes(scopes, user);
    }

    static ROLE_CONTEXT(user = game.user, actor = null) {
        const player = DsnSettings.ROLE_APPEARANCE(user, actor);
        let world = {};
        try {
            world = foundry.utils.duplicate(game.settings.get("dice-so-nice", "roleScopes") ?? {});
        } catch (e) {
            world = {};
        }
        Utils.sanitizeRoleScopes(world);
        const dicefactory = game.dice3d?.DiceFactory;
        const ids = new Set([...Object.keys(player), ...Object.keys(world)]);
        if (dicefactory) for (const role of dicefactory.getRoles()) ids.add(role.id);
        const context = {};
        for (const id of ids) {
            if (id === "basic") continue;
            const role = dicefactory?.getRole(id);
            if (role?.deleted) continue;
            context[id] = {
                userId: user.id,
                customizable: !!role?.customizable,
                player: player[id] ?? {},
                world: world[id] ?? {},
                defaults: role?.defaults ? foundry.utils.duplicate(role.defaults) : {}
            };
        }
        return context;
    }

    static SFX_LIST(user = game.user) {
        if (!DsnSettings.SAVED(user).sfx) return DsnSettings.DEFAULT_SFX();
        const sfxArray = user.getFlag("dice-so-nice", "sfxList");
        return Array.isArray(sfxArray) ? foundry.utils.duplicate(sfxArray) : [];
    }

    static SFX_PACKS(user = game.user) {
        const entries = user.getFlag("dice-so-nice", "sfxPacks");
        return Array.isArray(entries) ? foundry.utils.duplicate(entries) : [];
    }

    static SFX_WITH_PACKS(user = game.user) {
        return [...DsnSettings.SFX_LIST(user), ...SFXPacks.lines(DsnSettings.SFX_PACKS(user))];
    }

    static showsSFX(user) {
        return user.id == game.user.id || DsnSettings.CONFIG().showOthersSFX;
    }

    static SFX(user = game.user) {
        if (!DsnSettings.showsSFX(user))
            return [];
        return DsnSettings.SFX_WITH_PACKS(user);
    }

    /**
     * Get the full customizations settings for the animation queue
     */
    static ALL_CUSTOMIZATION(user = game.user, dicefactory = null, actor = null) {
        let specialEffects = DsnSettings.SFX(user) || [];
        game.users.forEach((other) => {
            if (other.isGM && other.id != user.id) {
                let GMSFX = DsnSettings.SFX(other);
                if (Array.isArray(GMSFX)) {
                    GMSFX = GMSFX.filter(sfx => sfx.options && sfx.options.isGlobal);
                    specialEffects = specialEffects.concat(GMSFX);
                }
            }
        });
        let config = foundry.utils.mergeObject({ appearance: DsnSettings.APPEARANCE(user, actor) }, { specialEffects: specialEffects }, { applyOperators: true });
        config.showsReactions = DsnSettings.showsSFX(user);
        config.diceLibrary = DiceLibrary.getLibraryForUser(user);
        config.roleContext = DsnSettings.ROLE_CONTEXT(user, actor);
        return config;
    }

    static ALL_CONFIG(user = game.user, actor = null) {
        let ret = foundry.utils.mergeObject(DsnSettings.CONFIG(user), { appearance: DsnSettings.APPEARANCE(user, actor) }, { applyOperators: true });
        ret.specialEffects = DsnSettings.SFX(user);
        ret.roleContext = DsnSettings.ROLE_CONTEXT(user, actor);
        return ret;
    }

    static _roleNotation(role) {
        return (!role || role === "basic") ? null : { role, options: {} };
    }
}
