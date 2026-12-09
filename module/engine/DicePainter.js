import { DiceLayout } from './DiceLayout.js';
import { DiceColors } from './DiceColors.js';
import { Source, RepeatWrapping } from 'three';

///!\ Chrome 151 bug on a gpu canvas: under a clip that is not a rectangle, a draw with a blend that reads the canvas (multiply, destination-out...) can be swapped with the draw before it.
//So we only blend under a rectangle clip (like on a tile of legacy), and we only do plain draws under a clip that is not a rectangle /!\
export class DicePainter {

    static plans = new Map();

    static mirroredPictures = new WeakMap();
    static MIRRORED = 0.125;
    static RELEASE_DELAY = 30000;

    static plan(key, layout) {
        if (!this.plans.has(key))
            this.plans.set(key, DiceLayout.plan(layout));
        const plan = this.plans.get(key);
        plan.masks ??= DiceLayout.masks(layout, plan);
        this._releaseLater();
        return plan;
    }

    static _releaseLater() {
        clearTimeout(this._releaseTimer);
        this._releaseTimer = setTimeout(() => this.release(), this.RELEASE_DELAY);
    }

    static release() {
        for (const plan of this.plans.values())
            plan.masks = null;
        this.mirroredPictures = new WeakMap();
    }

    static textured(texture) {
        return !!texture && texture.name != '' && texture.name != 'none';
    }

    static NOTHING = new Proxy({}, { get: () => () => {}, set: () => true });

    static both(a, b) {
        return new Proxy(a, {
            get: (target, key) => typeof target[key] == "function" ? (...args) => {
                b[key](...args);
                return target[key](...args);
            } : target[key],
            set: (target, key, value) => {
                target[key] = b[key] = value;
                return true;
            }
        });
    }

    static paint([context, contextBump, contextEmissive], layout, plan, faces, { colour, background, labels, textureBump }) {
        contextBump.fillStyle = "#FFFFFF";
        contextBump.fillRect(0, 0, layout.width, layout.height);
        contextEmissive.fillStyle = "#000000";
        contextEmissive.fillRect(0, 0, layout.width, layout.height);
        const bodies = this._bodies(faces, plan);
        const drawn = faces.filter(face => face.look.drawn);
        for (const face of drawn) {
            for (const ctx of [context, contextBump]) {
                ctx.save();
                DiceLayout.clip(ctx, face.fill);
            }
            bodies.draw(context, face);
            const texture = face.look.texture;
            if (this.textured(texture) && texture.bump != '' && textureBump(face) !== this.NOTHING)
                this.picture(textureBump(face), texture.bump, face, true);
            context.restore();
            contextBump.restore();
        }
        this._gutters(context, layout, faces, bodies, colour);
        this._seams(context, layout, plan, faces, bodies);
        //a background image covers the edges of its face too, so we draw the edges again over it
        for (const face of drawn) {
            if (!background(face))
                continue;
            context.save();
            DiceLayout.clip(context, face.island);
            bodies.edge(context, face);
            context.restore();
        }
        drawn.forEach(labels);
    }

