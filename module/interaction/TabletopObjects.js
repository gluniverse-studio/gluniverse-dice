import { AnimationMixer, Group, Vector3 } from 'three';
import { DiceScene } from '../engine/DiceScene.js';
import { TabletopObject } from '../TabletopObject.js';

//objects added by packages, kept across box rebuilds. We move the root of each object, the model of the package is inside it
export class TabletopObjects {

    constructor({ canvasVisibility }) {
        this.canvasVisibility = canvasVisibility;
        this.objects = new Map();
        this.group = new Group();
        this.box = null;
        this.readyBox = null;
        //read before each frame, see DiceBox.renderScene and DiceEvents.hitsWanted
        this.listensFrames = false;
        this.wantsHits = false;
        this._flushQueued = false;
        this._drawQueued = false;
        this._framesChanged = false;
        this._firingFrame = false;
        this._lastFrame = 0;
        this._kept = false;
        //ids whose collider must be sent again, and the ids the worker of the current box has
        this._colliderIds = new Set();
        this._sentIds = new Set();
    }

    //called on every box build
    async attach(box) {
        this.box = box;
        this.readyBox = null;
        if (!box.ready) return;
        await box.ready;
        //a rebuild replaced the box while we waited
        if (this.box !== box) return;
        this.readyBox = box;
        box.tabletopObjects = this;
        box.throwEngine.objectGroup = this.group;
        box.scene.add(this.group);
        //a new box has a new worker, which knows none of the colliders
        this._sentIds.clear();
        for (const object of this.objects.values()) {
            //added before the first box, in diceSoNiceInit
            if (typeof object._modelSource === "string" && !object._modelToken) this._loadModel(object);
        }
        this._framesChanged = true;
        this.layout();
    }

    async add(object) {
        if (this.objects.has(object.id)) return;
        this.objects.set(object.id, object);
        object._unit = this;
        object._root ??= new Group();
        this.group.add(object._root);
        this._place(object);
        this._colliderIds.add(object.id);
        this.changed(object);
        await this._loadModel(object);
    }

    remove(id) {
        const object = this.objects.get(id);
        if (!object) return;
        this.objects.delete(id);
        object._unit = null;
        object._modelToken = null;
        this.group.remove(object._root);
        this._disposeModel(object);
        this._colliderIds.add(id);
        this._updateListeners();
        this._framesChanged = true;
        this._queue();
    }

    hasPersistent() {
        for (const object of this.objects.values()) {
            if (object.persistent) return true;
        }
        return false;
    }

    keepsFrames() {
        return this.hasPersistent() && DiceScene.needsFrames(this.group);
    }

    fireFrame() {
        const now = performance.now();
        const delta = this._lastFrame ? (now - this._lastFrame) / 1000 : 0;
        this._lastFrame = now;
        this._firingFrame = true;
        try {
            for (const object of [...this.objects.values()]) {
                if (object._hasListeners(TabletopObject.EVENT_TYPE.FRAME))
                    object._fire(TabletopObject.EVENT_TYPE.FRAME, { object, delta });
            }
        } finally {
            this._firingFrame = false;
        }
    }

    //called when the walls or the dice scale change
    layout() {
        for (const object of this.objects.values())
            this.moved(object);
    }

    moved(object) {
        this._place(object);
        this._colliderIds.add(object.id);
        this._queue();
    }

    colliderChanged(object) {
        this._colliderIds.add(object.id);
        this._updateListeners();
        this._queue({ draw: false });
    }

    listenersChanged() {
        this._updateListeners();
    }

    //called by DiceEvents.hit, during the replay of a throw and on the live table
    hit(object, dice, record) {
        const soundManager = this.readyBox?.soundManager;
        if (object.impactSounds && soundManager) {
            const muted = soundManager.muteSoundSecretRolls && dice.options?.secret;
            //same minimum as the table sounds, see PhysicsWorker.handleTableCollision
            soundManager.playObjectSound(object.impactSounds, muted ? 0 : Math.max(record.strength, 0.2));
        }
        if (object._hasListeners(TabletopObject.EVENT_TYPE.HIT))
            object._fire(TabletopObject.EVENT_TYPE.HIT, { object, dice, strength: record.strength, position: new Vector3(...record.position) });
    }

    modelChanged(object) {
        this._loadModel(object);
    }

    changed(object) {
        object._root.userData.animated = object.animated;
        this._updateListeners();
        this._framesChanged = true;
        this._queue();
    }

    _updateListeners() {
        this.listensFrames = false;
        this.wantsHits = false;
        for (const object of this.objects.values()) {
            if (object._hasListeners(TabletopObject.EVENT_TYPE.FRAME)) this.listensFrames = true;
            if (object.collider && (object.impactSounds || object._hasListeners(TabletopObject.EVENT_TYPE.HIT))) this.wantsHits = true;
        }
    }

