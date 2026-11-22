import { Utils } from '../Utils.js';
import { DiceLibrary } from '../engine/DiceLibrary.js';
import { DiceSFXManager } from '../sfx/DiceSFXManager.js';

//resolves the effective dsn settings of a user: options, appearance, role scopes and special effects
//reads game.dice3d lazily for the factory defaults and the box, so it works before the facade exists
export class DsnSettings {

    static get DEFAULT_OPTIONS() {
        const quality = {};
        switch (game.settings.get("core", "performanceMode")) {
            case 0:
                quality.bumpMapping = false;
                quality.shadowQuality = "low";
                quality.glow = false;
                quality.antialiasing = "none";
                quality.useHighDPI = false;
                quality.imageQuality = "low";
                quality.persistentDiceOutlines = false;
                quality.advancedGlass = false;
                break;
            case 1:
                quality.bumpMapping = true;
                quality.shadowQuality = "low";
                quality.glow = false;
                quality.antialiasing = "none";
                quality.useHighDPI = false;
                quality.imageQuality = "medium";
                quality.persistentDiceOutlines = false;
                quality.advancedGlass = false;
                break;
            case 2:
            case 3:
                quality.bumpMapping = true;
                quality.shadowQuality = "high";
                quality.glow = true;
                quality.antialiasing = game.canvas.app.renderer.context.webGLVersion === 2 ? "msaa" : "smaa";
                quality.useHighDPI = true;
                quality.imageQuality = "high";
                quality.persistentDiceOutlines = true;
                quality.advancedGlass = true;
                break;
        }
        return {
            visibility: "all",
            protectPersistent: false,
            showExtraDice: game.dice3d && game.dice3d.hasOwnProperty("defaultShowExtraDice") ? game.dice3d.defaultShowExtraDice : false,
            hideAfterRoll: true,
            timeBeforeHide: 2000,
            hideFX: 'fadeOut',
            autoscale: true,
            scale: 75,
            speed: 1,
            imageQuality: quality.imageQuality,
            shadowQuality: quality.shadowQuality,
            bumpMapping: quality.bumpMapping,
            sounds: true,
            soundsSurface: 'felt',
            soundsVolume: 0.5,
            canvasZIndex: 'auto',
            throwingForce: 'medium',
            useHighDPI: quality.useHighDPI,
            antialiasing: quality.antialiasing,
            glow: quality.glow,
            persistentDiceOutlines: quality.persistentDiceOutlines,
            advancedGlass: quality.advancedGlass,
            ambiance: "foyer_1k",
            showOthersSFX: true,
            immersiveDarkness: true,
            muteSoundSecretRolls: false,
            enableFlavorColorset: true,
            skipAnimationOnInactiveTab: false,
            rollingArea: false,
            persistentDiceSpawnLocation: "center",
            interactiveThrowsUser: "default",
            interactiveThrowsAutoSpawn: false
        };
    }

    //the settings of the Display tab that setQuality can change
    static QUALITY_KEYS = ["bumpMapping", "shadowQuality", "glow", "antialiasing", "useHighDPI", "advancedGlass", "persistentDiceOutlines"];

    //a can contain only some of the quality settings
    static qualityChanged(a, b) {
        return DsnSettings.QUALITY_KEYS.some(key => key in a && a[key] != b[key]);
    }

    static qualityPreset(name) {
        switch (name) {
            case "low":
                return { bumpMapping: false, shadowQuality: "low", glow: false, antialiasing: "none", useHighDPI: false, persistentDiceOutlines: false, advancedGlass: false };
            case "medium":
                return { bumpMapping: true, shadowQuality: "medium", glow: false, antialiasing: "none", useHighDPI: false, persistentDiceOutlines: false, advancedGlass: false };
            case "high":
                return {
                    bumpMapping: true, shadowQuality: "high", glow: true,
                    antialiasing: game.canvas.app.renderer.context.webGLVersion === 2 ? "msaa" : "smaa",
                    useHighDPI: true, persistentDiceOutlines: true, advancedGlass: true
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

    static interactiveThrowsAvailable() {
        return game.settings.get("dice-so-nice", "allowInteractivity") &&
            game.settings.get("dice-so-nice", "persistentDice") &&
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
                system: "standard"
            }
        };
    }

    //what a player without a saved setup gets, shown by the settings reset
    static ALL_DEFAULT_OPTIONS(user = game.user) {
        let options = foundry.utils.mergeObject(DsnSettings.DEFAULT_OPTIONS, { appearance: DsnSettings.DEFAULT_APPEARANCE(user) }, { applyOperators: true });
        foundry.utils.mergeObject(options.appearance, DsnSettings.PACKAGE_APPEARANCE(user), { applyOperators: true });
        options.specialEffects = DsnSettings.DEFAULT_SFX();
        return options;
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

    static DEFAULT_SFX() {
        return foundry.utils.deepClone(DiceSFXManager.DEFAULT_LINES);
    }

    static CONFIG(user = game.user) {
        let userSettings = user.getFlag("dice-so-nice", "settings") ? foundry.utils.duplicate(user.getFlag("dice-so-nice", "settings")) : {};
        let config = foundry.utils.mergeObject(DsnSettings.DEFAULT_OPTIONS, userSettings, { applyOperators: true });
        delete config.appearance;
        delete config.sfxLine;
        return config;
    }

    static APPEARANCE(user = game.user, actor = null) {
        let userAppearance = user.getFlag("dice-so-nice", "appearance") ? foundry.utils.duplicate(user.getFlag("dice-so-nice", "appearance")) : {};
        let appearance = DsnSettings.DEFAULT_APPEARANCE(user);
        //a player who never saved their look starts from the package defaults
        if (!DsnSettings.SAVED(user).appearance)
            appearance = foundry.utils.mergeObject(appearance, DsnSettings.PACKAGE_APPEARANCE(user), { applyOperators: true });
        appearance = foundry.utils.mergeObject(appearance, userAppearance, { applyOperators: true });
        delete appearance.dimensions;
        if (actor) {
            let actorAppearance = actor.getFlag("dice-so-nice", "appearance");
            if (actorAppearance) {
                actorAppearance = foundry.utils.duplicate(actorAppearance);
                appearance = foundry.utils.mergeObject(appearance, actorAppearance, { applyOperators: true });
            }
        }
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

    //the sfx lines of a user, without the showOthersSFX filter of SFX()
    static SFX_LIST(user = game.user) {
        if (!DsnSettings.SAVED(user).sfx) return DsnSettings.DEFAULT_SFX();
        const sfxArray = user.getFlag("dice-so-nice", "sfxList");
        return Array.isArray(sfxArray) ? foundry.utils.duplicate(sfxArray) : [];
    }

    static SFX(user = game.user) {
        if (!DsnSettings.CONFIG().showOthersSFX && user.id != game.user.id)
            return [];
        return DsnSettings.SFX_LIST(user);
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
