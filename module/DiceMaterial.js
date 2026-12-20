import { DiceSettings } from './DiceSettings.js';

export class DiceMaterial extends DiceSettings {

    static materials = new Map();
    //values the appearance form already uses for its special entries (auto, custom, none, the blank "inherit")
    static RESERVED_IDS = ["", "auto", "custom", "none"];

    //the default materials are registered at the bottom of this file, before any package, so a package can't replace them
    static register(material) {
        if (this.RESERVED_IDS.includes(material.id) || this.materials.has(material.id))
            return false;
        this.materials.set(material.id, material);
        return true;
    }

    static reactingOn(dicemesh) {
        const userData = dicemesh.material?.userData;
        const material = this.materials.get(userData?.registeredMaterial);
        return material?.reactions.length && userData.materialData?.materialSettings?.reactions !== false ? material : null;
    }

    /**
     * Creates a new material that players can pick for their dice.
     * Register it with game.dice3d.addMaterial
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.resin"
     * @param {string} name - The name shown in the material list. Can be a localization key
     * @param {string} [group=null] - The group of the material in the list, ex: the name of your package. Can be a localization key
     */
    constructor(id, name, group = null) {
        super();
        this._id = id;
        this._name = name;
        this._group = group;
        this._base = null;
        this._fallback = "plastic";
        this._translucent = false;
        this._animated = false;
        this._glow = false;
        this._trayDesign = false;
        this._impactSounds = null;
        this._weight = 1;
        this._uniforms = new Map();
        this._reactions = [];

        this._registeredProcessMaterialCallbacks = [];
        this._registeredBeforeShaderCompileCallbacks = [];
    }

    get group() {
        return this._group;
    }

    get id() {
        return this._id;
    }

    get name() {
        return this._name;
    }

    get base() {
        return this._base;
    }

    get fallback() {
        return this._fallback;
    }

    get translucent() {
        return this._translucent;
    }

    get animated() {
        return this._animated;
    }

    get glow() {
        return this._glow;
    }

    get trayDesign() {
        return this._trayDesign;
    }

    get impactSounds() {
        return this._impactSounds;
    }

    get weight() {
        return this._weight;
    }

    get reactions() {
        return this._reactions;
    }

    /**
     * Set the three.js material used for the dice.
     * Dice So Nice still draws the faces (labels, colors, texture, outline, edge) and adds the environment map.
     * @param {string} type - the three.js material: "standard", "physical", "phong" or "lambert"
     * @param {Object} [options] - parameters given to the three.js material (metalness, roughness, transmission...)
     * @param {Object} [images] - paths of the images to load: `{ roughnessMap?, metalnessMap?, normalMap? }`
     * @return {DiceMaterial} this material, for chaining
     */
    setBase(type, options = {}, images = {}) {
        this._base = { type, options, images };
        return this;
    }

    /**
     * Set the default material used when the player disabled "Realistic Lighting", or "Advanced translucent rendering" for a translucent material. Plastic by default.
     * The settings and callbacks of this material are not used on the fallback, its impact sounds and its weight are.
     * @param {string} materialId - a default material id ("plastic", "metal", "glass"...)
     * @return {DiceMaterial} this material, for chaining
     */
    setFallback(materialId) {
        this._fallback = materialId;
        return this;
    }

    /**
     * Tell Dice So Nice that this material needs the "Advanced translucent rendering" setting.
     * Players who disabled it see the fallback. With a "physical" base, the labels stay opaque like the default glass.
     * @param {boolean} [translucent=true]
     * @return {DiceMaterial} this material, for chaining
     */
    setTranslucent(translucent = true) {
        this._translucent = translucent;
        return this;
    }

    /**
     * Tell Dice So Nice that the shader of this material is animated.
     * The dice are then rendered every frame while they are visible. Without it, the animation freezes once the dice have finished rolling.
     * @param {boolean} [animated=true]
     * @return {DiceMaterial} this material, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Tell Dice So Nice that the shader of this material glows.
     * What your shader adds to the vec3 diceGlow then goes to the glow pass, in that color, when the player has Glowing Lights.
     * Players get a "Glow" checkbox in the settings of the material to disable it.
     * @param {boolean} [glow=true]
     * @return {DiceMaterial} this material, for chaining
     */
    setGlow(glow = true) {
        if (glow && !this._glow)
            this.addSettingBoolean({ id: "glow", name: "DICESONICE.MaterialGlow", defaultValue: true, uniform: "dsnMaterialGlow" });
        else if (!glow)
            this._settings = this._settings.filter(setting => setting.uniform !== "dsnMaterialGlow");
        this._glow = glow;
        return this;
    }

    /**
     * Offer this material in the Design Material list of the Dice Board tab, for the floor design of a dice tray.
     * The design gets the base of the material and its roughness and metalness maps, not its callbacks.
     * @param {boolean} [trayDesign=true]
     * @return {DiceMaterial} this material, for chaining
     */
    setTrayDesign(trayDesign = true) {
        this._trayDesign = trayDesign;
        return this;
    }

