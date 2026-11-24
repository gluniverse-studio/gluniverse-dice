import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationOutline extends DiceSFX {
    static id = "PlayAnimationOutline";
    static specialEffectName = "DICESONICE.PlayAnimationOutline";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationOutline.webp";

    /**@override play */
    async play() {
        if (!this.box.outlinePass.selectedObjects.includes(this.dicemesh))
            this.box.outlinePass.selectedObjects.push(this.dicemesh);
    }

    destroy(){
        this.box.outlinePass.selectedObjects = this.box.outlinePass.selectedObjects.filter(obj => obj != this.dicemesh);
        this.destroyed = true;
    }
}