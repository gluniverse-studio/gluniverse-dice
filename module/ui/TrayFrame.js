import { RollArea } from '../engine/RollArea.js';

const { ApplicationV2, DialogV2 } = foundry.applications.api;

export class TrayFrame extends ApplicationV2 {

    static DEFAULT_OPTIONS = {
        id: "dice-so-nice-tray",
        classes: ["dice-so-nice", "dsn-tray-frame"],
        window: {
            title: "DICESONICE.TrayTitle",
            icon: "fa-solid fa-dice",
            resizable: true,
            minimizable: false
        },
        actions: {
            traySettings: TrayFrame._onTraySettings
        }
    };

    //how far in from the rim's outer edge the grip and the corner sit at most, in css pixels
    static EDGE = 0.125 * RollArea.DIE;

    //they stay this far inside the 3D layer, half the grip's bar: near an edge of the screen the top of the rim is drawn past it
    static ROOM = 12;

    static FIT_STEP = 1e-4;
    static FIT_PASSES = 10;

    constructor(tray) {
        super();
        this.tray = tray;
        this._inside = false;
        this._resizeFrom = null;
        this._placed = null;
        this._pagePlace = null;
        this._pointerView = null;
        this._over = false;
        this._pressed = false;
        this._onPointerMove = this._onPointerMove.bind(this);
        this._onResizeStart = this._onResizeStart.bind(this);
        this._onPress = this._onPress.bind(this);
        this._onRelease = this._onRelease.bind(this);
        this._onHover = this._onHover.bind(this);
    }

    static areaRect(place, appearance) {
        const { left, top, width, height } = TrayFrame.boardPlace(place, appearance);
        const rim = RollArea.rimWidth(appearance, RollArea.scale(appearance, width, height));
        return { left: left + rim, top: top + rim, width: width - 2 * rim, height: height - 2 * rim };
    }

    //in its own browser window the board is drawn smaller than the window so the camera draws its whole rim inside: a point x out of the walls and y high, at s from the middle, is drawn at (s - rim + x * spread) * camera / (camera - y)
    static boardPlace(place, appearance) {
        const layer = place.layer;
        if (!layer || !appearance) return place;
        const ratio = RollArea.ratio(appearance);
        const cx = layer.width / 2, cy = layer.height / 2;
        //the spread of a stretched outline follows the board's proportions, and the rim of a file the board's size: each pass takes the last board's, until it holds
        let board = place;
        for (let pass = 0; pass < TrayFrame.FIT_PASSES; pass++) {
            const scale = RollArea.scale(appearance, board.width, board.height);
            const rim = RollArea.rimWidth(appearance, scale);
            const profile = RollArea.profile(appearance, scale);
            const side = (room, spread) => Math.min(...profile.map(([x, y]) => room * (layer.camera - y) / layer.camera + rim - spread * x));
            const spread = RollArea.spread(appearance.shape, TrayFrame._walls(board, rim));
            const left = cx - side(cx - Math.max(place.left, 0), spread[0]);
            const top = cy - side(cy - Math.max(place.top, 0), spread[1]);
            const right = cx + side(Math.min(place.left + place.width, layer.width) - cx, spread[2]);
            const bottom = cy + side(Math.min(place.top + place.height, layer.height) - cy, spread[3]);
            const last = board;
            board = { left, top, width: right - left, height: bottom - top };
            if (ratio) board = TrayFrame._inRatio(board, ratio);
            if (Math.abs(board.width - last.width) + Math.abs(board.height - last.height) < TrayFrame.FIT_STEP) break;
        }
        return board;
    }

    static _inRatio({ left, top, width, height }, ratio) {
        const fitted = Math.min(width, height * ratio);
        return { left: left + (width - fitted) / 2, top: top + (height - fitted / ratio) / 2, width: fitted, height: fitted / ratio };
    }

    static windowSize({ width, height }, appearance, layer) {
        if (!appearance) return { width, height };
        const scale = RollArea.scale(appearance, width, height);
        const rim = RollArea.rimWidth(appearance, scale);
        const profile = RollArea.profile(appearance, scale);
        const spread = RollArea.spread(appearance.shape, TrayFrame._walls({ left: 0, top: 0, width, height }, rim));
        const side = (half, spread) => Math.max(...profile.map(([x, y]) => (half - rim + spread * x) * layer.camera / (layer.camera - y)));
        return { width: side(width / 2, spread[0]) + side(width / 2, spread[2]), height: side(height / 2, spread[1]) + side(height / 2, spread[3]) };
    }

