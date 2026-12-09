import { DsnSettings } from '../settings/DsnSettings.js';

export class AutoQuality {

    //a throw is slow when the median time between its frames is at least SLOW_FRAME_MS and at least SLOW_RATIO times the one of the page before the throw
    static SLOW_FRAME_MS = 25;
    static SLOW_RATIO = 1.5;
    static SLOW_THROWS = 2;
    //the first frames of a throw contain the spawn, the shader compilation and the texture uploads, so we skip them. At 2x and 3x speed, a throw is 2 or 3 times shorter: SKIPPED_FRAMES and MIN_SPAN_MS are divided by the speed
    static SKIPPED_FRAMES = 10;
    static MIN_SPAN_MS = 500;
    static MIN_FRAMES = 5;
    static MAX_DICE = 20;
    //a frame this long is a hidden tab or a frozen page, not the dice
    static STALL_MS = 1000;

    constructor({ queue, rebuild, packageQuality, settingsOpen }) {
        this.queue = queue;
        this.rebuild = rebuild;
        this.packageQuality = packageQuality;
        this.settingsOpen = settingsOpen;
        this.box = null;
        this._throw = null;
        this._page = null;
        this._slowThrows = 0;
        this._lowering = null;
        this._onVisibility = () => {
            if (this._throw) this._throw.hidden = true;
        };
    }

    attach(box) {
        this.box = box;
        this._throw = null;
        box.throwWatch = this;
        box.view.document.addEventListener("visibilitychange", this._onVisibility);
        //a rebuild makes long frames, we don't want them in the measure of the page
        box.lastRenderAt = performance.now();
    }

    watch() {
        this._throw = null;
        if (!this._listening() || !canvas.fps?.values?.length) return null;
        this.measurePage();
        if (!this._page) return null;
        this._throw = { page: this._page, frames: [], hidden: false };
        return this._throw.frames;
    }

    //canvas.fps contains the last 60 frames of the frame meter of foundry. We only use it when the board did not draw during these frames. While dice stay on the table, the throws use the last measure
    measurePage() {
        const fps = canvas.fps?.values;
        if (!(fps?.length >= 60)) return;
        const span = fps.reduce((sum, value) => sum + 1000 / value, 0);
        if (performance.now() - this.box.lastRenderAt > span) this._page = 1000 / AutoQuality.median(fps);
    }

    landed(dice, speed = 1) {
        const measured = this._throw;
        this._throw = null;
        if (!measured || measured.hidden || dice > AutoQuality.MAX_DICE || !this._listening() || this.settingsOpen()) return;
        const frames = measured.frames.slice(Math.ceil(AutoQuality.SKIPPED_FRAMES / speed));
        const span = frames.reduce((sum, ms) => sum + ms, 0);
        if (frames.length < AutoQuality.MIN_FRAMES || span < AutoQuality.MIN_SPAN_MS / speed || frames.some(ms => ms >= AutoQuality.STALL_MS)) return;
        const median = AutoQuality.median(frames);
        if (median < AutoQuality.SLOW_FRAME_MS || median < AutoQuality.SLOW_RATIO * measured.page) {
            this._slowThrows = 0;
            return;
        }
        if (++this._slowThrows < AutoQuality.SLOW_THROWS) return;
        this._slowThrows = 0;
        this._lowering = this._lower().catch(err => console.error("[Dice So Nice] automatic quality failed", err)).finally(() => this._lowering = null);
    }

    _listening() {
        return !this._lowering && !this.packageQuality() && DsnSettings.CONFIG().imageQuality === "auto" && DsnSettings.autoQuality().imageQuality !== "low";
    }

    async _lower() {
        const levels = DsnSettings.AUTO_LEVELS;
        const quality = DsnSettings.autoQuality();
        const lowered = { level: quality.imageQuality, gpu: DsnSettings.rendererInfo() };
        //on a high density screen (4K, Retina...), uhd alone can make the dice slow: we turn it off first and keep the rest
        if (quality.useHighDPI && this.box.view.devicePixelRatio > 1)
            lowered.uhd = false;
        else
            lowered.level = levels[levels.indexOf(lowered.level) - 1];
        await game.settings.set("dice-so-nice", "autoQuality", lowered);
        do {
            while (this.box.hasEphemeralDice()) await new Promise(resolve => setTimeout(resolve, 250));
            await this.queue.settled();
        } while (this.box.hasEphemeralDice());
        await this.rebuild();
        if (!this.packageQuality()) ui.notifications.info(game.i18n.format("DICESONICE.autoQualityLowered", { level: DsnSettings.autoQualityLabel() }));
    }

    static median(values) {
        const sorted = Float64Array.from(values).sort();
        return sorted[sorted.length >> 1];
    }
}
