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
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayAnimationDark" }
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
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleSupernova" }
            ]
        },
        {
            id: "dice-so-nice.arcane",
            name: "DICESONICE.sfxPackArcane",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleVortex.webp",
            package: "dice-so-nice",
            lines: [
                { id: "trail", diceType: "*", onResult: ["*"], specialEffect: "PlayAnimationParticleWisps" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleVortex" },
                { id: "pair", mode: "advanced", formula: "count(*d* == max) >= 2", specialEffect: "PlayAnimationParticleSpiral" }
            ]
        },
        {
            id: "dice-so-nice.gunslinger",
            name: "DICESONICE.sfxPackGunslinger",
            picture: "modules/dice-so-nice/images/sfx/PlayAnimationParticleSixShots.webp",
            package: "dice-so-nice",
            lines: [
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayAnimationParticleSixShots" },
                { id: "d20-highest", diceType: "d20", onResult: ["max"], specialEffect: "PlayAnimationTargetLock" }
            ]
        },
        {
            id: "dice-so-nice.classic-sounds",
            name: "DICESONICE.sfxPackClassicSounds",
            picture: "modules/dice-so-nice/images/sfx/PlaySoundEpicWin.webp",
            package: "dice-so-nice",
            lines: [
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlaySoundEpicWin" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlaySoundEpicFail" }
            ]
        },
        {
            id: "dice-so-nice.party",
            name: "DICESONICE.sfxPackParty",
            picture: "modules/dice-so-nice/images/sfx/PlayConfettiStrength2.webp",
            package: "dice-so-nice",
            lines: [
                { id: "d20-highest", diceType: "d20", onResult: ["max"], specialEffect: "PlayConfettiStrength3" },
                { id: "highest", diceType: "*", onResult: ["max"], specialEffect: "PlayConfettiStrength2" },
                { id: "lowest", diceType: "*", onResult: ["min"], specialEffect: "PlayConfettiStrength1" }
            ]
        }
    ];

    static available() {
        return BuiltinPacks.PACKS.filter(pack => pack.lines.every(line => DiceSFXManager.SFX_MODE_LIST[line.specialEffect]));
    }
}