    static _walls({ left, top, width, height }, rim) {
        return { left: left + rim, top: top + rim, right: left + width - rim, bottom: top + height - rim };
    }

    static rollArea(place, appearance) {
        const drawn = appearance.transparent ? null : appearance;
        const fitted = place.layer ? place : TrayFrame.fitted(place, RollArea.ratio(drawn));
        return new RollArea({ rect: TrayFrame.areaRect(fitted, drawn), shape: drawn ? drawn.shape : "rect", appearance: drawn });
    }

    static fitted(place, ratio, minimum = null, screen = TrayFrame.screen()) {
        if (!ratio || Math.abs(place.width / place.height - ratio) < 1e-9) return place;
        const { width, height } = TrayFrame._bounded(Math.sqrt(place.width * place.height * ratio), Math.sqrt(place.width * place.height / ratio), minimum, screen);
        return {
            left: Math.min(Math.max(place.left + (place.width - width) / 2, 0), Math.max(screen.width - width, 0)),
            top: Math.min(Math.max(place.top + (place.height - height) / 2, 0), Math.max(screen.height - height, 0)),
            width, height
        };
    }

    static resized({ width, height }, ratio, minimum, screen) {
        const along = (width * ratio + height) / (ratio * ratio + 1);
        return TrayFrame._bounded(along * ratio, along, minimum, screen);
    }

    static _bounded(width, height, minimum, screen) {
        const larger = minimum ? Math.max(1, minimum.width / width, minimum.height / height) : 1;
        const smaller = Math.min(1, screen.width / (width * larger), screen.height / (height * larger));
        return { width: width * larger * smaller, height: height * larger * smaller };
    }

    static samePlace(a, b) {
        return ["left", "top", "width", "height"].every(key => Math.abs(a[key] - b[key]) < 0.5);
    }

    static screen(page = document) {
        return { width: page.documentElement.clientWidth, height: page.documentElement.clientHeight };
    }

    //about 1000 x 690 pixels of floor on a 1920 x 1080 screen, in the middle of the board left of the sidebar
    static defaultPosition() {
        const width = Math.round(window.innerWidth * 0.54);
        const height = Math.round(window.innerHeight * 0.667);
        const board = ui.sidebar?.element?.getBoundingClientRect().left ?? window.innerWidth;
        return { left: Math.round(Math.max(0, (board - width) / 2)), top: Math.round((window.innerHeight - height) / 2), width, height };
    }

    //the open settings window is brought back, as a second one would hide it without closing it. Foundry keeps a closing one registered until its animation ends
    static async _onTraySettings() {
        const open = foundry.applications.instances.get("dice-config");
        if (open?.state > ApplicationV2.RENDER_STATES.NONE) {
            open.changeTab("tray", "dsn-main");
            return open.maximize().then(() => open.bringToFront());
        }
        await open?.close();
        const { type } = game.settings.menus.get("dice-so-nice.dice-so-nice");
        new type().render({ force: true, tab: { "dsn-main": "tray" } });
    }

    async _renderHTML() {}

    _replaceHTML() {}

    _canDetach() {
        return false;
    }

    _canAttach() {
        return false;
    }

    _getFrameButtons(options) {
        return [
            { icon: "fa-solid fa-gear", label: "DICESONICE.TraySettings", action: "traySettings" },
            { icon: "fa-solid fa-arrow-up-right-from-square", label: "APPLICATION.ACTIONS.Detach", action: "detach" },
            { icon: "fa-solid fa-arrow-down-to-square", label: "APPLICATION.ACTIONS.Attach", action: "attach" }
        ];
    }

    async _renderFrame(options) {
        const frame = await super._renderFrame(options);
        const header = this.window.header;
        const start = document.createElement("span");
        start.className = "dsn-tray-controls";
        const end = start.cloneNode();
        const grip = document.createElement("span");
        grip.className = "dsn-tray-grip";
        start.append(header.querySelector('[data-action="traySettings"]'));
        end.append(...header.querySelectorAll("button.header-control"));
        header.append(start, grip, end);
        this._showDetach(true);
        return frame;
    }

    //the pointer can be over the hidden one when the window moves: it has no tooltip, or foundry would show it
    _showDetach(shown) {
        for (const [action, show] of [["detach", shown], ["attach", !shown]]) {
            const button = this.window.header.querySelector(`[data-action="${action}"]`);
            button.hidden = !show;
            button.toggleAttribute("data-tooltip", show);
        }
    }

