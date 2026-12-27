import { DiceSFX } from './DiceSFX.js';

export class PlaySoundEpicFail extends DiceSFX {
    static id = "PlaySoundEpicFail";
    static specialEffectName = "DICESONICE.PlaySoundEpicFail";
    static picture = "modules/dice-so-nice/images/sfx/PlaySoundEpicFail.webp";
    static soundPan = 0;
    static path = 'modules/dice-so-nice/sfx/sounds/epic_fail.mp3';
    static PLAY_ONLY_ONCE_PER_MESH = true;
    static IGNORE_PHOTOSENSITIVE_MODE = true;
    /**@override init */
    static async init(){
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(PlaySoundEpicFail.path);
        }.bind(this));
        return true;
    }

    /**@override play */
    async play(){
        this.playSound(PlaySoundEpicFail.path);
    }
}