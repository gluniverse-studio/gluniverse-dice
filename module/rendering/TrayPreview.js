import { Vector2 } from 'three';
import { DiceScene } from '../engine/DiceScene.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { RollAreaTray } from '../interaction/RollAreaTray.js';
import { TrayFrame } from '../ui/TrayFrame.js';
import { RollArea } from '../engine/RollArea.js';

//the tray of the settings window: drawn by the code that draws it on the board, off screen by the one "editor" renderer, then copied in a canvas of its own
export class TrayPreview {

    //the share of the preview the tray's window takes, inside the faded edges
    static FILL = 0.84;
    static MAX_PIXEL_RATIO = 1.4;
    static MAX_SHADOW_MAP = 1024;
    static _rendererSize = new Vector2();

    constructor(container, diceFactory) {
        this.container = container;
        this.diceFactory = diceFactory;
        this.outline = container.querySelector(".dsn-tray-outline");
        this.tray = new RollAreaTray({ canvasVisibility: null });
        this.tray.requestDraw = () => this.requestDraw();
        this.appearance = null;
        this.diceScene = null;
        this.canvas = null;
        this._size = { width: 0, height: 0, pixelRatio: 1 };
        this._frameRequest = null;
        this._started = false;
        this._disposed = false;
        this._resizing = new ResizeObserver(() => this._resize());
        this._resizing.observe(container);
    }

    show(appearance) {
        this.appearance = appearance;
        this._layout();
    }

    _board() {
        const { width, height } = this._size;
        const place = TrayFrame.fitted(DsnSettings.TRAY_PLACE(), RollArea.ratio(this.appearance?.transparent ? null : this.appearance));
        const scale = TrayPreview.FILL * Math.min(width / place.width, height / place.height);
        const board = { width: width / scale, height: height / scale };
        const box = game.dice3d.box.config.dimensions;
        return {
            dimensions: { ...board, sizeReference: box.sizeReference ?? { width: box.width, height: box.height } },
            place: { left: (board.width - place.width) / 2, top: (board.height - place.height) / 2, width: place.width, height: place.height },
            scale
        };
    }

    async _init() {
        this._started = true;
        const config = DsnSettings.CONFIG();
        const diceScene = new DiceScene(this.container, this.diceFactory, {
            rendererCacheKey: "editor",
            offscreen: true,
            dimensions: this._board().dimensions,
            scale: config.scale,
            autoscale: config.autoscale,
            maxPixelRatio: TrayPreview.MAX_PIXEL_RATIO,
            maxShadowMapSize: TrayPreview.MAX_SHADOW_MAP
        });
        await diceScene.initialize();
        if (this._disposed) {
            diceScene.clearScene();
            return diceScene.release();
        }
        diceScene.setupBloomPipeline();
        this.diceScene = diceScene;
        this.canvas = document.createElement("canvas");
        this._context = this.canvas.getContext("2d");
        this.container.prepend(this.canvas);
        this._fit();
        this._layout();
    }

    _resize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!width || !height) return;
        const size = this._size;
        if (width === size.width && height === size.height) return;
        this._size = { width, height, pixelRatio: 1 };
        if (!this._started) return this._init();
        if (!this.diceScene) return;
        const { dimensions } = this._board();
        this.diceScene.config.dimensions = dimensions;
        this.diceScene.setScene(dimensions);
        this._fit();
        this._layout();
    }

    //a scene sees its board at the size of its canvas, and this board is larger than the canvas
    _fit() {
        const { width, height } = this._size;
        const diceScene = this.diceScene;
        const pixelRatio = diceScene.pixelRatio();
        this._size.pixelRatio = pixelRatio;
        this.canvas.width = Math.floor(width * pixelRatio);
        this.canvas.height = Math.floor(height * pixelRatio);
        Object.assign(this.canvas.style, { width: `${width}px`, height: `${height}px` });
        diceScene.camera.position.y = diceScene.cameraHeight.max * diceScene.display.aspect;
        diceScene.camera.updateMatrixWorld();
        if (diceScene.finalComposer) diceScene.setComposerSize(width, height);
    }

    _layout() {
        if (!this.diceScene) return;
        const { place, scale } = this._board();
        const area = TrayFrame.rollArea(place, this.appearance);
        const { rect, appearance: drawn } = area;
        this.tray.draw(this.diceScene, area);
        this.outline.hidden = !!drawn;
        if (!drawn) Object.assign(this.outline.style, { left: `${rect.left * scale}px`, top: `${rect.top * scale}px`, width: `${rect.width * scale}px`, height: `${rect.height * scale}px` });
        this.requestDraw();
    }

    requestDraw() {
        if (this._frameRequest || !this.diceScene) return;
        this._frameRequest = requestAnimationFrame(() => {
            this._frameRequest = null;
            this._draw();
        });
    }

    _draw() {
        const { width, height, pixelRatio } = this._size;
        const renderer = this.diceScene.renderer;
        //the renderer is shared by every preview: it takes the size of the one it draws
        if (renderer.getPixelRatio() !== pixelRatio) DiceScene.setPixelRatio(renderer, pixelRatio);
        const size = renderer.getSize(TrayPreview._rendererSize);
        if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
        this.diceScene.renderScene();
        //copied in the same task: the browser clears the canvas of the renderer once it shows a frame
        this._context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this._context.drawImage(renderer.domElement, 0, 0);
    }

    dispose() {
        this._disposed = true;
        this._resizing.disconnect();
        cancelAnimationFrame(this._frameRequest);
        this.tray.dispose();
        if (this.diceScene) {
            this.diceScene.clearScene();
            this.diceScene.release();
            this.diceScene = null;
        }
        this.canvas?.remove();
    }
}
