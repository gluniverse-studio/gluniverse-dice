import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace } from 'three';

//pictures of the trays, drawn by script: grey textures that tile, tinted by the color of the tray, and white floor designs used as a stencil
export class TrayTextures {

    static SIZE = 512;

    static DESIGN_SIZE = 512;

    static _cache = new Map();

    //a texture of a surface or a rim: an id of TrayTextures.generators, or a function (ctx, size) that draws in grey
    static texture(texture) {
        const draw = typeof texture === "function" ? texture : TrayTextures.generators[texture];
        if (!draw) return null;
        const key = typeof texture === "function" ? texture : `texture:${texture}`;
        let cached = TrayTextures._cache.get(key);
        if (!cached) {
            const canvas = TrayTextures._canvas(TrayTextures.SIZE);
            draw(canvas.getContext("2d"), TrayTextures.SIZE);
            cached = new CanvasTexture(canvas);
            cached.wrapS = cached.wrapT = RepeatWrapping;
            cached.colorSpace = SRGBColorSpace;
            cached.anisotropy = 4;
            TrayTextures._cache.set(key, cached);
        }
        return cached;
    }

    //the relief of a texture, its grey read as a height: a normal map that tiles like it
    static normal(texture) {
        const color = TrayTextures.texture(texture);
        if (!color) return null;
        const key = `normal:${typeof texture === "function" ? "" : texture}`;
        let cached = typeof texture === "function" ? null : TrayTextures._cache.get(key);
        if (!cached) {
            const size = TrayTextures.SIZE;
            const source = color.image.getContext("2d").getImageData(0, 0, size, size).data;
            const height = (x, y) => source[(((x + size) % size) + ((y + size) % size) * size) * 4] / 255;
            const canvas = TrayTextures._canvas(size);
            const ctx = canvas.getContext("2d");
            const image = ctx.createImageData(size, size);
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const dx = (height(x + 1, y - 1) + 2 * height(x + 1, y) + height(x + 1, y + 1)) - (height(x - 1, y - 1) + 2 * height(x - 1, y) + height(x - 1, y + 1));
                    const dy = (height(x - 1, y + 1) + 2 * height(x, y + 1) + height(x + 1, y + 1)) - (height(x - 1, y - 1) + 2 * height(x, y - 1) + height(x + 1, y - 1));
                    const length = Math.hypot(dx, dy, 1);
                    const i = (x + y * size) * 4;
                    image.data[i] = (-dx / length * 0.5 + 0.5) * 255;
                    image.data[i + 1] = (dy / length * 0.5 + 0.5) * 255;
                    image.data[i + 2] = (1 / length * 0.5 + 0.5) * 255;
                    image.data[i + 3] = 255;
                }
            }
            ctx.putImageData(image, 0, 0);
            cached = new CanvasTexture(canvas);
            cached.wrapS = cached.wrapT = RepeatWrapping;
            cached.colorSpace = NoColorSpace;
            cached.anisotropy = 4;
            if (typeof texture !== "function") TrayTextures._cache.set(key, cached);
        }
        return cached;
    }

    //a floor design: a function (ctx, size) that draws in white on transparent
    static design(draw) {
        if (typeof draw !== "function") return null;
        let cached = TrayTextures._cache.get(draw);
        if (!cached) {
            const canvas = TrayTextures._canvas(TrayTextures.DESIGN_SIZE);
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = ctx.strokeStyle = "#fff";
            draw(ctx, TrayTextures.DESIGN_SIZE);
            cached = new CanvasTexture(canvas);
            TrayTextures._cache.set(draw, cached);
        }
        return cached;
    }

    static _canvas(size) {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = size;
        return canvas;
    }

    //value noise that tiles: cells across the picture, octaves added with half the weight each time
    static noise(size, cells, octaves = 1, seed = 1, stretch = 1) {
        const out = new Float32Array(size * size);
        let random = seed;
        const next = () => (random = (random * 16807) % 2147483647) / 2147483647;
        let weight = 1, total = 0;
        for (let octave = 0; octave < octaves; octave++) {
            const cx = Math.max(1, Math.round(cells * (2 ** octave)));
            const cy = Math.max(1, Math.round(cells * stretch * (2 ** octave)));
            const lattice = Float32Array.from({ length: cx * cy }, next);
            for (let y = 0; y < size; y++) {
                const fy = y / size * cy, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty);
                for (let x = 0; x < size; x++) {
                    const fx = x / size * cx, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx);
                    const at = (i, j) => lattice[(i % cx) + (j % cy) * cx];
                    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx;
                    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
                    out[x + y * size] += (top + (bottom - top) * sy) * weight;
                }
            }
            total += weight;
            weight /= 2;
        }
        for (let i = 0; i < out.length; i++) out[i] /= total;
        return out;
    }

    //cellular noise that tiles: the distance to the nearest point (f1) and to the second nearest (f2), in cells
    static worley(size, cells, seed = 1) {
        let random = seed;
        const next = () => (random = (random * 16807) % 2147483647) / 2147483647;
        const points = Float32Array.from({ length: cells * cells * 2 }, next);
        const f1 = new Float32Array(size * size), f2 = new Float32Array(size * size);
        for (let y = 0; y < size; y++) {
            const fy = y / size * cells, iy = Math.floor(fy);
            for (let x = 0; x < size; x++) {
                const fx = x / size * cells, ix = Math.floor(fx);
                let d1 = Infinity, d2 = Infinity;
                for (let j = -1; j <= 1; j++) {
                    for (let i = -1; i <= 1; i++) {
                        const cx = ix + i, cy = iy + j;
                        const k = (((cx % cells) + cells) % cells + (((cy % cells) + cells) % cells) * cells) * 2;
                        const d = Math.hypot(cx + points[k] - fx, cy + points[k + 1] - fy);
                        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
                    }
                }
                f1[x + y * size] = d1;
                f2[x + y * size] = d2;
            }
        }
        return { f1, f2 };
    }

    static paint(ctx, size, shade) {
        const image = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const v = Math.round(Math.min(1, Math.max(0, shade(x, y, x + y * size))) * 255);
                const i = (x + y * size) * 4;
                image.data[i] = image.data[i + 1] = image.data[i + 2] = v;
                image.data[i + 3] = 255;
            }
        }
        ctx.putImageData(image, 0, 0);
    }

    //short loose hairs drawn over the picture, wrapped at its edges so it still tiles
    static hairs(ctx, size, count, seed, length, light, dark) {
        let random = seed;
        const next = () => (random = (random * 16807) % 2147483647) / 2147483647;
        ctx.lineWidth = 1;
        for (let n = 0; n < count; n++) {
            const x = next() * size, y = next() * size, angle = next() * Math.PI * 2, bend = (next() - 0.5) * 1.2;
            const l = length * (0.4 + next());
            ctx.strokeStyle = next() > 0.5 ? `rgba(255,255,255,${light})` : `rgba(0,0,0,${dark})`;
            for (const [ox, oy] of [[0, 0], [-size, 0], [0, -size], [-size, -size]]) {
                ctx.beginPath();
                ctx.moveTo(x + ox, y + oy);
                ctx.quadraticCurveTo(x + ox + Math.cos(angle + bend) * l / 2, y + oy + Math.sin(angle + bend) * l / 2, x + ox + Math.cos(angle) * l, y + oy + Math.sin(angle) * l);
                ctx.stroke();
            }
        }
    }

    static generators = {
        felt: (ctx, size) => {
            const fine = TrayTextures.noise(size, 128, 2, 7);
            const mid = TrayTextures.noise(size, 24, 2, 3);
            const soft = TrayTextures.noise(size, 4, 3, 11);
            TrayTextures.paint(ctx, size, (x, y, i) => 0.7 + fine[i] * 0.16 + mid[i] * 0.08 + soft[i] * 0.1);
            TrayTextures.hairs(ctx, size, 9000, 41, size * 0.025, 0.07, 0.09);
        },
        wood: (ctx, size) => {
            const planks = 4;
            const warp = TrayTextures.noise(size, 2, 5, 5, 3);
            const spacing = TrayTextures.noise(size, 3, 2, 7, 1);
            const fibers = TrayTextures.noise(size, 2, 4, 13, 64);
            const fine = TrayTextures.noise(size, 6, 2, 17, 64);
            const pores = TrayTextures.noise(size, 32, 1, 19, 12);
            const soft = TrayTextures.noise(size, 2, 3, 23);
            const tones = [0.04, -0.05, 0.015, -0.02];
            TrayTextures.paint(ctx, size, (x, y, i) => {
                const along = y / size * planks;
                const row = Math.floor(along);
                const seam = Math.min(along - row, row + 1 - along) * size / planks;
                const ring = y / size * 14 + warp[i] * 0.9 + spacing[i] * 1.5 + row * 0.37;
                const f = ring - Math.floor(ring);
                const late = Math.max(0, Math.min(1, (f - 0.7) / 0.22)) ** 2 * (1 - Math.max(0, (f - 0.94) / 0.06));
                const pore = pores[i] > 0.8 ? (pores[i] - 0.8) * 1.1 : 0;
                const value = 0.64 + tones[row % planks] + fibers[i] * 0.2 + fine[i] * 0.1 + soft[i] * 0.06 - late * 0.11 - pore;
                return seam < 1 ? value * 0.45 : seam < 2 ? value * 0.8 : value;
            });
        },
        leather: (ctx, size) => {
            const { f1, f2 } = TrayTextures.worley(size, 48, 17);
            const soft = TrayTextures.noise(size, 4, 3, 19);
            const fine = TrayTextures.noise(size, 96, 1, 21);
            TrayTextures.paint(ctx, size, (x, y, i) => {
                const crease = Math.min(1, (f2[i] - f1[i]) * 3);
                return 0.48 + crease * 0.3 + soft[i] * 0.14 + fine[i] * 0.06;
            });
        },
        stone: (ctx, size) => {
            const base = TrayTextures.noise(size, 3, 6, 23);
            const veins = TrayTextures.noise(size, 4, 5, 27);
            const speck = TrayTextures.noise(size, 160, 1, 29);
            const { f1, f2 } = TrayTextures.worley(size, 6, 31);
            TrayTextures.paint(ctx, size, (x, y, i) => {
                const vein = Math.max(0, 1 - Math.abs(veins[i] - 0.5) * 28);
                const crack = Math.max(0, 1 - (f2[i] - f1[i]) * 18) * 0.12;
                return 0.5 + base[i] * 0.36 + (speck[i] > 0.8 ? 0.1 : speck[i] < 0.2 ? -0.06 : 0) + vein * 0.18 - crack;
            });
        },
        brushed: (ctx, size) => {
            const lines = TrayTextures.noise(size, 2, 3, 31, 160);
            const fine = TrayTextures.noise(size, 4, 1, 33, 256);
            const soft = TrayTextures.noise(size, 3, 3, 37);
            TrayTextures.paint(ctx, size, (x, y, i) => 0.72 + lines[i] * 0.14 + fine[i] * 0.08 + soft[i] * 0.06);
        }
    };

    static _star(ctx, cx, cy, points, outer, inner, rotation = -Math.PI / 2) {
        ctx.beginPath();
        for (let i = 0; i < points * 2; i++) {
            const r = i % 2 ? inner : outer;
            const angle = rotation + i * Math.PI / points;
            ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
        }
        ctx.closePath();
    }

    static designs = {
        sigil: (ctx, s) => {
            const c = s / 2;
            ctx.lineWidth = s * 0.018;
            for (const r of [0.46, 0.4]) {
                ctx.beginPath();
                ctx.arc(c, c, s * r, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.beginPath();
            for (let i = 0; i <= 5; i++) {
                const angle = -Math.PI / 2 + i * 4 * Math.PI / 5;
                ctx.lineTo(c + Math.cos(angle) * s * 0.4, c + Math.sin(angle) * s * 0.4);
            }
            ctx.stroke();
            for (let i = 0; i < 5; i++) {
                const angle = -Math.PI / 2 + i * 2 * Math.PI / 5;
                ctx.beginPath();
                ctx.arc(c + Math.cos(angle) * s * 0.43, c + Math.sin(angle) * s * 0.43, s * 0.03, 0, Math.PI * 2);
                ctx.fill();
            }
        },
        moon: (ctx, s) => {
            const c = s / 2;
            ctx.beginPath();
            ctx.arc(c - s * 0.04, c, s * 0.3, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = "destination-out";
            ctx.beginPath();
            ctx.arc(c + s * 0.09, c - s * 0.06, s * 0.27, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalCompositeOperation = "source-over";
            for (const [x, y, r] of [[0.68, 0.3, 0.05], [0.76, 0.55, 0.035], [0.6, 0.7, 0.028]]) {
                TrayTextures._star(ctx, s * x, s * y, 4, s * r, s * r * 0.35);
                ctx.fill();
            }
        },
        compass: (ctx, s) => {
            const c = s / 2;
            ctx.lineWidth = s * 0.014;
            ctx.beginPath();
            ctx.arc(c, c, s * 0.44, 0, Math.PI * 2);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(c, c, s * 0.36, 0, Math.PI * 2);
            ctx.stroke();
            TrayTextures._star(ctx, c, c, 4, s * 0.25, s * 0.06, -Math.PI / 4);
            ctx.fill();
            TrayTextures._star(ctx, c, c, 4, s * 0.42, s * 0.07);
            ctx.fill();
            for (let i = 0; i < 32; i++) {
                const angle = i * Math.PI / 16, long = i % 4 === 0;
                ctx.beginPath();
                ctx.moveTo(c + Math.cos(angle) * s * 0.44, c + Math.sin(angle) * s * 0.44);
                ctx.lineTo(c + Math.cos(angle) * s * (long ? 0.38 : 0.41), c + Math.sin(angle) * s * (long ? 0.38 : 0.41));
                ctx.stroke();
            }
        },
        skull: (ctx, s) => {
            const c = s / 2;
            ctx.beginPath();
            ctx.ellipse(c, c - s * 0.06, s * 0.27, s * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.roundRect(c - s * 0.15, c + s * 0.08, s * 0.3, s * 0.2, s * 0.04);
            ctx.fill();
            ctx.globalCompositeOperation = "destination-out";
            for (const side of [-1, 1]) {
                ctx.beginPath();
                ctx.ellipse(c + side * s * 0.11, c - s * 0.02, s * 0.075, s * 0.085, side * 0.2, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.beginPath();
            ctx.moveTo(c, c + s * 0.06);
            ctx.lineTo(c - s * 0.035, c + s * 0.13);
            ctx.lineTo(c + s * 0.035, c + s * 0.13);
            ctx.closePath();
            ctx.fill();
            ctx.lineWidth = s * 0.016;
            for (const x of [-0.075, -0.025, 0.025, 0.075]) {
                ctx.beginPath();
                ctx.moveTo(c + s * x, c + s * 0.19);
                ctx.lineTo(c + s * x, c + s * 0.28);
                ctx.stroke();
            }
            ctx.globalCompositeOperation = "source-over";
        }
    };
}
