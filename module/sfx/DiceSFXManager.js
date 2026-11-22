import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { PlayAnimationBright } from './PlayAnimationBright.js';
import { PlayAnimationDark } from './PlayAnimationDark.js';
import { PlayAnimationImpact } from './PlayAnimationImpact.js';
import { PlayAnimationOutline } from './PlayAnimationOutline.js';
import { PlayAnimationParticleSparkles } from './PlayAnimationParticleSparkles.js';
import { PlayAnimationParticleSpiral } from './PlayAnimationParticleSpiral.js';
import { PlayAnimationParticleVortex } from './PlayAnimationParticleVortex.js';
import { PlayAnimationThormund } from './PlayAnimationThormund.js';
import { PlayConfettiStrength1 } from './PlayConfettiStrength1.js';
import { PlayConfettiStrength2 } from './PlayConfettiStrength2.js';
import { PlayConfettiStrength3 } from './PlayConfettiStrength3.js';
import { PlayMacro } from './PlayMacro.js';
import { PlaySoundCustom } from './PlaySoundCustom.js';
import { PlaySoundEpicFail } from './PlaySoundEpicFail.js';
import { PlaySoundEpicWin } from './PlaySoundEpicWin.js';
import { DsnSettings } from '../settings/DsnSettings.js';

