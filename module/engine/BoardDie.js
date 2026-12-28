import { ShaderUtils } from './ShaderUtils.js';

//dicemesh.die, one per die on the board. Not in userData: three.js copies userData through JSON when a mesh is cloned
export class BoardDie {

	//three.js compiles another program for a material made transparent: the first copy of a look made transparent is kept, and that program with it
	static _transparentCopies = new WeakMap();

	constructor(dicemesh, appearance, throwEngine) {
		this._mesh = dicemesh;
		this._throwEngine = throwEngine;
		this._appearance = appearance;
		this._onBoard = false;
		this._own = null;
		this._ended = false;
		this._keepsResult = false;
	}

	/**
	 * The die type, ex: "d20". A d100 is two dice: "d100" for the tens, "d10" for the units.
	 * @type {string}
	 */
	get type() {
		return this._mesh.notation.type;
	}

	/**
	 * The role of the die, "basic" for a die without a role.
	 * @type {string}
	 */
	get role() {
		return this._mesh.notation.role;
	}

	/**
	 * The result of the die, ex: 17. null for a ghost die, and for a persistent die outside of its throw.
	 * @type {number|null}
	 */
	get result() {
		//a persistent die has no result once its throw is over and its landing effects have started: it can be moved or knocked over on the table
		const mesh = this._mesh;
		if (mesh.options?.ghost || (mesh.userData.persistent && !mesh.persistentThrow && !this._keepsResult)) return null;
		return mesh.forcedResult ?? null;
	}

	/**
	 * True from the spawn of the die to its despawn.
	 * @type {boolean}
	 */
	get onBoard() {
		return this._onBoard;
	}

	/**
	 * True while the die rolls: from the start of its throw until it stops moving. It is false when the die is only moved by hand or pushed by another die.
	 * @type {boolean}
	 */
	get rolling() {
		return this._onBoard && this._throwEngine.isRolling(this._mesh);
	}

	/**
	 * The look of the die as it was drawn, with the fields of the appearance of a roll, ex: { colorset: "fire", background: "#910200", material: "plastic", ... }
	 * It is a copy: changing it doesn't change the die. A 3D model die only has its colorset and its system.
	 * @type {Object}
	 */
	get appearance() {
		const asked = this._appearance;
		const look = { colorset: asked.colorset ?? asked.name, system: asked.system };
		const drawn = this._material()?.userData.materialData;
		if (!drawn) return look;
		const texture = [drawn.texture].flat().map(texture => texture.name || "none");
		Object.assign(look, {
			foreground: drawn.foreground,
			background: drawn.background,
			outline: drawn.outline,
			outlineWidth: drawn.outlineWidth ?? 1,
			edge: drawn.edge,
			texture: texture.length > 1 ? texture : texture[0],
			material: drawn.material,
			labelInk: drawn.labelInk,
			font: drawn.font,
			fontOffset: drawn.fontOffset,
			materialSettings: { ...drawn.materialSettings },
			labelInkSettings: { ...drawn.labelInkSettings }
		});
		if (drawn.libraryDieId) {
			look.libraryDieId = drawn.libraryDieId;
			look.libraryDieOwner = drawn.libraryDieOwner;
			look.colorset = "custom";
		}
		return look;
	}

	/**
	 * Give this die its own copy of its material, so a change only shows on this die. Later calls return the same one.
	 * The copy uses the same shader program and the same textures: change its values, not its shader.
	 * On a 3D model die, each material of the model gets its copy, and the one of the glow part (or of the first mesh) is returned.
	 * That part gets a copy of its own, a change on it doesn't show on the other meshes of the model.
	 * @return {Material|null} the three.js material of this die, null once the die has left the board
	 */
	isolateMaterial() {
		if (this._ended) return null;
		if (!this._own) {
			this._own = new Map();
			const copies = new Map();
			const glowPart = this._glowPart();
			this._mesh.traverse(object => {
				//only the materials made by Dice So Nice: a package can add its own meshes to the die
				if (!object.isMesh || object.material?.onBeforeCompile !== ShaderUtils.applyDiceSoNiceShader) return;
				const look = object.material;
				let own = object === glowPart ? null : copies.get(look);
				if (!own) {
					own = BoardDie._copyMaterial(look);
					this._own.set(own, look);
					if (object !== glowPart) copies.set(look, own);
				}
				object.material = own;
			});
		}
		return this._material();
	}

	_glowPart() {
		const mesh = this._mesh;
		if (mesh.material) return mesh;
		let found = null;
		if (mesh.userData.glow) mesh.traverse(object => { if (!found && object.userData?.name === mesh.userData.glow) found = object; });
		if (!found) mesh.traverse(object => { if (!found && object.isMesh) found = object; });
		return found;
	}

	_material() {
		return this._glowPart()?.material ?? null;
	}

	_lookOf(material) {
		return this._own?.get(material) ?? material;
	}

	_ownMaterials() {
		return [...(this._own ?? [])].map(([own, look]) => [look, own]);
	}

	_holdValues(name, effect, read) {
		const held = this._held ??= {};
		held[name]?.effect.destroy();
		held[name] = { effect, values: read() };
		return held[name].values;
	}

	_releaseValues(name, effect) {
		if (this._held?.[name]?.effect !== effect) return false;
		delete this._held[name];
		return true;
	}

	_makeTransparent(own) {
		own.transparent = true;
		//three.js only looks for another program when the version of the material changes: a copy already drawn would stay opaque
		own.needsUpdate = true;
		const look = this._lookOf(own);
		if (BoardDie._transparentCopies.has(look)) return;
		BoardDie._transparentCopies.set(look, own);
		look.addEventListener('dispose', () => own.dispose());
	}

	_end() {
		this._ended = true;
		for (const { effect } of Object.values(this._held ?? {})) effect.destroy();
		if (!this._own) return;
		this._mesh.traverse(object => {
			if (this._own.has(object.material)) object.material = this._own.get(object.material);
		});
		for (const [own, look] of this._own) {
			if (BoardDie._transparentCopies.get(look) !== own) own.dispose();
		}
		this._own.clear();
	}

	static _copyMaterial(look) {
		//clone() copies userData through JSON: textures become plain objects and their canvas gets png encoded
		const userData = look.userData;
		look.userData = {};
		let material;
		try {
			material = look.clone();
		} finally {
			look.userData = userData;
		}
		//the fields that are not enumerable too (the label field at Low)
		material.userData = Object.defineProperties({}, Object.getOwnPropertyDescriptors(userData));
		if (userData.uniforms) {
			material.userData.uniforms = {};
			for (const [name, uniform] of Object.entries(userData.uniforms))
				material.userData.uniforms[name] = { value: ShaderUtils.copyUniformValue(uniform.value) };
		}
		//clone() resets the defines, the copy would get another program
		if (look.defines) material.defines = { ...look.defines };
		material.onBeforeCompile = look.onBeforeCompile;
		material.customProgramCacheKey = look.customProgramCacheKey;
		return material;
	}
}
