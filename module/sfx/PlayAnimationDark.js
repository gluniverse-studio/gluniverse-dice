import { Timer, Color } from 'three';
import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationDark extends DiceSFX {
    static id = "PlayAnimationDark";
    static specialEffectName = "DICESONICE.PlayAnimationDark";
    static darkColor = null;
    static duration = 1.5;
    static sound = "modules/dice-so-nice/sfx/sounds/darkness.mp3";
    /**@override init */
    static async init() {
        PlayAnimationDark.darkColor = new Color(0.1,0.1,0.1);
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(PlayAnimationDark.sound);
        }.bind(this));
    }

    /**@override play */
    async play() {
        const die = this.dicemesh.die;
        if(!die || (!this.dicemesh.material && !this.dicemesh.userData.glow))
            return false;
        this.material = die.isolateMaterial();
        if(!this.material)
            return false;
        this.look = die._lookOf(this.material);
        this.timer = new Timer();
        foundry.audio.AudioHelper.play({
			src: PlayAnimationDark.sound,
            volume: this.volume
		}, false);
        this.renderReady = true;
    }

    render() {
        if(!this.renderReady)
            return;
        this.timer.update();
        let x = 1-((PlayAnimationDark.duration - this.timer.getElapsed())/PlayAnimationDark.duration);
        if(x>1){
            this.destroy();
        } else {
            let val = 0.05172144 + 9.269017*x - 26.55545*x**2 + 26.19969*x**3 - 8.977907*x**4;
            val = Math.min(Math.max(val, 0), 1);
            this.material.color.copy(this.look.color);
            this.material.color.lerp(PlayAnimationDark.darkColor, val);
        }
    }

    destroy(){
        this.material.color.copy(this.look.color);
        this.destroyed = true;
    }
}
