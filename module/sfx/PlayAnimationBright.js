import { Timer, Color } from 'three';
import { DiceSFX } from './DiceSFX.js';

export class PlayAnimationBright extends DiceSFX {
    static id = "PlayAnimationBright";
    static specialEffectName = "DICESONICE.PlayAnimationBright";
    static picture = "modules/dice-so-nice/images/sfx/PlayAnimationBright.webp";
    static brightColor = null;
    static duration = 0.6;
    static sound = "modules/dice-so-nice/sfx/sounds/bright.mp3";
    /**@override init */
    static async init() {
        PlayAnimationBright.brightColor = new Color(0.5,0.5,0.5);
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(PlayAnimationBright.sound);
        }.bind(this));
    }

    /**@override play */
    async play() {
        const die = this.dicemesh.die;
        //a 3D model glows through the part named in its glow field
        if(!die || (!this.dicemesh.material && !this.dicemesh.userData.glow))
            return false;
        if(!die._material()?.emissiveMap)
            return false;
        this.material = die.isolateMaterial();
        if(!this.material)
            return false;
        this.start = die._holdValues("emissive", () => ({ emissive: this.material.emissive.clone(), emissiveMap: this.material.emissiveMap }));
        this.timer = new Timer();
        foundry.audio.AudioHelper.play({
            src: PlayAnimationBright.sound,
            volume: this.volume
		}, false);
        this.renderReady = true;
    }

    render() {
        if(!this.renderReady)
            return;
        this.timer.update();
        let x = 1-((PlayAnimationBright.duration - this.timer.getElapsed())/PlayAnimationBright.duration);
        if(x>1){
            this.destroy();
        } else {
            let val = (Math.sin(2 * Math.PI * (x - 1/4)) + 1) / 2;
            //full emissive map so bright SFX lights all labels
            this.material.emissiveMap = this.material.userData.emissiveMapFull ?? this.start.emissiveMap;
            this.material.emissive.copy(this.start.emissive);
            this.material.emissive.lerp(PlayAnimationBright.brightColor, val);
        }
    }

    destroy(){
        if(!this.destroyed && this.dicemesh.die._releaseValues("emissive")){
            this.material.emissive.copy(this.start.emissive);
            this.material.emissiveMap = this.start.emissiveMap;
        }
        this.destroyed = true;
    }
}
