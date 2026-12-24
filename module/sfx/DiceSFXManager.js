import { TextureLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { PlayAnimationBright } from './PlayAnimationBright.js';
import { PlayAnimationBubbleAway } from './PlayAnimationBubbleAway.js';
import { PlayAnimationCircuitBloom } from './PlayAnimationCircuitBloom.js';
import { PlayAnimationAbyss } from './PlayAnimationAbyss.js';
import { PlayAnimationArcaneRift } from './PlayAnimationArcaneRift.js';
import { PlayAnimationBloodSpatter } from './PlayAnimationBloodSpatter.js';
import { PlayAnimationDark } from './PlayAnimationDark.js';
import { PlayAnimationDeflectorShield } from './PlayAnimationDeflectorShield.js';
import { PlayAnimationFlashStep } from './PlayAnimationFlashStep.js';
import { PlayAnimationFrostBloom } from './PlayAnimationFrostBloom.js';
import { PlayAnimationGlitch } from './PlayAnimationGlitch.js';
import { PlayAnimationImpact } from './PlayAnimationImpact.js';
import { PlayAnimationOutline } from './PlayAnimationOutline.js';
import { PlayAnimationParticleBrambleBloom } from './PlayAnimationParticleBrambleBloom.js';
import { PlayAnimationParticleBurningSigil } from './PlayAnimationParticleBurningSigil.js';
import { PlayAnimationParticleCinderDraft } from './PlayAnimationParticleCinderDraft.js';
import { PlayAnimationParticleGoldStrike } from './PlayAnimationParticleGoldStrike.js';
import { PlayAnimationParticleIonWake } from './PlayAnimationParticleIonWake.js';
import { PlayAnimationParticleJumpDrive } from './PlayAnimationParticleJumpDrive.js';
import { PlayAnimationParticleLastCinder } from './PlayAnimationParticleLastCinder.js';
import { PlayAnimationParticleNeonWake } from './PlayAnimationParticleNeonWake.js';
import { PlayAnimationParticleQuickDraw } from './PlayAnimationParticleQuickDraw.js';
import { PlayAnimationParticleScatteredCrows } from './PlayAnimationParticleScatteredCrows.js';
import { PlayAnimationParticleSixShots } from './PlayAnimationParticleSixShots.js';
import { PlayAnimationParticleSparkles } from './PlayAnimationParticleSparkles.js';
import { PlayAnimationParticleSpiral } from './PlayAnimationParticleSpiral.js';
import { PlayAnimationParticleSupernova } from './PlayAnimationParticleSupernova.js';
import { PlayAnimationParticleVortex } from './PlayAnimationParticleVortex.js';
import { PlayAnimationParticleWisps } from './PlayAnimationParticleWisps.js';
import { PlayAnimationParticleZephyr } from './PlayAnimationParticleZephyr.js';
import { PlayAnimationRimeTrail } from './PlayAnimationRimeTrail.js';
import { PlayAnimationRipples } from './PlayAnimationRipples.js';
import { PlayAnimationSnowDrift } from './PlayAnimationSnowDrift.js';
import { PlayAnimationStaticFork } from './PlayAnimationStaticFork.js';
import { PlayAnimationSummoningCircle } from './PlayAnimationSummoningCircle.js';
import { PlayAnimationSunbreak } from './PlayAnimationSunbreak.js';
import { PlayAnimationTargetLock } from './PlayAnimationTargetLock.js';
import { PlayAnimationTeslaCage } from './PlayAnimationTeslaCage.js';
import { PlayAnimationThormund } from './PlayAnimationThormund.js';
import { PlayAnimationTidalSigil } from './PlayAnimationTidalSigil.js';
import { PlayAnimationVenomPool } from './PlayAnimationVenomPool.js';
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
        "PlayAnimationParticleBurningSigil": PlayAnimationParticleBurningSigil,
        "PlayAnimationDeflectorShield": PlayAnimationDeflectorShield,
        "PlayAnimationParticleIonWake": PlayAnimationParticleIonWake,
        "PlayAnimationParticleSixShots": PlayAnimationParticleSixShots,
        "PlayAnimationParticleSupernova": PlayAnimationParticleSupernova,
        "PlayAnimationTargetLock": PlayAnimationTargetLock,
        "PlayAnimationParticleWisps": PlayAnimationParticleWisps,
        "PlayAnimationAbyss": PlayAnimationAbyss,
        "PlayAnimationArcaneRift": PlayAnimationArcaneRift,
        "PlayAnimationBloodSpatter": PlayAnimationBloodSpatter,
        "PlayAnimationParticleBrambleBloom": PlayAnimationParticleBrambleBloom,
        "PlayAnimationBubbleAway": PlayAnimationBubbleAway,
        "PlayAnimationParticleCinderDraft": PlayAnimationParticleCinderDraft,
        "PlayAnimationCircuitBloom": PlayAnimationCircuitBloom,
        "PlayAnimationFlashStep": PlayAnimationFlashStep,
        "PlayAnimationFrostBloom": PlayAnimationFrostBloom,
        "PlayAnimationGlitch": PlayAnimationGlitch,
        "PlayAnimationParticleGoldStrike": PlayAnimationParticleGoldStrike,
        "PlayAnimationParticleJumpDrive": PlayAnimationParticleJumpDrive,
        "PlayAnimationParticleLastCinder": PlayAnimationParticleLastCinder,
        "PlayAnimationParticleNeonWake": PlayAnimationParticleNeonWake,
        "PlayAnimationParticleQuickDraw": PlayAnimationParticleQuickDraw,
        "PlayAnimationRimeTrail": PlayAnimationRimeTrail,
        "PlayAnimationRipples": PlayAnimationRipples,
        "PlayAnimationParticleScatteredCrows": PlayAnimationParticleScatteredCrows,
        "PlayAnimationSnowDrift": PlayAnimationSnowDrift,
        "PlayAnimationStaticFork": PlayAnimationStaticFork,
        "PlayAnimationSummoningCircle": PlayAnimationSummoningCircle,
        "PlayAnimationSunbreak": PlayAnimationSunbreak,
        "PlayAnimationTeslaCage": PlayAnimationTeslaCage,
        "PlayAnimationTidalSigil": PlayAnimationTidalSigil,
        "PlayAnimationVenomPool": PlayAnimationVenomPool,
        "PlayAnimationParticleZephyr": PlayAnimationParticleZephyr,
        "PlaySoundEpicWin": PlaySoundEpicWin,
        "PlaySoundEpicFail": PlaySoundEpicFail,
        "PlaySoundCustom": PlaySoundCustom,
        "PlayMacro": PlayMacro
    },
    SFX_MODE_LIST : null,
    SFX_CLASS : {},
    REACTION_CLASS : {},
    EXTRA_TRIGGER_TYPE : [],
    EXTRA_TRIGGER_RESULTS : {},
    //lines players without a saved setup start with, in registration order
    DEFAULT_LINES : [],
    renderQueue : [],
    starting : [],
    garbageCollector : [],
    tried : new WeakSet(),
    clears : 0,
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
            DsnSettings.SFX_WITH_PACKS(user).forEach((line) => {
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
            if(DiceSFXManager._hidden(DiceSFXManager.SFX_MODE_CLASS[sfxClassName]))
                return;
            DiceSFXManager.addSFXMode(DiceSFXManager.SFX_MODE_CLASS[sfxClassName]);
        });
    },
    _hidden : function(sfxClass){
        return game.settings.get("core", "photosensitiveMode") && !sfxClass?.IGNORE_PHOTOSENSITIVE_MODE;
    },
    addSFXMode : async function(sfx){
        if(sfx && sfx.id && sfx.specialEffectName)
            await DiceSFXManager._initSFX(sfx);
    },
    _initSFX : async function(sfx){
        if(Object.hasOwn(sfx, "initialized"))
            return;
        DiceSFXManager.SFX_CLASS[sfx.id] = sfx;
        sfx.initialized = true;
        sfx._initPromise = sfx.init();
        await sfx._initPromise;
    },
    _classOf : function(id){
        return DiceSFXManager.SFX_CLASS[id] ?? DiceSFXManager.SFX_MODE_CLASS[id] ?? DiceSFXManager.REACTION_CLASS[id];
    },
    momentsOf : function(line){
        const sfxClass = DiceSFXManager._classOf(line.specialEffect);
        const moments = sfxClass?.moments ?? ["result"];
        if(!sfxClass?.momentChoice)
            return moments;
        if(moments.includes(line.moment))
            return [line.moment];
        return [moments.includes("result") ? "result" : moments[0]];
    },
    playSFX : async function(sfx, box, dicemesh, hit = null, peers = null){
        let id = sfx.specialEffect;
        if(DiceSFXManager._hidden(DiceSFXManager._classOf(id)) && !DiceSFXManager.tried.has(sfx.options))
            return;
        const moment = sfx.moment ?? "result";
        const clears = DiceSFXManager.clears;
        return new Promise(async (resolve)=>{
            const starting = { draws: typeof DiceSFXManager._classOf(id)?.prototype?.render === "function" };
            DiceSFXManager.starting.push(starting);
            const started = () => {
                const index = DiceSFXManager.starting.indexOf(starting);
                if(index !== -1) DiceSFXManager.starting.splice(index, 1);
            };
            const options = Object.assign({}, sfx.options);
            if (sfx._messageId !== undefined) options._messageId = sfx._messageId;
            let sfxInstance;
            try {
                if(!DiceSFXManager.SFX_CLASS[id]){
                    if(DiceSFXManager.SFX_MODE_CLASS[id]){
                        await DiceSFXManager.addSFXMode(DiceSFXManager.SFX_MODE_CLASS[id]);
                    } else if(DiceSFXManager.REACTION_CLASS[id]){
                        await DiceSFXManager._initSFX(DiceSFXManager.REACTION_CLASS[id]);
                    } else {
                        started();
                        return resolve();
                    }
                }
                await DiceSFXManager.SFX_CLASS[id]._initPromise;
                sfxInstance = new DiceSFXManager.SFX_CLASS[id](box, dicemesh, options);
            } catch(err) {
                console.error(err);
                started();
                return resolve();
            }
            sfxInstance.moment = moment;
            sfxInstance.hit = hit;
            if(peers) sfxInstance.peers = [...peers];
            const play = () => {
                sfxInstance.play(options).then(result => {
                    started();
                    const kept = result !== false && (typeof sfxInstance.render === 'function' || sfxInstance.enableGC);
                    if(kept && (DiceSFXManager.clears !== clears || box !== game.dice3d.box))
                        sfxInstance.destroy?.();
                    else if(kept){
                        if(typeof sfxInstance.render === 'function')
                            DiceSFXManager.renderQueue.push(sfxInstance);
                        if(sfxInstance.enableGC)
                            DiceSFXManager.garbageCollector.push(sfxInstance);
                    }
                    resolve(sfxInstance);
                }).catch(err => {
                    //a broken effect must not block the throw animation
                    console.error(err);
                    started();
                    resolve();
                });
            };
            if(moment !== "result")
                return play();
            // Compute jitter using a simple Math.random based distribution.
            const maxJitter = DiceSFXManager.playDelayJitter || 0;
            const jitter = maxJitter > 0 ? Math.floor(Math.random() * (maxJitter + 1)) : 0;
            const delay = (DiceSFXManager.playDelayBase || 0) + jitter;
            setTimeout(play, delay);
        });
    },
    whenEnded : function(plays, cap){
        const end = performance.now() + cap;
        return new Promise(resolve => {
            const timer = setTimeout(resolve, cap);
            Promise.all(plays).then(async instances => {
                while(performance.now() < end && instances.some(sfxInstance => DiceSFXManager.renderQueue.includes(sfxInstance)))
                    await new Promise(next => setTimeout(next, 16));
                clearTimeout(timer);
                resolve();
            });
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
                sfxInstance._panSounds?.();
            }
        }
    },
    endSFX : function(sfxInstance){
        let index = DiceSFXManager.renderQueue.indexOf(sfxInstance);
        if(index !== -1)
            DiceSFXManager.renderQueue.splice(index, 1);
        if(DiceSFXManager.renderQueue.length == 0 && !game.dice3d.box?.rolling)
            game.dice3d._afterShow();
    },
    clearQueue : function(afterShow = true){
        DiceSFXManager.clears++;
        const queue = DiceSFXManager.renderQueue.splice(0);
        for(const sfxInstance of queue){
            if(typeof sfxInstance.destroy === 'function')
                sfxInstance.destroy();
        }
        //For animations that do not have a render loop but still require some cleaning
        for(let i = 0;i<DiceSFXManager.garbageCollector.length;i++){
            DiceSFXManager.garbageCollector[i].destroy();
        }
        DiceSFXManager.garbageCollector = [];
        if(afterShow && queue.length && !game.dice3d.box?.rolling)
            game.dice3d._afterShow();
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