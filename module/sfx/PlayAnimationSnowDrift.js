import { AdditiveBlending, DoubleSide, Group, MeshBasicMaterial, NormalBlending } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { PaintLayer } from './PaintLayer.js';

export class PlayAnimationSnowDrift extends DiceSFX {
    static id = "PlayAnimationSnowDrift";
    static specialEffectName = "DICESONICE.PlayAnimationSnowDrift";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationSnowDrift.webp";
    static moments = ["disappear"];
    static sound = "modules/dice-so-nice/sfx/sounds/snowdrift.mp3";
    static active = 0;
    static paint = null;
    static light = null;
    static tau = 2 * Math.PI;
    static white = [1.6, 1.8, 2];

    static clamp(x) {
        return Math.max(0, Math.min(1, x));
    }

    static smooth(a, b, x) {
        const f = PlayAnimationSnowDrift.clamp((x - a) / (b - a));
        return f * f * (3 - 2 * f);
    }

    static point(angle, r, x = 0, z = 0) {
        return [x + r * Math.cos(angle), z + r * Math.sin(angle)];
    }

    static star(l, p, y, r, a, angle = 0) {
        const Drift = PlayAnimationSnowDrift;
        if (r <= 0.001 || a <= 0.001) return;
        l.spot(p, y, r * 0.65, [0.23, 0.52, 1], a * 0.55);
        for (let i = 0; i < 4; i++) {
            const far = Drift.point(angle + i * Drift.tau / 4, r * (i % 2 ? 1 : 0.65), ...p);
            l.stroke(p, far, y, r * 0.19, Drift.white, a, 0, 0.15 * a);
        }
    }

    static flake(g, p, y, angle, r, k, full) {
        const Drift = PlayAnimationSnowDrift;
        const tau = Drift.tau;
        const blue = [0.14, 0.49, 0.88], ice = [0.86, 1.04, 1.28];
        for (let i = 0; i < 6; i++) {
            const a = angle + i * tau / 6;
            const tip = Drift.point(a, r, ...p);
            g.stroke(p, tip, y, r * 0.14, blue, k * 0.6, r * 0.056);
            g.stroke(p, tip, y, r * 0.062, ice, k, r * 0.037);
            for (const dir of [-1, 1]) {
                for (let j = 0; j < (full ? 5 : 1); j++) {
                    const f = full ? 0.38 + 0.1 * j : 0.56;
                    const root = Drift.point(a, r * f, ...p);
                    const len = r * (full ? 0.22 + 0.12 * Math.sin(j * 2) : 0.31);
                    const end = Drift.point(a + dir * 0.94, len, ...root);
                    g.stroke(root, end, y, r * (full ? 0.051 : 0.084), ice, k, r * 0.012);
                    if (full) {
                        const mid = Drift.point(a + dir * 0.94, len * 0.55, ...root);
                        g.stroke(mid, Drift.point(a, len * 0.43, ...mid), y, r * 0.019, ice, k, 0.001);
                        g.stroke(root, end, y, r * 0.017, blue, 0.7 * k, 0);
                    }
                }
            }
            if (full) {
                const h = Drift.point(a + tau / 12, 0.64 * r, ...p);
                const q = Drift.point(a, r * 0.52, ...p);
                g.tri(p, q, h, y, blue, k * 0.64, k * 0.42, 0);
                g.stroke(q, h, y, 0.017, ice, k);
                g.stroke(h, Drift.point(a + tau / 6, 0.52 * r, ...p), y, 0.017, ice, k);
            }
        }
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(this.sound));
        const paint = blending => {
            const mat = new MeshBasicMaterial({ vertexColors: true, depthWrite: false, transparent: true, side: DoubleSide, blending });
            mat.forceSinglePass = true;
            return mat;
        };
        this.paint = paint(NormalBlending);
        this.light = paint(AdditiveBlending);
        this.light.userData.glow = true;
    }

    async play() {
        if (!this.dicemesh.parent) return false;
        const Drift = PlayAnimationSnowDrift;
        Drift.active++;
        this.unit = 100 * this.computeScale();
        this.root = new Group();
        this.root.scale.setScalar(this.unit);
        const at = this.dicemesh.parent.position;
        this.root.position.set(at.x, 0, at.z);
        this.body = new PaintLayer(this.root, Drift.paint, 9000, 1);
        this.box.diceScene.glowHidden.add(this.body.mesh);
        this.light = new PaintLayer(this.root, Drift.light, 2400, 2);
        this.box.scene.add(this.root);
        this.seed = Math.random() * 100;
        this.grains = Array.from({length: 160}, (_, i) => ({
            a: i * 2.39996 + this.seed, r: Math.random(), s: Math.random(), f: Math.random()
        }));
        this.start = performance.now();
        this.playSound(PlayAnimationSnowDrift.sound);
        this.wasVisible = this.dicemesh.visible;
        this.original = this.dicemesh.scale.clone();
    }

    render() {
        const Drift = PlayAnimationSnowDrift;
        if (this.destroyed) return;
        const t = (performance.now() - this.start) * 0.001;
        if (!this.dicemesh.parent || t >= 1.38) return this.destroy(t >= 1.38);
        const crowd = Drift.active > 3;
        const g = this.body, l = this.light;
        const fold = Drift.smooth(0.22, 0.61, t);
        this.dicemesh.scale.copy(this.original).multiplyScalar(1 - fold);
        if (fold === 1) this.dicemesh.visible = false;
        for (let i = 0; i < (crowd ? 82 : 145); i++) {
            const { a, r, s, f } = this.grains[i];
            const v = Drift.clamp((t - f * 0.47) / (0.53 + 0.37 * s));
            if (v <= 0 || v >= 1) continue;
            const p = Drift.point(a + v * (1.3 + r), (0.88 - f * 0.65) * Math.sqrt(s));
            p[0] += (1.12 + 1.22 * r) * v * v;
            p[1] += 0.15 * Math.sin(9 * v + a) - v * (0.38 + s);
            const k = Drift.smooth(0, 0.15, v) * (1 - Drift.smooth(0.44, 1, v));
            const y = 1.61 + 0.55 * v;
            if (i % 5 === 0) {
                g.spot(p, y, 0.42, [0.48, 0.72, 0.91], 0.21 * k);
                Drift.flake(g, p, y, a + 3 * v, (0.11 + r * 0.18) * Math.sqrt(k), k, false);
                Drift.star(l, p, y, 0.13 * s, k * Math.sin(a + v * 5) ** 6);
            } else g.spot(p, y, 0.013 + s * 0.064, Drift.white, k, k * 0.19, 7);
        }
        g.flush();
        l.flush();
    }

    destroy(finished = false) {
        if (this.destroyed) return;
        this.destroyed = true;
        PlayAnimationSnowDrift.active--;
        this.dicemesh.scale.copy(this.original);
        this.dicemesh.visible = finished ? false : this.wasVisible;
        this.root.removeFromParent();
        this.box.diceScene.glowHidden.delete(this.body.mesh);
        this.body.geometry.dispose();
        this.light.geometry.dispose();
    }
}