    _place(object) {
        const box = this.readyBox;
        if (!box) return;
        const root = object._root;
        const { x, z } = box.diceScene.areaToWorld(object.position);
        root.position.set(x, 0, z);
        root.rotation.y = object.rotation;
        root.scale.setScalar(box.display.scale * object.scale);
    }

    async _loadModel(object) {
        const source = object._modelSource;
        //no board yet, or none with "Hide all"
        if (typeof source === "string" && !this.box?.ready) return;
        const token = object._modelToken = {};
        if (typeof source !== "string") return this._showModel(object, source ?? null);
        const gltf = await this.box.dicefactory.loaderGLTF.loadAsync(source).catch(() => null);
        //removed, or given another model, while the file was loading
        if (object._modelToken !== token) return;
        const model = gltf?.scene ?? null;
        model?.traverse(node => {
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
            }
        });
        //like the animated dice models, DiceScene.renderScene updates the mixer
        if (gltf?.animations.length) {
            model.mixer = new AnimationMixer(model);
            model.mixer.clipAction(gltf.animations[0]).play();
        }
        this._showModel(object, model, gltf?.animations ?? [], true);
    }

    _showModel(object, model, animations = [], loaded = false) {
        this._disposeModel(object);
        object._model = model;
        object._loadedModel = loaded ? model : null;
        object._animations = animations;
        object._root.clear();
        if (model) object._root.add(model);
        this._framesChanged = true;
        this._queue();
    }

    //the worker handles its messages in order, so a throw gets the colliders sent before it
    _sendColliders(box) {
        const ids = [...this._colliderIds];
        this._colliderIds.clear();
        const set = [];
        const remove = [];
        for (const id of ids) {
            const object = this.objects.get(id);
            let collider = null;
            //one broken collider must not stop the colliders of the other packages
            try {
                if (object?.collider) collider = this._colliderData(box, object);
            } catch (err) {
                console.error(`[Dice So Nice] the collider of the tabletop object "${id}" can't be used:`, err);
            }
            if (collider) {
                set.push(collider);
                this._sentIds.add(id);
            } else if (this._sentIds.delete(id)) {
                remove.push(id);
            }
        }
        if (remove.length) box.physicsWorker.exec("removeObjects", remove);
        if (set.length) box.physicsWorker.exec("setObjects", set);
    }

    _colliderData(box, object) {
        const unit = box.display.scale * object.scale;
        const { x, z } = box.diceScene.areaToWorld(object.position);
        const shapes = object.collider.map(({ type, size, radius, height, position }) => {
            const standing = { box: size?.[1] / 2, sphere: radius, cylinder: height / 2 }[type];
            return {
                type,
                size: size?.map(value => value * unit),
                radius: radius * unit,
                height: height * unit,
                position: (position ?? [0, standing, 0]).map(value => value * unit)
            };
        });
        return { id: object.id, shapes, position: { x, z }, yaw: object.rotation };
    }

    //only a model loaded from a file: a model built by the package is left to it
    _disposeModel(object) {
        const model = object._loadedModel;
        if (!model) return;
        object._loadedModel = null;
        object._model = null;
        object._root.remove(model);
        model.traverse(node => {
            if (!node.isMesh) return;
            node.geometry.dispose();
            for (const material of [node.material].flat()) {
                for (const value of Object.values(material)) {
                    if (value?.isTexture) value.dispose();
                }
                material.dispose();
            }
        });
    }

    //changes made in the same task are drawn in one frame. A change made by a frame listener is in the frame being drawn
    _queue({ draw = true } = {}) {
        if (draw && !this._firingFrame) this._drawQueued = true;
        if (this._flushQueued) return;
        this._flushQueued = true;
        queueMicrotask(() => this._flush());
    }

    async _flush() {
        this._flushQueued = false;
        const box = this.readyBox;
        if (!box) return;
        this._sendColliders(box);
        const kept = this.hasPersistent();
        const wasVisible = box.isVisible;
        if (kept) {
            this.canvasVisibility.showInPlace();
            box.isVisible = true;
        }
        if (this._framesChanged) {
            this._framesChanged = false;
            const animated = await box.throwEngine.checkForAnimatedDice();
            if (this.readyBox !== box) return;
            box.diceScene.animatedDiceDetected = animated;
            if (animated && box.isVisible) box.startLoop();
            else if (!animated) box.stopLoopIfIdle();
        }
        if (this._drawQueued && (wasVisible || kept)) box.renderScene();
        this._drawQueued = false;
        if (this._kept && !kept && !box.keepsCanvas && !box.rolling) {
            const engine = box.throwEngine;
            //nothing left on the board, like removePersistentDie
            if (!engine.diceList.length && !engine.deadDiceList.length && !box.fadingDice.length) {
                box.isVisible = false;
                this.canvasVisibility.hideNow();
            } else {
                this.canvasVisibility.hide();
            }
        }
        this._kept = kept;
    }
}
