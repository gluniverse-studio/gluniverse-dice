const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

//the roll area in a window of its own, detached from Foundry: a second screen, or a clean picture to capture. The 3D layer moves into it while it is open
export class RollAreaWindow extends HandlebarsApplicationMixin(ApplicationV2) {

    static instance = null;

    static BACKGROUNDS = ["dark", "color", "transparent"];

    static DEFAULT_OPTIONS = {
        id: "dsn-roll-area-window",
        classes: ["dice-so-nice", "dsn-roll-area-window"],
        window: {
            title: "DICESONICE.RollAreaWindowTitle",
            icon: "fa-solid fa-dice",
            resizable: true
        },
        position: { width: 960, height: 640 }
    };

    static PARTS = {
        stage: { template: "modules/dice-so-nice/templates/roll-area-window.hbs" }
    };

    //called from a click, so the browser lets the window open
    static open() {
        const app = RollAreaWindow.instance ??= new RollAreaWindow();
        if (app.rendered) {
            app.element.ownerDocument.defaultView.focus();
            return app;
        }
        app.render({ force: true, window: { detached: true } });
        return app;
    }

    get background() {
        const saved = game.settings.get("dice-so-nice", "rollAreaWindow") ?? {};
        return { mode: RollAreaWindow.BACKGROUNDS.includes(saved.mode) ? saved.mode : "dark", color: saved.color || "#00b140" };
    }

    async _prepareContext() {
        const background = this.background;
        return {
            background,
            backgrounds: Object.fromEntries(RollAreaWindow.BACKGROUNDS.map(mode => [mode, game.i18n.localize(`DICESONICE.RollAreaWindowBackground${mode[0].toUpperCase()}${mode.slice(1)}`)])),
            isColor: background.mode === "color"
        };
    }

    _onRender(context, options) {
        this._applyBackground();
        this.element.querySelector("[data-background]")?.addEventListener("change", ev => this._saveBackground({ mode: ev.target.value }));
        this.element.querySelector("[data-background-color]")?.addEventListener("change", ev => this._saveBackground({ color: ev.target.value }));
    }

    //no render: the 3D layer is in the stage
    async _saveBackground(changes) {
        await game.settings.set("dice-so-nice", "rollAreaWindow", { ...this.background, ...changes });
        this._applyBackground();
        const picker = this.element.querySelector("[data-background-color]");
        if (picker) picker.hidden = this.background.mode !== "color";
    }

    _stage() {
        return this.element.querySelector(".dsn-roll-area-stage");
    }

    _applyBackground() {
        const { mode, color } = this.background;
        this.element.dataset.background = mode;
        this.element.style.setProperty("--dsn-roll-area-background", mode === "color" ? color : "");
    }

    async _onDetach(from, to) {
        const win = to.defaultView;
        this.element.classList.add("dsn-fill");
        this._onResize = foundry.utils.debounce(() => game.dice3d.resizeBoardHost(), 300);
        win.addEventListener("resize", this._onResize);
        this._hosted = true;
        await game.dice3d.setBoardHost({ element: this._stage() });
    }

    //back in the main window, the board goes back to its place: the window has no use there
    _onAttach() {
        this.close();
    }

    _onClose(options) {
        super._onClose(options);
        if (this._hosted) game.dice3d.setBoardHost(null);
        this._hosted = false;
        RollAreaWindow.instance = null;
    }
}
