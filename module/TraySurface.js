export class TraySurface {

    /**
     * Creates a surface. It is the sounds of the dice on the table, and a floor of the dice tray that players can pick in the Dice Board tab of their settings.
     * Register it with game.dice3d.addSurface
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.water"
     * @param {string} name - The name shown in the lists. Can be a localization key
     * @param {string} [group=null] - The group of the surface in the lists, ex: the name of your package. Can be a localization key
     */
    constructor(id, name, group = null) {
        this._id = id;
        this._name = name;
        this._group = group;
        this._sounds = null;
        this._picture = null;
        this._look = null;
        this._animated = false;
        this._uniforms = {};
        this._registeredBeforeShaderCompileCallbacks = [];
    }

    get id() {
        return this._id;
    }

    get name() {
        return this._name;
    }

    get group() {
        return this._group;
    }

    get sounds() {
        return this._sounds;
    }

    get picture() {
        return this._picture;
    }

    get look() {
        return this._look;
    }

    get animated() {
        return this._animated;
    }

    /**
     * Set the sounds played when a die hits the surface.
     * @param {string} soundsId - a set registered with game.dice3d.addImpactSounds
     * @return {TraySurface} this surface, for chaining
     */
    setImpactSounds(soundsId) {
        this._sounds = soundsId;
        return this;
    }

    /**
     * Set the picture of the floor in the Surface list.
     * @param {string} path - ex: "modules/my-module/textures/water.webp"
     * @return {TraySurface} this surface, for chaining
     */
    setPicture(path) {
        this._picture = path;
        return this;
    }

    /**
     * Set how the floor of a dice tray is drawn. Without it, the surface is only a choice of sounds.
     * @param {Object} look - { color, roughness, metalness, maps, size }, as for the look of game.dice3d.addSurface
     * @return {TraySurface} this surface, for chaining
     */
    setLook(look) {
        this._look = look;
        return this;
    }

    /**
     * Tell Dice So Nice that the shader of this surface is animated.
     * The tray is then rendered every frame while it is shown. Without it, the animation only moves while the dice roll.
     * @param {boolean} [animated=true]
     * @return {TraySurface} this surface, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Add a uniform to the three.js material of the floor.
     * It is already in shader.uniforms when your shader callback is called, so you only declare it in your GLSL.
     * Its value is in material.userData.uniforms[name].value.
     * @param {string} name - name of the uniform in your shader, ex: "ripple"
     * @param {*} value - its default value: a number, a three.js Color, Vector or Matrix, or a texture
     * @return {TraySurface} this surface, for chaining
     */
    addUniform(name, value) {
        this._uniforms[name] = { value };
        return this;
    }

    /**
     * Registers a callback called with (shader, material) before the shader of the floor is compiled.
     * Use uniforms for setting values. A value written in the shader source compiles a new shader program for each value.
     * @param {function} callback
     */
    registerBeforeShaderCompileCallback(callback) {
        this._registeredBeforeShaderCompileCallbacks.push(callback);
    }

    _hasShaderCallbacks() {
        return this._registeredBeforeShaderCompileCallbacks.length > 0;
    }

    _processMaterial(material) {
        //the same objects on every three.js material made from this one
        material.userData.uniforms = this._uniforms;
        if (this._animated)
            material.userData.animated = true;
    }

    _beforeShaderCompile(shader, material) {
        Object.assign(shader.uniforms, this._uniforms);
        for (const callback of this._registeredBeforeShaderCompileCallbacks)
            callback(shader, material);
    }
}
