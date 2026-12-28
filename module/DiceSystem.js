import { DiceSettings } from './DiceSettings.js';

export class DiceSystem extends DiceSettings {

    static DICE_EVENT_TYPE = {
        SPAWN: 0,
        CLICK: 1,
        RESULT: 2,
        COLLIDE: 3,
        DESPAWN: 4,
        FRAME: 5
    }

    //counted here so DiceEvents.hitsWanted and framesWanted don't loop over the systems on each frame
    static _collideListeners = 0;
    static _frameListeners = 0;

    static generateHash = (str) => {
        let hash = 0,
            i, chr;
        if (str.length === 0) return hash;
        for (i = 0; i < str.length; i++) {
            chr = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + chr;
            hash |= 0;
        }
        return hash;
    }

    /**
     * Creates a new instance of the DiceSystem class.
     *
     * @param {string} id - The unique identifier for the dice system.
     * @param {string} name - The name of the dice system.
     * @param {Map} [dice=null] - A map of dice for the dice system.
     * @param {string} [mode="default"] - The mode of the dice system.
     * @param {string|null} [group=null] - The group the dice system belongs to.
     */
    constructor(id, name, mode = "default", group = null) {
        super();
        this._id = id;
        this._name = name;
        this._dice = new DiceMap(this);
        this._mode = mode;
        this._group = group;

        this._scopedSettings = new Map();
        this._roleDefaults = {};
        this._includeRoles = null;
        this._excludeRoles = null;
        //set by the dice factory, later setRoleDefaults calls forward straight to the roles
        this._registered = false;

        this._listeners = [];
        this._animated = false;
        this._impactSounds = null;
        this._picture = null;
        this._mesh = null;
        this._uniforms = new Map();

        this._registeredProcessMaterialCallbacks = [];
        this._registeredBeforeShaderCompileCallbacks = [];
    }

    get id() {
        return this._id;
    }

    get name() {
        return this._name;
    }

    get dice() {
        return this._dice;
    }

    get mode() {
        return this._mode;
    }

    get group() {
        return this._group;
    }

    /**
     * True if the shaders of this system are animated. See setAnimated
     * @type {boolean}
     */
    get animated() {
        return this._animated;
    }

    set animated(value) {
        this._animated = value;
    }

    /**
     * Id of the impact sounds used by the dice of this system. See setImpactSounds
     * @type {string|null}
     */
    get impactSounds() {
        return this._impactSounds;
    }

    set impactSounds(value) {
        this._impactSounds = value;
    }

    /**
     * Path of the picture of this system in the Dice Pack list. See setPicture
     * @type {string|null}
     */
    get picture() {
        return this._picture;
    }

    set picture(value) {
        this._picture = value;
    }

    /**
     * Name of the mesh the dice of this system are drawn on. See setMesh
     * @type {string|null}
     */
    get mesh() {
        return this._mesh;
    }

    set mesh(value) {
        this._mesh = value;
    }

    /**
     * Registrant defaults per role. Kept for compatibility
     * @type {Object}
     */
    get roleDefaults() {
        return this._roleDefaults;
    }

    set roleDefaults(value) {
        this._roleDefaults = (value && typeof value === "object") ? value : {};
    }

    /**
     * Make this system the default for a role.
     * Can be called before or after the system is added. The basic look is what players start with,
     * until they save their own dice settings.
     * @param {string} roleId - a role id ("basic", "hope", "fire"...)
     * @param {Object} [scope] - `{ global?: {...}, d4?: {...}, ... }` to limit the system to some die types, or to add
     *   look fields (colorset, texture, material, materialSettings, font, labelInk, labelInkSettings, labelColor, diceColor, outlineColor, outlineWidth, edgeColor, textureRelief, labelRelief, systemSettings).
     *   Every slot uses this system. Without scope, the global slot does.
     */
    setRoleDefaults(roleId, scope = {}) {
        const slots = foundry.utils.deepClone(scope);
        if (foundry.utils.isEmpty(slots)) slots.global = {};
        for (const fields of Object.values(slots)) fields.system = this.id;
        this._roleDefaults[roleId] = foundry.utils.mergeObject(this._roleDefaults[roleId] ?? {}, slots, { inplace: false });
        if (this._registered)
            game.dice3d.addRole({ id: roleId, defaults: slots }, { package: this.id });
    }

