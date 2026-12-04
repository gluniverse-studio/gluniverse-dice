import { DiceMaterial } from './DiceMaterial.js';
import { DiceSettings } from './DiceSettings.js';

export class DiceLabelInk extends DiceSettings {

    static inks = new Map();

    static register(ink) {
        if (DiceMaterial.RESERVED_IDS.includes(ink.id) || this.inks.has(ink.id))
            return false;
        this.inks.set(ink.id, ink);
        return true;
    }

    /**
     * Creates a new ink that players can pick for the numbers of their dice.
     * Register it with game.dice3d.addLabelInk
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.copper"
     * @param {string} name - The name shown in the ink list. Can be a localization key
     * @param {string} [group=null] - The group of the ink in the list, ex: the name of your package. Can be a localization key
     */
    constructor(id, name, group = null) {
        super();
        this._id = id;
        this._name = name;
        this._group = group;
        this._shader = null;
        this._glow = false;
        this._animated = false;
        this._uniforms = new Map();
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

    get shader() {
        return this._shader;
    }

    get glow() {
        return this._glow;
    }

    get animated() {
        return this._animated;
    }

    /**
     * Set the GLSL code of this ink. It must contain this function, called for the numbers of the dice:
     * void diceInk(inout DiceInk ink, in DiceInkInfo info)
     * ink is how the numbers are drawn: color, metalness, roughness, clearcoat and glow. Change the values you want.
     * info is what you can read: label (the value of diceLabel()), position, normal, view and time.
     * (Optional) It can also contain this function, called once the numbers are lit:
     * void diceInkLight(inout vec3 light, in DiceInk ink, in DiceInkInfo info)
     * @param {string} glsl - ex: "void diceInk(inout DiceInk ink, in DiceInkInfo info) { ink.metalness = 1.0; ink.roughness = 0.3; }"
     * @return {DiceLabelInk} this ink, for chaining
     */
    setShader(glsl) {
        this._shader = glsl;
        return this;
    }

    /**
     * Make the numbers glow in their color, like on the "Thunder" theme.
     * ink.glow is then 1 in your shader, and you can change it.
     * @param {boolean} [glow=true]
     * @return {DiceLabelInk} this ink, for chaining
     */
    setGlow(glow = true) {
        this._glow = glow;
        return this;
    }

    /**
     * Tell Dice So Nice that the shader of this ink is animated.
     * The dice are then rendered every frame while they are visible. Without it, the animation freezes once the dice have finished rolling.
     * @param {boolean} [animated=true]
     * @return {DiceLabelInk} this ink, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Add a uniform to the three.js material of the dice using this ink, with a value that can be different on each die.
     * Declare it in your GLSL. Its value is in material.userData.uniforms[name].value. Change it for one die on dice.die.isolateMaterial().
     * @param {string} name - name of the uniform in your shader, prefix it to avoid conflicts, ex: "lavaSpeed"
     * @param {*} value - its default value: a number, a three.js Color, Vector or Matrix, or a texture
     * @return {DiceLabelInk} this ink, for chaining
     */
    addUniform(name, value) {
        this._uniforms.set(name, value);
        return this;
    }

    //some parts of the shader are only compiled for an ink that uses them, like the clear coat
    _uses(...names) {
        return !!this._shader && new RegExp(`\\b(${names.join("|")})\\b`).test(this._shader);
    }
}

DiceLabelInk.register(new DiceLabelInk("paint", "DICESONICE.InkPaint").setShader(/* glsl */`
    void diceInk( inout DiceInk ink, in DiceInkInfo info ) {
        ink.metalness = 0.0;
        ink.roughness = 0.23;
    }`));
DiceLabelInk.register(new DiceLabelInk("metal", "DICESONICE.InkMetal").setShader(/* glsl */`
    void diceInk( inout DiceInk ink, in DiceInkInfo info ) {
        ink.metalness = 1.0;
        ink.roughness = 0.3;
    }`));
DiceLabelInk.register(new DiceLabelInk("holographic", "DICESONICE.InkHolographic").setShader(/* glsl */`
    void diceInk( inout DiceInk ink, in DiceInkInfo info ) {
        ink.metalness = 1.0;
        ink.roughness = 0.2;
        float hue = 1.6 * dot( info.normal, info.view ) + 0.35 * ( info.position.x + info.position.y + info.position.z );
        vec3 holographic = 0.55 + 0.45 * cos( 6.2832 * ( hue + vec3( 0.0, 0.33, 0.67 ) ) );
        ink.color = holographic * mix( vec3( 1.0 ), ink.color, 0.35 );
    }`));
const glowing = new DiceLabelInk("glowing", "DICESONICE.InkGlowing").setGlow().setShader(/* glsl */`
    uniform float dsnGlowingStrength;
    void diceInk( inout DiceInk ink, in DiceInkInfo info ) {
        ink.glow *= dsnGlowingStrength;
    }`);
glowing.addSettingRange({ id: "strength", name: "DICESONICE.InkGlowingStrength", defaultValue: 1, min: 0, max: 3, step: 0.1, uniform: "dsnGlowingStrength" });
DiceLabelInk.register(glowing);