    static _bodies(faces, plan) {
        const textureOf = face => Array.isArray(face.look.texture) ? face.look.texture[0] : face.look.texture;
        const edgeOf = face => ["", "none", undefined, null].includes(face.look.faceMaterialData.edge) ? null : face.look.faceMaterialData.edge;
        const areaOf = face => {
            const [x, y, w, h] = DiceLayout.box(face.fill);
            const x0 = Math.floor(x - plan.band), y0 = Math.floor(y - plan.band);
            return [x0, y0, Math.ceil(x + w + plan.band) - x0, Math.ceil(y + h + plan.band) - y0];
        };
        const cells = new Map();
        let x = 0, y = 0, row = 0, width = 0;
        for (const face of faces.filter(face => this.textured(textureOf(face)) || edgeOf(face))) {
            const area = areaOf(face);
            if (x + area[2] + 2 > 2048) {
                x = 0;
                y += row;
                row = 0;
            }
            cells.set(face, { x: x + 1, y: y + 1, area });
            x += area[2] + 2;
            width = Math.max(width, x);
            row = Math.max(row, area[3] + 2);
        }
        const cell = (ctx, { x, y, area }) => {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, y, area[2], area[3]);
            ctx.clip();
            ctx.translate(x - area[0], y - area[1]);
        };
        const sheet = cells.size ? this._canvas(width, y + row) : null;
        const edges = [...cells.keys()].some(edgeOf) ? this._canvas(width, y + row) : null;
        for (const [face, at] of cells) {
            if (!edgeOf(face))
                continue;
            const texture = textureOf(face);
            cell(edges, at);
            edges.fillStyle = edgeOf(face);
            edges.fillRect(...at.area);
            //if the texture is fully opaque, we do not use it for edge
            if (this.textured(texture) && texture.composite != "source-over")
                this.texture(edges, texture, face, true, edgeOf(face));
            edges.globalCompositeOperation = "destination-in";
            edges.drawImage(plan.masks.edges, -plan.masks.pad, -plan.masks.pad);
            edges.restore();
        }
        for (const [face, at] of cells) {
            cell(sheet, at);
            sheet.fillStyle = face.look.backcolor;
            sheet.fillRect(...at.area);
            if (this.textured(textureOf(face)))
                this.texture(sheet, textureOf(face), face, true);
            if (edgeOf(face))
                sheet.drawImage(edges.canvas, at.x, at.y, at.area[2], at.area[3], ...at.area);
            sheet.restore();
        }
        return {
            edge: (ctx, face) => {
                const at = cells.get(face);
                if (at && edgeOf(face))
                    ctx.drawImage(edges.canvas, at.x, at.y, at.area[2], at.area[3], ...at.area);
            },
            draw: (ctx, face, cleared = false) => {
                const at = cells.get(face);
                if (cleared)
                    ctx.clearRect(...(at?.area ?? areaOf(face)));
                if (at) {
                    ctx.drawImage(sheet.canvas, at.x, at.y, at.area[2], at.area[3], ...at.area);
                } else {
                    ctx.fillStyle = face.look.backcolor;
                    ctx.fillRect(...areaOf(face));
                }
            }
        };
    }

    //an empty pixel in a gutter lets the board show through the seams at low mip levels
    static _gutters(context, layout, faces, bodies, colour) {
        const gutters = this._canvas(layout.width, layout.height);
        gutters.fillStyle = colour;
        gutters.fillRect(0, 0, layout.width, layout.height);
        for (const face of faces)
            bodies.draw(gutters, face, true);
        gutters.globalCompositeOperation = "destination-out";
        gutters.beginPath();
        for (const face of faces) {
            gutters.moveTo(face.fill[0], face.fill[1]);
            for (let i = 2; i < face.fill.length; i += 2)
                gutters.lineTo(face.fill[i], face.fill[i + 1]);
            gutters.closePath();
        }
        gutters.fill();
        context.globalCompositeOperation = "destination-over";
        context.drawImage(gutters.canvas, 0, 0);
        context.globalCompositeOperation = "source-over";
    }

    static texture(ctx, texture, face, packed, colour = face.look.backcolor) {
        ctx.save();
        if (texture.composite === 'hueshift') {
            const hsl = DiceColors.hexToHSL(colour);
            const saturate = 0.5 + hsl.s * 1.5;
            const brightness = 0.5 + hsl.l;
            ctx.filter = `hue-rotate(${hsl.h}deg) saturate(${saturate}) brightness(${brightness})`;
            ctx.globalCompositeOperation = 'source-over';
        } else {
            ctx.globalCompositeOperation = texture.composite || 'source-over';
        }
        this.picture(ctx, texture.texture, face, packed);
        ctx.restore();
    }

    static picture(ctx, image, face, packed) {
        const [x, y, w, h] = face.frame;
        if (!packed) {
            ctx.drawImage(image.source, image.frame.x, image.frame.y, image.frame.w, image.frame.h, x, y, w, h);
            return;
        }
        const k = this.MIRRORED;
        ctx.drawImage(this._mirrored(image, Math.max(w, h)), x - w * k, y - h * k, w * (1 + 2 * k), h * (1 + 2 * k));
    }

    static _mirrored(image, size) {
        let pictures = this.mirroredPictures.get(image.source);
        if (!pictures)
            this.mirroredPictures.set(image.source, pictures = new Map());
        const key = `${image.frame.x},${image.frame.y},${image.frame.w},${image.frame.h}`;
        const { x, y, w, h } = image.frame;
        const scale = Math.min(1, Math.ceil(size) / Math.max(w, h));
        if (!(pictures.get(key)?.scale >= scale)) {
            const sw = Math.round(w * scale), sh = Math.round(h * scale);
            const ew = Math.round(sw * this.MIRRORED), eh = Math.round(sh * this.MIRRORED);
            const canvas = document.createElement("canvas");
            canvas.width = sw + ew * 2;
            canvas.height = sh + eh * 2;
            //willReadFrequently keeps it on the cpu, like the masks (see DiceLayout._kept)
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            for (const i of [-1, 0, 1]) {
                for (const j of [-1, 0, 1]) {
                    const left = ew + i * sw, top = eh + j * sh;
                    ctx.setTransform(i ? -1 : 1, 0, 0, j ? -1 : 1, i ? left + sw : left, j ? top + sh : top);
                    ctx.drawImage(image.source, x, y, w, h, 0, 0, sw, sh);
                }
            }
            pictures.set(key, { canvas, scale });
        }
        return pictures.get(key).canvas;
    }

    //a new canvas for each material. On a gpu canvas (Chrome 151), if we clear a canvas already drawn into the color canvas to reuse it, the draws still pending can get its new content
    static _canvas(width, height) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(width);
        canvas.height = Math.ceil(height);
        return canvas.getContext("2d");
    }

    static _drawMasked(context, layer, layout, mask) {
        layer.setTransform(1, 0, 0, 1, 0, 0);
        layer.globalCompositeOperation = "destination-in";
        layer.drawImage(mask, 0, 0);
        context.drawImage(layer.canvas, 0, 0, layout.width, layout.height, 0, 0, layout.width, layout.height);
    }

    //all the strips are drawn in one pass on one canvas: with a canvas reused for each strip, the browser has to finish the draw before each reuse
    static _seams(context, layout, plan, faces, bodies) {
        const first = faces[0]?.look;
        if (faces.every(face => face.look.backcolor == first.backcolor && !this.textured(face.look.texture)))
            return;
        const byKey = new Map(faces.map(face => [face.key, face]));
        const layer = this._canvas(layout.width, layout.height);
        for (const face of faces) {
            for (const strip of face.strips) {
                layer.save();
                DiceLayout.clip(layer, strip.outline);
                layer.transform(...strip.matrix);
                bodies.draw(layer, byKey.get(strip.key));
                layer.restore();
            }
        }
        this._drawMasked(context, layer, layout, plan.masks.seams);
    }

    static materialMap(scopedTextureCache, key, layout) {
        if (!layout.packed)
            return scopedTextureCache[key];
        const span = this._span(layout);
        return this.repeatedMap(scopedTextureCache, key, [layout.width / span, layout.height / span]);
    }

    //the map of a material repeated over a surface: a die's layout, the design of a dice board
    static repeatedMap(scopedTextureCache, key, repeat) {
        if (!scopedTextureCache[key])
            return scopedTextureCache[key];
        const cache = this._rendererCache(scopedTextureCache);
        const name = `${key}@${repeat.join(",")}`;
        if (!cache[name]) {
            const tiled = this._tiledMap(scopedTextureCache, key);
            const { version } = tiled.source;
            cache[name] = tiled.clone();
            //a clone marks the image it shares as changed, and three.js would send it to the GPU again
            tiled.source.version = version;
            cache[name].repeat.set(...repeat);
        }
        return cache[name];
    }

    static fillMaterialMap(ctx, scopedTextureCache, key, layout) {
        const span = this._span(layout);
        const picture = this._tiledMap(scopedTextureCache, key).image;
        //a pattern made from a cpu canvas is slow to fill (about 30 ms for a d20), so we make it from a gpu copy
        const copy = this._canvas(picture.width, picture.height);
        copy.drawImage(picture, 0, 0);
        const pattern = ctx.createPattern(copy.canvas, "repeat");
        pattern.setTransform(new DOMMatrix().scale(span / picture.width, span / picture.height));
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, layout.width, layout.height);
    }

    static _span(layout) {
        return DiceLayout.MAP_SPAN * layout.density;
    }

    //a frame of the atlas can't be repeated on its own, so it gets its own image. Its clones share it, so it is uploaded only once
    static _tiledMap(scopedTextureCache, key) {
        const cache = this._rendererCache(scopedTextureCache);
        const name = `${key}@tiled`;
        if (!cache[name]) {
            const texture = scopedTextureCache[key];
            const frame = scopedTextureCache._atlasFrames?.[key];
            let picture = texture.image;
            if (frame) {
                picture = document.createElement("canvas");
                picture.width = frame.w;
                picture.height = frame.h;
                picture.getContext("2d", { willReadFrequently: true }).drawImage(texture.image, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
            }
            const tiled = texture.clone();
            tiled.source = new Source(picture);
            tiled.wrapS = tiled.wrapT = RepeatWrapping;
            tiled.offset.set(0, 0);
            tiled.repeat.set(1, 1);
            tiled.needsUpdate = true;
            cache[name] = tiled;
        }
        return cache[name];
    }

    //DiePictures draws with a copy of the cache: the tiled maps are stored in the cache of the renderer, next to the atlas they come from
    static _rendererCache(scopedTextureCache) {
        return scopedTextureCache.renderer?.scopedTextureCache ?? scopedTextureCache;
    }
}
