import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationOutline extends DiceSFX {
    static id = "PlayAnimationOutline";
    static specialEffectName = "DICESONICE.PlayAnimationOutline";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationOutline.webp";
    static pulses = 5;

    /**@override play */
    async play() {
        if(!this.box.outlinePass || this.dicemesh.die?._ended)
            return false;
        //the manager never calls destroy() for this effect, so the die does it when it leaves the board
        //otherwise the outline pass is still running for nothing
        this.dicemesh.die?._holdValues("outline", this, () => null);
        const outlined = this.box.outlinePass.selectedObjects.filter(obj => obj.die?.onBoard !== false);
        if (!outlined.includes(this.dicemesh))
            outlined.push(this.dicemesh);
        this.box.outlinePass.selectedObjects = outlined;
        //three.js pulses the outline with cos(performance.now() * 0.01 / pulsePeriod)
        //we end the effect on the faintest point of a pulse
        const period = 200 * Math.PI * this.box.outlinePass.pulsePeriod;
        const now = performance.now();
        const end = (Math.ceil(now / period + PlayAnimationOutline.pulses - 1) + 0.5) * period;
        this.timeout = setTimeout(() => {
            this.destroy();
            this.box._redraw();
        }, end - now);
    }

    destroy(){
        clearTimeout(this.timeout);
        this.dicemesh.die?._releaseValues("outline", this);
        this.box.outlinePass.selectedObjects = this.box.outlinePass.selectedObjects.filter(obj => obj != this.dicemesh || this.box._highlightedSelectionMeshes.has(obj));
        this.destroyed = true;
    }
}