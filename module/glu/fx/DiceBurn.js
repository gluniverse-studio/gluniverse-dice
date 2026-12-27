// GLUniverse Dice: how long thrown dice stay on the table, and how they leave it (FORK.md "Burn away").
//
// The holes and their white edge are in the shader of the die (DiceShader.js). A burning die is in the list of dice Dice So Nice
// fades out, which draws the frames, takes the die off the board at the end, and drops it at once when a new throw starts.
import { MeshDepthMaterial, Vector3 } from 'three';
import { MODULE_ID } from '../LegacyIdentity.js';
import { DiceSFXManager } from '../../sfx/DiceSFXManager.js';
import { BURN_OFF, burnShadow, diceUniforms } from './DiceShader.js';

const LINGER_SETTING = "diceLinger", BURN_SETTING = "burnAway";
//in ms. The dice don't all go at once
const SWEEP = 1900, STAGGER = 300;
//the first frame of the burn may compile the shadow: nothing moves yet
const HOLD = 50;
const FRONT_FROM = -0.12, FRONT_TO = 1.12;
//after effects that outlast the linger time, in ms
const AFTER_EFFECTS = 500;

//kept, a program is deleted with the last material that uses it
const shadowMaterials = [];
let landedAt = -Infinity;

export function registerBurnSettings() {
    game.settings.register(MODULE_ID, LINGER_SETTING, {
        name: "GLUDICE.Settings.DiceLinger.Name",
        hint: "GLUDICE.Settings.DiceLinger.Hint",
        scope: "world",
        config: true,
        type: Number,
        range: { min: 0, max: 60, step: 1 },
        default: 5
    });
    game.settings.register(MODULE_ID, BURN_SETTING, {
        name: "GLUDICE.Settings.BurnAway.Name",
        hint: "GLUDICE.Settings.BurnAway.Hint",
        scope: "client",
        config: true,
        type: Boolean,
        default: true
    });
}

/** Hook diceSoNiceDiceResult. */
export function noteLanding() {
    landedAt = performance.now();
}

/** Dice3D._afterShow, called once the effects have ended: how long the dice still stay, in ms. The world's time counts from the landing. */
export function hideDelay(ownDelay) {
    const linger = game.settings.get(MODULE_ID, LINGER_SETTING) * 1000;
    return linger > 0 ? Math.max(AFTER_EFFECTS, landedAt + linger - performance.now()) : ownDelay;
}

//the holes open slowly, then the burn takes the rest faster, and the last specks linger a moment
const ease = x => x < 0.45 ? 2.2222 * x * x : 1 - 1.8182 * (1 - x) * (1 - x);

/** Where the front is, a part of the burn from 0 to 1. */
export const frontAt = part => part <= 0 ? BURN_OFF + 2 : FRONT_FROM + (FRONT_TO - FRONT_FROM) * ease(Math.min(1, part));

function shadowMaterial(uniforms) {
    let entry = shadowMaterials.find(entry => !entry.used);
    if (!entry) {
        entry = { material: new MeshDepthMaterial(), used: false, uniforms: {} };
        const { uniforms: own } = entry;
        for (const name of ["gluBurn", "gluBurnCentre", "gluBurnDown"]) own[name] = { value: null };
        entry.material.onBeforeCompile = shader => burnShadow(shader, own);
        entry.material.customProgramCacheKey = () => "gluBurnShadow";
        shadowMaterials.push(entry);
    }
    entry.used = true;
    for (const [name, uniform] of Object.entries(entry.uniforms)) uniform.value = uniforms[name].value;
    return entry;
}

//DiceBox writes the opacity of a die that fades out on each frame, from 1 to 0
class Burn {
    constructor(dicemesh, delay, whenOver) {
        this.delay = delay;
        this.duration = HOLD + delay + SWEEP;
        this.whenOver = whenOver;
        dicemesh.updateWorldMatrix(true, false);
        const centre = dicemesh.getWorldPosition(new Vector3());
        const radius = Burn._radius(dicemesh);
        //we look at the table from above: down on the screen is +z. Each die leans its own way
        const down = new Vector3((Math.random() - 0.5) * 0.6, -0.35, 1).normalize();
        const seed = Math.random() * 40;
        this.fronts = dicemesh.die._ownMaterials().map(([, material]) => {
            const uniforms = diceUniforms(material);
            uniforms.gluBurn.value.set(frontAt(0), seed, radius);
            uniforms.gluBurnCentre.value.copy(centre);
            uniforms.gluBurnDown.value.copy(down);
            //in the glow pass, for its white edge
            material.userData.glow = true;
            return uniforms;
        });
        this.shadow = this.fronts.length ? shadowMaterial(this.fronts[0]) : null;
        if (this.shadow) dicemesh.traverse(object => {
            if (object.isMesh) object.customDepthMaterial = this.shadow.material;
        });
    }

    static _radius(dicemesh) {
        let radius = 0;
        const scale = new Vector3();
        dicemesh.traverse(object => {
            if (!object.isMesh) return;
            object.geometry.boundingSphere ?? object.geometry.computeBoundingSphere();
            object.getWorldScale(scale);
            radius = Math.max(radius, object.geometry.boundingSphere.radius * Math.abs(scale.x));
        });
        return radius || 1;
    }

    set opacity(left) {
        const elapsed = (1 - left) * this.duration;
        for (const uniforms of this.fronts) uniforms.gluBurn.value.x = frontAt((elapsed - HOLD - this.delay) / SWEEP);
        if (left > 0) return;
        this.release();
        this.whenOver();
    }

    release() {
        if (this.shadow) this.shadow.used = false;
        this.shadow = null;
    }
}

const burning = new WeakMap();

/** Hook diceSoNiceDiceDespawn: also when a new throw takes the die away before the end. */
export function endBurn({ dice }) {
    burning.get(dice)?.release();
    burning.delete(dice);
}

/**
 * Dice3D._afterShow, when the thrown dice leave: burn them away.
 * @returns {boolean} false when Dice So Nice should hide them its own way
 */
export function burnAwayDice(dice3d) {
    if (!game.settings.get(MODULE_ID, BURN_SETTING) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    const { box, canvas } = dice3d;
    const engine = box.throwEngine;
    const dice = [...engine.diceList, ...engine.deadDiceList].filter(dicemesh => !dicemesh.userData.persistent);
    //an effect on disappear has already taken some of them away
    if (!dice.some(dicemesh => dicemesh.visible && dicemesh.parent?.visible)) return false;

    engine.diceList = engine.diceList.filter(dicemesh => dicemesh.userData.persistent);
    engine.deadDiceList = engine.deadDiceList.filter(dicemesh => dicemesh.userData.persistent);
    engine.physicsWorker.exec("removeDice", dice.map(dicemesh => dicemesh.id));
    DiceSFXManager.clearQueue(false);

    let left = dice.length;
    const whenOver = () => {
        //in the middle of a frame of the board
        if (--left === 0) queueMicrotask(() => {
            if (box !== dice3d.box || box.hasEphemeralDice()) return;
            if (!box.keepsCanvas) canvas.style.display = "none";
            box.clearAll(false);
        });
    };
    const now = performance.now();
    const order = dice.map(() => Math.random());
    for (const [i, dicemesh] of dice.entries()) {
        dicemesh.die.isolateMaterial();
        const burn = new Burn(dicemesh, dice.length > 1 ? order[i] * STAGGER : 0, whenOver);
        burning.set(dicemesh, burn);
        box.fadingDice.push({ mesh: dicemesh, startTime: now, duration: burn.duration, materials: [[1, burn]] });
    }
    box._checkAnimated();
    box.startLoop();
    return true;
}
