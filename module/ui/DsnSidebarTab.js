import { DiceConfig } from './DiceConfig.js';
import { GMSettings } from './GMSettings.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { Utils } from '../Utils.js';
import { COMPOUND_DICE } from '../DiceNotation.js';

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { AbstractSidebarTab } = foundry.applications.sidebar;

//sidebar tab for persistent dice - per-type counters, visibility, clear buttons
export class DsnSidebarTab extends HandlebarsApplicationMixin(AbstractSidebarTab) {

    static tabName = "dice-so-nice";

    static DEFAULT_OPTIONS = {
        id: "dice-so-nice",
        classes: ["dice-so-nice", "dsn-sidebar-tab"],
        window: {
            title: "DICESONICE.sidebarTabTitle",
            icon: "fa-solid fa-dice-d20"
        },
        actions: {
            spawn: DsnSidebarTab._onSpawn,
            remove: DsnSidebarTab._onRemove,
            toggleExtras: DsnSidebarTab._onToggleExtras,
            toggleHelp: DsnSidebarTab._onToggleHelp,
            clearMine: DsnSidebarTab._onClearMine,
            clearAll: DsnSidebarTab._onClearAll,
            openConfig: DsnSidebarTab._onOpenConfig,
            openGMSettings: DsnSidebarTab._onOpenGMSettings,
            loadSave: DsnSidebarTab._onLoadSave
        }
    };

    static PARTS = {
        content: {
            template: "modules/dice-so-nice/templates/dsn-sidebar-tab.hbs",
            root: true
        }
    };

    //dice types behind "Show more", d100 handled separately as linked pair
    static EXTRA_DICE_TYPES = ["dc", "df", "d3", "d5", "d7", "d14", "d16", "d24", "d30"];

    constructor(options = {}) {
        super(options);
        this._showExtras = false;
        this._showHelp = false;

        //re-render when persistent dice change from outside the sidebar
        this._persistentChangedHookId = Hooks.on(
            "dice-so-nice.persistentDiceChanged",
            () => this._onPersistentDiceChanged()
        );
        for (const hook of ["createSetting", "updateSetting"])
            Hooks.on(hook, setting => {
                if (this.rendered && GMSettings.has(setting.key)) this.render(false);
            });
    }

    _onPersistentDiceChanged() {
        if (this.rendered) this.render(false);
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);

        const persistentDiceEnabled = DsnSettings.persistentDiceAvailable();
        const box = game.dice3d?.box;

        let diceContext = null;
        if (persistentDiceEnabled && box) {
            const hiddenDieTypes = box.dicefactory.getHiddenDieTypes();
            const standardDice = [...box.dicefactory.systems.get("standard").dice.keys()].filter(t => !hiddenDieTypes.has(t));

            const isExtra = (t) => DsnSidebarTab.EXTRA_DICE_TYPES.includes(t);
            const isCompoundPrimary = (t) => {
                const faces = parseInt(t.slice(1));
                return !!COMPOUND_DICE[faces];
            };

            const toEntry = (type) => ({
                type,
                label: type.toUpperCase(),
                count: box.countPersistentDiceByOwner(game.user.id, type)
            });

            const main = standardDice
                .filter(t => !isExtra(t) && !isCompoundPrimary(t))
                .map(toEntry);

            const extras = standardDice
                .filter(t => isExtra(t))
                .map(toEntry);

            const allCompound = Object.entries(COMPOUND_DICE)
                .filter(([, places]) => places.every(p => standardDice.includes(p.type)))
                .map(([k, places]) => ({ faces: parseInt(k), entry: toEntry(places[0].type) }));
            const compoundDice = allCompound.filter(c => c.faces <= 100).map(c => c.entry);
            const extraCompoundDice = allCompound.filter(c => c.faces > 100).map(c => c.entry);

            diceContext = {
                mainDice: main,
                extraDice: extras,
                extraCompoundDice,
                hasExtras: extras.length > 0 || extraCompoundDice.length > 0,
                showExtras: this._showExtras,
                compoundDice
            };
        }

        const savesObject = game.user.getFlag("dice-so-nice", "saves");
        const saveNames = savesObject ? Object.keys(savesObject) : [];

        const worldInteractive = game.settings.get("dice-so-nice", "interactiveThrows");
        const userInteractive = box ? (DsnSettings.CONFIG().interactiveThrowsUser || "default") : "default";
        const interactive = {
            available: box ? (DsnSettings.interactiveThrowsAvailable() && worldInteractive !== "0") : false,
            world0: worldInteractive === "0",
            world1: worldInteractive === "1",
            world2: worldInteractive === "2",
            userDefault: userInteractive === "default",
            userDisabled: userInteractive === "disabled",
            userOff: userInteractive === "off",
            userOn: userInteractive === "on"
        };

