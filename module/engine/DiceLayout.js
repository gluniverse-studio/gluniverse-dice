const DEFAULT_METRICS = { leading: 2, textY: 0.5, multilineY: 1 };

export class DiceLayout {

    //in units of the frame, shared by every mesh of a shape. leading: number of entries of preset.labels before the first face
    static metrics = {
        d2: { leading: 1 },
        d4: { cornerOffset: 0.3, corners: [[1, 1.13], [1.13, 0.87], [0.87, 0.87]] },
        d6: { textY: 0.55 },
        d8: { textY: 0.55 },
        d10: { leading: 1, textY: 0.65 },
        //multi-line text a little lower on a d12: it looks better
        d12: { textY: 0.54, multilineY: 1.08 },
        d14: { textY: 0.7 },
        d16: { textY: 0.7 },
        d20: { textY: 0.6 }
    };

    //size of one repeat of a material map on a packed layout, in units of die surface. Same as the legacy d6: its maps span its 1024 px canvas at 2.5 px per unit
    static MAP_SPAN = 409.6;

    static metricsOf(shape) {
        return { ...DEFAULT_METRICS, ...this.metrics[shape] };
    }

    ///!\ the uvs of the dice models are fractions of this canvas: the tile size has to be 256 divided by a power of two /!\
    static legacy(shape, labelCount, faceCount, repeated, tileSize) {
        const metrics = this.metricsOf(shape);
        const faces = [];
        for (let key = 0; key < labelCount; key++)
            faces.push(key < labelCount - faceCount ? { key, label: key, edge: true } : { key, label: key });
        if (repeated) {
            for (let label = metrics.leading; label < labelCount; label++)
                faces.push({ key: faces.length, label });
        }
        const count = faces.length;
        const perLine = Math.ceil(Math.sqrt(count));
        const size = this.textureSize(Math.sqrt(count) * tileSize);
        let x = 0;
        let y = 0;
        let onLine = 0;
        for (const face of faces) {
            if (onLine == perLine) {
                y += tileSize;
                x = 0;
                onLine = 0;
            }
            face.frame = [x, y, tileSize, tileSize];
            face.island = [x, y, x + tileSize, y, x + tileSize, y + tileSize, x, y + tileSize];
            onLine++;
            x += tileSize;
        }
        return { width: size, height: size, tileSize, smooth: false, labelFactor: 1, metrics, faces };
    }

    static scaled(layout, shape, labelCount, repeated, tileSize, density) {
        const metrics = this.metricsOf(shape);
        const k = tileSize / 256;
        const scale = points => points.map(value => value * k);
        const faces = layout.faces.map(({ value, frame, island, flat = island, seams = [] }) => {
            const key = value ? metrics.leading + value - 1 : 0;
            return {
                key,
                value,
                label: repeated && key >= labelCount ? key - labelCount + metrics.leading : key,
                edge: !value,
                frame: scale(frame),
                island: scale(island),
                flat: scale(flat),
                seams: seams.map(({ face, here, there }) => ({ face, here: scale(here), there: scale(there) }))
            };
        });
        return { packed: true, width: layout.width * k, height: layout.height * k, tileSize, smooth: !!layout.smooth, labelFactor: layout.labelFactor ?? 1, density: density * k, metrics, faces };
    }

    static textureSize(approx) {
        return Math.pow(2, Math.ceil(Math.log(approx) / Math.log(2)));
    }

    static faceAt(layout, x, y) {
        return layout.faces.find(face => this._inside(x, y, face.island)) ?? null;
    }

