import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationOutline extends DiceSFX {
    static id = "PlayAnimationOutline";
    static specialEffectName = "DICESONICE.PlayAnimationOutline";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationOutline.webp";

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
    }

    destroy(){
        this.box.outlinePass.selectedObjects = this.box.outlinePass.selectedObjects.filter(obj => obj != this.dicemesh);
        this.destroyed = true;
    }
}