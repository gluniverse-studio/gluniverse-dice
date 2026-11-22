import { DiceSystem } from '../DiceSystem.js';
import { Vector3 } from 'three';

//the dice events of the board go to the dice system of the die first, then to the hook of the event (called for any die)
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
        const event = { dice: dicemesh, ...fields };
        DiceEvents.systemOf(dicemesh)?.fire(type, event);
        Hooks.callAll(DiceEvents.HOOKS[type], event);
    }

    //_spawnDiceIntoScene is called on every frame of iteration 0, the mark keeps one spawn per die
    static spawn(dicemesh) {
        if (dicemesh.userData.onBoard) return false;
        dicemesh.userData.onBoard = true;
        DiceEvents.fire(DiceSystem.DICE_EVENT_TYPE.SPAWN, dicemesh);
        return true;
    }

    //call it before the die is removed from the scene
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
        //a die removed during the replay, or never spawned, gets no hit
        const dicemesh = meshById.get(record.dice);
        if (!dicemesh?.userData.onBoard) return null;
        const other = DiceEvents._other(record, meshById);
        if (record.kind === "object") {
            //a tabletop object removed since the throw started gets no hit
            if (!other) return null;
            game.dice3d.tabletopObjects.hit(other, dicemesh, record);
        } else if (other && !other.userData.onBoard) return null;
        const event = { dice: dicemesh, kind: record.kind, other, position: new Vector3(...record.position), strength: record.strength };
        const COLLIDE = DiceSystem.DICE_EVENT_TYPE.COLLIDE;
        DiceEvents.systemOf(dicemesh)?.fire(COLLIDE, event);
        if (record.kind === "dice" && other)
            DiceEvents.systemOf(other)?.fire(COLLIDE, { ...event, dice: other, other: dicemesh });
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