    /**
     * Set the impact sounds of the dice using this material. Plastic sounds by default.
     * If the dice system has its own impact sounds, they are used instead.
     * @param {string} soundsId - a default set ("metal", "wood") or one registered with game.dice3d.addImpactSounds
     * @return {DiceMaterial} this material, for chaining
     */
    setImpactSounds(soundsId) {
        this._impactSounds = soundsId;
        return this;
    }

    /**
     * Set the weight of the dice using this material, compared to plastic. 1 by default.
     * The default metal is 7, wood 0.65, glass, resin and frosted 2, stone 1.5.
     * @param {number} weight - ex: 3 for dice three times heavier than plastic dice
     * @return {DiceMaterial} this material, for chaining
     */
    setWeight(weight) {
        this._weight = weight;
        return this;
    }

    /**
     * Add a uniform to the three.js material of the dice using this material, with a value that can be different on each die.
     * It is already in shader.uniforms when your shader callback is called, declare it in your GLSL.
     * Its value is in material.userData.uniforms[name].value. Change it for one die on dice.die.isolateMaterial().
     * @param {string} name - name of the uniform in your shader, ex: "flare"
     * @param {*} value - its default value: a number, a three.js Color, Vector or Matrix, or a texture
     * @return {DiceMaterial} this material, for chaining
     */
    addUniform(name, value) {
        this._uniforms.set(name, value);
        return this;
    }

    /**
     * Add a reaction of this material to the roll: a special effect that plays on the dice of this material when the formula matches, like a line of the player's special effects.
     * It is not in the list of special effects. Players get a "Material special effects" checkbox in the settings of the material to disable them.
     * Call it before game.dice3d.addMaterial.
     * @param {Object} reaction
     * @param {string} reaction.formula - an advanced formula of the special effects, ex: "d* == max"
     * @param {typeof DiceSFX} reaction.specialEffect - your DiceSFX class, with a static id
     * @param {string} [reaction.moment="result"] - "result" (once the die has finished rolling), "throw" or "collide"
     * @param {Object} [reaction.options={}] - the options your effect gets
     * @return {DiceMaterial} this material, for chaining
     */
    addReaction({ formula, specialEffect, moment = "result", options = {} }) {
        if (!this._reactions.length)
            this.addSettingBoolean({ id: "reactions", name: "DICESONICE.MaterialReactions", defaultValue: true });
        this._reactions.push({ formula, specialEffect, moment, options });
        return this;
    }

    /**
     * Registers a callback called with (diceType, material, appearance) when the three.js material is created, before the dice system callbacks.
     * /!\ Called once per cached material, not once per die: dice with the same type and appearance share it. Don't keep per-die data on it /!\
     * Careful, the arguments are not in the same order as in registerBeforeShaderCompileCallback.
     * @param {function} callback
     */
    registerProcessMaterialCallback(callback) {
        this._registeredProcessMaterialCallbacks.push(callback);
    }

    /**
     * Registers a callback called with (shader, material, diceType, appearance) before the shader is compiled, before the dice system callbacks.
     * Use uniforms for setting values: a value written in the shader source compiles a new shader program for each value.
     * @param {function} callback
     */
    registerBeforeShaderCompileCallback(callback) {
        this._registeredBeforeShaderCompileCallbacks.push(callback);
    }

    _processMaterial(diceType, material, appearance) {
        for (const callback of this._registeredProcessMaterialCallbacks)
            callback(diceType, material, appearance);

        //three.js only gives the material to onBeforeCompile, so we keep what the shader callbacks need in its userData
        material.userData.diceType = diceType;
        material.userData.appearance = appearance;
        if (this._animated)
            material.userData.animated = true;
        if (this._glow && material.userData.materialData?.materialSettings?.glow !== false)
            material.userData.glow = true;
    }

    _beforeShaderCompile(shader, material) {
        for (const callback of this._registeredBeforeShaderCompileCallbacks)
            callback(shader, material, material.userData.diceType, material.userData.appearance);
    }
}

const BUILTIN_MATERIALS = {
    "chrome": "DICESONICE.MaterialChrome",
    "frosted": "DICESONICE.MaterialFrosted",
    "glass": "DICESONICE.MaterialGlass",
    "iridescent": "DICESONICE.MaterialIridescent",
    "metal": "DICESONICE.MaterialMetal",
    "plastic": "DICESONICE.MaterialPlastic",
    "pristine": "DICESONICE.MaterialPristine",
    "resin": "DICESONICE.MaterialResin",
    "stone": "DICESONICE.MaterialStone",
    "velvet": "DICESONICE.MaterialVelvet",
    "wood": "DICESONICE.MaterialWood"
};
for (const [id, name] of Object.entries(BUILTIN_MATERIALS))
    DiceMaterial.register(new DiceMaterial(id, name));
//the other default materials keep the plastic sounds, see SoundManager.resolveSounds
DiceMaterial.materials.get("metal").setImpactSounds("metal").setWeight(7);
DiceMaterial.materials.get("wood").setImpactSounds("wood").setWeight(0.65);
for (const id of ["glass", "resin", "frosted"])
    DiceMaterial.materials.get(id).setWeight(2);
DiceMaterial.materials.get("stone").setWeight(1.5);
for (const id of ["metal", "plastic", "pristine", "stone", "wood"])
    DiceMaterial.materials.get(id).setTrayDesign();
