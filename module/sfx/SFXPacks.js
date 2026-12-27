import { DiceSFXManager } from './DiceSFXManager.js';
import { SFXLine } from './SFXLine.js';

export class SFXPacks {

    static packs = new Map();

    static add(pack) {
        if (!SFXPacks.packs.has(pack.id)) SFXPacks.packs.set(pack.id, pack);
    }

    static entries() {
        const packages = [...Map.groupBy(SFXPacks.packs.values(), pack => pack.package)];
        packages.sort(([a], [b]) => (b === "dice-so-nice") - (a === "dice-so-nice"));
        return packages.flatMap(([id, packs]) => {
            const group = SFXPacks.packageTitle(id);
            return packs.map(pack => ({ value: pack.id, label: game.i18n.localize(pack.name), group }));
        });
    }

    static packageTitle(id) {
        return (id === game.system.id ? game.system : game.modules.get(id))?.title ?? id;
    }

    static customizable(line) {
        if (line.mode === "advanced") return false;
        const { types, roles } = SFXLine.selection(line);
        return types === "all" && roles === "all";
    }

    static _diceChoice(packLine, choice) {
        const picked = {};
        if (choice && SFXPacks.customizable(packLine)) {
            if (choice.diceType !== undefined && choice.diceType !== "*") picked.diceType = choice.diceType;
            if (Array.isArray(choice.roles)) picked.roles = [...choice.roles];
        }
        return picked;
    }

    //choices is [{ id, on, lines: [{ id, off, diceType, roles }], options: { muteSound, isGlobal } }], from the sfxPacks flag or from the settings window
    static on(choices) {
        const listed = new Set(choices.map(entry => entry.id));
        return [
            ...choices.filter(entry => entry.on && SFXPacks.packs.has(entry.id)),
            ...[...SFXPacks.packs.values()].filter(pack => pack.enabledByDefault && !listed.has(pack.id)).map(pack => ({ id: pack.id }))
        ];
    }

    static lines(choices) {
        return SFXPacks.on(choices).flatMap(entry => SFXPacks.entryLines(entry));
    }

    //we read SFX_MODE_LIST and not SFX_MODE_CLASS because the confetti effects are only in the list when their module is active
    static playable(pack) {
        return pack.lines.filter(packLine => DiceSFXManager.SFX_MODE_LIST?.[packLine.specialEffect]);
    }

    static entryLines(entry) {
        const pack = SFXPacks.packs.get(entry.id);
        const picked = SFXPacks._lineChoices(entry);
        return SFXPacks.playable(pack).filter(packLine => !picked.get(packLine.id)?.off).map(packLine => {
            const { id, ...line } = foundry.utils.deepClone(packLine);
            Object.assign(line, SFXPacks._diceChoice(packLine, picked.get(id)));
            //for all players is the gamemaster's choice, never the package's, as for addSFXDefaults
            line.options = { ...line.options, isGlobal: !!entry.options?.isGlobal };
            if (entry.options?.muteSound) line.options.muteSound = true;
            line.pack = pack.id;
            line.packLine = id;
            return line;
        });
    }

    static _lineChoices(entry) {
        return new Map((entry.lines ?? []).map(choice => [choice.id, choice]));
    }

    //edited contains an entry per registered pack the player changed. A registered pack that is not in it goes back to its default
    static merge(stored, edited) {
        const ids = new Set(edited.map(entry => entry.id));
        return [
            ...edited.map(entry => SFXPacks._entryToStore(entry)),
            ...stored.filter(entry => !SFXPacks.packs.has(entry.id) && !ids.has(entry.id))
        ];
    }

    static _entryToStore(entry) {
        if (!entry.on) return { id: entry.id, on: false };
        const picked = SFXPacks._lineChoices(entry);
        const lines = [];
        for (const packLine of SFXPacks.packs.get(entry.id).lines) {
            const choice = picked.get(packLine.id);
            if (!choice) continue;
            const kept = SFXPacks._diceChoice(packLine, choice);
            if (choice.off) kept.off = true;
            if (Object.keys(kept).length) lines.push({ id: packLine.id, ...kept });
        }
        return { id: entry.id, on: true, lines, options: { muteSound: !!entry.options?.muteSound, isGlobal: !!entry.options?.isGlobal } };
    }
}