    static _inside(x, y, outline) {
        let crossed = false;
        for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
            const [xi, yi, xj, yj] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
            if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi)
                crossed = !crossed;
        }
        return crossed;
    }

    static clip(ctx, outline) {
        const transform = ctx.getTransform();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        this._trace(ctx, outline);
        ctx.setTransform(transform);
        ctx.clip();
    }

    static box(outline) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < outline.length; i += 2) {
            x0 = Math.min(x0, outline[i]);
            x1 = Math.max(x1, outline[i]);
            y0 = Math.min(y0, outline[i + 1]);
            y1 = Math.max(y1, outline[i + 1]);
        }
        return [x0, y0, x1 - x0, y1 - y0];
    }

    static _trace(ctx, outline) {
        ctx.beginPath();
        ctx.moveTo(outline[0], outline[1]);
        for (let i = 2; i < outline.length; i += 2)
            ctx.lineTo(outline[i], outline[i + 1]);
        ctx.closePath();
    }

    //margin: how far a fill goes past its island, so that mipmaps and the normal map pass never read the color of another face. band: half width of the blend at a seam
    static plan(layout) {
        const k = layout.tileSize / 256;
        const islands = layout.faces.map(face => this._points(face.island));
        let gap = Infinity;
        islands.forEach((island, i) => islands.forEach((other, j) => {
            if (j > i)
                gap = Math.min(gap, this._gap(island, other));
        }));
        const margin = Math.min(gap * 0.4, 8 * k);
        const zones = layout.faces.map(face => Math.min(...this._points(face.flat).map(p => this._distance(p, this._points(face.island)))));
        const zone = zones.reduce((sum, z) => sum + z, 0) / zones.length;
        const band = Math.max(zone / 4, 3 * k);
        const faces = layout.faces.map((face, i) => {
            const island = islands[i];
            const miters = this._miters(island);
            const fill = island.map((p, v) => [p[0] - miters[v][0] * margin, p[1] - miters[v][1] * margin]);
            const strips = [];
            for (const seam of face.seams) {
                for (const run of this._runs(this._points(seam.here), this._points(seam.there), band)) {
                    const offsets = run.here.map(p => this._offset(p, island, miters));
                    const outer = run.here.map((p, j) => [p[0] - offsets[j][0] * margin, p[1] - offsets[j][1] * margin]);
                    const inner = run.here.map((p, j) => [p[0] + offsets[j][0] * band, p[1] + offsets[j][1] * band]);
                    strips.push({ face: seam.face, outline: this._flat([...outer, ...inner.reverse()]), matrix: run.matrix });
                }
            }
            return { fill: this._flat(fill), zone: zones[i], strips };
        });
        return { margin, band, zone, faces, masks: null };
    }

    //seams: how much of the neighbour is shown, 0.5 on the island outline. edges: where the edge color is drawn, a hard band from the flat outline or a fade on a smooth layout
    static masks(layout, plan) {
        const { width, height } = layout;
        const pad = Math.ceil(plan.zone + plan.band * 2 + plan.margin * 2 + 2);
        const blurred = (sigma, cut, kept) => {
            const padded = this._canvas(width + pad * 2, height + pad * 2);
            const ctx = padded.getContext("2d");
            ctx.fillStyle = "#000000";
            ctx.fillRect(0, 0, padded.width, padded.height);
            ctx.translate(pad, pad);
            ctx.globalCompositeOperation = "destination-out";
            cut(ctx);
            const mask = this._canvas(width + kept * 2, height + kept * 2);
            const out = mask.getContext("2d");
            if (sigma > 0)
                out.filter = `blur(${sigma}px)`;
            out.drawImage(padded, kept - pad, kept - pad);
            return mask;
        };
        const seams = blurred(plan.band / 2, ctx => {
            for (const face of layout.faces) {
                this._trace(ctx, face.island);
                ctx.fill();
            }
        }, 0);
        const edges = blurred(layout.smooth ? plan.zone / 5 : 0, ctx => {
            ctx.lineJoin = "round";
            layout.faces.forEach((face, i) => {
                this._trace(ctx, face.flat);
                ctx.fill();
                if (layout.smooth) {
                    ctx.lineWidth = plan.faces[i].zone;
                    ctx.stroke();
                }
            });
        }, pad);
        return { seams: this._kept(seams), edges: this._kept(edges), pad };
    }

    //the masks are made on a gpu canvas, where the blur is quick, then copied to a cpu canvas: a gpu canvas can come back empty after a loss of the gpu context. Drawing from a cpu canvas costs nothing measurable here
    static _kept(canvas) {
        const kept = this._canvas(canvas.width, canvas.height);
        kept.getContext("2d", { willReadFrequently: true }).drawImage(canvas, 0, 0);
        return kept;
    }

    static _canvas(width, height) {
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(width);
        canvas.height = Math.ceil(height);
        return canvas;
    }

    static _points(outline) {
        const points = [];
        for (let i = 0; i < outline.length; i += 2)
            points.push([outline[i], outline[i + 1]]);
        return points;
    }

    static _flat(points) {
        return points.flat();
    }

    static _segment(p, a, b) {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    }

    static _distance(p, polygon) {
        let d = Infinity;
        for (let i = 0; i < polygon.length; i++)
            d = Math.min(d, this._segment(p, polygon[i], polygon[(i + 1) % polygon.length]));
        return d;
    }

    static _gap(a, b) {
        return Math.min(...a.map(p => this._distance(p, b)), ...b.map(p => this._distance(p, a)));
    }

    static _miters(points) {
        let area = 0;
        points.forEach((p, i) => {
            const q = points[(i + 1) % points.length];
            area += p[0] * q[1] - q[0] * p[1];
        });
        const sign = Math.sign(area);
        const normals = points.map((p, i) => {
            const q = points[(i + 1) % points.length];
            const length = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
            return [-sign * (q[1] - p[1]) / length, sign * (q[0] - p[0]) / length];
        });
        return points.map((p, i) => {
            const a = normals[(i - 1 + points.length) % points.length], b = normals[i];
            const length = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
            const m = [(a[0] + b[0]) / length, (a[1] + b[1]) / length];
            const cos = Math.max(m[0] * b[0] + m[1] * b[1], 0.6);
            return [m[0] / cos, m[1] / cos];
        });
    }

    static _offset(p, island, miters) {
        let best = 0, distance = Infinity;
        island.forEach((q, i) => {
            const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (d < distance)
                [best, distance] = [i, d];
        });
        if (distance < 0.25)
            return miters[best];
        let edge = 0;
        distance = Infinity;
        island.forEach((q, i) => {
            const d = this._segment(p, q, island[(i + 1) % island.length]);
            if (d < distance)
                [edge, distance] = [i, d];
        });
        const a = island[edge], b = island[(edge + 1) % island.length];
        const m = miters[edge], n = miters[(edge + 1) % island.length];
        const length = Math.hypot(m[0] + n[0], m[1] + n[1]) || 1;
        const side = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const normal = [-(b[1] - a[1]) / side, (b[0] - a[0]) / side];
        return normal[0] * (m[0] + n[0]) / length + normal[1] * (m[1] + n[1]) / length > 0 ? normal : [-normal[0], -normal[1]];
    }

    static _runs(here, there, tolerance) {
        const matrixOf = (from, to) => {
            let longest = 0, at = 0;
            for (let i = 0; i + 1 < to.length; i++) {
                const length = Math.hypot(to[i + 1][0] - to[i][0], to[i + 1][1] - to[i][1]);
                if (length > longest)
                    [longest, at] = [length, i];
            }
            const [a, b] = [to[at], to[at + 1]];
            const [c, d] = [from[at], from[at + 1]];
            const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(d[1] - c[1], d[0] - c[0]);
            const cos = Math.cos(angle), sin = Math.sin(angle);
            return [cos, sin, -sin, cos, a[0] - cos * c[0] + sin * c[1], a[1] - sin * c[0] - cos * c[1]];
        };
        const split = (from, to) => {
            const matrix = matrixOf(from, to);
            const worst = Math.max(...from.map((p, i) => {
                const q = this._apply(matrix, p);
                return Math.hypot(q[0] - to[i][0], q[1] - to[i][1]);
            }));
            if (worst <= tolerance || to.length <= 2)
                return [{ here: to, matrix }];
            const middle = Math.floor((to.length - 1) / 2) || 1;
            return [...split(from.slice(0, middle + 1), to.slice(0, middle + 1)), ...split(from.slice(middle), to.slice(middle))];
        };
        return split(there, here);
    }

    //a, b, c, d, e, f as in ctx.transform
    static _apply(m, p) {
        return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
    }
}
