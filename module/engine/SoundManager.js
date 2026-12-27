import { Vector3 } from 'three';
import { DiceMaterial } from '../DiceMaterial.js';
import { RollArea } from './RollArea.js';

export class SoundManager {

    static impactSounds = new Map();
    //{ id, name, sounds, look, group, picture }: look is the floor of a tray, { color, roughness, metalness } with maps and size as a rim material has them
    static surfaces = new Map();
    static DEFAULT_SURFACE = "felt";
    //how far a sound at the edge of the screen goes to one side, 1 is only one speaker
    static PAN = 0.5;

    //the default sets are registered at the bottom of this file, before any package, so a package can't replace them
    static addImpactSounds(sounds) {
        if (this.impactSounds.has(sounds.id))
            return false;
        this.impactSounds.set(sounds.id, sounds);
        return true;
    }

    static addSurface(surface) {
        if (!this.surfaces.has(surface.id))
            this.surfaces.set(surface.id, surface);
    }

    constructor(box) {
        this.box = box;
        //loaded sounds by set id: { dice: [[source, sound]], table: [[source, sound]] }
        this.sets = new Map();
        this.sources = new Map();
        this.sounds = true;
        this.volume = 1;
        this.soundsSurface = SoundManager.DEFAULT_SURFACE;
        this.traySurface = null;
        this.muteSoundSecretRolls = false;
        this.queued = false;
        this.preloaded = false;
    }

    update(config) {
        this.sounds = config.sounds ?? this.sounds;
        this.volume = config.volume ?? this.volume;
        this.soundsSurface = config.soundsSurface ?? this.soundsSurface;
        this.muteSoundSecretRolls = config.muteSoundSecretRolls ?? this.muteSoundSecretRolls;

        if (!this.queued) {
            this.queued = true;
            game.audio.pending.push(this.preloadSounds.bind(this));
        }
    }

    async preloadSounds() {
        await SoundManager._loadSpriteSheets();
        this.preloaded = true;
        for (const set of SoundManager.impactSounds.values())
            this.addSet(set);
    }

    static _loadSpriteSheets() {
        return this._spriteSheets ??= Promise.all(["dicehit", "surfaces"].map(async name => {
            const sheet = await fetch(`modules/dice-so-nice/sounds/${name}.json`).then(response => response.json());
            const src = `modules/dice-so-nice/sounds/${sheet.resources[0]}`;
            const sets = new Map();
            for (const set of SoundManager.impactSounds.values()) {
                if (set.sprites) sets.set(set.sprites, set);
            }
            for (const [sprite, { start, end }] of Object.entries(sheet.spritemap)) {
                const set = sets.get(sprite.replace(/\d+$/, ""));
                set?.[set.dice ? "dice" : "table"].push({ src, start, end });
            }
        }));
    }

    addSet(set) {
        const lists = { dice: [], table: [] };
        this.sets.set(set.id, lists);
        for (const kind of ["dice", "table"]) {
            for (const sound of set[kind] ?? []) {
                this._loadSource(sound.src).then(source => {
                    if (source.loaded) lists[kind].push([source, sound]);
                });
            }
        }
    }

    _loadSource(src) {
        let source = this.sources.get(src);
        if (!source) {
            source = new foundry.audio.Sound(src, { forceBuffer: true, context: game.audio.interface }).load();
            this.sources.set(src, source);
        }
        return source;
    }

    panner(context) {
        //without this, a mono sound in the middle is 3 dB quieter than the same sound with no panner
        return new StereoPannerNode(context, { channelCount: 2, channelCountMode: "explicit" });
    }

    panOf(position) {
        const { x } = position.clone().project(this.box.camera);
        return Math.min(Math.max(x, -1), 1) * SoundManager.PAN;
    }

    playAudioSprite(source, sprite, selfVolume, position) {
        if (!source)
            return false;

        const spriteInstance = new foundry.audio.Sound(source.src,{forceBuffer:true, context: game.audio.interface});
        if (position) {
            const panner = this.panner(spriteInstance.context);
            panner.pan.value = this.panOf(new Vector3(...position));
            spriteInstance.effects = [panner];
        }
        //in v12, the load() method use a cache so we can call it without any extra network calls
        spriteInstance.load().then(sound => sound.play({loop: sprite.loop, loopStart: sprite.start, loopEnd: sprite.end, volume: selfVolume * this.volume}));
    }

    eventCollide({ source, sounds, strength, position }) {
        if (!this.sounds) return;

        const sound = this.selectSound(source, sounds);
        if (sound)
            this.playAudioSprite(sound[0], sound[1], strength, position);
    }

    playObjectSound(soundsId, strength, position) {
        if (!this.sounds) return;
        const list = this.sets.get(soundsId)?.table;
        if (list?.length) {
            const [source, sound] = list[Math.floor(Math.random() * list.length)];
            this.playAudioSprite(source, sound, strength, position);
        }
    }

    selectSound(source, sounds) {
        const list = this._soundList(source, sounds);
        return list?.length ? list[Math.floor(Math.random() * list.length)] : null;
    }

