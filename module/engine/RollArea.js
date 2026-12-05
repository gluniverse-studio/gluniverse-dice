import { DsnSettings } from '../settings/DsnSettings.js';

//the part of the board where the dice roll on this screen: a place, a shape, and the look of a tray or nothing
//rect is in fractions of the board, so the area follows the size of the window. A null rect is the whole board
export class RollArea {

    static DEFAULT_RECT = Object.freeze({ x: 0.25, y: 0.2, w: 0.5, h: 0.6 });

    //smallest area in CSS pixels, a smaller one leaves no room for the dice
    static MIN_SIZE = Object.freeze({ width: 240, height: 180 });

    static MODES = ["table", "mine", "none"];

    static SHOW = ["always", "rolls"];

    static shapes = new Map();

    static addShape(shape) {
        if (!shape?.id || RollArea.shapes.has(shape.id)) return;
        RollArea.shapes.set(shape.id, shape);
    }

    constructor({ rect = null, shape = "rect", tray = null, show = "always" } = {}) {
        this.rect = RollArea.normalizeRect(rect);
        this.shape = RollArea.shapes.has(shape) ? shape : "rect";
        this.tray = tray ?? null;
        this.show = RollArea.SHOW.includes(show) ? show : "always";
    }

    get isWholeBoard() {
        return !this.rect;
    }

    toObject() {
        return { rect: this.rect && { ...this.rect }, shape: this.shape, tray: this.tray && foundry.utils.deepClone(this.tray), show: this.show };
    }

    //the roll area of a player on this screen: the table tray of the Gamemaster, their own, or the whole board
    static forUser(user = game.user) {
        const { mode = "table", mine = null } = DsnSettings.CONFIG(user).rollArea ?? {};
        if (mode === "none") return new RollArea();
        if (mode === "mine") return new RollArea(mine ?? {});
        const table = game.settings.get("dice-so-nice", "tableTray");
        return new RollArea(table ?? {});
    }

    static normalizeRect(rect) {
        if (!rect) return null;
        const clamp = (value, min, max) => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
        const w = clamp(rect.w, 0.05, 1);
        const h = clamp(rect.h, 0.05, 1);
        return { x: clamp(rect.x, 0, 1 - w), y: clamp(rect.y, 0, 1 - h), w, h };
    }

    //the area in CSS pixels of a board, grown to the smallest size and kept inside the board
    static pixels(rect, width, height) {
        const r = RollArea.normalizeRect(rect) ?? { x: 0, y: 0, w: 1, h: 1 };
        const w = Math.min(width, Math.max(RollArea.MIN_SIZE.width, r.w * width));
        const h = Math.min(height, Math.max(RollArea.MIN_SIZE.height, r.h * height));
        const left = Math.min(width - w, Math.max(0, r.x * width));
        const top = Math.min(height - h, Math.max(0, r.y * height));
        return { left, top, width: w, height: h };
    }

    static fractions({ left, top, width, height }, boardWidth, boardHeight) {
        return RollArea.normalizeRect({ x: left / boardWidth, y: top / boardHeight, w: width / boardWidth, h: height / boardHeight });
    }

    //the margins of the walls, as the sidebar gives them. null for the whole board
    margins(width, height) {
        if (!this.rect) return null;
        const r = RollArea.pixels(this.rect, width, height);
        return {
            top: r.top,
            left: r.left,
            right: Math.max(0, width - r.left - r.width),
            bottom: Math.max(0, height - r.top - r.height)
        };
    }

    //a Rollable Area saved in pixels before 6.6 becomes the player's own area, in fractions of this window
    static async migrateLegacy(user = game.user) {
        const settings = user.getFlag("dice-so-nice", "settings");
        const legacy = settings?.rollingArea;
        if (!settings || !("rollingArea" in settings)) return;
        const update = { rollingArea: new foundry.data.operators.ForcedDeletion() };
        if (legacy && !settings.rollArea) {
            const rect = RollArea.fractions(legacy, window.innerWidth, window.innerHeight - 1);
            update.rollArea = { mode: "mine", mine: { rect, shape: "rect", tray: null, show: "always" } };
        }
        await user.update({ "flags.dice-so-nice.settings": update });
    }
}

RollArea.addShape({ id: "rect", name: "DICESONICE.RollAreaShapeRect" });