    _attachFrameListeners() {
        super._attachFrameListeners();
        const { header, resize } = this.window;
        header.addEventListener("pointerdown", this._onPress);
        resize.addEventListener("pointerdown", this._onResizeStart);
        for (const handle of [header, resize]) {
            handle.addEventListener("pointerenter", this._onHover);
            handle.addEventListener("pointerleave", this._onHover);
        }
    }

    _onRender(context, options) {
        this.refresh();
        this.tray.placeCanvas();
    }

    //a tray drawn from a file keeps its proportions in the page: in its own browser window boardPlace fits it
    _updatePosition(position) {
        const minimum = this.tray.minimumSize();
        const ratio = this.element && !this.detached ? RollArea.ratio(this.tray.area?.appearance) : null;
        const size = ratio ? TrayFrame.resized(position, ratio, minimum, TrayFrame.screen(this.element.ownerDocument)) : { width: Math.max(position.width, minimum.width), height: Math.max(position.height, minimum.height) };
        return super._updatePosition({ ...position, ...size });
    }

    _onPosition(position) {
        if (this._resizeFrom) return;
        this._placeControls();
        this.tray.framePosition();
    }

    //where the tray is: while foundry stretches the window, the tray keeps its place and the window shows as an outline
    get place() {
        const { left, top, width, height } = this._resizeFrom ?? this.position;
        return this.detached ? { left, top, width, height, layer: this.tray.layer() } : { left, top, width, height };
    }

    get detached() {
        return !!this.window.windowId;
    }

    get pagePlace() {
        return this.detached ? this._pagePlace ?? this.place : this.place;
    }

    detachWindow(options) {
        this._pagePlace = this.place;
        return super.detachWindow(options);
    }

    _onDetach(from, to) {
        const view = to.defaultView;
        //the pointer never leaves the control that was clicked: its tooltip would stay on screen
        game.tooltip.deactivate();
        this._letGo();
        this._showDetach(false);
        this.tray.frameMoved();
        this.setPosition({ left: 0, top: 0, width: view.innerWidth, height: view.innerHeight });
        this.refresh();
        //closing that window brings the tray back to the page: foundry would close the tray
        view.addEventListener("pagehide", () => {
            if (this.rendered && this.element.ownerDocument === to) this.attachWindow();
        }, { once: true });
    }

    //the tray comes back where it was in the page, not where foundry maps its window on the screen
    _onAttach(from, to) {
        game.tooltip.deactivate();
        this._letGo();
        this._showDetach(true);
        this.tray.frameMoved();
        this.setPosition(this.tray.place(this._pagePlace));
        this._pagePlace = null;
        this.refresh();
    }

    _onResizeStart(event) {
        this._resizeFrom = { ...this.position };
        this.element.classList.add("dsn-tray-resizing");
        //foundry only takes the pointer on its first move. Our corner is drawn past the window, so the pointer could already be outside it
        this.window.resize.setPointerCapture(event.pointerId);
        this._onPress();
    }

    _onPress() {
        this._pressed = true;
        this.element.addEventListener("pointerup", this._onRelease, { capture: true });
        this.element.addEventListener("pointercancel", this._onRelease, { capture: true });
        this._followHand();
    }

    _onRelease() {
        this.element.removeEventListener("pointerup", this._onRelease, { capture: true });
        this.element.removeEventListener("pointercancel", this._onRelease, { capture: true });
        this._pressed = false;
        if (this._resizeFrom) {
            this._resizeFrom = null;
            this.element.classList.remove("dsn-tray-resizing");
            this._onPosition(this.position);
        }
        this._followHand();
    }

    _onHover(event) {
        this._over = event.type === "pointerenter";
        this._followHand();
    }

    _followHand() {
        this.tray.frameHeld(this._over || this._pressed);
    }

    //a window that changes document gets no leave event from the one it left
    _letGo() {
        this._over = this._pressed = false;
        this._followHand();
    }

    bringToFront() {
        super.bringToFront();
        if (this.rendered) this.tray.placeCanvas();
    }

