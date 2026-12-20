import { DiceSFX } from '../sfx/DiceSFX.js';

//the reactions of the Watcher's Eye set the values of the die's own copy of its material, and the shader eases each change from the time it was set
export class WatchersEyeReaction extends DiceSFX {
    static id = "WatchersEyeReaction";
    static NEVER_THROWN = -1e6;
    static ROLLING = 1e6;

    async play() {
        const own = this.dicemesh.die?.isolateMaterial();
        if (!own)
            return false;
        const values = own.userData.uniforms;
        if (this.moment === "throw") {
            values.dsnWatcherSeed.value = Math.random();
            values.dsnWatcherLanded.value = WatchersEyeReaction.ROLLING;
            values.dsnWatcherMoodAt.value = WatchersEyeReaction.NEVER_THROWN;
            values.dsnWatcherRage.value = 0;
            values.dsnWatcherSleep.value = 0;
            delete own.userData.glow;
            return;
        }
        const now = game.dice3d.uniforms.time.value;
        const landed = values.dsnWatcherLanded.value;
        if (landed === WatchersEyeReaction.ROLLING || landed === WatchersEyeReaction.NEVER_THROWN)
            values.dsnWatcherLanded.value = now;
        if (this.options.mood === "rage") {
            values.dsnWatcherMoodAt.value = now;
            values.dsnWatcherRage.value = 1;
            //only a glaring eye glows, so the glow is set on the die's own copy and not on every die of the material
            own.userData.glow = true;
        } else if (this.options.mood === "sleep") {
            values.dsnWatcherMoodAt.value = now;
            values.dsnWatcherSleep.value = 1;
        }
    }
}
