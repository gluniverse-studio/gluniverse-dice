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
        if(!die || (!this.dicemesh.material && !this.dicemesh.userData.glow))
            return false;
        //a 3D model has no field of its numbers: White Glow lights its emissive map
        const model = !!die._material()?.userData.uniforms?.dsnModelScale;
        if(model && !die._material().emissiveMap)
            return false;
        this.material = die.isolateMaterial();
        if(!this.material)
            return false;
        if(!model)
            this.bright = (this.material.userData.uniforms ??= {}).diceBright ??= { value: 0 };
        this.start = die._holdValues("emissive", this, () => this.bright ? { bright: this.bright.value, glow: this.material.userData.glow } : { emissive: this.material.emissive.clone() });
        if(this.bright)
            this.material.userData.glow = true;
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
        const t = this.timer.getElapsed();
        if(t > PlayAnimationBright.duration){
            this.destroy();
        } else {
            const val = (Math.sin(2 * Math.PI * (t / PlayAnimationBright.duration - 1/4)) + 1) / 2;
            if(this.bright) {
                this.bright.value = val;
            } else {
                this.material.emissive.copy(this.start.emissive);
                this.material.emissive.lerp(PlayAnimationBright.brightColor, val);
            }
        }
    }

    destroy(){
        if(!this.destroyed && this.dicemesh.die._releaseValues("emissive", this)){
            if(this.bright) {
                this.bright.value = this.start.bright;
                if(this.start.glow === undefined)
                    delete this.material.userData.glow;
                else
                    this.material.userData.glow = this.start.glow;
            } else {
                this.material.emissive.copy(this.start.emissive);
            }
        }
        this.destroyed = true;
    }
}
