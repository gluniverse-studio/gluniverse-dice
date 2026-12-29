import { DsnSettings } from '../settings/DsnSettings.js';
import { RollArea } from '../engine/RollArea.js';
import { TrayFrame } from '../ui/TrayFrame.js';
import { RollAreaTray } from './RollAreaTray.js';
import { DiceScene } from '../engine/DiceScene.js';

export class DiceTray {

    //the place of the window is saved this long after its last move, in ms
    static SAVE_DELAY = 500;

    static MIN_DICE = 3.5;

    constructor({ canvas, moveRollArea, canvasMoved, releaseCanvas, trayHides, trayHeld, layerSize }) {
        this.canvas = canvas;
        this.layerSize = layerSize;
        this.moveRollArea = moveRollArea;
        this.canvasMoved = canvasMoved;
        this.releaseCanvas = releaseCanvas;
        this.trayHides = trayHides;
        this.trayHeld = trayHeld;
        this.frame = new TrayFrame(this);
        this.box = null;
        this.area = null;
        this.show = null;
        this.shown = false;
        this.away = false;
        this._layerObserver = null;
        this._saveTimer = null;
        this._ratio = null;
        this._drawn = null;
    }

    attach(box, area) {
        this.box = box;
        this.follow(area, this.show ?? DsnSettings.TRAY().show);
        //the grip sits on the rim as the camera of this box draws it, and the box has a camera once it is ready
        box.ready?.then(() => {
            if (this.box === box && this.shown) this.frame.refresh();
        });
    }

    get livePlace() {
        return this.frame.rendered ? this.frame.place : null;
    }

    //the tray with its rim, in css pixels of the window it is in
    outerRect() {
        const { left, top, width, height } = TrayFrame.boardPlace(this.livePlace ?? this.place(), this.area.appearance);
        return { left, top, width, height };
    }

    get scene() {
        return this.box?.diceScene?.camera ? this.box.diceScene : null;
    }

    layer() {
        const { width, height } = this.layerSize(this.frame.element.ownerDocument.defaultView);
        return { width, height, camera: DiceScene.cameraAbove(height) };
    }

    //true when the window moved: a tray drawn from a file, or no more, gives it other proportions
    follow(area, show) {
        this.area = area;
        this.show = show;
        const open = !!area.rect;
        const ratio = RollArea.ratio(area.appearance);
        let moved = false;
        if (open !== this.shown) {
            this.shown = open;
            if (open) this.frame.render({ force: true, position: this.place() });
            else this.frame.close();
        } else if (open && ratio !== this._ratio && this.frame.rendered && !this.frame.detached) {
            this.frame.setPosition(this.place());
            moved = true;
        }
        this._ratio = ratio;
        const drawn = !!area.appearance;
        if (drawn !== this._drawn && this.frame.rendered) this.releaseCanvas();
        this._drawn = drawn;
        if (open) this.frame.refresh();
        this._followLayer();
        return moved;
    }

    place(base = DsnSettings.TRAY_PLACE()) {
        return TrayFrame.fitted(base, RollArea.ratio(this.area?.appearance), this.minimumSize());
    }

    //shown only while dice roll, the tray hides with the 3D layer, except in its own browser window, which would show an empty background between rolls
    _followLayer() {
        const hides = this.shown && this.show === "rolling" && !this.frame.detached;
        if (hides !== !!this._layerObserver) {
            if (hides) {
                this._layerObserver = new MutationObserver(() => this._onLayer());
                this._layerObserver.observe(this.canvas(), { attributeFilter: ["style"] });
            } else {
                this._layerObserver.disconnect();
                this._layerObserver = null;
            }
        }
        this.trayHides(hides);
        this._onLayer();
    }

    _onLayer() {
        const { display, opacity, transition } = this._layerObserver ? this.canvas().style : {};
        const away = display === "none";
        //the tray may have moved or changed while nothing was drawn
        if (this.away && !away && this.box.initialized) {
            this.box.isVisible = true;
            this.box._redraw();
        }
        this.away = away;
        const element = this.frame.element;
        if (!element) return;
        element.classList.toggle("dsn-tray-away", away);
        Object.assign(element.style, { opacity: opacity ?? "", transition: transition ?? "" });
    }

    framePosition() {
        if (!this.shown) return;
        //the window and the 3D layer are in two browser windows for a moment when the window leaves the page or comes back
        if (this.canvas().ownerDocument === this.frame.element.ownerDocument) this.moveRollArea(TrayFrame.areaRect(this.frame.place, this.area.appearance));
        if (this.frame.detached) return;
        clearTimeout(this._saveTimer);
        //the place a tray drawn from a file gives the window is not saved: the one the player left stays, until the player moves the window
        if (RollArea.ratio(this.area.appearance) && TrayFrame.samePlace(this.frame.pagePlace, this.place())) return;
        this._saveTimer = setTimeout(() => DsnSettings.saveTrayWindow({ position: this.frame.pagePlace }), DiceTray.SAVE_DELAY);
    }

    frameMoved() {
        this.frame.element.before(this.canvas());
        this._followLayer();
        this.canvasMoved();
    }

    //a window closed by the player, or by anything else than the settings, stays closed on this device
    frameClosing() {
        clearTimeout(this._saveTimer);
        if (!this.shown) return;
        this.shown = false;
        DsnSettings.saveTrayWindow({ state: "closed", position: this.frame.pagePlace });
    }

    frameClosed() {
        this.releaseCanvas();
    }

    frameHeld(held) {
        this.trayHeld(held);
    }

    //in its own browser window the tray has nothing to stack over, and focusing that window would take the keyboard from the page
    raise() {
        if (!this._holdsCanvas()) return false;
        if (!this.frame.detached && DsnSettings.CONFIG().canvasZIndex !== "under") this.frame.bringToFront();
        return true;
    }

    //a tray with nothing drawn leaves the 3D layer where the "3D layer position" setting puts it, as a rollable area did
    _holdsCanvas() {
        return this.frame.rendered && (!!this.area.appearance || this.frame.detached);
    }

    //the 3D layer goes just before the window, at its level: the window is drawn over the tray and the dice
    placeCanvas() {
        if (!this._holdsCanvas()) return false;
        const canvas = this.canvas();
        const element = this.frame.element;
        canvas.style.zIndex = element.style.zIndex;
        if (canvas.nextElementSibling !== element) element.before(canvas);
        return true;
    }

    holds(element) {
        return this.frame.rendered && this.frame.window.content.contains(element);
    }

    minimumSize() {
        const appearance = this.area?.appearance;
        const board = DiceTray.smallest(appearance, this.box?.diceScene?.display.scale ?? 0);
        return this.frame.detached ? TrayFrame.windowSize(board, appearance, this.layer()) : board;
    }

    //a tray drawn from a file keeps its proportions, with its floor at least that wide and high
    static smallest(appearance, diceScale) {
        const floor = DiceTray.MIN_DICE * diceScale / RollAreaTray.PX;
        if (RollArea.ratio(appearance)) {
            const { file: { floor: [width, height] }, rim } = RollArea.modelOf(appearance);
            const scale = floor / Math.min(width, height);
            return { width: (width + 2 * rim.width) * scale, height: (height + 2 * rim.width) * scale };
        }
        const size = floor + 2 * RollArea.rimWidth(appearance);
        return { width: size, height: size };
    }

    async fitDice() {
        await this.box.ready;
        if (!this.shown || !this.frame.rendered || this.frame.detached) return;
        const { width, height } = this.frame.position;
        const smallest = this.minimumSize();
        if (width < smallest.width || height < smallest.height) this.frame.setPosition();
    }
}
