import { DiceSFX } from './DiceSFX.js';
import { DiceOutlines } from '../rendering/DiceOutlines.js';

export class PlayAnimationOutline extends DiceSFX {
    static id = "PlayAnimationOutline";
    static specialEffectName = "DICESONICE.PlayAnimationOutline";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationOutline.webp";
    static pulses = 5;

    /**@override play */
    async play() {
        if(this.dicemesh.die?._ended)
            return false;
        //the manager never calls destroy() for this effect, so the die does it when it leaves the board
        //otherwise the outline is still drawn for nothing
        this.dicemesh.die?._holdValues("outline", this, () => null);
        this.box.outlines.effects.add(this.dicemesh);
        this.box.outlines.update();
        const period = 200 * Math.PI * DiceOutlines.KINDS.selected.pulse;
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
        this.box.outlines.effects.delete(this.dicemesh);
        this.box.outlines.update();
        this.destroyed = true;
    }
}