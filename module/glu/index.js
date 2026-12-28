// GLUniverse Dice entry point, imported first by main.js.
// Order matters: LegacyIdentity installs before any init hook runs.
import "./LegacyIdentity.js";
import { addDiceEffects } from "./fx/DiceShader.js";
import { glowWhenSettled, registerGlowSettings, warmGlowPass } from "./fx/DiceGlow.js";
import { endBurn, noteLanding, registerBurnSettings } from "./fx/DiceBurn.js";
import { addDamageDice, registerDamageSettings } from "./damage/DamageDice.js";

Hooks.once("init", () => {
    registerGlowSettings();
    registerBurnSettings();
    registerDamageSettings();
});
Hooks.on("diceSoNiceShaderOnBeforeCompile", addDiceEffects);
Hooks.on("diceSoNiceDiceSpawn", glowWhenSettled);
Hooks.on("diceSoNiceDiceResult", noteLanding);
Hooks.on("diceSoNiceDiceDespawn", endBurn);
Hooks.once("diceSoNiceReady", addDamageDice);
Hooks.once("diceSoNiceReady", dice3d => dice3d.box.ready?.then(() => warmGlowPass(dice3d.box)));
