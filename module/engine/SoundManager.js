import { DiceMaterial } from '../DiceMaterial.js';

export class SoundManager {

    static impactSounds = new Map();
    static surfaces = new Map();
    static DEFAULT_SURFACE = "felt";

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

    constructor() {
        //loaded sounds by set id: { dice: [[source, sound]], table: [[source, sound]] }
        this.sets = new Map();
        this.sources = new Map();
        this.sounds = true;
        this.volume = 1;
        this.soundsSurface = SoundManager.DEFAULT_SURFACE;
        //the surface of the tray shown on the board, it wins over the setting
        this.surfaceOverride = null;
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

    playAudioSprite(source, sprite, selfVolume) {
        if (!source)
            return false;

        const spriteInstance = new foundry.audio.Sound(source.src,{forceBuffer:true, context: game.audio.interface});
        //in v12, the load() method use a cache so we can call it without any extra network calls
        spriteInstance.load().then(sound => sound.play({loop: sprite.loop, loopStart: sprite.start, loopEnd: sprite.end, volume: selfVolume * this.volume}));
    }

    eventCollide({ source, sounds, strength }) {
        if (!this.sounds) return;

        const sound = this.selectSound(source, sounds);
        if (sound)
            this.playAudioSprite(sound[0], sound[1], strength);
    }

    playObjectSound(soundsId, strength) {
        if (!this.sounds) return;
        const list = this.sets.get(soundsId)?.table;
        if (list?.length) {
            const [source, sound] = list[Math.floor(Math.random() * list.length)];
            this.playAudioSprite(source, sound, strength);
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
        list = this.sets.get(SoundManager.surfaces.get(this.surfaceOverride ?? this.soundsSurface)?.sounds)?.table;
        if (list?.length) return list;
        return this.sets.get(SoundManager.surfaces.get(SoundManager.DEFAULT_SURFACE).sounds)?.table;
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

            const { source, sounds, strength } = collide;
            const sound = this.selectSound(source, sounds);
            if (sound)
                detectedCollides[i] = [sound[0], sound[1], strength];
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

const BUILTIN_SURFACES = {
    "felt": ["DICESONICE.SurfaceFelt", { texture: "felt", color: "#1f4d36", roughness: 0.95, metalness: 0, relief: 0.6, sheen: 1, sheenRoughness: 0.6 }],
    "wood_table": ["DICESONICE.SurfaceWoodTable", { texture: "wood", color: "#6b4528", roughness: 0.6, metalness: 0, relief: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 }],
    "wood_tray": ["DICESONICE.SurfaceWoodTray", { texture: "wood", color: "#9a6a3c", roughness: 0.55, metalness: 0, relief: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.2 }],
    "metal": ["DICESONICE.SurfaceMetal", { texture: "brushed", color: "#8f969c", roughness: 0.4, metalness: 0.9, relief: 0.3 }]
};
//look: how the floor of a tray on this surface is drawn, see RollAreaTray. A surface without a look is drawn plain
for (const [id, [name, look]] of Object.entries(BUILTIN_SURFACES)) {
    SoundManager.addImpactSounds({ id: `surface.${id}`, table: [], sprites: `surface_${id}` });
    SoundManager.addSurface({ id, name, sounds: `surface.${id}`, look });
}
