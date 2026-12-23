import { DiceSFX } from './DiceSFX.js';

export class PlaySoundEpicWin extends DiceSFX {
    static id = "PlaySoundEpicWin";
    static specialEffectName = "DICESONICE.PlaySoundEpicWin";
    static picture = "modules/dice-so-nice/images/sfx/PlaySoundEpicWin.webp";
    static soundPan = 0;
    static path = 'modules/dice-so-nice/sfx/sounds/epic_win.mp3';
    static PLAY_ONLY_ONCE_PER_MESH = true;
    static IGNORE_PHOTOSENSITIVE_MODE = true;
    /**@override init */
    static async init(){
        game.audio.pending.push(function(){
            foundry.audio.AudioHelper.preloadSound(PlaySoundEpicWin.path);
        }.bind(this));
        return true;
    }

    /**@override play */
    async play(){
        this.playSound(PlaySoundEpicWin.path);
    }
}