export class TrayMaterial {

    /**
     * Creates a rim material, what the rim of a dice tray is made of. Players can pick it in the Dice Board tab of their settings.
     * Register it with game.dice3d.addTrayMaterial
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.runes"
     * @param {string} name - The name shown in the list. Can be a localization key
     * @param {string} [group=null] - The group of the material in the list, ex: the name of your package. Can be a localization key
     */
    constructor(id, name, group = null) {
        this._id = id;
        this._name = name;
        this._group = group;
        this._maps = null;
        this._color = null;
        this._size = null;
        this._picture = null;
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

    get maps() {
        return this._maps;
    }

    get color() {
        return this._color;
    }

    get size() {
        return this._size;
    }

    get picture() {
        return this._picture;
    }

    get animated() {
        return this._animated;
    }

    /**
     * Set the maps of the material and their average color. They repeat along the rim.
     * @param {Object} maps - { color, normal, orm }: the paths of the color map, the normal map (OpenGL) and a map with the occlusion in red, the roughness in green and the metalness in blue
     * @param {string} color - the average color of the color map: the Rim Color a player sees before changing it
     * @param {Array<number>} [size=[2, 2]] - [along, across] one copy of the maps covers along the rim and across it, in dice
     * @return {TrayMaterial} this material, for chaining
     */
    setMaps(maps, color, size = null) {
        this._maps = maps;
        this._color = color;
        this._size = size;
        return this;
    }

    /**
     * Set the picture of the material in the Rim Material list.
     * @param {string} path - ex: "modules/my-module/textures/runes.webp"
     * @return {TrayMaterial} this material, for chaining
     */
    setPicture(path) {
        this._picture = path;
        return this;
    }

    /**
     * Tell Dice So Nice that the shader of this material is animated.
     * The tray is then rendered every frame while it is shown. Without it, the animation only moves while the dice roll.
     * @param {boolean} [animated=true]
     * @return {TrayMaterial} this material, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Add a uniform to the three.js material of the rim.
     * It is already in shader.uniforms when your shader callback is called, so you only declare it in your GLSL.
     * Its value is in material.userData.uniforms[name].value.
     * @param {string} name - name of the uniform in your shader, ex: "flow"
     * @param {*} value - its default value: a number, a three.js Color, Vector or Matrix, or a texture
     * @return {TrayMaterial} this material, for chaining
     */
    addUniform(name, value) {
        this._uniforms[name] = { value };
        return this;
    }

    /**
     * Registers a callback called with (shader, material) before the shader of the rim is compiled.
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
