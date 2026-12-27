import { Vector3 } from 'three';

export class DiceSFX {
    // Whether this SFX should only be played once per logical dice (even if represented by multiple meshes, e.g., percentile dice)
    static PLAY_ONLY_ONCE_PER_MESH = false;
    static IGNORE_PHOTOSENSITIVE_MODE = false;
    static moments = ["result"];
    static momentChoice = false;
    static voices = new Map();
    static VOICES = 4;
    static VOICE_GAIN = 0.7;
    static GAP = 40;
    static soundPan = 1;
    get nameLocalized(){
        return game.i18n.localize(this._name);
    }
    
    constructor(box, dicemesh, options){
        const defaultOptions = {
            isGlobal : false,
            muteSound : false
        };

        this.options = foundry.utils.mergeObject(defaultOptions, options);

        this.dicemesh = dicemesh;
        this.box = box;
        this.moment = "result";
        this.hit = null;
        this.peers = [dicemesh];
        this.destroyed = false;
        this.enableGC = false;
        this.renderReady = false;
        this.volume = (dicemesh.options.secret && box.muteSoundSecretRolls) || this.options.muteSound ? 0 : this.box.volume;
    }

    static async init(){
        return true;
    }

    computeScale(){
        let scale = this.box.dicefactory.baseScale / 100;
        switch (this.dicemesh.shape) {
            case "d2":
                scale *= 1.3;
                break;
            case "d4":
                scale *= 1.1;
                break;
            case "d6":
                break;
            case "d8":
                scale *= 1.1;
                break;
            case "d10":
                break;
            case "d12":
                scale *= 1.2;
                break;
            case "d20":
                scale *= 1.3;
                break;
        }
        return scale;
    }

    async play(){
        return Promise.resolve();
    }

    /**
     * Returns the particle renderer of the board this effect plays on. Add your particle systems to it.
     * @returns {Promise<BatchedRenderer>}
     */
    async particleRenderer(){
        return this.box.particleRenderer();
    }

    /**
     * Plays a sound of this effect at the volume of the dice sounds. On a roll of many dice, at most 4 copies of the same sound play at once, each one quieter than the one before.
     * The sound follows the die from left to right. Set `static soundPan` to 0 on your class to keep it in the middle, or to a value under 1 to move it less.
     * @param {string|string[]} src Path of the sound, or a list of variants to pick one from at random, ex: "modules/my-module/sounds/zap.mp3"
     * @param {number} [volume=1] Volume of this play, between 0 and 1. Useful for a hit effect: the strength of the hit
     */
    playSound(src, volume = 1){
        if (!this.volume) return;
        const voices = DiceSFX.voices.get(String(src)) ?? [];
        DiceSFX.voices.set(String(src), voices);
        const now = performance.now();
        //the dice of an on disappear effect all start in the same frame. The same sound played several times at once is only louder, so we play the first one only
        if (voices.length >= DiceSFX.VOICES || voices.some(voice => now - voice.start < DiceSFX.GAP))
            return;
        const voice = { start: now };
        voices.push(voice);
        const file = Array.isArray(src) ? src[Math.floor(Math.random() * src.length)] : src;
        foundry.audio.AudioHelper.play({ src: file, volume: this.volume * volume * Math.pow(DiceSFX.VOICE_GAIN, voices.length - 1) }, false)
            .then(sound => {
                sound.addEventListener("stop", () => voices.splice(voices.indexOf(voice), 1), { once: true });
                this._placeSound(sound);
            });
    }

    _placeSound(sound){
        if (!this.constructor.soundPan) return;
        const panner = this.box.soundManager.panner(sound.context);
        this.panners ??= new Set();
        this.panners.add(panner);
        this._panSounds();
        sound.applyEffects([panner]);
        sound.addEventListener("stop", () => this.panners.delete(panner), { once: true });
    }

    _panSounds(){
        if (!this.panners?.size) return;
        const position = this.hit?.position ?? (this.dicemesh.parent?.parent && this.dicemesh.getWorldPosition(new Vector3()));
        if (!position) return;
        const pan = this.box.soundManager.panOf(position) * this.constructor.soundPan;
        for (const panner of this.panners) panner.pan.value = pan;
    }

    static async loadAsset(loader,url) {
        return new Promise((resolve, reject) => {
          loader.load(url, data=> resolve(data), null, reject);
        });
    }

    static getDialogContent(sfxLine,id){
        let dialogContent = {};
        let disabled = game.user.isGM ? '':'disabled="disabled"';
        dialogContent.content = `<div class="form-group">
                                    <label>{{localize "DICESONICE.sfxOptionsIsGlobal"}}</label>
                                    <div class="form-fields">
                                        <input type="checkbox" name="sfxLine[{{id}}][options][isGlobal]" data-dtype="Boolean" ${disabled} {{checked isGlobal}} />
                                    </div>
                                </div>
                                <div class="form-group">
                                    <label>{{localize "DICESONICE.sfxOptionsMuteSound"}}</label>
                                    <div class="form-fields">
                                        <input type="checkbox" name="sfxLine[{{id}}][options][muteSound]" data-dtype="Boolean" {{checked muteSound}} />
                                    </div>
                                </div>`;

        dialogContent.data = {
            isGlobal : sfxLine.options ? sfxLine.options.isGlobal:false,
            muteSound : sfxLine.options ? sfxLine.options.muteSound:false,
            id:id
        };

        return dialogContent;
    }
}