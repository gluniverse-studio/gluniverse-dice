// GLUniverse Dice: the result lights up on each die the moment that die stops (FORK.md "Result glow").
//
// The light is in the shader of the die (DiceShader.js), this file only drives its numbers. While it moves, it is in the queue
// of Dice So Nice's effects, which draws the frames. At rest it costs no frame.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { MODULE_ID } from '../LegacyIdentity.js';
import { DiceSFXManager } from '../../sfx/DiceSFXManager.js';
import { diceUniforms } from './DiceShader.js';
import { glowAt, glowLook } from './GlowLook.js';

const SETTING = "settleGlow";
//triangles whose directions are this close (cosine) are one face
const SAME_FACE = 0.995;

const facesOfGeometry = new WeakMap();
//dice that still roll
const waiting = new Map();
let watching = false;

export function registerGlowSettings() {
    game.settings.register(MODULE_ID, SETTING, {
        name: "GLUDICE.Settings.SettleGlow.Name",
        hint: "GLUDICE.Settings.SettleGlow.Hint",
        scope: "client",
        config: true,
        type: Boolean,
        default: true
    });
}

/** The flat faces of a die: the direction, the middle and the radius of each, in the space of its geometry. Bevels are left out. */
export function facesOf(geometry) {
    let faces = facesOfGeometry.get(geometry);
    if (faces) return faces;
    const position = geometry.getAttribute("position"), index = geometry.index;
    const count = index ? index.count : position.count;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    faces = [];
    for (let i = 0; i < count; i += 3) {
        const corners = [a, b, c].map((v, k) => v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).clone());
        const normal = corners[1].clone().sub(corners[0]).cross(corners[2].clone().sub(corners[0]));
        const area = normal.length();
        if (!(area > 0)) continue;
        normal.divideScalar(area);
        let face = faces.find(face => face.normal.dot(normal) > SAME_FACE);
        if (!face) faces.push(face = { normal, area: 0, centre: new Vector3(), corners: [] });
        face.area += area;
        face.centre.addScaledVector(corners[0].clone().add(corners[1]).add(corners[2]), area / 3);
        face.corners.push(...corners);
    }
    const largest = Math.max(...faces.map(face => face.area));
    faces = faces.filter(face => face.area > largest * 0.3).map(({ normal, area, centre, corners }) => {
        centre.divideScalar(area);
        return { normal, centre, radius: Math.max(...corners.map(corner => corner.distanceTo(centre))) };
    });
    facesOfGeometry.set(geometry, faces);
    return faces;
}

const up = new Vector3(), turn = new Quaternion(), world = new Matrix4();

//where the result is on a die at rest. A d4 has no face up, its result is around the corner that is
function aimAtResult(dicemesh, uniforms) {
    dicemesh.updateWorldMatrix(true, false);
    world.copy(dicemesh.matrixWorld);
    up.set(0, 1, 0).applyQuaternion(turn.setFromRotationMatrix(world.extractRotation(world)).invert());
    const faces = facesOf(dicemesh.geometry);
    if (!faces.length) return false;
    if (dicemesh.shape === "d4") {
        dicemesh.geometry.boundingSphere ?? dicemesh.geometry.computeBoundingSphere();
        const radius = dicemesh.geometry.boundingSphere.radius;
        uniforms.gluFace.value.set(up.x, up.y, up.z, -radius);
        uniforms.gluFaceCentre.value.copy(up).multiplyScalar(radius * 0.7);
        return true;
    }
    const face = faces.reduce((best, face) => face.normal.dot(up) > best.normal.dot(up) ? face : best);
    uniforms.gluFace.value.set(face.normal.x, face.normal.y, face.normal.z, face.radius);
    uniforms.gluFaceCentre.value.copy(face.centre);
    return true;
}

function calm() {
    return game.settings.get("core", "photosensitiveMode") || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

//in DiceSFXManager.renderQueue, like an effect
class ResultGlow {
    static start(dicemesh, box) {
        const die = dicemesh.die;
        //a 3D model has no field of its numbers, its pictures are its own
        if (!die.onBoard || !dicemesh.material || dicemesh.material.userData?.uniforms?.dsnModelScale) return null;
        const material = die.isolateMaterial();
        if (!material) return null;
        const uniforms = diceUniforms(material);
        if (!aimAtResult(dicemesh, uniforms)) return null;
        const { tint, stroke, backlit } = glowLook(die.appearance);
        uniforms.gluTint.value.fromArray(tint);
        uniforms.gluStroke.value.fromArray(stroke);
        uniforms.gluGlow.value.w = backlit;
        //in the glow pass
        material.userData.glow = true;
        return new ResultGlow(die, box, uniforms.gluGlow.value);
    }

    constructor(die, box, glow) {
        this.die = die;
        this.box = box;
        this.glow = glow;
        this.calm = calm();
        this.startedAt = performance.now();
        this.destroyed = false;
    }

    render() {
        this._show(glowAt((performance.now() - this.startedAt) / 1000, this.calm));
        if (!this.die.onBoard) this.destroyed = true;
    }

    _show({ strength, heat, spread, done }) {
        this.glow.x = strength;
        this.glow.y = heat;
        this.glow.z = spread;
        if (done) this.destroyed = true;
    }

    //the queue can be emptied before the end: the number stays lit
    destroy() {
        if (!this.destroyed) this._show(glowAt(Infinity));
    }
}

function watch() {
    let lit = null;
    for (const [dicemesh, box] of waiting) {
        const die = dicemesh.die;
        //the throw of a die that has just spawned is not over because it has not begun
        if (die.onBoard && (die.rolling || box.rolling && !dicemesh.sim)) continue;
        waiting.delete(dicemesh);
        //the board is made again when the window changes size
        if (box !== game.dice3d.box) continue;
        const glow = ResultGlow.start(dicemesh, box);
        if (!glow) continue;
        glow.render();
        DiceSFXManager.renderQueue.push(glow);
        lit = box;
    }
    lit?.startLoop();
    watching = waiting.size > 0;
    if (watching) requestAnimationFrame(watch);
}

const warmed = new WeakSet();

/** The glow pass compiles its shaders the first time something glows. Do it before that is in the middle of a throw. */
export function warmGlowPass(box) {
    if (warmed.has(box) || !box.initialized || !box.dicefactory.glow || !game.settings.get(MODULE_ID, SETTING)) return;
    warmed.add(box);
    const material = new MeshBasicMaterial();
    material.userData.glow = true;
    //a triangle without a surface: it is drawn and shows nothing
    const geometry = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    const mesh = new Mesh(geometry, material);
    box.scene.add(mesh);
    box.diceScene.renderScene();
    box.scene.remove(mesh);
    geometry.dispose();
    material.dispose();
}

/** Hook diceSoNiceDiceSpawn. */
export function glowWhenSettled({ dice, result }) {
    //a ghost die has no result to show, and a persistent die stays on the table to be moved
    if (result == null || dice.userData.persistent || !game.settings.get(MODULE_ID, SETTING)) return;
    const { box } = game.dice3d;
    //a board made again since the start
    warmGlowPass(box);
    waiting.set(dice, box);
    if (watching) return;
    watching = true;
    requestAnimationFrame(watch);
}
