import { DiceSystem } from '../DiceSystem.js';
import { Vector3 } from 'three';

export class DiceEvents {

    static HOOKS = {
        [DiceSystem.DICE_EVENT_TYPE.SPAWN]: "diceSoNiceDiceSpawn",
        [DiceSystem.DICE_EVENT_TYPE.CLICK]: "diceSoNiceDiceClick",
        [DiceSystem.DICE_EVENT_TYPE.RESULT]: "diceSoNiceDiceResult",
        [DiceSystem.DICE_EVENT_TYPE.COLLIDE]: "diceSoNiceDiceCollide",
        [DiceSystem.DICE_EVENT_TYPE.DESPAWN]: "diceSoNiceDiceDespawn",
        [DiceSystem.DICE_EVENT_TYPE.FRAME]: "diceSoNiceDiceFrame"
    };

    static systemOf(dicemesh) {
        return game.dice3d.DiceFactory.systems.get(dicemesh.userData.system ?? "standard");
    }

    static fire(type, dicemesh, fields = {}) {
        const event = { dice: dicemesh, ...DiceEvents.die(dicemesh), ...fields };
        DiceEvents.systemOf(dicemesh)?.fire(type, event);
        Hooks.callAll(DiceEvents.HOOKS[type], event);
    }

    static die({ die }) {
        return { type: die.type, result: die.result, role: die.role };
    }

    //ThrowEngine._spawnDiceIntoScene is called on every frame of iteration 0: the mark keeps one spawn per die
    static spawn(dicemesh) {
        if (dicemesh.die.onBoard) return false;
        dicemesh.die._onBoard = true;
        DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.SPAWN, dicemesh);
        return true;
    }

    static despawn(dicemesh) {
        const die = dicemesh.die;
        if (!die) return;
        if (die.onBoard) {
            die._onBoard = false;
            DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.DESPAWN, dicemesh);
        }
        die._end();
    }

    static hitsWanted() {
        return DiceSystem._collideListeners > 0 || Hooks.events[DiceEvents.HOOKS[DiceSystem.DICE_EVENT_TYPE.COLLIDE]]?.length > 0
            || game.dice3d.tabletopObjects.wantsHits;
    }

    static framesWanted() {
        return DiceSystem._frameListeners > 0 || Hooks.events[DiceEvents.HOOKS[DiceSystem.DICE_EVENT_TYPE.FRAME]]?.length > 0;
    }

    static hit(record, meshById, delay = 0) {
        const dicemesh = meshById.get(record.dice);
        if (!dicemesh?.die?.onBoard) return null;
        const other = DiceEvents._other(record, meshById);
        if (record.kind === "object") {
            if (!other) return null;
            game.dice3d.tabletopObjects.hit(other, dicemesh, record, delay);
        } else if (other && !other.die?.onBoard) return null;
        const event = { dice: dicemesh, ...DiceEvents.die(dicemesh), kind: record.kind, other, position: new Vector3(...record.position), strength: record.strength, delay };
        const COLLIDE = DiceSystem.DICE_EVENT_TYPE.COLLIDE;
        DiceEvents.systemOf(dicemesh)?.fire(COLLIDE, event);
        if (record.kind === "dice" && other)
            DiceEvents.systemOf(other)?.fire(COLLIDE, { ...event, dice: other, ...DiceEvents.die(other), other: dicemesh });
        Hooks.callAll(DiceEvents.HOOKS[COLLIDE], event);
        return event;
    }

    static _other(record, meshById) {
        switch (record.kind) {
            case "dice":
                return meshById.get(record.other) ?? null;
            case "object":
                return game.dice3d.tabletopObjects.objects.get(record.other) ?? null;
            default:
                return null;
        }
    }

}
