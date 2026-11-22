export class TabletopObject {

    static EVENT_TYPE = {
        HIT: 0,
        FRAME: 1
    }

    /**
     * Creates an object that a package can put on the tabletop, with game.dice3d.addTabletopObject
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.tower"
     */
    constructor(id) {
        this._id = id;
        this._modelSource = null;
        this._model = null;
        this._animations = [];
        this._collider = null;
        this._position = { x: 0.5, y: 0.5 };
        this._rotation = 0;
        this._scale = 1;
        this._persistent = false;
        this._animated = false;
        this._impactSounds = null;
        this._listeners = {};

        //set by game.dice3d.tabletopObjects
        this._unit = null;
        this._root = null;
        this._modelToken = null;
        this._loadedModel = null;
    }

    get id() {
        return this._id;
    }

    /**
     * The three.js object of the model on the tabletop. For a file, null until it is loaded
     * @type {Object3D|null}
     */
    get model() {
        return this._model;
    }

    /**
     * The animations of the model file. Empty for a three.js object
     * @type {Array<AnimationClip>}
     */
    get animations() {
        return this._animations;
    }

    get collider() {
        return this._collider;
    }

    get position() {
        return this._position;
    }

    get rotation() {
        return this._rotation;
    }

    get scale() {
        return this._scale;
    }

    get persistent() {
        return this._persistent;
    }

    get animated() {
        return this._animated;
    }

    get impactSounds() {
        return this._impactSounds;
    }

    /**
     * Set the model of the object, measured in dice: 1 is the edge of a standard d6.
     * The origin of the model is put on the table, at the position of the object.
     * @param {string|Object3D} model - the path of a glTF file (.glb or .gltf), or a three.js object
     * @return {TabletopObject} this object, for chaining
     */
    setModel(model) {
        this._modelSource = model;
        this._unit?.modelChanged(this);
        return this;
    }

    /**
     * Set the collider of the object: the dice bounce off it. The shapes are measured in dice, placed relative to the object.
     * A shape is `{ type: "box", size: [x, y, z] }`, `{ type: "sphere", radius }` or `{ type: "cylinder", radius, height }`,
     * with an optional `position: [x, y, z]` of its center. Without a position, the shape stands on the table.
     * @param {Array<Object>|null} shapes - null to remove the collider
     * @return {TabletopObject} this object, for chaining
     */
    setCollider(shapes) {
        this._collider = shapes;
        this._unit?.colliderChanged(this);
        return this;
    }

    /**
     * Set the place of the object in the roll area: x from 0 (left wall) to 1 (right wall), y from 0 (top wall) to 1 (bottom wall).
     * The center, `{ x: 0.5, y: 0.5 }`, by default.
     * @param {{x: number, y: number}} position
     * @return {TabletopObject} this object, for chaining
     */
    setPosition(position) {
        this._position = position;
        this._unit?.moved(this);
        return this;
    }

    /**
     * Turn the object around the vertical axis, counterclockwise.
     * @param {number} angle - in radians
     * @return {TabletopObject} this object, for chaining
     */
    setRotation(angle) {
        this._rotation = angle;
        this._unit?.moved(this);
        return this;
    }

    /**
     * Scale the object. 1 by default: the model keeps its size in dice.
     * @param {number} scale
     * @return {TabletopObject} this object, for chaining
     */
    setScale(scale) {
        this._scale = scale;
        this._unit?.moved(this);
        return this;
    }

    /**
     * Keep the 3D layer shown with this object when no dice are on the tabletop, like a persistent die.
     * An object that is not persistent doesn't keep the layer shown, it is drawn whenever the layer is shown.
     * @param {boolean} [persistent=true]
     * @return {TabletopObject} this object, for chaining
     */
    setPersistent(persistent = true) {
        this._persistent = persistent;
        this._unit?.changed(this);
        return this;
    }

    /**
     * Tell Dice So Nice that this object is animated: it is then rendered every frame while it is shown.
     * Without it, Dice So Nice stops rendering when the dice are at rest. The animation of a model file does not need it.
     * @param {boolean} [animated=true]
     * @return {TabletopObject} this object, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        this._unit?.changed(this);
        return this;
    }

    /**
     * Set the sounds played when a die hits the object. Silent by default. Only the table sounds of the set are played.
     * @param {string} soundsId - a default set ("surface.wood_tray"...) or one registered with game.dice3d.addImpactSounds
     * @return {TabletopObject} this object, for chaining
     */
    setImpactSounds(soundsId) {
        this._impactSounds = soundsId;
        this._unit?.listenersChanged();
        return this;
    }

    on(eventType, listener) {
        (this._listeners[eventType] ??= []).push(listener);
        this._unit?.listenersChanged();
    }

    off(eventType, listener) {
        const listeners = this._listeners[eventType];
        const index = listeners?.indexOf(listener) ?? -1;
        if (index > -1) {
            listeners.splice(index, 1);
            this._unit?.listenersChanged();
        }
    }

    _hasListeners(eventType) {
        return this._listeners[eventType]?.length > 0;
    }

    _fire(eventType, event) {
        for (const listener of this._listeners[eventType] ?? []) {
            //a broken listener must not stop the throw or the other listeners
            try {
                listener(event);
            } catch (err) {
                console.error(`[Dice So Nice] tabletop object listener of "${this.id}" threw:`, err);
            }
        }
    }
}