    /**
     * List this system in the dice appearance pickers of these roles only. Calls add up.
     * @param {...(string|string[])} roleIds - role ids, "basic" included
     * @return {DiceSystem} this system, for chaining
     */
    includeRoles(...roleIds) {
        this._includeRoles = this._addRoleIds(this._includeRoles, roleIds);
        return this;
    }

    /**
     * Hide this system from the dice appearance pickers of these roles. Wins over includeRoles. Calls add up.
     * @param {...(string|string[])} roleIds - role ids, "basic" included
     * @return {DiceSystem} this system, for chaining
     */
    excludeRoles(...roleIds) {
        this._excludeRoles = this._addRoleIds(this._excludeRoles, roleIds);
        return this;
    }

    /**
     * Whether this system is listed in the dice appearance pickers of a role.
     * @param {string} roleId - a role id, "basic" included
     * @return {boolean}
     */
    isAvailableForRole(roleId) {
        if (this._excludeRoles?.includes(roleId)) return false;
        return !this._includeRoles || this._includeRoles.includes(roleId);
    }

    /**
     * Tell Dice So Nice that the shaders of this system are animated.
     * The dice are then rendered every frame while they are visible. Without it, the animation freezes once the dice have finished rolling.
     * @param {boolean} [animated=true]
     * @return {DiceSystem} this system, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Set the impact sounds of the dice of this system. They replace the sounds of the material.
     * @param {string} soundsId - id of a set registered with game.dice3d.addImpactSounds
     * @return {DiceSystem} this system, for chaining
     */
    setImpactSounds(soundsId) {
        this._impactSounds = soundsId;
        return this;
    }

    /**
     * Set the picture of this system in the Dice Pack list of the dice settings: a square image, 128 px with a transparent background.
     * Without it, the list draws one of your dice, or shows a plain tile until your 3D models are loaded. game.dice3d.downloadPackPictures makes it for you.
     * @param {string} path - path of the image, ex: "modules/my-dice/images/picture.webp"
     * @return {DiceSystem} this system, for chaining
     */
    setPicture(path) {
        this._picture = path;
        return this;
    }

    /**
     * Set the mesh the dice of this system are drawn on: "legacy" (the default), "chamfered", "rounded" or a mesh
     * registered with addDiceMesh.
     * Every shape that has a mesh of this name uses it, the others stay on their default mesh. 3D models are not changed.
     * If this system doesn't have a die type, the Standard die shown instead is drawn on this mesh too.
     * @param {string} name - name of the mesh, ex: "rounded"
     * @return {DiceSystem} this system, for chaining
     */
    setMesh(name) {
        this._mesh = name;
        return this;
    }

    _addRoleIds(list, roleIds) {
        const ids = new Set([...(list ?? []), ...roleIds.flat()]);
        //an empty whitelist would hide the system everywhere
        return ids.size ? [...ids] : null;
    }

    on(eventType, listener) {
        if(!Object.values(DiceSystem.DICE_EVENT_TYPE).includes(eventType))
            throw new Error(`[DiceSystem.fire] Invalid dice event type: ${eventType}`);

        if (!this._listeners[eventType]) {
            this._listeners[eventType] = [];
        }
        this._listeners[eventType].push(listener);
        if (eventType === DiceSystem.DICE_EVENT_TYPE.COLLIDE) DiceSystem._collideListeners++;
        if (eventType === DiceSystem.DICE_EVENT_TYPE.FRAME) DiceSystem._frameListeners++;
    }

