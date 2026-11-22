import { DiceSystem } from '../DiceSystem.js';
import { Vector3 } from 'three';

export class DiceEvents {

    static HOOKS = {
        [DiceSystem.DICE_EVENT_TYPE.SPAWN]: "diceSoNiceDiceSpawn",
        [DiceSystem.DICE_EVENT_TYPE.CLICK]: "diceSoNiceDiceClick",
        [DiceSystem.DICE_EVENT_TYPE.RESULT]: "diceSoNiceDiceResult",
        [DiceSystem.DICE_EVENT_TYPE.COLLIDE]: "diceSoNiceDiceCollide",
        [DiceSystem.DICE_EVENT_TYPE.DESPAWN]: "diceSoNiceDiceDespawn"
    };

    static systemOf(dicemesh) {
        return game.dice3d.DiceFactory.systems.get(dicemesh.userData.system ?? "standard");
    }

    static fire(type, dicemesh, fields = {}) {
        const event = { dice: dicemesh, ...DiceEvents.die(dicemesh), ...fields };
        DiceEvents.systemOf(dicemesh)?.fire(type, event);
        Hooks.callAll(DiceEvents.HOOKS[type], event);
    }

    //a persistent die has no result once its throw is over: it can be moved or knocked over on the table
    static die(dicemesh) {
        const unknown = dicemesh.options?.ghost || (dicemesh.userData.persistent && !dicemesh.persistentThrow);
        return {
            type: dicemesh.notation.type,
            result: unknown ? null : dicemesh.forcedResult ?? null,
            role: dicemesh.notation.role
        };
    }

    //ThrowEngine._spawnDiceIntoScene is called on every frame of iteration 0: the mark keeps one spawn per die
    static spawn(dicemesh) {
        if (dicemesh.userData.onBoard) return false;
        dicemesh.userData.onBoard = true;
        DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.SPAWN, dicemesh);
        return true;
    }

    static despawn(dicemesh) {
        if (!dicemesh.userData.onBoard) return;
        delete dicemesh.userData.onBoard;
        DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.DESPAWN, dicemesh);
    }

    static hitsWanted() {
        return DiceSystem._collideListeners > 0 || Hooks.events[DiceEvents.HOOKS[DiceSystem.DICE_EVENT_TYPE.COLLIDE]]?.length > 0
            || game.dice3d.tabletopObjects.wantsHits;
    }

    static hit(record, meshById) {
        const dicemesh = meshById.get(record.dice);
        if (!dicemesh?.userData.onBoard) return null;
        const other = DiceEvents._other(record, meshById);
        if (record.kind === "object") {
            if (!other) return null;
            game.dice3d.tabletopObjects.hit(other, dicemesh, record);
        } else if (other && !other.userData.onBoard) return null;
        const event = { dice: dicemesh, ...DiceEvents.die(dicemesh), kind: record.kind, other, position: new Vector3(...record.position), strength: record.strength };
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
