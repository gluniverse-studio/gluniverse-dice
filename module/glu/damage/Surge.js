// GLUniverse Dice: a damage die that rolls its highest number surges: what is in it flares up and calms down again.
import { DiceSFX } from '../../sfx/DiceSFX.js';

const SECONDS = 1.5, RISE = 0.12;

/** How strong, t seconds after the start. */
export const surgeAt = t => t <= 0 || t >= SECONDS ? 0 : t < RISE ? t / RISE : ((SECONDS - t) / (SECONDS - RISE)) ** 2;

//Dice So Nice doesn't play it with Foundry's photosensitive mode, as its own effects
export class DamageSurge extends DiceSFX {
    static id = 'GluDamageSurge';

    async play() {
        this.surge = this.dicemesh.die.isolateMaterial()?.userData.uniforms?.gluSurge;
        this.startedAt = performance.now();
        return !!this.surge;
    }

    render() {
        const t = (performance.now() - this.startedAt) / 1000;
        this.surge.value = surgeAt(t);
        if (t >= SECONDS) this.destroyed = true;
    }

    destroy() {
        if (this.surge) this.surge.value = 0;
        this.destroyed = true;
    }
}
