const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class GMSettings extends HandlebarsApplicationMixin(ApplicationV2) {

    static DEFAULT_OPTIONS = {
        tag: "form",
        id: "dsn-gm-settings",
        classes: ["dice-so-nice"],
        form: {
            handler: GMSettings._onSubmit,
            submitOnChange: false,
            closeOnSubmit: true
        },
        window: {
            title: "DICESONICE.GMSettingsTitle",
            contentClasses: ["standard-form"]
        },
        position: {
            width: 820,
            height: 560
        },
        actions: {
            resetRow: GMSettings._onResetRow,
            resetAll: GMSettings._onResetAll,
            showWelcome: GMSettings._onShowWelcome
        }
    };

    static TABS = {
        "dsn-gm": {
            tabs: [
                { id: "rolls", icon: "fa-solid fa-dice-d20", label: "DICESONICE.GMSettingsTabRolls" },
                { id: "chat", icon: "fa-solid fa-comment", label: "DICESONICE.GMSettingsTabChat" },
                { id: "table", icon: "fa-solid fa-hand", label: "DICESONICE.GMSettingsTabTable" },
                { id: "interface", icon: "fa-solid fa-sliders", label: "DICESONICE.GMSettingsTabInterface" }
            ],
            initial: "rolls"
        }
    };

    static PARTS = {
        tabs: {
            template: "templates/generic/tab-navigation.hbs"
        },
        body: {
            template: "modules/dice-so-nice/templates/gm-settings.hbs",
            scrollable: [".tab"]
        },
        footer: {
            template: "templates/generic/form-footer.hbs"
        }
    };

    //inverted is for the settings that disable something, we show them as "enabled" in the window (eg: disabledForInitiative)
    static ROWS = [
        { tab: "rolls", id: "disabledDuringCombat", label: "showDuringCombat", hint: "showDuringCombatHint", inverted: true },
        { tab: "rolls", id: "disabledForInitiative", label: "showInitiativeRolls", inverted: true },
        { tab: "rolls", id: "hideNpcRolls", label: "showNpcRolls", inverted: true },
        { tab: "rolls", id: "animateRollTable", label: "animateRollTable", hint: "animateRollTableHint" },
        { tab: "rolls", id: "animateInlineRoll", label: "animateInlineRoll", tooltip: "animateInlineRollHint" },
        { tab: "rolls", id: "disabledForManualRolls", label: "showManualRolls", hint: "showManualRollsHint", inverted: true },
        {
            tab: "rolls", id: "secretRolls", settings: ["hide3dDiceOnSecretRolls", "showGhostDice"], label: "secretRolls",
            choices: [["0", "secretRollsNoDice"], ["1", "secretRollsGhost"], ["3", "secretRollsGhostPlayers"], ["2", "secretRollsGhostAuthor"], ["real", "secretRollsRealDice"]],
            read: get => get("hide3dDiceOnSecretRolls") ? get("showGhostDice") : "real",
            write: value => value === "real" ? { hide3dDiceOnSecretRolls: false } : { hide3dDiceOnSecretRolls: true, showGhostDice: value }
        },

        {
            tab: "chat", id: "immediatelyDisplayChatMessages", label: "showChatMessage", tooltip: "showChatMessageHint",
            choices: [["false", "showChatMessageAfterDice"], ["true", "showChatMessageImmediately"]],
            read: get => String(get("immediatelyDisplayChatMessages")),
            write: value => ({ immediatelyDisplayChatMessages: value === "true" })
        },
        {
            tab: "chat", id: "chatMessageDelay", label: "chatMessageDelay", unit: " s",
            blocked: form => form.immediatelyDisplayChatMessages === "true" ? "chatMessageDelayBlocked" : null
        },
        { tab: "chat", id: "enabledSimultaneousRollForMessage", label: "enabledSimultaneousRollForMessage", tooltip: "enabledSimultaneousRollForMessageHint" },
        { tab: "chat", id: "enabledSimultaneousRolls", label: "enabledSimultaneousRolls", tooltip: "enabledSimultaneousRollsHint" },
        { tab: "chat", id: "globalAnimationSpeed", label: "globalAnimationSpeed", tooltip: "globalAnimationSpeedHint" },
        { tab: "chat", id: "maxDiceNumber", label: "maxDiceNumber", tooltip: "maxDiceNumberHint" },

        {
            tab: "table", id: "persistentDice", label: "persistentDice", hint: "persistentDiceHint",
            blocked: form => form.allowInteractivity ? null : "persistentDiceBlocked"
        },
        {
            tab: "table", id: "interactiveThrows", label: "interactiveThrows", hint: "interactiveThrowsHint",
            blocked: form => {
                if (!form.allowInteractivity || !form.persistentDice) return "interactiveThrowsBlockedDice";
                return form.immediatelyDisplayChatMessages === "true" ? "interactiveThrowsBlockedMessage" : null;
            }
        },
        { tab: "table", id: "allowInteractivity", label: "allowInteractivity", hint: "allowInteractivityHint" },
        { tab: "table", id: "diceCanBeFlipped", label: "diceCanBeFlipped", hint: "diceCanBeFlippedHint" },
        { tab: "table", id: "physicsResults", label: "physicsResults", hint: "physicsResultsHint" },

        { tab: "interface", id: "forceCharacterOwnerAppearance", label: "forceCharacterOwnerAppearance", tooltip: "forceCharacterOwnerAppearanceHint" },
        { tab: "interface", id: "hideSidebarTab", label: "showSidebarTab", inverted: true }
    ];

    static canUse() {
        return game.user.can("SETTINGS_MODIFY");
    }

    static has(id) {
        return GMSettings.ROWS.some(row => (row.settings ?? [row.id]).some(key => id === `dice-so-nice.${key}`));
    }

    static changedCount() {
        return GMSettings.ROWS.filter(row => GMSettings._savedValue(row) !== GMSettings._defaultValue(row)).length;
    }

    static _setting(key) {
        return game.settings.settings.get(`dice-so-nice.${key}`);
    }

    static _read(row, get) {
        if (row.read) return row.read(get);
        return row.inverted ? !get(row.id) : get(row.id);
    }

    static _write(row, value) {
        if (row.write) return row.write(value);
        return { [row.id]: row.inverted ? !value : value };
    }

    static _savedValue(row) {
        return GMSettings._read(row, key => game.settings.get("dice-so-nice", key));
    }

    static _defaultValue(row) {
        return GMSettings._read(row, key => GMSettings._setting(key).default);
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.tabs = this._prepareTabs("dsn-gm");
        context.tabClasses = "vertical";
        this._opened = Object.fromEntries(GMSettings.ROWS.map(row => [row.id, GMSettings._savedValue(row)]));
        const text = key => key ? `DICESONICE.${key}` : null;
        context.rowsByTab = Object.values(context.tabs).map(tab => ({
            tab,
            welcome: tab.id === "interface",
            rows: GMSettings.ROWS.filter(row => row.tab === tab.id).map(row => {
                const value = this._opened[row.id];
                const setting = GMSettings._setting(row.id);
                const choices = row.choices?.map(([key, label]) => [key, text(label)]) ?? (setting.choices ? Object.entries(setting.choices) : null);
                return {
                    id: row.id,
                    label: text(row.label),
                    hint: text(row.hint),
                    tooltip: text(row.tooltip),
                    canBeBlocked: !!row.blocked,
                    value,
                    choices: choices?.map(([key, label]) => ({ key, label, selected: key === value })),
                    range: setting?.range
                };
            })
        }));
        context.buttons = [
            { type: "submit", icon: "fa-solid fa-save", label: "DICESONICE.Save" },
            { type: "button", action: "resetAll", icon: "fa-solid fa-rotate-left", label: "DICESONICE.GMSettingsResetChanged" }
        ];
        return context;
    }

    async _onFirstRender(context, options) {
        await super._onFirstRender(context, options);
        this.element.addEventListener("input", () => this._refreshRows());
    }

    async _onRender(context, options) {
        await super._onRender(context, options);
        this._refreshRows();
    }

    _input(row) {
        return this.element.elements[row.id];
    }

    _formValues() {
        return Object.fromEntries(GMSettings.ROWS.map(row => {
            const input = this._input(row);
            if (input.type === "checkbox") return [row.id, input.checked];
            return [row.id, input.type === "range" ? input.valueAsNumber : input.value];
        }));
    }

    _refreshRows() {
        const form = this._formValues();
        const counts = {};
        let total = 0;
        for (const row of GMSettings.ROWS) {
            const input = this._input(row);
            const group = input.closest(".form-group");
            const changed = form[row.id] !== GMSettings._defaultValue(row);
            const reason = row.blocked?.(form);
            group.classList.toggle("changed", changed);
            group.classList.toggle("blocked", !!reason);
            input.disabled = !!reason;
            if (row.blocked) group.querySelector(".gm-settings-reason span").textContent = reason ? game.i18n.localize(`DICESONICE.${reason}`) : "";
            if (input.type === "range") group.querySelector(".range-value").textContent = `${form[row.id]}${row.unit ?? ""}`;
            if (changed) {
                counts[row.tab] = (counts[row.tab] ?? 0) + 1;
                total++;
            }
        }
        for (const link of this.element.querySelectorAll("nav.tabs [data-tab]"))
            link.dataset.changed = counts[link.dataset.tab] ?? "";
        const resetAll = this.element.querySelector("[data-action=resetAll]");
        resetAll.disabled = !total;
        resetAll.querySelector("span").textContent = game.i18n.format("DICESONICE.GMSettingsResetChanged", { count: total });
    }

    _resetRows(rows) {
        for (const row of rows) {
            const value = GMSettings._defaultValue(row);
            const input = this._input(row);
            if (input.type === "checkbox") input.checked = value;
            else input.value = value;
        }
        this._refreshRows();
    }

    static _onResetRow(event, target) {
        this._resetRows(GMSettings.ROWS.filter(row => row.id === target.dataset.row));
    }

    static _onResetAll() {
        this._resetRows(GMSettings.ROWS);
    }

    static async _onShowWelcome() {
        await game.settings.set("dice-so-nice", "resetWelcomeMessage", true);
        ui.notifications.info("DICESONICE.resetWelcomeMessageDone", { localize: true });
    }

    static async _onSubmit() {
        const form = this._formValues();
        const changes = {};
        for (const row of GMSettings.ROWS)
            if (form[row.id] !== this._opened[row.id]) Object.assign(changes, GMSettings._write(row, form[row.id]));

        for (const [key, value] of Object.entries(changes))
            await game.settings.set("dice-so-nice", key, value);

        if (Object.keys(changes).some(key => GMSettings._setting(key).requiresReload))
            foundry.applications.settings.SettingsConfig.reloadConfirm({ world: true });
    }
}
