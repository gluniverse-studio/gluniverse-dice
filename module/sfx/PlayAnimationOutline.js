import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationOutline extends DiceSFX {
    static id = "PlayAnimationOutline";
    static specialEffectName = "DICESONICE.PlayAnimationOutline";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationOutline.webp";

    /**@override play */
    async play() {
        const outlined = this.box.outlinePass.selectedObjects.filter(obj => obj.die?.onBoard !== false);
        if (!outlined.includes(this.dicemesh))
            outlined.push(this.dicemesh);
        this.box.outlinePass.selectedObjects = outlined;
    }

    destroy(){
        this.box.outlinePass.selectedObjects = this.box.outlinePass.selectedObjects.filter(obj => obj != this.dicemesh);
        this.destroyed = true;
    }
}