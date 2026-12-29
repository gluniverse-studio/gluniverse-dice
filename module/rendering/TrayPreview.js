import { Vector2 } from 'three';
import { DiceScene } from '../engine/DiceScene.js';
import { DsnSettings } from '../settings/DsnSettings.js';
import { RollAreaTray } from '../interaction/RollAreaTray.js';
import { DiceTray } from '../interaction/DiceTray.js';
import { ShowcaseView } from './ShowcaseView.js';
import { BlobShadows } from '../engine/BlobShadows.js';
import { TrayFrame } from '../ui/TrayFrame.js';
import { RollArea } from '../engine/RollArea.js';

//the tray of the settings window: drawn by the code that draws it on the board, off screen by the one "editor" renderer, then copied in a canvas of its own
export class TrayPreview {

    //the share of the preview the tray's window takes, inside the faded edges
    static FILL = 0.84;
    static MAX_PIXEL_RATIO = 1.4;
    static MAX_SHADOW_MAP = 1024;
    static _rendererSize = new Vector2();
    static SCOPE = "tray";
    static _count = 0;
    //x and z in dice from the middle of the board: they fit on the smallest one
    static DICE = [{ type: "d20", x: -0.85, z: -0.55, yaw: 20 }, { type: "d8", x: 0.3, z: 1.05, yaw: -25 }, { type: "d6", x: 1, z: -0.65, yaw: 15 }];

    constructor(container, diceFactory) {
        this.container = container;
        this.diceFactory = diceFactory;
        this._scope = `${TrayPreview.SCOPE}${TrayPreview._count++}:`;
        this.outline = container.querySelector(".dsn-tray-outline");
        this.tray = new RollAreaTray({ canvasVisibility: null });
        this.tray.requestDraw = () => this.requestDraw();
        this.appearance = null;
        this.diceSize = 100;
        this.dice = [];
        this.diceScene = null;
        this.canvas = null;
        this._size = { width: 0, height: 0, pixelRatio: 1 };
        this._frameRequest = null;
        this._started = false;
        this._disposed = false;
        this._resizing = new ResizeObserver(() => this._resize());
        this._resizing.observe(container);
    }

    show(appearance, diceSize) {
        this.appearance = appearance;
        this.diceSize = diceSize;
        this._layout();
    }

    _board() {
        const { width, height } = this._size;
        const box = game.dice3d.box.config.dimensions;
        const sizeReference = box.sizeReference ?? { width: box.width, height: box.height };
        const place = this.appearance ? this._trayPlace(DiceScene.diceScale(sizeReference, this.diceSize)) : sizeReference;
        const scale = TrayPreview.FILL * Math.min(width / place.width, height / place.height);
        const board = { width: width / scale, height: height / scale };
        return {
            dimensions: { ...board, sizeReference },
            place: { left: (board.width - place.width) / 2, top: (board.height - place.height) / 2, width: place.width, height: place.height },
            scale
        };
    }

    _trayPlace(diceScale) {
        const drawn = this.appearance.transparent ? null : this.appearance;
        const smallest = DiceTray.smallest(drawn, diceScale);
        const { width, height } = TrayFrame.fitted(DsnSettings.TRAY_PLACE(), RollArea.ratio(drawn), smallest);
        return { width: Math.max(width, smallest.width), height: Math.max(height, smallest.height) };
    }

    async _init() {
        this._started = true;
        const diceScene = new DiceScene(this.container, this.diceFactory, {
            rendererCacheKey: "editor",
            offscreen: true,
            dimensions: this._board().dimensions,
            diceSize: this.diceSize,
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
        this._layout(true);
        await this._makeDice();
    }

    async _makeDice() {
        const diceScene = this.diceScene;
        const textureCache = new Proxy(diceScene.renderer.scopedTextureCache, { get: (cache, key) => key === "type" ? this._scope : cache[key] });
        const dice = await Promise.all(TrayPreview.DICE.map(({ type, yaw }) => game.dice3d.pictures.lyingDie(this.diceFactory, textureCache, type, yaw)));
        if (this._disposed) return this.diceFactory.disposeCachedMaterials(this._scope);
        await diceScene.prepare(dice);
        if (this._disposed) return;
        this.dice = dice.map((object, i) => {
            const shadow = DiceScene.castsShadow(object.children[0]);
            object.castShadow = object.children[0].castShadow = shadow;
            diceScene.scene.add(object);
            return { ...TrayPreview.DICE[i], object, shadow, unit: object.scale.x, bottom: ShowcaseView._bounds(object).min.y, radius: BlobShadows.measure(object) };
        });
        this._placeDice();
        this.requestDraw();
    }

    _placeDice() {
        const { scale } = this.diceScene.display;
        const spots = this.diceScene.blobShadows;
        const ratio = scale / this.diceFactory.showcaseScale;
        spots?.begin(this.dice.length);
        for (const { object, x, z, unit, bottom, radius, shadow } of this.dice) {
            object.scale.setScalar(unit * ratio);
            object.position.set(x * scale, -bottom * ratio, z * scale);
            if (shadow) spots?.place(x * scale, z * scale, radius * ratio, 0, 1, BlobShadows.scaleOf(object.children[0]));
        }
        spots?.end();
    }

    _resize() {
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!width || !height) return;
        const size = this._size;
        if (width === size.width && height === size.height) return;
        this._size = { width, height, pixelRatio: 1 };
        if (!this._started) return this._init();
        this._layout(true);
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

    _layout(resized = false) {
        const diceScene = this.diceScene;
        if (!diceScene) return;
        const { dimensions, place, scale } = this._board();
        diceScene.config.diceSize = this.diceSize;
        if (resized || !foundry.utils.equals(dimensions, diceScene.config.dimensions)) {
            diceScene.config.dimensions = dimensions;
            diceScene.setScene(dimensions);
            this._fit();
        } else diceScene.updateScale();
        const area = this.appearance ? TrayFrame.rollArea(place, this.appearance) : new RollArea({ rect: place });
        const { rect, appearance: drawn } = area;
        this.tray.draw(diceScene, area);
        this._placeDice();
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
        this.diceFactory.disposeCachedMaterials(this._scope);
        if (this.diceScene) {
            this.diceScene.clearScene();
            this.diceScene.release();
            this.diceScene = null;
        }
        this.canvas?.remove();
    }
}
