import { AnimationMixer } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

export class TrayModel {

    static TRAY_EVENT_TYPE = {
        FRAME: 1
    }

    //how many places along the path give the middle of the floor to a file of setModel
    static MIDDLE_PLACES = 128;

    /**
     * Creates a model of dice tray that players can pick in the Dice Board tab of their settings.
     * Register it with game.dice3d.addTrayModel
     *
     * @param {string} id - Prefix it with your package id, ex: "my-module.ogee"
     * @param {string} name - The name shown in the list of models. Can be a localization key
     * @param {string} [group=null] - The group of the model in the list, ex: the name of your package. Can be a localization key
     */
    constructor(id, name, group = null) {
        this._id = id;
        this._name = name;
        this._group = group;
        this._section = null;
        this._sectionRim = null;
        this._builder = null;
        this._rim = null;
        this._shapes = null;
        this._impactSounds = null;
        this._picture = null;
        this._icon = null;
        this._customizable = true;
        this._file = null;
        this._animated = false;
        this._listeners = {};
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

    get section() {
        return this._section;
    }

    get builder() {
        return this._builder;
    }

    /**
     * The room the rim takes around the floor and how high it stands, in dice: the one of setRim, else the one of the section
     * @type {{width: number, height: number}}
     */
    get rim() {
        return this._rim ?? this._sectionRim ?? { width: 0, height: 0 };
    }

    get shapes() {
        return this._shapes;
    }

    get impactSounds() {
        return this._impactSounds;
    }

    get picture() {
        return this._picture;
    }

    get icon() {
        return this._icon;
    }

    get customizable() {
        return this._customizable && !this._file;
    }

    /**
     * The 3D file of setModel and the size of its floor, null for a model with no file
     * @type {{url: string, floor: Array<number>}|null}
     */
    get file() {
        return this._file;
    }

    get animated() {
        return this._animated;
    }

    /**
     * Set the section of the rim: its end, drawn as points, swept all around the floor. It follows any shape and any size of tray.
     * Without a builder, the section is drawn in the rim material and colour the player picked. The width and the height of the rim are read from it.
     * @param {Array<Array<number>>} points - [across, up] points measured in dice (1 is the edge of a standard d6), from the floor at the walls, around, to the floor outside.
     *   ex: [[0, 0], [0, 1], [0.25, 1], [0.25, 0]] for a flat wall a quarter of a die wide and one die high
     * @return {TrayModel} this model, for chaining
     */
    setSection(points) {
        this._section = points;
        this._sectionRim = { width: Math.max(...points.map(([x]) => x)), height: Math.max(...points.map(([, y]) => y)) };
        return this;
    }

    /**
     * Set the function that draws the model. Dice So Nice calls it with the tools of a tray each time the tray is laid out, and draws what it returns.
     * What it returns is in the units of the 3D scene: tray.sweep, tray.place and tray.repeat give objects in them, multiply your own lengths in dice by tray.unit.
     * It can return a Promise: the tray is drawn when it resolves. The geometries of what it returns are disposed when the tray is laid out again, except those of the files of tray.load.
     * @param {function(Object): (Object3D|Promise<Object3D>)} builder - called with the tray: the size of its floor, the path of its rim and the tools to draw along it
     * @return {TrayModel} this model, for chaining
     */
    setBuilder(builder) {
        this._builder = builder;
        return this;
    }

    /**
     * For a builder with no section: the room the rim takes around the floor and how high it stands, in dice. For a file of setModel: the same at the size of the file.
     * The walls the dice bounce on are this far inside the edge of the tray's window, and the window leans its controls on a rim this high.
     * @param {{width: number, height: number}} rim - ex: { width: 0.5, height: 1 }
     * @return {TrayModel} this model, for chaining
     */
    setRim(rim) {
        this._rim = rim;
        return this;
    }

    /**
     * Set the shapes of tray the model can be drawn on. All of them by default.
     * @param {Array<string>|null} shapeIds - among "rect", "rounded", "round", "hexagon" and "octagon"
     * @return {TrayModel} this model, for chaining
     */
    setShapes(shapeIds) {
        this._shapes = shapeIds;
        return this;
    }

    /**
     * Set the sounds played when a die hits the rim. Without it, the dice play the sounds of the table, as with no tray.
     * @param {string} soundsId - the id of a set of impact sounds with table sounds, a default one, ex: "surface.wood_tray", or one registered with game.dice3d.addImpactSounds
     * @return {TrayModel} this model, for chaining
     */
    setImpactSounds(soundsId) {
        this._impactSounds = soundsId;
        return this;
    }

    /**
     * Set the picture of the model in the list of models: a square picture, 128 px is enough. Without it, its tile shows its icon, or stays plain.
     * @param {string} path
     * @return {TrayModel} this model, for chaining
     */
    setPicture(path) {
        this._picture = path;
        return this;
    }

    /**
     * Set the icon of the model in the list of models, shown when it has no picture.
     * @param {string} icon - the classes of a Font Awesome icon, ex: "fa-regular fa-square"
     * @return {TrayModel} this model, for chaining
     */
    setIcon(icon) {
        this._icon = icon;
        return this;
    }

    /**
     * Tell Dice So Nice whether the model is drawn in the rim material and colour the player picks. True by default.
     * With false, the Rim Material and Rim Color rows of the Dice Board tab show "Set by the model".
     * @param {boolean} [customizable=true]
     * @return {TrayModel} this model, for chaining
     */
    setCustomizable(customizable = true) {
        this._customizable = customizable;
        return this;
    }

    /**
     * Draw the model from one 3D file of a whole tray, modelled in dice: the file is scaled by one factor so that its floor fills the floor of the tray,
     * and the tray keeps the proportions of the file: its floor and the rim of setRim around it. The rim grows and shrinks with the tray.
     * Its rim material and colour are the file's.
     * An animation in the file plays in a loop, as for a tabletop object.
     * @param {string} url - the path of a glTF file (.glb or .gltf)
     * @param {{floor: Array<number>}} options - floor: [width, height], the part of the model the dice roll on, in dice, centred on its origin on its y = 0 plane
     * @return {TrayModel} this model, for chaining
     */
    setModel(url, { floor }) {
        this._file = { url, floor };
        this._builder = tray => TrayModel._drawFile(tray, url, floor);
        return this;
    }

    /**
     * Tell Dice So Nice that this model is animated: the board is then drawn on every frame while a tray shows it.
     * Without it, a frame event is only called on the frames Dice So Nice draws anyway, and an animation stops with the dice. The animation of a file of setModel does not need it.
     * @param {boolean} [animated=true]
     * @return {TrayModel} this model, for chaining
     */
    setAnimated(animated = true) {
        this._animated = animated;
        return this;
    }

    /**
     * Listen to an event of the model. TrayModel.TRAY_EVENT_TYPE.FRAME is called on each frame drawn while a tray shows the model, with { model, object, tray, delta }:
     * object is what the model drew for that tray, which a builder may change, tray is what the builder was called with, and delta the seconds since the last frame, 0 after a pause.
     * @param {number} eventType - a value of TrayModel.TRAY_EVENT_TYPE
     * @param {function(Object)} listener
     */
    on(eventType, listener) {
        (this._listeners[eventType] ??= []).push(listener);
    }

    off(eventType, listener) {
        const listeners = this._listeners[eventType];
        const index = listeners?.indexOf(listener) ?? -1;
        if (index > -1) listeners.splice(index, 1);
    }

    _hasListeners(eventType) {
        return this._listeners[eventType]?.length > 0;
    }

    _fire(eventType, event) {
        for (const listener of this._listeners[eventType] ?? []) {
            try {
                listener(event);
            } catch (err) {
                console.error(`[Dice So Nice] tray model listener of "${this.id}" threw:`, err);
            }
        }
    }

    static async _drawFile(tray, url, [width, height]) {
        const model = clone(await tray.load(url));
        model.scale.setScalar(Math.min(tray.width / width, tray.height / height) * tray.unit);
        //every shape is symmetric about its middle: the average of places evenly along the path. Two opposite places miss it on a curve drawn in steps
        let x = 0, z = 0;
        for (let k = 0; k < TrayModel.MIDDLE_PLACES; k++) {
            const place = tray.path.at(k * tray.path.length / TrayModel.MIDDLE_PLACES);
            x += place.x;
            z += place.z;
        }
        model.position.set(x / TrayModel.MIDDLE_PLACES * tray.unit, 0, z / TrayModel.MIDDLE_PLACES * tray.unit);
        if (model.animations.length) {
            model.mixer = new AnimationMixer(model);
            model.mixer.clipAction(model.animations[0]).play();
        }
        return model;
    }
}