export const DiceSFXManager = {
    SFX_MODE_CLASS : {
        "PlayAnimationBright": PlayAnimationBright,
        "PlayAnimationDark": PlayAnimationDark,
        "PlayAnimationOutline": PlayAnimationOutline,
        "PlayAnimationImpact": PlayAnimationImpact,
        "PlayConfettiStrength1": PlayConfettiStrength1,
        "PlayConfettiStrength2": PlayConfettiStrength2,
        "PlayConfettiStrength3": PlayConfettiStrength3,
        "PlayAnimationThormund": PlayAnimationThormund,
        "PlayAnimationParticleSpiral": PlayAnimationParticleSpiral,
        "PlayAnimationParticleSparkles": PlayAnimationParticleSparkles,
        "PlayAnimationParticleVortex": PlayAnimationParticleVortex,
        "PlaySoundEpicWin": PlaySoundEpicWin,
        "PlaySoundEpicFail": PlaySoundEpicFail,
        "PlaySoundCustom": PlaySoundCustom,
        "PlayMacro": PlayMacro
    },
    SFX_MODE_LIST : null,
    SFX_CLASS : {},
    EXTRA_TRIGGER_TYPE : [],
    EXTRA_TRIGGER_RESULTS : {},
    //lines players without a saved setup start with, in registration order
    DEFAULT_LINES : [],
    renderQueue : [],
    //{ id, dicemesh } of the effects between their start and the end of play()
    starting : [],
    garbageCollector : [],
    GLTFLoader : null,
    TextureLoader: null,
    // Base delay (ms) before starting any SFX
    playDelayBase: 100,
    // Additional randomized jitter (ms) added to the base delay to stagger multiple SFX
    playDelayJitter: 750,
    init : function(){
        if(!DiceSFXManager.SFX_MODE_LIST){
            DiceSFXManager.SFX_MODE_LIST = {};
            Object.values(DiceSFXManager.SFX_MODE_CLASS).forEach((sfx)=>{
                if(sfx.id.startsWith("PlayConfettiStrength") && (!game.modules.get("celebrate") || !game.modules.get("celebrate").active))
                    return;
                DiceSFXManager.SFX_MODE_LIST[sfx.id] = sfx.specialEffectName;
            });
        }

        DiceSFXManager.GLTFLoader = new GLTFLoader();
        DiceSFXManager.TextureLoader = new TextureLoader();

        let sfxUniqueList = [];
        game.users.forEach((user) => {
            DsnSettings.SFX_LIST(user).forEach((line) => {
                if(line.specialEffect && !Array.isArray(line.specialEffect)){
                    sfxUniqueList.push(line.specialEffect);
                } 
            });
        });
        //remove duplicate
        sfxUniqueList = sfxUniqueList.filter((v, i, a) => a.indexOf(v) === i);

        //for each possible sfx, initialize
        sfxUniqueList.forEach((sfxClassName) => {
            if(sfxClassName.startsWith("PlayConfettiStrength") && (!game.modules.get("celebrate") || !game.modules.get("celebrate").active))
                return;
            DiceSFXManager.addSFXMode(DiceSFXManager.SFX_MODE_CLASS[sfxClassName]);
        });
    },
    addSFXMode : async function(sfx){
        if(sfx && sfx.id && sfx.specialEffectName && !sfx.initialized){
            DiceSFXManager.SFX_CLASS[sfx.id] = sfx;
            sfx.initialized = true;
            //kept for the effects that start before the init is done
            sfx._initPromise = sfx.init();
            await sfx._initPromise;
        }
    },
    isRunning : function(id, dicemesh){
        return DiceSFXManager.renderQueue.some(instance => instance.dicemesh === dicemesh && instance.constructor.id === id)
            || DiceSFXManager.starting.some(entry => entry.dicemesh === dicemesh && entry.id === id);
    },
    //hit: the collide event without its dice field, null for the other moments
    playSFX : async function(sfx, box, dicemesh, hit = null){
        let id = sfx.specialEffect;
        const moment = sfx.moment ?? "result";
        return new Promise(async (resolve)=>{
            //two instances of an effect on one die share its material, so an effect doesn't start again on a die while it is still playing on it
            if(moment !== "result" && DiceSFXManager.isRunning(id, dicemesh))
                return resolve();
            const starting = { id, dicemesh };
            DiceSFXManager.starting.push(starting);
            const started = () => DiceSFXManager.starting.splice(DiceSFXManager.starting.indexOf(starting), 1);
            const options = Object.assign({}, sfx.options);
            if (sfx._messageId !== undefined) options._messageId = sfx._messageId;
            let sfxInstance;
            try {
                if(!DiceSFXManager.SFX_CLASS[id]){
                    if(DiceSFXManager.SFX_MODE_CLASS[id]){
                        await DiceSFXManager.addSFXMode(DiceSFXManager.SFX_MODE_CLASS[id]);
                    } else {
                        started();
                        return resolve();
                    }
                }
                await DiceSFXManager.SFX_CLASS[id]._initPromise;
                sfxInstance = new DiceSFXManager.SFX_CLASS[id](box, dicemesh, options);
            } catch(err) {
                //an effect that fails to load must not block the throw animation
                console.error(err);
                started();
                return resolve();
            }
            sfxInstance.moment = moment;
            sfxInstance.hit = hit;
            const play = () => {
                sfxInstance.play(options).then(result => {
                    started();
                    if(result !== false){
                        if(typeof sfxInstance.render === 'function')
                            DiceSFXManager.renderQueue.push(sfxInstance);
                        if(sfxInstance.enableGC)
                            DiceSFXManager.garbageCollector.push(sfxInstance);
                    }
                    resolve();
                }).catch(err => {
                    //a broken effect must not block the throw animation
                    console.error(err);
                    started();
                    resolve();
                });
            };
            //the delay is only for the "result" effects, the others start with their event
            if(moment !== "result")
                return play();
            // Compute jitter using a simple Math.random based distribution.
            const maxJitter = DiceSFXManager.playDelayJitter || 0;
            const jitter = maxJitter > 0 ? Math.floor(Math.random() * (maxJitter + 1)) : 0;
            const delay = (DiceSFXManager.playDelayBase || 0) + jitter;
            setTimeout(play, delay);
        });
    },
    renderSFX : function(){
        let queue = [...DiceSFXManager.renderQueue];
        for(let i =0;i<queue.length;i++){
            let sfxInstance = queue[i];
            if(sfxInstance.destroyed){
                DiceSFXManager.endSFX(sfxInstance);
            } else {
                if(typeof sfxInstance.render === 'function')
                    sfxInstance.render();
            }
        }
    },
    endSFX : function(sfxInstance){
        let index = DiceSFXManager.renderQueue.indexOf(sfxInstance);
        if(index !== -1)
            DiceSFXManager.renderQueue.splice(index, 1);
        //an effect that ends while the dice roll must not start the hide timer, the end of the throw starts it
        if(DiceSFXManager.renderQueue.length == 0 && !game.dice3d.box?.rolling)
            game.dice3d._afterShow();
    },
    clearQueue : function(){
        let queue = [...DiceSFXManager.renderQueue];
        for(let i =0;i<queue.length;i++){
            let sfxInstance = queue[i];
            if(typeof sfxInstance.destroy === 'function')
                sfxInstance.destroy();
                DiceSFXManager.endSFX(sfxInstance);
        }
        //For animations that do not have a render loop but still require some cleaning
        for(let i = 0;i<DiceSFXManager.garbageCollector.length;i++){
            DiceSFXManager.garbageCollector[i].destroy();
        }
        DiceSFXManager.garbageCollector = [];
    },
    registerSFXModeClass : function(sfxClass){
        DiceSFXManager.SFX_MODE_CLASS[sfxClass.id] = sfxClass;
        DiceSFXManager.SFX_MODE_LIST[sfxClass.id] = sfxClass.specialEffectName;
    },
    //See dice3d.addSFXDefaults for public API
    addDefaults : function(lines){
        for(const line of lines){
            const clean = foundry.utils.deepClone(line);
            clean.options = {...(clean.options ?? {})};
            //global lines are a gm choice, a package cannot force them on the table
            delete clean.options.isGlobal;
            DiceSFXManager.DEFAULT_LINES.push(clean);
        }
    }
}