    off(eventType, listener) {
        if (!this._listeners[eventType]) return;

        const index = this._listeners[eventType].indexOf(listener);
        if (index > -1) {
            this._listeners[eventType].splice(index, 1);
            if (eventType === DiceSystem.DICE_EVENT_TYPE.COLLIDE) DiceSystem._collideListeners--;
            if (eventType === DiceSystem.DICE_EVENT_TYPE.FRAME) DiceSystem._frameListeners--;
        }
    }

    fire(eventType, event) {
        if(!Object.values(DiceSystem.DICE_EVENT_TYPE).includes(eventType))
            throw new Error(`[DiceSystem.fire] Invalid dice event type: ${eventType}`);

        this._dispatchEvent(eventType, event);
    }

    _dispatchEvent(eventType, event) {
        if (!this._listeners[eventType]) return;

        for (const listener of this._listeners[eventType]) {
            try {
                listener(event);
            } catch (err) {
                console.error(`[Dice So Nice] dice event listener of "${this.id}" threw:`, err);
            }
        }
    }

    getSettingsByDiceType(diceType, role = "basic") {
        return this._scopedSettings.get(`${role}:${diceType}`)
            || this._scopedSettings.get(`${role}:global`)
            || this._scopedSettings.get("basic:global");
    }

    getCacheString(appearance) {
        return this.id+JSON.stringify(Object.values(appearance));
    }

    processMaterial(diceType, material, appearance) {
        if(this.dice.has(diceType)) {
            for(const callback of this._registeredProcessMaterialCallbacks) {
                callback(diceType, material, appearance);
            }

            material.userData.diceType = diceType;
            material.userData.system = this.id;
            material.userData.appearance = appearance;
            if (this._animated)
                material.userData.animated = true;
        }
        return material;
    }

    beforeShaderCompile(shader, material) {
        let fragmentShader = shader.fragmentShader;
        let vertexShader = shader.vertexShader;
 
        for(const callback of this._registeredBeforeShaderCompileCallbacks) {
            callback(shader, material, material.userData.diceType, material.userData.appearance);
        }

        material.userData.shaderCacheKey = DiceSystem.generateHash(shader.fragmentShader+shader.vertexShader);

        if(fragmentShader != shader.fragmentShader || vertexShader != shader.vertexShader) {
            material.customProgramCacheKey = () => {
                return material.userData.shaderCacheKey;
            }
            material.needsUpdate = true;
        }
    }

    /**
     * Add a uniform to the three.js materials of the dice of this system, with a value that can be different on each die.
     * It is already in shader.uniforms when your shader callback is called, declare it in your GLSL.
     * Its value is in material.userData.uniforms[name].value. Change it for one die on dice.die.isolateMaterial().
     * @param {string} name - name of the uniform in your shader, ex: "flare"
     * @param {*} value - its default value: a number, a three.js Color, Vector or Matrix, or a texture
     * @return {DiceSystem} this system, for chaining
     */
    addUniform(name, value) {
        this._uniforms.set(name, value);
        return this;
    }

    /**
     * Registers a callback called with (diceType, material, appearance) when the three.js material of a die of this system is created, after the material callbacks.
     * /!\ Called once per cached material, not once per die: dice with the same type and appearance share it. Don't keep per-die data on it /!\
     * Careful, the arguments are not in the same order as in registerBeforeShaderCompileCallback.
     * @param {function} callback
     */
    registerProcessMaterialCallback(callback) {
        this._registeredProcessMaterialCallbacks.push(callback);
    }
    
    /**
     * Registers a callback called with (shader, material, diceType, appearance) before the shader of a die of this system is compiled, after the material callbacks.
     * Use uniforms for setting values: a value written in the shader source compiles a new shader program for each value.
     * @param {function} callback
     */
    registerBeforeShaderCompileCallback(callback) {
        this._registeredBeforeShaderCompileCallbacks.push(callback);
    }