    _soundList(source, sounds) {
        let list = this.sets.get(sounds)?.[source];
        if (list?.length) return list;
        if (source === "dice") return this.sets.get("plastic")?.dice;
        list = this._surfaceList(this.soundsSurface === "auto" ? this.traySurface : this.soundsSurface);
        if (list?.length) return list;
        return this._surfaceList(SoundManager.DEFAULT_SURFACE);
    }

    _surfaceList(surfaceId) {
        return this.sets.get(SoundManager.surfaces.get(surfaceId)?.sounds)?.table;
    }

    //the table hits of a 3d6 roll, [step of 1/60 s, strength]
    static ROLL_HITS = [[0, 1], [3, 1], [7, 0.71], [8, 0.87], [11, 0.74], [14, 0.62], [15, 1], [17, 0.7], [19, 0.63], [22, 1], [28, 0.97], [33, 0.29], [34, 1], [40, 0.59], [43, 0.31], [47, 0.23]];

    playSurface(surfaceId) {
        const list = this._surfaceList(surfaceId);
        if (!list?.length) return;
        for (const timer of this._surfaceTimers ?? []) clearTimeout(timer);
        this._surfaceTimers = SoundManager.ROLL_HITS.map(([step, strength]) => setTimeout(() => {
            const [source, sound] = list[Math.floor(Math.random() * list.length)];
            this.playAudioSprite(source, sound, strength);
        }, step * 1000 / 60));
    }

    generateCollisionSounds(hits) {
        const detectedCollides = new Array(1000);
        if (!this.sounds || !this.preloaded) return detectedCollides;

        const workerCollides = [];
        for (const hit of hits) {
            if (hit.sound) workerCollides[hit.step] = hit.sound;
        }

        for (let i = 0; i < workerCollides.length; i++) {
            const collide = workerCollides[i];
            if (!collide) continue;

            const { source, sounds, strength, position } = collide;
            const sound = this.selectSound(source, sounds);
            if (sound)
                detectedCollides[i] = [sound[0], sound[1], strength, position];
        }

        return detectedCollides;
    }

    //tableSounds is null when the die doesn't set it: each player hears their own surface
    static resolveSounds(diceSystem, materialId, coin) {
        const covers = (id, kind) => SoundManager.impactSounds.get(id)?.[kind] ? id : null;
        const system = diceSystem?.impactSounds;
        const material = DiceMaterial.materials.get(materialId)?.impactSounds;
        return {
            diceSounds: covers(system, "dice") ?? (coin ? "coin" : null) ?? covers(material, "dice") ?? "plastic",
            tableSounds: covers(system, "table") ?? covers(material, "table")
        };
    }
}

//the sounds of the default sets are in the sprite sheets, see _loadSpriteSheets
for (const id of ["plastic", "metal", "wood", "coin"])
    SoundManager.addImpactSounds({ id, dice: [], sprites: `dicehit_${id}` });

//a floor drawn with the maps the module ships, one copy of them covers a square of size dice: large for a pattern that must not repeat on a board
const floor = (id, color, roughness, size = 2, metalness = 0) => {
    const { picture, maps } = RollArea.shipped(id);
    return { picture, look: { color, roughness, metalness, maps, size: [size, size] } };
};
const BUILTIN_SURFACES = {
    "felt": ["DICESONICE.SurfaceFelt", floor("felt", "#015d3a", 0.73, 3)],
    "wood_table": ["DICESONICE.SurfaceWoodTable", floor("wood_table", "#5a3f34", 0.73)],
    //sounds only: it is not a floor of the dice board
    "wood_tray": ["DICESONICE.SurfaceWoodTray"],
    "metal": ["DICESONICE.SurfaceMetal", floor("metal", "#929292", 0.25, 3.5, 1)]
};
for (const [id, [name, drawn]] of Object.entries(BUILTIN_SURFACES)) {
    SoundManager.addImpactSounds({ id: `surface.${id}`, table: [], sprites: `surface_${id}` });
    SoundManager.addSurface({ id, name, sounds: `surface.${id}`, ...drawn });
}
SoundManager.addImpactSounds({ id: "surface.marble", table: [], sprites: "surface_marble" });
for (const [id, name, sounds, drawn] of [
    ["leather", "DICESONICE.SurfaceLeather", "surface.felt", floor("leather", "#4e301e", 0.46, 3.5)],
    ["velvet", "DICESONICE.SurfaceVelvet", "surface.felt", floor("velvet", "#2f7faf", 0.55, 4)],
    ["neoprene", "DICESONICE.SurfaceNeoprene", "surface.felt", floor("neoprene", "#222425", 0.44, 7.5)],
    ["marble", "DICESONICE.SurfaceMarble", "surface.marble", floor("marble", "#d8d6d1", 0.08, 10)]
])
    SoundManager.addSurface({ id, name, sounds, ...drawn });
//one flat colour and no maps, also what a green screen needs. It has no sounds of its own
SoundManager.addSurface({ id: "plain", name: "DICESONICE.SurfacePlain", sounds: "surface.felt", look: { color: "#4a4d52", roughness: 0.8, metalness: 0 } });
