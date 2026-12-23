import { AdditiveBlending, DoubleSide, Group, MeshBasicMaterial, NormalBlending } from 'three';
import { DiceSFX } from './DiceSFX.js';
import { PaintLayer } from './PaintLayer.js';

export class PlayAnimationFlashStep extends DiceSFX {
    static id = "PlayAnimationFlashStep";
    static specialEffectName = "DICESONICE.PlayAnimationFlashStep";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationFlashStep.webp";
    static moments = ["disappear"];
    static active = 0;
    static paint = null;
    static light = null;
    static tau = 2 * Math.PI;
    static white = [1.6, 1.8, 2];
    static violet = [0.29, 0.043, 0.98];
    static lilac = [0.54, 0.22, 1.25];
    static sound = "modules/dice-so-nice/sfx/sounds/flashstep.mp3";

    static clamp(x) {
        return Math.max(0, Math.min(1, x));
    }

    static ease(x) {
        return 1 - (1 - PlayAnimationFlashStep.clamp(x)) ** 3;
    }

    static smooth(a, b, x) {
        const f = PlayAnimationFlashStep.clamp((x - a) / (b - a));
        return f * f * (3 - 2 * f);
    }

    static mix(a, b, f) {
        return a + (b - a) * f;
    }

    static point(angle, r, x = 0, z = 0) {
        return [x + r * Math.cos(angle), z + r * Math.sin(angle)];
    }

    static flare(g, l, p, y, radius, alpha) {
        const { violet, lilac, white } = PlayAnimationFlashStep;
        g.spot(p, y, radius, violet, 0.58 * alpha, 0, 20);
        g.spot(p, y, radius * 0.57, lilac, alpha, 0, 18);
        l.spot(p, y, radius * 0.28, lilac, alpha * 0.68, 0, 16);
        l.spot(p, y, radius * 0.15, white, alpha, alpha * 0.5);
    }

    static arc(g, l, p, q, y, seed, t, w, k, bend, fork = false, tip = 0.16) {
        const Step = PlayAnimationFlashStep;
        const { violet, lilac, white } = Step;
        if (k <= 0.003) return;
        const dx = q[0] - p[0], dz = q[1] - p[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.01) return;
        const nx = -dz / len, nz = dx / len;
        const steps = Math.max(6, Math.ceil(len * 19));
        let prev = p;
        for (let j = 1; j <= steps; j++) {
            const u = j / steps, f = Math.sin(Math.PI * u);
            const s = seed + j * 91.23;
            const noise = Math.sin(s * 5 + t * 38) * 0.028 + Math.sin(s + t * 24) * 0.046 + Math.sin(u * 15 + seed - t * 16) * 0.08;
            const offset = bend * f + noise * Math.min(1, len * 0.83) * Math.sqrt(f);
            const next = [p[0] + dx * u + offset * nx, p[1] + dz * u + offset * nz];
            const weight = Step.mix(1, tip, u);
            const width = w * weight;
            g.stroke(prev, next, y, width * 5.2, violet, k * 0.29);
            g.stroke(prev, next, y, width * 2.4, lilac, k * 0.62);
            g.stroke(prev, next, y, width, white, k);
            l.spot(next, y, width * 1.03, lilac, k * 0.45, 0, 5);
            if (fork && j % 8 === 4 && u < 0.92) {
                const side = Math.cos(j + seed) > 0 ? 1 : -1;
                const size = Math.min(0.82, len * 0.36) * (0.8 + 0.25 * Math.sin(s));
                const to = Step.point(Math.atan2(dz, dx) + side * (0.87 + 0.5 * Math.sin(s + 5 * t)), size, ...next);
                Step.arc(g, l, next, to, y, seed + j, t, width * 0.57, k * 0.85, 0.072 * side);
            }
            prev = next;
        }
    }

    static async init() {
        game.audio.pending.push(() => foundry.audio.AudioHelper.preloadSound(PlayAnimationFlashStep.sound));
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
        const Step = PlayAnimationFlashStep;
        Step.active++;
        this.unit = 100 * this.computeScale();
        this.root = new Group();
        this.root.scale.setScalar(this.unit);
        const at = this.dicemesh.parent.position;
        this.root.position.set(at.x, 0, at.z);
        this.body = new PaintLayer(this.root, Step.paint, 3000, 1);
        this.box.diceScene.glowHidden.add(this.body.mesh);
        this.light = new PaintLayer(this.root, Step.light, 3500, 2);
        this.box.scene.add(this.root);
        this.seed = Math.random() * 100;
        this.grains = Array.from({length: 62}, (_, i) => ({
            a: i * 2.39996 + this.seed, r: Math.random(), s: Math.random(), f: Math.random()
        }));
        this.start = performance.now();
        this.playSound(PlayAnimationFlashStep.sound);
        this.wasVisible = this.dicemesh.visible;
        this.original = this.dicemesh.scale.clone();
    }

    render() {
        const Step = PlayAnimationFlashStep;
        const { tau, lilac, smooth, ease, mix, point } = Step;
        if (this.destroyed) return;
        const t = (performance.now() - this.start) * 0.001;
        if (!this.dicemesh.parent || t >= 0.92) return this.destroy(t >= 0.92);
        const crowd = Step.active > 3;
        const g = this.body, l = this.light;
        const seed = this.seed;
        const turn = -0.81 + Math.sin(seed) * 0.66;
        const jump = smooth(0.16, 0.42, t);
        const length = crowd ? 1.46 : 2.15;
        this.dicemesh.scale.copy(this.original).multiplyScalar(1 - jump);
        if (jump === 1) this.dicemesh.visible = false;
        const path = u => point(turn + tau / 4, 0.31 * Math.sin(u * 10) * Math.sin(u * Math.PI), ...point(turn, length * u));
        const u = ease((t - 0.24) / 0.41);
        const k = 1 - smooth(0.54, 0.91, t);
        const end = path(u);
        if (t < 0.41) {
            for (let i = 0; i < 5; i++) {
                const a = seed + tau * i / 5;
                const p = point(a, 0.79 * (1 - jump));
                Step.arc(g, l, p, [0, 0], 1.29, seed + i, t, 0.023, ease(t / 0.14), 0.14);
            }
        }
        Step.flare(g, l, [0, 0], 1.29, 0.61, ease(t / 0.23) * (1 - smooth(0.27, 0.55, t)));
        if (u > 0) {
            const tail = smooth(0.47, 0.85, t);
            for (let i = 0; i < 4; i++) {
                const a = path(mix(tail, u, i / 4));
                const b = path(mix(tail, u, (i + 1) / 4));
                Step.arc(g, l, a, b, 1.32, seed + i, t, 0.032, k, 0.02, true, 1);
            }
            Step.flare(g, l, end, 1.32, 0.49 * k, k);
            for (const { a, f, s, r } of this.grains) {
                if (r > u) continue;
                const v = Step.clamp((t - 0.24 - r * 0.19) / (0.22 + 0.27 * f));
                const p = point(a, v * s * 0.6, ...path(r));
                l.spot(p, 1.3, 0.025 + f * 0.032, lilac, (1 - v) * k, 0, 6);
            }
        }
        g.flush();
        l.flush();
    }

    destroy(finished = false) {
        if (this.destroyed) return;
        this.destroyed = true;
        PlayAnimationFlashStep.active--;
        this.dicemesh.scale.copy(this.original);
        this.dicemesh.visible = finished ? false : this.wasVisible;
        this.root.removeFromParent();
        this.box.diceScene.glowHidden.delete(this.body.mesh);
        this.body.geometry.dispose();
        this.light.geometry.dispose();
    }
}
