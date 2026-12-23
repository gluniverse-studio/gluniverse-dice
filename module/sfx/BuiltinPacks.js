import { DiceSFXManager } from './DiceSFXManager.js';

export class BuiltinPacks {

    static PACKS = [
        {
            id: "dice-so-nice.blaze",
            name: "DICESONICE.sfxPackBlaze",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleSparkles.webp",
            package: "dice-so-nice",
            lines: [
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleSparkles" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleLastCinder" },
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleCinderDraft" }
            ]
        },
        {
            id: "dice-so-nice.starfighter",
            name: "DICESONICE.sfxPackStarfighter",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleIonWake.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleIonWake" },
                { id: "shield", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationDeflectorShield" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleSupernova" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleJumpDrive" }
            ]
        },
        {
            id: "dice-so-nice.arcane",
            name: "DICESONICE.sfxPackArcane",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleVortex.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleWisps" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationSummoningCircle" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayAnimationParticleVortex" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationArcaneRift" }
            ]
        },
        {
            id: "dice-so-nice.gunslinger",
            name: "DICESONICE.sfxPackGunslinger",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleSixShots.webp",
            package: "dice-so-nice",
            lines: [
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleSixShots" },
                { id: "d20-highest", diceType: "d20", onResult: ["max"], specialEffect: "PlayAnimationTargetLock" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleQuickDraw" }
            ]
        },
        {
            id: "dice-so-nice.neon",
            name: "DICESONICE.sfxPackNeon",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleNeonWake.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleNeonWake" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationCircuitBloom" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayAnimationGlitch" }
            ]
        },
        {
            id: "dice-so-nice.dread",
            name: "DICESONICE.sfxPackDread",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationBloodSpatter.webp",
            package: "dice-so-nice",
            lines: [
                { id: "blood", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationBloodSpatter" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleScatteredCrows" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayAnimationAbyss" }
            ]
        },
        {
            id: "dice-so-nice.wilds",
            name: "DICESONICE.sfxPackWilds",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleZephyr.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleZephyr" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleBrambleBloom" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayAnimationVenomPool" }
            ]
        },
        {
            id: "dice-so-nice.ice",
            name: "DICESONICE.sfxPackIce",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationRimeTrail.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationRimeTrail" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationFrostBloom" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationSnowDrift" }
            ]
        },
        {
            id: "dice-so-nice.water",
            name: "DICESONICE.sfxPackWater",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationRipples.webp",
            package: "dice-so-nice",
            lines: [
                { id: "ripples", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationRipples" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationTidalSigil" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationBubbleAway" }
            ]
        },
        {
            id: "dice-so-nice.electricity",
            name: "DICESONICE.sfxPackElectricity",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationStaticFork.webp",
            package: "dice-so-nice",
            lines: [
                { id: "hit", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationStaticFork" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationTeslaCage" },
                { id: "disappear", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationFlashStep" }
            ]
        }
    ];

    static available() {
        return BuiltinPacks.PACKS.filter(pack => pack.lines.every(line => DiceSFXManager.SFX_MODE_LIST[line.specialEffect]));
    }
}