    //Escape closes every window: the tray stays
    async close(options = {}) {
        if (options.closeKey) return this;
        //a close the settings did not ask for turns the tray off on this device: the player confirms it first
        if (this.tray.shown) {
            const confirmed = await DialogV2.confirm({
                window: { title: game.i18n.localize("DICESONICE.TrayCloseTitle") },
                content: `<p>${game.i18n.localize("DICESONICE.TrayCloseText")}</p>`
            });
            if (!confirmed) return this;
        }
        return super.close(options);
    }

    async _preClose(options) {
        this.tray.frameClosing();
    }

    _onClose(options) {
        this._pointerView?.removeEventListener("pointermove", this._onPointerMove);
        this._pointerView = null;
        this._inside = false;
        this._letGo();
        this._resizeFrom = null;
        this._placed = null;
        this._pagePlace = null;
        this.tray.frameClosed();
    }

    //foundry calls back a window that comes back to the page before it counts as rendered
    refresh() {
        if (!this.element) return;
        const bare = !this.tray.area.appearance;
        this.element.classList.toggle("dsn-tray-bare", bare);
        const view = bare ? this.element.ownerDocument.defaultView : null;
        if (view !== this._pointerView) {
            this._pointerView?.removeEventListener("pointermove", this._onPointerMove);
            view?.addEventListener("pointermove", this._onPointerMove, { passive: true });
            this._pointerView = view;
        }
        if (!bare) {
            this._inside = false;
            this.element.classList.remove("dsn-tray-inside");
        }
        this.element.classList.toggle("dsn-tray-away", this.tray.away);
        this._placeControls();
    }

    //their places on the floor change with the size, the shape, the appearance and the box: a move only leans them again
    _placeControls() {
        const { shape, appearance } = this.tray.area;
        const { left, top, width, height } = this.detached ? TrayFrame.boardPlace(this.place, appearance) : this._resizeFrom ?? this.position;
        const scene = appearance ? this.tray.scene : null;
        let placed = this._placed;
        if (placed?.width !== width || placed.height !== height || placed.shape !== shape || placed.appearance !== appearance || placed.scene !== scene) {
            const scale = RollArea.scale(appearance, width, height);
            const rim = RollArea.rimWidth(appearance, scale);
            const inset = Math.min(rim / 2, TrayFrame.EDGE);
            const line = RollArea.offset(RollArea.boundary(shape, { left: rim, top: rim, right: width - rim, bottom: height - rim }), rim - inset);
            const cx = width / 2, cy = height / 2;
            const length = Math.hypot(width - 2 * inset, height - 2 * inset);
            const dx = (width - 2 * inset) / length, dy = (height - 2 * inset) / length;
            const up = RollArea.chord(line, cx, cy, 0, -1)[1];
            const out = RollArea.chord(line, cx, cy, dx, dy)[1];
            placed = this._placed = {
                width, height, shape, appearance, scene,
                gripX: cx, gripY: cy - up, cornerX: cx + out * dx, cornerY: cy + out * dy,
                lean: scene ? scene.lean(RollArea.rimHeight(appearance, scale)) : 0,
                layerWidth: scene?.display.currentWidth ?? 0, layerHeight: scene?.display.currentHeight ?? 0
            };
        } else if (!placed.lean) return;
        const { left: x, top: y } = this.position;
        const style = this.element.style;
        style.setProperty("--dsn-grip-x", `${TrayFrame._onTop(left + placed.gripX, placed.layerWidth, placed.lean) - x}px`);
        style.setProperty("--dsn-grip-y", `${TrayFrame._onTop(top + placed.gripY, placed.layerHeight, placed.lean) - y}px`);
        style.setProperty("--dsn-corner-x", `${TrayFrame._onTop(left + placed.cornerX, placed.layerWidth, placed.lean) - x}px`);
        style.setProperty("--dsn-corner-y", `${TrayFrame._onTop(top + placed.cornerY, placed.layerHeight, placed.lean) - y}px`);
    }

    static _onTop(at, size, lean) {
        if (!lean) return at;
        return Math.min(size - TrayFrame.ROOM, Math.max(TrayFrame.ROOM, at + (at - size / 2) * lean));
    }

    //a window being moved or resized stays shown when the pointer gets ahead of it
    _onPointerMove(event) {
        const { left, top, width, height } = this.position;
        const over = event.clientX >= left && event.clientX <= left + width && event.clientY >= top && event.clientY <= top + height;
        const inside = over || (this._inside && event.buttons > 0);
        if (inside === this._inside) return;
        this._inside = inside;
        this.element.classList.toggle("dsn-tray-inside", inside);
    }
}