        const visibility = box ? (DsnSettings.CONFIG().visibility || "all") : "all";
        return Object.assign(context, {
            interactive,
            persistentDiceEnabled,
            ready: !!box,
            dice: diceContext,
            isGM: !!game.user?.isGM,
            gmSettings: GMSettings.canUse() ? { changed: GMSettings.changedCount() } : null,
            showHelp: this._showHelp,
            visibilityAll: visibility === "all",
            visibilityMine: visibility === "mine",
            visibilityNone: visibility === "none",
            protectPersistent: box ? !!DsnSettings.CONFIG().protectPersistent : false,
            saves: {
                hasSaves: saveNames.length > 0,
                list: saveNames
            }
        });
    }

    _onRender(context, options) {
        super._onRender?.(context, options);
        const select = this.element.querySelector("[data-action=setVisibility]");
        if (select) {
            select.addEventListener("change", (ev) => {
                game.dice3d?.persistent.setVisibility(ev.currentTarget.value);
            });
        }

        const protect = this.element.querySelector("[data-action=setProtectPersistent]");
        if (protect) {
            protect.addEventListener("change", (ev) => {
                game.dice3d?.persistent.setProtected(ev.currentTarget.checked);
            });
        }

        const interactiveWorld = this.element.querySelector("[data-action=setInteractiveWorld]");
        if (interactiveWorld) {
            interactiveWorld.addEventListener("change", async (ev) => {
                await game.settings.set("dice-so-nice", "interactiveThrows", ev.currentTarget.value);
                this.render(false);
            });
        }

        const interactiveUser = this.element.querySelector("[data-action=setInteractiveUser]");
        if (interactiveUser) {
            interactiveUser.addEventListener("change", async (ev) => {
                const settings = game.user.getFlag("dice-so-nice", "settings") || {};
                await game.user.setFlag("dice-so-nice", "settings", { ...settings, interactiveThrowsUser: ev.currentTarget.value });
                this.render(false);
            });
        }

        if (this._statsInterval) clearInterval(this._statsInterval);
        this._statsInterval = setInterval(() => this._updateStatsFooter(), 1000);
        this._updateStatsFooter();
    }

    _onClose(options) {
        if (this._statsInterval) {
            clearInterval(this._statsInterval);
            this._statsInterval = null;
        }
        super._onClose?.(options);
    }

    _updateStatsFooter() {
        const box = game.dice3d?.box;
        const stats = box?.isVisible ? box.cachedRendererStats : null;
        const callsEl = this.element?.querySelector("[data-stat-value='calls']");
        const trisEl = this.element?.querySelector("[data-stat-value='triangles']");
        const texEl = this.element?.querySelector("[data-stat-value='textures']");
        if (callsEl) callsEl.textContent = stats ? stats.calls : "---";
        if (trisEl) trisEl.textContent = stats ? stats.triangles : "---";
        if (texEl) texEl.textContent = stats ? stats.textures : "---";
    }

    async _confirm(titleKey, contentKey) {
        return foundry.applications.api.DialogV2.confirm({
            window: { title: game.i18n.localize(titleKey) },
            content: `<p>${game.i18n.localize(contentKey)}</p>`,
            modal: true
        });
    }

    static async _onSpawn(event, target) {
        const type = target.dataset.type;
        if (!type) return;
        await this._spawn(type);
        this.render(true);
    }

    static async _onRemove(event, target) {
        const type = target.dataset.type;
        if (!type) return;
        await this._remove(type);
        this.render(true);
    }

    static _onToggleExtras() {
        this._showExtras = !this._showExtras;
        this.render(true);
    }

    static _onToggleHelp() {
        this._showHelp = !this._showHelp;
        this.render(true);
    }

    static async _onClearMine() {
        await this._clearMine();
        this.render(true);
    }

    static async _onClearAll() {
        await this._clearAll();
        this.render(true);
    }

    static _onOpenConfig() {
        new DiceConfig().render(true);
    }

    static _onOpenGMSettings() {
        new GMSettings().render(true);
    }

    static async _onLoadSave() {
        const select = this.element.querySelector("[data-action=selectSave]");
        if (!select?.value) return;
        await Utils.actionLoadSave(select.value);
        this.render(true);
    }

    async _spawn(type) {
        const dice3d = game.dice3d;
        if (!dice3d) return;

        const faces = parseInt(type.slice(1));
        const places = COMPOUND_DICE[faces];
        if (places) {
            const linkGroupId = foundry.utils.randomID();
            const primary = await dice3d.persistent.spawn(places[0].type, null, { linkGroupId, digitPlace: 0 });
            if (!primary) return;
            for (let p = 1; p < places.length; p++) {
                await dice3d.persistent.spawn(places[p].type, null, { linkGroupId, linkGroupSecondary: true, digitPlace: p });
            }
            return;
        }

        await dice3d.persistent.spawn(type);
    }

    async _remove(type) {
        const box = game.dice3d?.box;
        if (!box) return;

        const mesh = box.findMostRecentPersistentDie(type, game.user.id);
        if (!mesh) return;

        //if part of a link group (d100 pair), remove all members
        const linkGroupId = mesh.userData.linkGroupId;
        if (linkGroupId) {
            const ids = box.persistentDiceList
                .filter(m => m.userData.linkGroupId === linkGroupId)
                .map(m => m.userData.persistentId);
            await game.dice3d.persistent.remove(ids);
            return;
        }

        await game.dice3d.persistent.remove(mesh.userData.persistentId);
    }

    async _clearMine() {
        const dice3d = game.dice3d;
        if (!dice3d) return;
        const confirmed = await this._confirm(
            "DICESONICE.persistentDiceToolboxClearMineConfirmTitle",
            "DICESONICE.persistentDiceToolboxClearMineConfirm"
        );
        if (!confirmed) return;
        await dice3d.persistent.clear({ ownerUserId: game.user.id });
    }

    async _clearAll() {
        if (!game.user?.isGM) return;
        const dice3d = game.dice3d;
        if (!dice3d) return;
        const confirmed = await this._confirm(
            "DICESONICE.persistentDiceToolboxClearAllConfirmTitle",
            "DICESONICE.persistentDiceToolboxClearAllConfirm"
        );
        if (!confirmed) return;
        await dice3d.persistent.clear();
    }
}
