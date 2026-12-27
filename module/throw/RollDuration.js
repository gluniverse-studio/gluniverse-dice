import { DiceShapeLibrary } from '../engine/DiceShapeLibrary.js';

//This class estimate the time a roll would take to land without rolling it. It is used to delay chat messages on clients hiding rolls from other players
//note: this is "good enough" for most cases but rolling speed isn't fixed in DsN. It depends on the screen size, random vectors and more
export class RollDuration {

    //measured from a lot of throws at speed x1
    static BASE_MS = { d2: 3270, d4: 1710, d6: 2050, d8: 2470, d10: 2750, d12: 3380, d14: 3430, d16: 3400, d20: 2820, d24: 4080, d30: 4570 };
    static PER_LN_DICE_MS = 290;
    static PER_EXTRA_ROLL_MS = 150;

    static timerBox(factory) {
        return {
            ready: Promise.resolve(),
            prepareLooks: () => {},
            startUnifiedBatch: async (throws, persistentData, callback) => {
                setTimeout(callback, RollDuration.estimate(throws, factory));
            }
        };
    }

    //ends when slowest die stops
    static estimate(throws, factory) {
        let slowest = 0;
        let dice = 0;
        for (const notation of throws) {
            const { appearance, roleContext } = notation.dsnConfig;
            for (const die of notation.dice) {
                const preset = factory.resolvePreset(die.type, factory.getAppearanceForDice(appearance, die.type, die, roleContext));
                if (!preset) continue;
                slowest = Math.max(slowest, RollDuration._baseMs(preset.shape));
                dice++;
            }
        }
        if (!dice) return 0;

        const duration = slowest + RollDuration.PER_LN_DICE_MS * Math.log(dice) + RollDuration.PER_EXTRA_ROLL_MS * (throws.length - 1);
        //we use the global speed setting as a best guess to find out the roll speed
        const speed = parseInt(game.settings.get("dice-so-nice", "globalAnimationSpeed"), 10) || 1;
        return duration / speed;
    }

    static _baseMs(shape) {
        if (RollDuration.BASE_MS[shape]) return RollDuration.BASE_MS[shape];

        const faces = DiceShapeLibrary.get(shape)?.faces?.length ?? 6;
        let closest = null;
        let closestGap = Infinity;
        for (const [name, duration] of Object.entries(RollDuration.BASE_MS)) {
            const gap = Math.abs(parseInt(name.slice(1), 10) - faces);
            if (gap <= closestGap) {
                closest = duration;
                closestGap = gap;
            }
        }
        return closest;
    }
}