    updateSettings(diceType = "global", settings, role = "basic") {
        const key = diceType.includes(":") ? diceType : `${role}:${diceType}`;
        this._scopedSettings.set(key, {...settings});
    }

    loadSettings(user = game.user) {
        this._scopedSettings = new Map();
        //called after the system is added to the dice factory
        //check for saved settings and load them
        const savedSettings = user.getFlag("dice-so-nice", "appearance");

        //set default settings (just key/value pairs)
        const defaultSettings = this.settings.reduce((acc, { id, defaultValue }) => ({ ...acc, [id]: defaultValue }), {});
        this._scopedSettings.set("basic:global", defaultSettings);

        const loadScope = (scope, role) => {
            if(!scope || typeof scope !== "object") return;
            for(const diceType of Object.keys(scope)) {
                if(scope[diceType]?.system === this.id && scope[diceType].systemSettings) {
                    this._scopedSettings.set(`${role}:${diceType}`, {...scope[diceType].systemSettings});
                }
            }
        };
        loadScope(savedSettings, "basic");
        let worldScopes = null;
        try {
            worldScopes = game.settings.get("dice-so-nice", "roleScopes");
        } catch(e) {
            worldScopes = null;
        }
        for(const [role, scope] of Object.entries(worldScopes ?? {})){
            if(role !== "basic") loadScope(scope, role);
        }
        const roleScopes = user.getFlag("dice-so-nice", "roleAppearance");
        for(const [role, scope] of Object.entries(roleScopes ?? {})) loadScope(scope, role);
    }

    /**
     * Retrieves a dice object from the dice array compatible with the given value domain.
     *
     * @param {string} shape - The shape of the dice (unused, kept for compatibility).
     * @param {Array} values - The values of the dice.
     * @return {Object|null} The dice object if found, or null if not found.
     */
    getDiceByShapeAndValues(shape, values) {
        for (let dice of this.dice.values()) {
            if (dice.values.length == values.length && dice.values.every((v, i) => v == values[i])) {
                return dice;
            }
        }
        return null;
    }

    /**
     * Retrieves the value of a scoped setting for a specific dice type.
     *
     * @param {string} diceType - The type of the dice.
     * @param {string} settingId - The ID of the setting.
     * @param {string} [role="basic"] - The dice role whose scope is read first.
     * @return {any} The value of the scoped setting, or the default value if not found.
     */
    getScopedSettingValue(diceType, settingId, role = "basic") {
        return this._scopedSettings.get(`${role}:${diceType}`)?.[settingId]
            ?? this._scopedSettings.get(`${role}:global`)?.[settingId]
            ?? this._scopedSettings.get("basic:global")?.[settingId];
    }

    /**
     * Generates the HTML content and data for a settings dialog line based on the provided setting.
     *
     * @param {Object} setting - The setting object containing the type, id, name, and value.
     * @param {string} diceType - The type of the dice or "global"
     * @param {string} [role="basic"] - The dice role whose scope provides the current values.
     * @return {Object} An object containing the HTML content and data for the settings dialog line.
     */
    getSettingsDialogLine(setting, diceType, role = "basic") {
        return this._buildSettingsLine(setting, diceType, this.getScopedSettingValue(diceType, setting.id, role), "systemSettings");
    }

    getSettingsDialogContent(diceType, role = "basic") {
        const values = {};
        for (const setting of this.settings)
            values[setting.id] = this.getScopedSettingValue(diceType, setting.id, role);
        return this._buildSettingsContent(diceType, values, "systemSettings", "data-systemSettings");
    }
}

class DiceMap extends Map {
    constructor(diceSystem, ...args) {
        super(...args);
        this._diceSystem = diceSystem;
    }
    set(key, value) {
        if (!this.has(key)) {
            // Set the DiceSystem object as the value of value.diceSystem
            value.diceSystem = this._diceSystem;
        }
        return super.set(key, value);
    }
}
