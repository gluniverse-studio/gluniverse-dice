import {DicePreset, D4_TRIPLET_VALUES} from './DicePreset.js';
import {BASE_PRESETS_LIST, EXTRA_PRESETS_LIST} from './DiceDefaultPresets.js';
import {DiceColors, DICE_SCALE, COLORSETS} from './DiceColors.js';
import {DiceShapeLibrary} from './DiceShapeLibrary.js';
import {DiceLayout} from './DiceLayout.js';
import {DicePainter} from './DicePainter.js';
import {DiceMeshLibrary} from './DiceMeshLibrary.js';
import {DiceMaterial} from '../DiceMaterial.js';
import {DiceLabelInk} from '../DiceLabelInk.js';
import {DiceSystem} from '../DiceSystem.js';
import {DiceLibrary} from './DiceLibrary.js';
import {DiceRoleRegistry} from './DiceRoleRegistry.js';
import {DsnSettings} from '../settings/DsnSettings.js';
import {Utils} from '../Utils.js';
import {AssetsLoader} from '../AssetsLoader.js';
import {TARGET_D6_EDGE_METERS} from './SceneConstants.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { ShaderUtils } from './ShaderUtils';
import { NormalMapPass } from './NormalMapPass.js';
import { ToksvigPass } from './ToksvigPass.js';
import PhysicsWorker from 'web-worker:../web-workers/PhysicsWorker.js';
import WebworkerPromise from 'webworker-promise';

import {
	MixOperation,
	AddOperation,
	AnimationMixer,
	BufferAttribute,
	Mesh,
	Color,
	Vector2,
	Vector4,
	MeshPhongMaterial,
	MeshStandardMaterial,
	MeshLambertMaterial,
	MeshPhysicalMaterial,
	CanvasTexture,
	SRGBColorSpace,
	DoubleSide,
	Texture,
	LinearFilter,
	NoColorSpace
} from 'three';

export class DiceFactory {

	//static: the factory is rebuilt, but the images are only loaded once, by addMaterial
	static materialImages = new Map();
	static _pictureWaits = new Map();

	static painter = DicePainter;

	static COLOR_FIELDS = ["labelColor", "diceColor", "outlineColor", "edgeColor"];
	static FA_PRO_FAMILY = '"Font Awesome 7 Pro"';
	//faces of 128 px look the same as faces of 256 px up to this dice size (baseScale times the pixel ratio)
	static SMALL_FACES_MAX_SCALE = 0.1;
	static REACH_FIELDS = ["colorset", "texture", "material", "font", ...DiceFactory.COLOR_FIELDS, "labelInk", "outlineWidth"];
	static STANDARD_SET = ["d4", "d6", "d8", "d10", "d12", "d20", "d100"];

	static async loadMaterialImages(material) {
		const images = {};
		DiceFactory.materialImages.set(material.id, images);
		const loader = new AssetsLoader();
		await Promise.allSettled(Object.entries(material.base.images).map(async ([map, src]) => {
			images[map] = await loader.loadImage(src);
		}));
	}

	constructor() {
		this.geometries = {};

		this._physicsWorker = null;
		this._loaderGLTF = null;

		this.baseScale = TARGET_D6_EDGE_METERS;
		this.showcaseScale = TARGET_D6_EDGE_METERS * 1.2;

		this.cache_hits = 0;
		this.cache_misses = 0;

		this.realisticLighting = true;
		this.normalMapStrength = 0.75;
		this.advancedGlass = false;

		this.fontLoadingPromises = [];

		this.baseMaterialCache = {};
		this.showcaseDisposals = 0;
		this.userLook = new Set();
		this.freedLooks = new Set();
		this.extraLookSets = 0;

		this.systems = new Map();
		this.roleRegistry = new DiceRoleRegistry();
		this.systems.set("standard", new DiceSystem("standard", game.i18n.localize("DICESONICE.System.Standard"), "default").setMesh("chamfered"));
		this.systems.set("rounded", new DiceSystem("rounded", game.i18n.localize("DICESONICE.System.Rounded"), "default", "Dice So Nice!").setMesh("rounded"));
		this.systems.set("spectrum", new DiceSystem("spectrum", game.i18n.localize("DICESONICE.System.SpectrumDice"), "default", "Dice So Nice!").setMesh("chamfered"));
		this.systems.set("foundry_vtt", new DiceSystem("foundry_vtt", game.i18n.localize("DICESONICE.System.FoundryVTT"), "default", "Dice So Nice!").setMesh("chamfered"));
		this.systems.set("dot", new DiceSystem("dot", game.i18n.localize("DICESONICE.System.Dot"), "default", "Dice So Nice!").setMesh("chamfered"));
		this.systems.set("dot_b", new DiceSystem("dot_b", game.i18n.localize("DICESONICE.System.DotBlack"), "default", "Dice So Nice!").setMesh("chamfered"));

		//load all the systems
		for(let [id, system] of this.systems){
			system.loadSettings();
		}
		
		BASE_PRESETS_LIST.forEach((preset) => {
			this.register(preset);
		});
		
		EXTRA_PRESETS_LIST.forEach((data) => {
			this.addDicePreset(data);
		});

		for(let i in CONFIG.Dice.terms){
			let term = CONFIG.Dice.terms[i];
			if([foundry.dice.terms.Coin, foundry.dice.terms.FateDie, foundry.dice.terms.Die].includes(term)) continue;
			// skip Die subclasses that keep the default "d" denomination (e.g. dnd5e BasicDie)
			// but allow subclasses with a custom denomination (e.g. w40k WrathDie "w")
			if(term.prototype instanceof foundry.dice.terms.Die && term.DENOMINATION === foundry.dice.terms.Die.DENOMINATION) continue;
			if(term._dsnCustomTerm) continue;
			let objTerm = new term({});
			if([2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 20, 24, 30].includes(objTerm.faces)){
				this.internalAddDicePreset(objTerm);
			}
		}

		//build material_options up front so consumers like sanitizeAppearance
		//can read it before the first scene init re-runs this with quality settings.
		this.initializeMaterials();
	}

	get physicsWorker() {
		if (!this._physicsWorker) {
			this._physicsWorker = new WebworkerPromise(new PhysicsWorker());
		}
		return this._physicsWorker;
	}

	get loaderGLTF() {
		if (!this._loaderGLTF) {
			this._loaderGLTF = new GLTFLoader();
			const draco = new DRACOLoader();
			draco.setDecoderPath('modules/dice-so-nice/libs/');
			this._loaderGLTF.setDRACOLoader(draco);
		}
		return this._loaderGLTF;
	}

	initializeMaterials(){
		if(this.realisticLighting){
			this.material_options = {
				'plastic': {
					'type':"standard",
					'options':{
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_plastic",
						metalnessMap : "roughnessMap_plastic",
						envMap : true
					}
				},
				'metal': {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_metal",
						metalnessMap : "roughnessMap_metal",
						normalMap : "normalMap_metal",
						detailNormalScale : 1.0,
						envMap : true
					},
					'faceBend': 3
				},
				'wood': {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_wood",
						metalnessMap : "roughnessMap_wood",
						normalMap : "normalMap_wood",
						detailNormalScale : 1.0,
						envMap : true
					}
				},
				'glass': this.advancedGlass ? {
					'type':'physical',
					'options': {
						metalness: 1,
						transmission: 1.0,
						ior: 1.49,
						thickness: TARGET_D6_EDGE_METERS * 1.2,
						attenuationDistance: TARGET_D6_EDGE_METERS * 1.2,
						attenuationColor: new Color(0.95, 0.95, 1.0),
						side: DoubleSide
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_glass",
						metalnessMap : "roughnessMap_glass",
						envMap : true
					},
					'usesTransmissionMask': true
				} : {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_glass",
						metalnessMap : "roughnessMap_glass",
						envMap : true
					}
				},
				'resin': this.advancedGlass ? {
					'type':'physical',
					'options': {
						metalness: 1,
						roughness: 0.4,
						transmission: 1.0,
						ior: 1.49,
						thickness: TARGET_D6_EDGE_METERS * 1.2,
						attenuationDistance: TARGET_D6_EDGE_METERS * 1.2,
						attenuationColor: new Color(0.95, 0.95, 1.0),
						side: DoubleSide
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_resin",
						metalnessMap : "roughnessMap_resin",
						envMap : true
					},
					'usesTransmissionMask': true
				} : {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_resin",
						metalnessMap : "roughnessMap_resin",
						envMap : true
					}
				},
				'frosted': this.advancedGlass ? {
					'type':'physical',
					'options': {
						metalness: 1,
						roughness: 0.3,
						transmission: 1.0,
						ior: 1.49,
						thickness: TARGET_D6_EDGE_METERS * 1.2,
						attenuationDistance: TARGET_D6_EDGE_METERS * 1.2,
						attenuationColor: new Color(0.95, 0.95, 1.0),
						side: DoubleSide
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_frosted",
						metalnessMap : "roughnessMap_frosted",
						envMap : true
					},
					'usesTransmissionMask': true
				} : {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_frosted",
						metalnessMap : "roughnessMap_frosted",
						envMap : true
					}
				},
				'chrome': {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_chrome",
						metalnessMap : "roughnessMap_chrome",
						envMap : true
					},
					'faceBend': 3
				},
				'pristine': {
					'type':'physical',
					'options': {
						metalness: 0,
						roughness: 0.8,
						clearcoat: 1,
						clearcoatRoughness: 0.1
					},
					'scopedOptions':{
						envMap : true
					}
				},
				'iridescent': {
					'type':'physical',
					'options': {
						metalness: 1,
						iridescence: 1,
						iridescenceIOR: 1.8,
						iridescenceThicknessMinimum: 300,
						iridescenceThicknessMaximum: 700
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_iridescent",
						metalnessMap : "roughnessMap_iridescent",
						envMap : true
					}
				},
				'stone': {
					'type':'standard',
					'options': {
						metalness: 1
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_stone",
						metalnessMap : "roughnessMap_stone",
						normalMap : "normalMap_stone",
						detailNormalScale : 1.0,
						envMap : true
					}
				},
				'velvet': {
					'type':'physical',
					'options': {
						metalness: 1,
						sheen: 0.5,
						sheenRoughness: 0.8,
						sheenColor: new Color(0.8, 0.8, 0.8)
					},
					'scopedOptions':{
						roughnessMap : "roughnessMap_velvet",
						metalnessMap : "roughnessMap_velvet",
						normalMap : "normalMap_velvet",
						detailNormalScale : 1.0,
						envMap : true
					}
				}
			}
		} else {
			this.material_options = {
				'plastic': {
					'type':"phong",
					'options':{
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 3,
						flatShading: true
					}
				},
				'metal': {
					'type':'standard',
					'options': {
						color: 0xdddddd,
						emissive:0x111111,
						roughness: 0.6,
						metalness: 1,
						envMapIntensity:2
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'wood': {
					'type':'phong',
					'options': {
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 1,
						flatShading: true
					}
				},
				'glass': {
					'type':'phong',
					'options': {
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 0.3,
						reflectivity:0.1,
						combine:MixOperation
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'resin': {
					'type':'phong',
					'options': {
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 0.3,
						reflectivity:0.1,
						combine:MixOperation
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'frosted': {
					'type':'phong',
					'options': {
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 0.3,
						reflectivity:0.1,
						combine:MixOperation
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'chrome': {
					'type':'phong',
					'options': {
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 1,
						reflectivity:0.7,
						combine:AddOperation
					},
					'scopedOptions':{
						envMap:true
					}
				},
				//no difference with plastic without advanced ligthing
				'pristine': {
					'type':'phong',
					'options':{
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 3,
						flatShading: true
					}
				},
				//not possible without advanced ligthing
				'iridescent': {
					'type':'standard',
					'options': {
						color: 0xdddddd,
						emissive:0x111111,
						roughness: 0.2,
						metalness: 1,
						envMapIntensity:2
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'stone': {
					'type':'lambert',
					'options': {
						color: 0xb5b5b5,
						reflectivity:0.01
					},
					'scopedOptions':{
						envMap:true
					}
				},
				'velvet': {
					'type':'phong',
					'options':{
						specular: 0xffffff,
						color: 0xb5b5b5,
						shininess: 1,
						flatShading: true
					}
				}
			}
		}

		//the default materials have no base, their entries are defined above
		for(const material of DiceMaterial.materials.values()){
			if(material.base)
				this.material_options[material.id] = this._registeredMaterialEntry(material);
		}
	}

	materialInk(material) {
		return DiceColors.materialInk(this.material_options[material]?.fallback ?? material);
	}

	static themeTexture(texture, colorsetData, pick) {
		if(texture.name != "none")
			return texture;
		const themed = colorsetData.texture == "custom" ? texture : colorsetData.texture;
		return Array.isArray(themed) ? themed[pick(themed.length)] : themed;
	}

	static themeMaterial(colorsetData, texture) {
		return colorsetData.material || texture.material;
	}

	resolveInk(ownInk, colorsetData, material) {
		const ink = ownInk ?? DiceColors.themeInk(colorsetData) ?? this.materialInk(material);
		return DiceLabelInk.inks.has(ink) ? ink : this.materialInk(material);
	}

	//the fallback entry keeps `registered` and adds `fallback`. Code reading `registered` must check `fallback` too, or the settings and callbacks of the material end up on the fallback (see createMaterial, generateMaterialData)
	_registeredMaterialEntry(material) {
		if(!this.realisticLighting || (material.translucent && !this.advancedGlass))
			return {...this.material_options[material.fallback], registered: material.id, fallback: material.fallback};

		const {type, options, images} = material.base;
		const scopedOptions = {envMap: true};
		for(const map in images)
			scopedOptions[map] = `${material.id}:${map}`;
		return {
			type,
			options,
			scopedOptions,
			usesTransmissionMask: material.translucent && type === "physical",
			registered: material.id,
			fallback: null
		};
	}

	addMaterialEntry(material) {
		this.material_options[material.id] = this._registeredMaterialEntry(material);
		this.disposeCachedMaterials();
	}

	_addMaterialTextures(scopedTextureCache, entry) {
		const images = DiceFactory.materialImages.get(entry.registered) ?? {};
		for(const [map, image] of Object.entries(images)){
			const key = entry.scopedOptions[map];
			if(!key || scopedTextureCache[key])
				continue;
			const texture = new Texture(image);
			texture.generateMipmaps = false;
			texture.minFilter = LinearFilter;
			texture.colorSpace = NoColorSpace;
			texture.anisotropy = game.dice3d.box.anisotropy;
			texture.needsUpdate = true;
			scopedTextureCache[key] = texture;
		}
	}

	setScale(scale){
		this.baseScale = scale;
	}

	setQualitySettings(config){
		this.realisticLighting = config.bumpMapping;
		this.aa = config.antialiasing;
		this.glow = config.glow;
		this.useHighDPI = config.useHighDPI;
		this.blobShadows = config.shadowQuality == "low";
		this.shadows = config.shadowQuality != "none" && !this.blobShadows;
		this.shadowQuality = config.shadowQuality;
		this.advancedGlass = !!config.advancedGlass;
		this.ambiance = config.ambiance;
	}

	register(diceobj) {
		//If it is added to standard, it can be from automated system detecting DiceTerm, or the basic dice list. In those case, the internalAdd preorperty is set to true
		//Everything should exist in the standard system
		//We check to see if there's already this Dice DONOMINATOR in the standard system
		const hasDice = this.systems.get("standard").dice.has(diceobj.type);

		//If it exists in the standard system, and it was added there by the automated system, we want to override and load it
		if(hasDice && (this.systems.get("standard").dice.get(diceobj.type).internalAdd || diceobj.internalAdd)){
			this.systems.get("standard").dice.set(diceobj.type, diceobj);
			if(diceobj.modelFile){
				diceobj.loadModel(this.loaderGLTF);
			} else {
				diceobj.loadTextures();
			}
		}
		if(diceobj.system == "standard"){
			//If we're adding to the standard system directly, we only do it if it didn't exist previously
			if(!hasDice){
				this.systems.get(diceobj.system).dice.set(diceobj.type, diceobj);
			}	
		} else {
			//If for some reasons, we try to register a dice type that doesnt exist on the standard system, we add it there first.
			//This should not happen because of internalAddDicePreset but I'm only 95% sure.
			if(!hasDice){
				this.systems.get("standard").dice.set(diceobj.type, diceobj);
				if(diceobj.modelFile){
					diceobj.loadModel(this.loaderGLTF);
				} else {
					diceobj.loadTextures();
				}
			}
			//Then we add it to its own system. No need to load it, that will be taken care of automatically
			this.systems.get(diceobj.system).dice.set(diceobj.type, diceobj);
		}
	}

	async preloadPresets(waitForLoad = true, userID = null, config = {}, documentUuid = null){
		let activePresets = [];
		const settingOwners = [];
		const collectSettings = (appearance) => {
			if(!appearance) return;
			settingOwners.push([this.systems.get(appearance.system), appearance.systemSettings], [DiceLabelInk.inks.get(appearance.labelInk), appearance.labelInkSettings], [DiceMaterial.materials.get(appearance.material), appearance.materialSettings]);
		};
		const collectFromScope = (scope) => {
			if(!scope || typeof scope !== "object") return;
			for(const dieType in scope){
				if(!scope.hasOwnProperty(dieType)) continue;
				collectSettings(scope[dieType]);
				const system = scope[dieType]?.system;
				if(!system) continue;
				if(dieType != "global")
					activePresets.push(this.getPresetBySystem(dieType, system));
				else if(this.systems.has(system)){
					this.systems.get(system).dice.forEach((obj) => {
						activePresets.push(obj);
					});
				}
			}
		};
		const collectFromRoleScopes = (scopes) => {
			if(!scopes || typeof scopes !== "object") return;
			for(const scope of Object.values(scopes)) collectFromScope(scope);
		};
		const preloadPresetsByUser = (user) => {
			collectFromRoleScopes(user.getFlag("dice-so-nice", "roleAppearance"));
			let appearance = DsnSettings.APPEARANCE(user);
			//load basic model
			this.systems.get("standard").dice.forEach((obj) =>{
				activePresets.push(obj);
			});
			foundry.utils.mergeObject(appearance, config,{applyOperators:true});
			if(!foundry.utils.isEmpty(appearance)){
				for (let scope in appearance) {
					if (appearance.hasOwnProperty(scope)) {
						collectSettings(appearance[scope]);
						if(scope != "global")
							activePresets.push(this.getPresetBySystem(scope, appearance[scope].system));
						else if(this.systems.has(appearance[scope].system)){
							this.systems.get(appearance[scope].system).dice.forEach((obj) =>{
								activePresets.push(obj);
							});
						}
					}
				}
			}
		};

		const preloadPresetsForDocument = (doc) => {
			collectFromRoleScopes(doc.getFlag("dice-so-nice", "roleAppearance"));
			let appearance = doc.getFlag("dice-so-nice", "appearance");
			if (!appearance || foundry.utils.isEmpty(appearance)) return;
			appearance = foundry.utils.duplicate(appearance);
			for (let scope in appearance) {
				if (!appearance.hasOwnProperty(scope)) continue;
				collectSettings(appearance[scope]);
				if (scope != "global")
					activePresets.push(this.getPresetBySystem(scope, appearance[scope].system));
				else if (appearance[scope].system && this.systems.has(appearance[scope].system)) {
					this.systems.get(appearance[scope].system).dice.forEach((obj) => {
						activePresets.push(obj);
					});
				}
			}
		};

		if (documentUuid) {
			const doc = foundry.utils.fromUuidSync(documentUuid);
			if (doc) preloadPresetsForDocument(doc);
		} else if(userID) {
			preloadPresetsByUser(game.users.get(userID));
		} else {
        	game.users.forEach((user) =>{
				preloadPresetsByUser(user);
			});
		}
		try {
			collectFromRoleScopes(game.settings.get("dice-so-nice", "roleScopes"));
		} catch(e) {}
        //remove duplicate
        activePresets = activePresets.filter((v, i, a) => a.indexOf(v) === i);
		let promiseArray = [];
		activePresets.forEach((preset)=>{
			if(preset){
				if(preset.modelFile){
					//Custom 3D model
					promiseArray.push(preset.loadModel(this.loaderGLTF));
				} else {
					//Classic 3D model
					promiseArray.push(preset.loadTextures());
				}
			}
		});
		const pictures = this._loadSettingPictures(settingOwners);
		if(pictures)
			promiseArray.push(pictures);

		if(waitForLoad)
			await Promise.all(promiseArray);
	}

	//force-load every preset registered under a system id.
	//used by the public preloadPresets API so modules/systems that register
	//internal presets (not selected in any user appearance) don't pay for
	//texture/model loading on the first roll.
	async forceLoadPresets(systemId){
		if(!this.systems.has(systemId)){
			console.warn(`Dice So Nice | preloadPresets: unknown system "${systemId}"`);
			return;
		}
		const system = this.systems.get(systemId);
		const promises = [];
		system.dice.forEach((preset) => {
			if(!preset) return;
			if(preset.modelFile)
				promises.push(preset.loadModel(this.loaderGLTF));
			else
				promises.push(preset.loadTextures());
		});
		await Promise.all(promises);
	}

	//{id: 'standard', name: game.i18n.localize("DICESONICE.System.Standard")}
	//Internal use, legacy
	//See dice3d.addDamageTypeDefaults for public API. Obsolete, use addRole
	addDamageTypeDefaults(mapping){
		if(!mapping || typeof mapping !== "object") return;
		for(const [id, def] of Object.entries(mapping)){
			const colorset = def?.colorset ?? undefined;
			const preset = def?.preset ?? undefined;
			if(colorset && !COLORSETS[colorset])
				console.warn(`Dice So Nice! | addDamageTypeDefaults: damage type "${id}" references unknown colorset "${colorset}"`);
			if(preset && !this.systems.has(preset))
				console.warn(`Dice So Nice! | addDamageTypeDefaults: damage type "${id}" references unknown preset "${preset}"`);
			const global = {};
			if(colorset) global.colorset = colorset;
			if(preset) global.system = preset;
			this.addRole({
				id,
				...(def?.label ? {label: def.label} : {}),
				group: "DICESONICE.DamageTypes",
				customizable: false,
				optional: true,
				detectors: {types: [id]},
				defaults: Object.keys(global).length ? {global} : undefined
			});
		}
	}

	//See dice3d.addRole for public API
	addRole(role, options){
		this.roleRegistry.addRole(role, options);
	}

	invalidateRoles(){
		this.roleRegistry.invalidateRoles();
	}

	get roles(){
		return this.roleRegistry.roles;
	}

	getRole(id){
		return this.roleRegistry.getRole(id);
	}

	getRoles(options){
		return this.roleRegistry.getRoles(options);
	}

	resolveRoleSlot(roleContext, roleId, dieType){
		return this.roleRegistry.resolveRoleSlot(roleContext, roleId, dieType);
	}

	detectRole(dsnDie){
		return this.roleRegistry.detectRole(dsnDie);
	}

	getDenominationRole(denomination){
		return this.roleRegistry.getDenominationRole(denomination);
	}

	getHiddenDieTypes(){
		return this.roleRegistry.getHiddenDieTypes();
	}

	//See dice3d.addSystem for public API
	addSystem(system, mode="default"){
		const source = system;
		//a DiceSystem or a subclass of it. note: do not use instanceof, it breaks on The Forge
		let isDiceSystem = false;
		for(let proto = Object.getPrototypeOf(system); proto && !isDiceSystem; proto = Object.getPrototypeOf(proto))
			isDiceSystem = proto.constructor?.name === 'DiceSystem';
		if(isDiceSystem){
			this.systems.set(system.id, system);
			mode = system.mode;
		} else {
			system = new DiceSystem(system.id, system.name, mode, system.group);
			this.systems.set(system.id, system);
			
		}
		system.loadSettings();
		//the legacy preferred mode is a basic role default
		if(mode != "default")
			this.addRole({id: "basic", defaults: {global: {system: system.id}}}, {package: system.id});
		const roleDefaults = source?.roleDefaults;
		if(roleDefaults && typeof roleDefaults === "object"){
			for(const [roleId, scope] of Object.entries(roleDefaults))
				this.addRole({id: roleId, defaults: scope}, {package: system.id});
		}
		//when DSN stored a copy, flag the package's own object too so its later setRoleDefaults calls reach the roles
		system._registered = true;
		if(source !== system && typeof source.setRoleDefaults === "function")
			source._registered = true;
	}

	//stores a shape bundle in the shape library.
	addDiceShape(bundle){
		const fail = (msg) => {
			console.error(`Dice So Nice | addDiceShape: ${msg}`);
			return false;
		};
		if(!bundle || typeof bundle !== "object")
			return fail("bundle must be an object");
		const name = bundle.name;
		if(typeof name !== "string" || !name.length)
			return fail("a shape needs a non-empty string name");
		if(DiceShapeLibrary.has(name))
			return fail(`"${name}" is already registered`);
		if(this.systems.get("standard").dice.has(name))
			return fail(`"${name}" collides with a registered die type - prefix the name with your module id`);
		if(bundle.type !== "ConvexPolyhedron")
			return fail(`"${name}": type must be "ConvexPolyhedron"`);
		if(!Array.isArray(bundle.vertices) || !Array.isArray(bundle.faces))
			return fail(`"${name}": vertices and faces must be arrays`);
		if(!Array.isArray(bundle.faceValues) || bundle.faceValues.length !== bundle.faces.length)
			return fail(`"${name}": faceValues length must match the face count`);
		if(!bundle.rotationCombinations || typeof bundle.rotationCombinations !== "object")
			return fail(`"${name}": rotationCombinations must be an object`);

		const definition = {
			type: "ConvexPolyhedron",
			vertices: bundle.vertices,
			faces: bundle.faces,
			skipLastFaceIndex: !!bundle.skipLastFaceIndex,
			faceValues: bundle.faceValues,
			rotationCombinations: bundle.rotationCombinations
		};
		for(const hint of ["mass", "inertia", "scaleModifier"]){
			if(bundle[hint] !== undefined)
				definition[hint] = bundle[hint];
		}
		DiceShapeLibrary.register(name, definition);
		return true;
	}

	//{type:"",labels:[],system:""}
	//Should have been called "addDicePresetFromModel" but ¯\_(ツ)_/¯
	addDicePreset(dice, shape = null){
		const customShapeDef = (shape && !DiceShapeLibrary.isBuiltin(shape)) ? DiceShapeLibrary.get(shape) : null;
		let model = this.systems.get("standard").dice.get(dice.type);
		let presetShape;
		if(customShapeDef){
			presetShape = shape;
			//a custom term has no standard model: borrow the standard die with the same face count for mass, scale and values
			if(!model){
				const faces = customShapeDef.faceValues.filter(v => v !== 0).length;
				model = this.systems.get("standard").dice.get("d" + faces) ?? this.systems.get("standard").dice.get("d6");
			}
		} else {
			if(!model || !model.internalAdd){
				if(!shape)
					shape = dice.type;
				model = this.systems.get("standard").dice.get(shape);
			}
			presetShape = model.shape;
		}
		if(customShapeDef && !dice.modelFile)
			DiceMeshLibrary.registerShape(presetShape, customShapeDef);
		let preset = new DicePreset(dice.type, presetShape);
		let denominator = dice.type.substring(1,dice.type.length);

		preset.term = isNaN(denominator) ? CONFIG.Dice.terms[denominator].name : "Die";
		
		preset.setLabels(dice.labels);
		preset.setModel(dice.modelFile);
		if(dice.values){
			if(dice.values.min == undefined)
				dice.values.min = 1;
			if(dice.values.max == undefined)
				dice.values.max = model.values.length;
			if(dice.values.step == undefined)
				dice.values.step = 1;
			preset.setValues(dice.values.min,dice.values.max,dice.values.step);
		} else {
			preset.values = model.values;
			preset.valueMap = model.valueMap;
		}
		if(dice.valueMap){
			preset.valueMap = dice.valueMap;
		}
	
		preset.mass = customShapeDef?.mass ?? model.mass;
		preset.scaleModifier = dice.scaleModifier ?? customShapeDef?.scaleModifier ?? 1;
		preset.scale = model.scale * preset.scaleModifier;
		preset.inertia = customShapeDef?.inertia ?? model.inertia;
		preset.system = dice.system;
		preset.font = dice.font;
		preset.fontScale = dice.fontScale || null;
		preset.fontOffset = dice.fontOffset ?? null;
		preset.outlineWidth = dice.outlineWidth ?? null;
		preset.labelInk = dice.labelInk ?? null;
		preset.colorset = dice.colorset || null;
		//If it overrides an existing model that isn't a numbered die, set a font scale to prevent undesired fontScale from previous model
		if(!customShapeDef && !preset.fontScale && !["d2","d4","d6","d8","d10","d12","d14","d16","d20","d24","d30","d100","d1000","d10000"].includes(dice.type) && this.systems.get("standard").dice.has(dice.type))
			preset.fontScale = DICE_SCALE[shape];
		
		if(dice.bumpMaps && dice.bumpMaps.length)
			preset.setBumpMaps(dice.bumpMaps);

		if(dice.emissiveMaps && dice.emissiveMaps.length)
			preset.setEmissiveMaps(dice.emissiveMaps);

		if (dice.backgrounds) {
			preset.setBackgrounds(dice.backgrounds);
		}
		if (dice.labelScale) {
			preset.labelScale = dice.labelScale;
		}

		if(dice.emissive)
			preset.emissive = dice.emissive;

		if(dice.emissiveIntensity)
			preset.emissiveIntensity = dice.emissiveIntensity;

		if(dice.atlas)
			preset.atlas = dice.atlas;

		this.register(preset);

		if(dice.font && !foundry.applications.settings.menus.FontConfig.getAvailableFonts().includes(dice.font)){
			this.fontLoadingPromises.push(foundry.applications.settings.menus.FontConfig.loadFont(dice.font,{editor:false,fonts:[]}));
		}
	}

	//Is called when trying to create a DicePreset by guessing its faces from the CONFIG entries
	internalAddDicePreset(diceobj){
		let shape = "d";
		let fakeShape = [3,5,7];
		if(fakeShape.includes(diceobj.faces))
			shape += (diceobj.faces*2);
		else
			shape += diceobj.faces;
		let type = "d" + diceobj.constructor.DENOMINATION;
		let model = this.systems.get("standard").dice.get(shape);
		let preset = new DicePreset(type, model.shape);
		preset.term = diceobj.constructor.name;
		let labels = [];
		for(let i = 1;i<= diceobj.faces;i++){
			labels.push(diceobj.getResultLabel({result:i}));
		}
		preset.setLabels(labels);
		preset.setValues(1,diceobj.faces);
		preset.mass = model.mass;
		preset.inertia = model.inertia;
		preset.scale = model.scale;
		preset.internalAdd = true;
		this.register(preset);
	}

	disposeCachedMaterials(type = null, keep = null){
		this._disposeMaterials((key, mat) => (type == null || key.startsWith(type)) && !keep?.has(mat), !keep);
	}

	disposeLibraryDie(id){
		this._disposeMaterials((key, mat) => mat.userData.materialData?.libraryDieId === id);
	}

	disposeStaleWorldDice(){
		const revisions = new Map(DiceLibrary.getWorldLibrary().map(die => [die.id, die.updatedAt || ""]));
		this._disposeMaterials((key, mat) => {
			const data = mat.userData.materialData;
			return data?.libraryDieOwner === DiceLibrary.WORLD_OWNER && revisions.get(data.libraryDieId) !== data.libraryDieUpdatedAt;
		});
	}

	touchBoardMaterials(materials){
		const cache = this.baseMaterialCache;
		const keys = [];
		for(const key of Object.keys(cache)){
			const mat = cache[key];
			if(!key.startsWith("board") || !materials.has(mat))
				continue;
			delete cache[key];
			cache[key] = mat;
			keys.push(key);
		}
		return keys;
	}

	trimBoardCache(roots){
		const used = new Set();
		for(const root of roots){
			root.traverse(object => {
				if(object.isMesh)
					[object.material].flat().forEach(material => used.add(material));
				for(const [look] of object.die?._ownMaterials() ?? [])
					used.add(look);
			});
		}
		const cache = this.baseMaterialCache;
		let rebuilt = false;
		for(const key of this.touchBoardMaterials(used))
			if(this.freedLooks.delete(key) && !this.userLook.has(key))
				rebuilt = true;
		if(rebuilt)
			this.extraLookSets++;
		const sets = Math.max(6, game.users.filter(user => user.active).length + 2) + this.extraLookSets;
		const spare = Object.keys(cache).filter(key => key.startsWith("board") && !used.has(cache[key]) && !this.userLook.has(key));
		const old = new Set(spare.slice(0, Math.max(0, spare.length - sets * DiceFactory.STANDARD_SET.length)));
		old.forEach(key => this.freedLooks.add(key));
		this._disposeMaterials(key => old.has(key));
	}

	_disposeMaterials(disposed, counted = true){
		for (const key in this.baseMaterialCache) {
			const mat = this.baseMaterialCache[key];
			if(!disposed(key, mat))
				continue;
			if(counted && key.startsWith("showcase"))
				this.showcaseDisposals++;
			DiceFactory._disposeTextures(mat);
			mat.dispose();
			delete this.baseMaterialCache[key];
		}
	}

	//frees the textures but does not dispose the materials: their shader programs stay until the caller disposes them
	takeCachedMaterials(type){
		const taken = [];
		for (const material in this.baseMaterialCache) {
			if(!material.startsWith(type))
				continue;
			const mat = this.baseMaterialCache[material];
			DiceFactory._disposeTextures(mat);
			taken.push(mat);
			delete this.baseMaterialCache[material];
		}
		return taken;
	}

	_settingOwners(appearance, materialData) {
		const owners = [[this.systems.get(appearance.system), appearance.systemSettings], [DiceLabelInk.inks.get(materialData.labelInk), materialData.labelInkSettings]];
		if(!foundry.utils.isEmpty(materialData.materialSettings))
			owners.push([DiceMaterial.materials.get(materialData.material), materialData.materialSettings]);
		for(const override of Object.values(materialData.perFaceOverrides ?? {}))
			owners.push([DiceLabelInk.inks.get(override.labelInk), null]);
		return owners;
	}

	_loadSettingPictures(owners) {
		const waits = new Set();
		for(const [owner, values] of owners) {
			for(const setting of owner?.settings ?? []) {
				const path = values?.[setting.id] ?? setting.defaultValue;
				if(setting.type == DiceSystem.SETTING_TYPE.FILE && setting.uniform && path && !DiceLibrary.getLoadedImage(path))
					waits.add(DiceFactory._pictureWait(path));
			}
		}
		waits.delete(true);
		return waits.size ? Promise.all(waits) : null;
	}

	static _pictureWait(path) {
		if(!DiceFactory._pictureWaits.has(path)) {
			const loaded = DiceLibrary.loadImage(path).catch(() => null);
			const wait = Promise.race([loaded, new Promise(resolve => setTimeout(resolve, 4500))]);
			DiceFactory._pictureWaits.set(path, wait.then(() => DiceFactory._pictureWaits.set(path, true)));
		}
		return DiceFactory._pictureWaits.get(path);
	}

	static _disposeTextures(mat){
		if(mat.map instanceof CanvasTexture)
			mat.map.dispose();
		if(mat.normalMap instanceof CanvasTexture || mat.normalMap?.isDataTexture)
			mat.normalMap.dispose();
		if(mat.emissiveMap instanceof CanvasTexture)
			mat.emissiveMap.dispose();
		if(mat.transmissionMap instanceof CanvasTexture)
			mat.transmissionMap.dispose();
		//chrome/iridescent reuse a height texture for metalnessMap, stored on userData
		if(mat.userData?.heightMap instanceof CanvasTexture)
			mat.userData.heightMap.dispose();
		ShaderUtils.freeSettingPictures(mat);
		mat.userData?.labelMap?.dispose();
		const detailNormalMap = mat.userData?.uniforms?.detailNormalMap?.value;
		if(detailNormalMap instanceof CanvasTexture || detailNormalMap?.isDataTexture)
			detailNormalMap.dispose();
	}

	//Stripped version from the Foundry Core library to avoid reloading fonts
	async _loadFonts(){
		const timeout = new Promise(resolve => setTimeout(resolve, 4500));
		const ready = Promise.all(this.fontLoadingPromises).then(() => document.fonts.ready);
		this.fontLoadingPromises = [];
		await Promise.race([ready, timeout]);
	}

	get(type) {
		return this.getPresetBySystem(type);
	}

	getPresetBySystem(type, system = "standard"){
		let model = this.systems.get("standard").dice.get(type);
		if(!model)
			return null;
		let diceobj = null;
		if(system != "standard"){
			if(this.systems.has(system)){
				//value-domain compatibility: same die type and same values count, shape may differ
				const candidate = this.systems.get(system).dice.get(type);
				diceobj = candidate && candidate.values.length == model.values.length ? candidate : null;
				if(!diceobj && !['Coin', 'FateDie', 'Die'].includes(model.term)){
					//If it doesn't exist and is not a core DiceTerm, we look for a compatible value domain
					if(!model.colorset)
						diceobj = this.systems.get(system).getDiceByShapeAndValues(model.shape, model.values);
					else
						diceobj = null;
				}
			}
		}

		if(!diceobj){
			diceobj = this.systems.get("standard").dice.get(type);
		}
		return diceobj;
	}

	//shared preset resolution for mesh and physics
	//ghost rolls fall back to the standard die so custom models never leak the appearance, and so does a preset whose files failed to load
	resolvePreset(type, appearance){
		let diceobj = this.getPresetBySystem(type, appearance.system);
		if(diceobj?.failed || (diceobj?.modelFile && appearance.isGhost))
			diceobj = this.getPresetBySystem(type, "standard");
		return diceobj;
	}

	resolveMesh(shape, appearance){
		return DiceMeshLibrary.get(shape, appearance.mesh ?? this.systems.get(appearance.system)?.mesh) ?? DiceMeshLibrary.defaultOf(shape);
	}

	packDie(type, system){
		const standard = this.getPresetBySystem(type, "standard");
		if(!standard)
			return null;
		const preset = this.getPresetBySystem(type, this.namedPack(type, system).system);
		const makes = system != "standard" && preset.system == system;
		const drawn = preset.failed ? standard : preset;
		const fields = new Set(drawn.modelFile ? [] : DiceFactory.REACH_FIELDS);
		if(preset.colorset){
			const theme = DiceColors.getColorSet(preset.colorset);
			for(const field of DiceFactory.REACH_FIELDS){
				const open = field == "labelInk" ? !DiceColors.themeInk(theme) : ["texture", "material", "font"].includes(field) && theme[field] == "custom";
				if(!open)
					fields.delete(field);
			}
		}
		if(drawn.font)
			fields.delete("font");
		if(drawn.labelInk)
			fields.delete("labelInk");
		//once loaded, a d4 has 0 in its row of empty labels
		const labels = [drawn.labels].flat(Infinity).filter(label => label != null && label !== "" && label !== 0);
		if(labels.length && labels.every(label => typeof label == "string" ? /\.(png|jpg|jpeg|gif|webp)$/i.test(label) : label.source instanceof HTMLImageElement))
			fields.delete("labelInk");
		if(drawn.outlineWidth != null)
			fields.delete("outlineWidth");
		const offered = makes || (this.meshPack(system) && !drawn.modelFile && !!DiceMeshLibrary.get(drawn.shape, this.systems.get(system).mesh));
		return {preset, makes, fixed: makes && !!(preset.modelFile || preset.colorset), fields, offered};
	}

	meshPack(system){
		const pack = this.systems.get(system);
		return !!pack?.mesh && !pack.dice.size;
	}

	lookFields(type, {system = "standard", libraryDieId = null, own = null} = {}){
		const pack = this.packDie(type, system);
		if(!pack || libraryDieId)
			return new Set();
		//a width of 0 is a width of the die's own
		const fields = new Set([...pack.fields].filter(field => (own?.[field] ?? "") === ""));
		if(!fields.has("colorset"))
			[...DiceFactory.COLOR_FIELDS, "outlineWidth"].forEach(field => fields.delete(field));
		return fields;
	}

	designerPack(system){
		const pack = this.systems.get(system);
		return !!pack && [...pack.dice.keys()].some(type => this.packDie(type, system)?.fixed);
	}

	packPictureDie(system){
		if(this.packDie("d20", system)?.makes)
			return "d20";
		let picked = null;
		for(const type of this.systems.get("standard").dice.keys()){
			if(this.packDie(type, system)?.makes && (!picked || this.get(type).values.length > this.get(picked).values.length))
				picked = type;
		}
		return picked ?? "d20";
	}

	//for a 3D model, the caller adds the uuid of each of its materials to the key
	materialKey(type, appearance, materialData = null) {
		const look = materialData ? materialData.cacheString : appearance.system;
		return type+look+this.systems.get(appearance.system).getCacheString(appearance.systemSettings);
	}

	async create(scopedTextureCache, type, appearance, diceLibrary = null, tileSize = null, materialData = null, physics = true) {
		let diceobj = this.resolvePreset(type, appearance);
		const onBoard = scopedTextureCache.type == "board" || scopedTextureCache.type == "persistent";
		let scopedScale = onBoard ? this.baseScale : this.showcaseScale;
		if(onBoard)
			tileSize ??= this.baseScale * scopedTextureCache.renderer.getPixelRatio() > DiceFactory.SMALL_FACES_MAX_SCALE ? 256 : 128;
		if (!diceobj) return null;

		//ensure the resolved preset is fully loaded. preloadPresets only covers presets
		//referenced in saved appearance - presets reached via options.appearance override
		//or damage type mapping never get loaded there, so their labels stay as URL strings
		//and createMaterial silently draws nothing.
		if(!diceobj.modelLoaded){
			if(diceobj.modelFile)
				await diceobj.loadModel(this.loaderGLTF);
			else
				await diceobj.loadTextures();
		}
		const asked = this.getPresetBySystem(type, appearance.system);
		if(asked?.failed && appearance.system != "standard"){
			appearance = {...appearance, system: "standard"};
			diceobj = this.resolvePreset(type, appearance);
			if(!diceobj.modelLoaded)
				await diceobj.loadTextures();
		}
		if(diceobj.failed && !diceobj.modelFile)
			throw new Error(`[Dice So Nice] The ${type} die could not be loaded`);
		let dicemesh;

		//standard geometry only serves the texture pipeline: model presets bring
		//their own mesh, and a registered shape has no standard geometry to build
		let geom = null, mesh = null;
		if(!diceobj.modelFile){
			mesh = this.resolveMesh(diceobj.shape, appearance);
			const geometryKey = diceobj.shape+mesh?.name+(mesh?.unit ? scopedScale*diceobj.scale : scopedScale);
			geom = this.geometries[geometryKey];
			if(!geom) {
				geom = await this.createGeometry(diceobj.shape, diceobj.scale, scopedScale, mesh);
				this.geometries[geometryKey] = geom;
			}
			if (!geom) return null;
		}

		// If we're on the board, we also create the shape in the physics worker
		if(onBoard && physics){
			//the worker has no shape data of its own: the full definition travels
			//with the message so a fresh worker after a rebuild knows every shape
			await this.physicsWorker.exec("createShape", {
				name: diceobj.shape,
				radius: diceobj.scale * scopedScale,
				definition: DiceShapeLibrary.getWorkerDefinition(diceobj.shape)
			});
		}

		if(diceobj.model){
			dicemesh = diceobj.model.scene.children[0].clone();
			dicemesh.userData.modelScale = (scopedScale / 100) * (diceobj.scaleModifier || 1);
			if(!dicemesh.geometry)
				dicemesh.geometry = {};
			if(diceobj.model.animations.length>0){
				dicemesh.mixer = new AnimationMixer(dicemesh);
				dicemesh.mixer.clipAction(diceobj.model.animations[0]).play();
			}

			//for each mesh, we need to clone the material, pass it to the system for optional processing and then cache it in the baseMaterialCache

			//first, we get all the different materials
			const materialList = new Set();
			dicemesh.traverse((child) => {
				if(child.isMesh) {
					materialList.add(child.material);
				}
			});

			const missing = [...materialList].some(uniqueMaterial => !this.baseMaterialCache[scopedTextureCache.type+this.materialKey(type, appearance)+uniqueMaterial.uuid]);
			const pictures = missing && this._loadSettingPictures([[this.systems.get(appearance.system), appearance.systemSettings]]);
			if(pictures) await pictures;

			//then we process each material or get the cached one
			for(let uniqueMaterial of materialList){
				let material;
				let baseMaterialCacheString = scopedTextureCache.type+this.materialKey(type, appearance)+uniqueMaterial.uuid;
				if(this.baseMaterialCache[baseMaterialCacheString]) {
					material = this.baseMaterialCache[baseMaterialCacheString];
				} else {
					material = uniqueMaterial.clone();
					ShaderUtils.addUniforms(material, this.systems.get(appearance.system));
					//a 3D model keeps the linear colors of its file, with and without realistic lighting
					ShaderUtils.addSettingUniforms(material, this.systems.get(appearance.system), appearance.systemSettings, true);
					material = this.systems.get(appearance.system).processMaterial(type, material, appearance);
					if(this.realisticLighting) ToksvigPass.applyTo(material, scopedTextureCache.renderer);
					if(this.realisticLighting && material.isMeshStandardMaterial && material.normalMap && material.metalness > 0)
						material.defines = { ...material.defines, DSN_RELIEF_REFLECTION: "" };
					material.onBeforeCompile = ShaderUtils.applyDiceSoNiceShader;
					material.userData.uniforms ??= {};
					material.userData.uniforms.dsnModelScale = { value: 1 };
					const systemProgramCacheKey = material.customProgramCacheKey;
					material.customProgramCacheKey = () => "dsnModelScale" + systemProgramCacheKey.call(material);

					if(!this.realisticLighting){
						material.envMap = scopedTextureCache.textureCube;
					}

					//finally, we cache the material
					this.baseMaterialCache[baseMaterialCacheString] = material;
				}
				material.userData.uniforms.dsnModelScale.value = dicemesh.userData.modelScale;

				//replace the original material with the processed based on the model material uuid
				dicemesh.traverse((child) => {
					if(child.isMesh) {
						if(child.material.uuid == uniqueMaterial.uuid){
							child.material = material;
						}
					}
				});
			}
		}else{
			const cacheKey = data => scopedTextureCache.type+(tileSize ?? "")+this.materialKey(type, appearance, data);
			//the material prepared for this die was disposed since, ex: its library die was saved. Its data can be outdated
			if(!materialData || !this.baseMaterialCache[cacheKey(materialData)])
				materialData = this.generateMaterialData(diceobj, appearance, diceLibrary);
			const pictures = !this.baseMaterialCache[cacheKey(materialData)] && this._loadSettingPictures(this._settingOwners(appearance, materialData));
			if(pictures) await pictures;

			let baseMaterialCacheString = cacheKey(materialData);
			let material;
			//dice of another scale share the cached material, so the last die made sets the size
			const dieSize = DicePreset.boundingSphere(geom).radius;
			if(this.baseMaterialCache[baseMaterialCacheString]){
				material = this.baseMaterialCache[baseMaterialCacheString];
				material.userData.uniforms.dsnDieSize.value = dieSize;
			}
			else {
				material = this.createMaterial(scopedTextureCache, baseMaterialCacheString, diceobj, materialData, tileSize);
				material.userData.uniforms ??= {};
				material.userData.uniforms.dsnDieSize = { value: dieSize };
				const registered = DiceMaterial.materials.get(material.userData.registeredMaterial);
				ShaderUtils.addUniforms(material, registered, this.systems.get(appearance.system));
				ShaderUtils.addSettingUniforms(material, registered, materialData.materialSettings, this.realisticLighting);
				ShaderUtils.addSettingUniforms(material, this.systems.get(appearance.system), appearance.systemSettings, this.realisticLighting);
				registered?._processMaterial(type, material, appearance);
				//send to the system for processing
				material = this.systems.get(appearance.system).processMaterial(type, material, appearance);
				material.onBeforeCompile = ShaderUtils.applyDiceSoNiceShader;
			}
			//outlines per face or per value of a d4 compile a program of their own, so only a die whose shader can call diceLabelOutline() gets them
			const outlines = material.userData.labelOutlines;
			if(outlines && material.defines?.[outlines] === undefined && (material.userData.inks?.some(id => DiceLabelInk.inks.get(id)._uses("diceLabelOutline"))
				|| DiceMaterial.materials.get(material.userData.registeredMaterial)?._registeredBeforeShaderCompileCallbacks.length
				|| this.systems.get(appearance.system)._registeredBeforeShaderCompileCallbacks.length
				|| Hooks.events.diceSoNiceShaderOnBeforeCompile?.length))
				material.defines = { ...material.defines, [outlines]: "" };
			//only an ink or an outline per face reads the face keys: the geometry gets them with the first such die
			if((material.defines?.DSN_INK_FACES !== undefined || material.defines?.DSN_LABEL_OUTLINE_FACES !== undefined) && !geom.getAttribute("dsnFaceKey"))
				geom.setAttribute("dsnFaceKey", new BufferAttribute(mesh.faceKeys(), 1));

			dicemesh = new Mesh(geom, material);
			//the geometry of a unit mesh already has the scaleModifier applied
			if(!mesh?.unit && diceobj.scaleModifier && diceobj.scaleModifier !== 1){
				const s = diceobj.scaleModifier;
				dicemesh.scale.set(s, s, s);
			}

			dicemesh.layers.enableAll();
		}

		dicemesh.result = null;
		dicemesh.shape = diceobj.shape;
		const that=dicemesh;
		dicemesh.getValue = async () => {
			const result = await this.physicsWorker.exec('getDiceValue', that.id);
			return result;
		};

		return dicemesh;
	}

	createMaterial(scopedTextureCache, baseMaterialCacheString, diceobj, materialData, tileSize = null) {
		if(this.baseMaterialCache[baseMaterialCacheString])
			return this.baseMaterialCache[baseMaterialCacheString];

		let labels = diceobj.labels;
		if (diceobj.shape == 'd4') {
			labels = diceobj.labels[0];
			//d4 per-value overrides: swap the a/b/c/d source refs across all triplets.
			//editor writes libraryDie.faces keyed by die value (1..4); for d4 value N maps
			//to source index N-1. we identity-match the source in each triplet slot and
			//substitute it so every vertex of that value gets the override.
			const sources = diceobj._d4Sources;
			const overrides = materialData.perFaceOverrides || {};
			const hasValueOverride = (ov) => ov && (ov.labelImageObj || ov.labelText !== undefined);
			const valueKeys = Object.keys(overrides).filter(k => /^[1-4]$/.test(k) && hasValueOverride(overrides[k]));
			if (sources?.labels && valueKeys.length > 0) {
				const newLabelSources = [...sources.labels];
				const newBumpSources = sources.bumps ? [...sources.bumps] : null;
				const newEmissiveSources = sources.emissiveMaps ? [...sources.emissiveMaps] : null;
				for (const key of valueKeys) {
					const idx = parseInt(key, 10) - 1;
					const ov = overrides[key];
					//images replace labels, bumps, and (optionally) emissives.
					//text-only overrides just replace the label - bumps/emissives keep their
					//original source so the font stroke is drawn from the same canvas path.
					if (ov.labelImageObj) {
						newLabelSources[idx] = ov.labelImageObj;
						if (newBumpSources) newBumpSources[idx] = ov.labelImageObj;
						if (newEmissiveSources && ov.emissive !== false) newEmissiveSources[idx] = ov.labelImageObj;
					} else if (ov.labelText !== undefined) {
						newLabelSources[idx] = ov.labelText;
					}
				}
				const swapTriplet = (triplet, origSources, newSources) => triplet.map(t => {
					const idx = origSources.indexOf(t);
					return idx >= 0 ? newSources[idx] : t;
				});
				const rebuildFaceEntry = (faceEntry, origSources, newSources) => [
					faceEntry[0], //background array (not per-value)
					faceEntry[1], //[0,0,0] placeholder
					swapTriplet(faceEntry[2], origSources, newSources),
					swapTriplet(faceEntry[3], origSources, newSources),
					swapTriplet(faceEntry[4], origSources, newSources),
					swapTriplet(faceEntry[5], origSources, newSources),
				];
				labels = rebuildFaceEntry(diceobj.labels[0], sources.labels, newLabelSources);
				materialData._d4SwappedBumps = newBumpSources ? rebuildFaceEntry(diceobj.bumps[0], sources.bumps, newBumpSources) : null;
				materialData._d4SwappedEmissives = newEmissiveSources ? rebuildFaceEntry(diceobj.emissiveMaps[0], sources.emissiveMaps, newEmissiveSources) : null;
			}
		}
		//If the texture is an array of texture (for random face texture), we look at the first element to determine the faces material and the edge texture
		let dice_texture = Array.isArray(materialData.texture) ? materialData.texture[0] : materialData.texture;

		const isHeritedFromShape = ["d3","d5","d7"].includes(diceobj.type) || (diceobj.type == "df"&&diceobj.shape == "d6");
		const layoutMesh = DiceMeshLibrary.get(diceobj.shape, materialData.mesh);
		const layout = layoutMesh.layout(labels.length, diceobj.values.length, isHeritedFromShape, tileSize ?? 256, diceobj.scale / diceobj.scaleModifier);

		var mat;
		const ownEmissive = diceobj.emissive && diceobj.emissive !== 0x000000;
		let materialSelected = this.material_options[materialData.material] ? this.material_options[materialData.material] : this.material_options["plastic"];
		if(!this.realisticLighting){
			delete materialSelected.roughnessMap;
		}
		if(materialSelected.registered && !materialSelected.fallback)
			this._addMaterialTextures(scopedTextureCache, materialSelected);
		const shownMaterial = materialSelected.fallback ?? materialData.material;
		switch(materialSelected.type){
			case "phong":
				mat = new MeshPhongMaterial(materialSelected.options);
				break;
			case "standard":
				mat = new MeshStandardMaterial(materialSelected.options);
				break;
			case "lambert":
				mat = new MeshLambertMaterial(materialSelected.options);
				break;
			case "physical":
				mat = new MeshPhysicalMaterial(materialSelected.options);
				break;
			default: //plastic
				mat = new MeshPhongMaterial(this.material_options.plastic.options);
		}
		if(materialSelected.scopedOptions){
			if(materialSelected.scopedOptions.envMap)
				mat.envMap = scopedTextureCache.textureCube;
			if(materialSelected.scopedOptions.roughnessMap)
				mat.roughnessMap = DicePainter.materialMap(scopedTextureCache, materialSelected.scopedOptions.roughnessMap, layout);
			if(materialSelected.scopedOptions.metalnessMap)
				mat.metalnessMap = DicePainter.materialMap(scopedTextureCache, materialSelected.scopedOptions.metalnessMap, layout);
			const materialNormalTex = DicePainter.materialMap(scopedTextureCache, materialSelected.scopedOptions.normalMap, layout);
			if(materialNormalTex) {
				mat.normalMap = materialNormalTex;
				mat.userData.hasMaterialNormalMap = true;
			}
		}
		let font = {
			"type":DiceFactory.labelFont(diceobj, materialData),
			"scale": diceobj.fontScale ? diceobj.fontScale:null
		};
		if(!font.scale){
			if(materialData.fontScale[diceobj.type])
				font.scale = materialData.fontScale[diceobj.type];
			else{
				font.scale = DICE_SCALE[diceobj.shape] ?? DICE_SCALE[diceobj.type] ?? 1;
			}	
		}
		//font.scale is made for the standard die of this type. We only keep the difference, in case the colorset has a bigger or smaller font
		if(layoutMesh.labelScale)
			font.scale *= layoutMesh.labelScale(labels) / (DICE_SCALE[diceobj.type] ?? 1);

		let canvas = document.createElement("canvas");
		let context = canvas.getContext("2d", {alpha: true});
		context.globalAlpha = 0;

		//the relief canvas also makes the masks of glass and chrome. With a relief off, the masks get their own canvas with the whole relief, so the labels stay opaque on glass
		const glassMask = this.advancedGlass && this.material_options[materialData.material]?.usesTransmissionMask;
		const metalMask = this.realisticLighting && ["chrome", "iridescent"].includes(shownMaterial);

		let canvasBump = this.realisticLighting || glassMask ? document.createElement("canvas") : null;
		let contextBump = canvasBump?.getContext("2d", {alpha: true}) ?? DicePainter.NOTHING;
		contextBump.globalAlpha = 0;

		let canvasEmissive = ownEmissive ? document.createElement("canvas") : null;
		let contextEmissive = canvasEmissive?.getContext("2d") ?? DicePainter.NOTHING;

		let canvasLabel = document.createElement("canvas");
		let contextLabel = canvasLabel.getContext("2d");

		if(layout.smooth || (layoutMesh.unit && !layout.packed))
			mat.flatShading = false;

		for(const used of [canvas, canvasBump, canvasEmissive, canvasLabel].filter(Boolean)){
			used.width = layout.width;
			used.height = layout.height;
		}

		let canvasMask = canvasBump;
		const relief = { base: contextBump, off: null };
		const flatFace = Object.values(materialData.perFaceOverrides ?? {}).some(override => override.textureRelief === false || override.labelRelief === false);
		//white is transparent in the glass mask, so a white picture would not be visible. We draw its shape in grey instead, like the numbers
		const pictureMask = (glassMask || metalMask) && Object.values(materialData.perFaceOverrides ?? {}).some(override => override.labelImageObj && !override.labelImageTint);
		if (pictureMask || (this.realisticLighting && (!(materialData.textureRelief && materialData.labelRelief) || flatFace))) {
			relief.off = DicePainter.NOTHING;
			if (glassMask || metalMask) {
				canvasMask = document.createElement("canvas");
				canvasMask.width = layout.width;
				canvasMask.height = layout.height;
				relief.off = canvasMask.getContext("2d", {alpha: true});
				relief.base = DicePainter.both(contextBump, relief.off);
			}
		}
		const reliefOf = (face, field) => !relief.off || face.look.faceMaterialData[field] ? relief.base : relief.off;
		//on d4 the editor stores overrides keyed by the click-reported die value, and the
		//glTF atlas UV maps tile N-1 onto the physical face whose click reports value N.
		//so shapeFace doubles as the lookup key directly - no faceValues translation needed.
		const resolveOverride = (labelIdx, shapeFace) => {
			let faceMaterialData = materialData;
			let faceFont = font;
			let faceLabels = labels;
			const lookupKey = String(shapeFace);
			if(materialData.perFaceOverrides && materialData.perFaceOverrides[lookupKey]) {
				const faceOverride = materialData.perFaceOverrides[lookupKey];
				faceMaterialData = foundry.utils.deepClone(materialData);
				//keep perFaceOverrides on the clone so the d4 triplet draw loop can do
				//per-vertex lookups below.
				faceMaterialData.perFaceOverrides = materialData.perFaceOverrides;
				if(diceobj.shape == 'd4') {
					//d4: only diceColor (background) / edge / texture are per-face.
					//label color, outline, font, text, image, and glow are per-label and
					//resolved per-vertex inside the d4 draw loop.
					if(faceOverride.background !== undefined) faceMaterialData.background = faceOverride.background;
					if(faceOverride.edge !== undefined) faceMaterialData.edge = faceOverride.edge;
					if(faceOverride.texture !== undefined) faceMaterialData.texture = faceOverride.texture;
				} else {
					foundry.utils.mergeObject(faceMaterialData, faceOverride, {overwrite: true});
					if(faceOverride.font) {
						faceFont = {type: faceOverride.font, scale: font.scale};
					}
					if(faceOverride.labelImageObj) {
						faceLabels = [...labels];
						faceLabels[labelIdx] = faceOverride.labelImageObj;
					} else if(faceOverride.labelText !== undefined) {
						faceLabels = [...labels];
						faceLabels[labelIdx] = faceOverride.labelText;
					}
				}
			}
			const size = diceobj.shape == 'd4' ? null : materialData.perFaceOverrides?.[lookupKey]?.fontScale || materialData.dieFontScale;
			if(size)
				faceFont = {...faceFont, scale: (faceFont.scale || font.scale) * (size / 100)};
			return { faceMaterialData, faceFont, faceLabels };
		};

		let rank = 0;
		const plan = layout.packed ? DicePainter.plan(materialData.mesh + diceobj.shape + layout.tileSize, layout) : null;
		const faces = layout.faces.map((face, i) => ({ ...face, ...plan?.faces[i], shapeFace: face.edge ? 0 : face.value ?? ++rank }));
		for (const face of faces) {
			let look;
			if (face.edge) {
				//if the texture is fully opaque, we do not use it for edge
				look = { faceMaterialData: materialData, faceFont: font, faceLabels: labels, texture: dice_texture.composite != "source-over" ? dice_texture : {name:"none"} };
			} else {
				look = resolveOverride(face.label, face.shapeFace);
				look.texture = look.faceMaterialData.texture || materialData.texture;
			}
			const data = look.faceMaterialData;
			look.backcolor = face.label > 0 ? data.background : data.edge != "" ? data.edge : data.background;
			look.drawn = look.faceLabels[face.label] !== undefined;
			if (look.drawn && Array.isArray(look.texture))
				look.texture = look.texture[Math.floor(Math.random() * look.texture.length)];
			face.look = look;
		}

		const labelsOf = face => this.createTextMaterial(context, reliefOf(face, "labelRelief"), contextEmissive, layout, face, diceobj, face.look.faceLabels, face.look.faceFont, face.look.faceMaterialData, contextLabel, pictureMask ? relief.off : null);
		const backgroundOf = face => this._paintBackground(context, reliefOf(face, "textureRelief"), contextEmissive, face, diceobj, face.look.faceLabels);
		if (layout.packed) {
			DicePainter.paint([context, relief.base, contextEmissive], layout, plan, faces, { colour: materialData.background, background: backgroundOf, labels: labelsOf, textureBump: face => reliefOf(face, "textureRelief") });
		} else {
			//on legacy, each tile is fully drawn before the next one: what an image draws past its tile stays under the tiles drawn after it. Changing the order changes the look of existing dice
			for (const face of faces.filter(face => face.look.drawn)) {
				this._paintTile(context, relief.base, contextEmissive, face, reliefOf(face, "textureRelief"));
				backgroundOf(face);
				labelsOf(face);
			}
		}


		//var img    = canvas.toDataURL("image/png");
		//document.write('<img src="'+img+'"/>');
		const bumpTexture = canvasBump ? new CanvasTexture(canvasBump) : null;
		if(bumpTexture){
			bumpTexture.flipY = false;
			if(!glassMask || canvasMask !== canvasBump){
				bumpTexture.generateMipmaps = false;
				bumpTexture.minFilter = LinearFilter;
			}
		}
		const labelTexture = new CanvasTexture(canvasLabel);
		labelTexture.flipY = false;
		labelTexture.generateMipmaps = false;
		labelTexture.minFilter = LinearFilter;
		//generate basetexture for caching
		if(!this.baseMaterialCache[baseMaterialCacheString]){
			let texture = new CanvasTexture(canvas);
			if(this.realisticLighting)
				texture.colorSpace = SRGBColorSpace;
			texture.flipY = false;
			mat.map = texture;
			mat.map.anisotropy = game.dice3d.box.anisotropy;

			if(this.realisticLighting){
				const sobelNormalMap = NormalMapPass.fromBump(scopedTextureCache.renderer, bumpTexture, labelTexture, layout.tileSize, this.normalMapStrength, game.dice3d.box.anisotropy);
				//phong and lambert materials have no roughness
				const nScale = Math.max(0.2, Math.min(1.0, (mat.roughness ?? 1) / 0.3));
				if(mat.userData.hasMaterialNormalMap) {
					mat.normalScale = new Vector2(nScale, nScale);
					mat.userData.uniforms = {
						detailNormalMap: { value: sobelNormalMap },
						detailNormalScale: { value: materialSelected.scopedOptions.detailNormalScale ?? 1.0 }
					};
					mat.customProgramCacheKey = () => "dsnDetailNormal";
				} else {
					mat.normalMap = sobelNormalMap;
					mat.normalScale = new Vector2(nScale, nScale);
				}
			} else {
				//not enumerable: clone() copies userData through JSON, and on a texture JSON makes an array of all its bytes
				Object.defineProperty(mat.userData, "labelMap", { value: NormalMapPass.labelField(scopedTextureCache.renderer, labelTexture, layout.tileSize, game.dice3d.box.anisotropy), writable: true, configurable: true });
			}
			if(this.realisticLighting || ownEmissive) {
				const emissiveMap = canvasEmissive ? new CanvasTexture(canvasEmissive) : null;
				if(emissiveMap) {
					if(this.realisticLighting)
						emissiveMap.colorSpace = SRGBColorSpace;
					emissiveMap.flipY = false;
					mat.emissiveMap = emissiveMap;
				}

				mat.emissiveIntensity = diceobj.emissiveIntensity ? diceobj.emissiveIntensity:1;
				mat.emissive = new Color(diceobj.emissive).convertLinearToSRGB();

				if(materialData.perFaceOverrides) {
					const baseHasEmissive = !!materialData.baseEmissive || materialData.baseInkGlow;
					const glowFaces = new Set();
					const shapeData = DiceShapeLibrary.get(diceobj.shape);
					const shapeFaceCount = shapeData ? shapeData.faceValues.filter(v => v !== 0).length : diceobj.values.length;
					for(const [fv, ov] of Object.entries(materialData.perFaceOverrides)) {
						if(ov.emissive) glowFaces.add(String(fv));
					}
					if(baseHasEmissive) {
						for(let f = 1; f <= shapeFaceCount; f++) {
							const fv = String(f);
							const ov = materialData.perFaceOverrides[fv];
							if(!ov || ov.emissive !== false) {
								glowFaces.add(fv);
							}
						}
					}
					//d4 per-vertex glow: inner loop already skipped contextEmissive for
					//non-glow vertices, so canvasEmissive is the selective glow map.
					const selective = glowFaces.size > 0 && (diceobj.shape == 'd4' || glowFaces.size < shapeFaceCount);
					if(selective && ownEmissive && diceobj.shape != 'd4') {
						let canvasGlow = document.createElement("canvas");
						canvasGlow.width = canvasEmissive.width;
						canvasGlow.height = canvasEmissive.height;
						let ctxGlow = canvasGlow.getContext("2d");
						ctxGlow.fillStyle = "#000000";
						ctxGlow.fillRect(0, 0, canvasGlow.width, canvasGlow.height);

						//the frames of a packed layout overlap, so we copy the islands
						for(const face of faces) {
							if(face.shapeFace && glowFaces.has(String(face.shapeFace))) {
								ctxGlow.save();
								DiceLayout.clip(ctxGlow, layout.packed ? face.fill : face.island);
								ctxGlow.drawImage(canvasEmissive, 0, 0);
								ctxGlow.restore();
							}
						}

						emissiveMap.image = canvasGlow;
					}
					if(selective) {
						mat.emissiveIntensity = materialData.baseEmissive ? (diceobj.emissiveIntensity || 1) : 0.7;
						if(ownEmissive) {
							mat.emissive = new Color(0xffffff);
							if(this.realisticLighting)
								mat.emissive.convertLinearToSRGB();
						}
					}
				}
			}
		}
		labelTexture.dispose();

		switch(shownMaterial){
			case "chrome":
			case "iridescent":
				if(metalMask) {
					let metalnessCanvas = document.createElement("canvas");
					metalnessCanvas.width = canvasBump.width;
					metalnessCanvas.height = canvasBump.height;
					let mCtx = metalnessCanvas.getContext("2d");
					const packedTex = scopedTextureCache[materialSelected.scopedOptions.metalnessMap];
					if(packedTex?.image) {
						const frame = scopedTextureCache._atlasFrames?.[materialSelected.scopedOptions.metalnessMap];
						if (layout.packed) {
							DicePainter.fillMaterialMap(mCtx, scopedTextureCache, materialSelected.scopedOptions.metalnessMap, layout);
						} else if (frame) {
							DicePainter.drawImage(mCtx, packedTex.image, frame.x, frame.y, frame.w, frame.h, 0, 0, metalnessCanvas.width, metalnessCanvas.height);
						} else {
							mCtx.drawImage(packedTex.image, 0, 0, metalnessCanvas.width, metalnessCanvas.height);
						}
					} else {
						mCtx.fillStyle = "#0000ff";
						mCtx.fillRect(0, 0, metalnessCanvas.width, metalnessCanvas.height);
					}
					mCtx.globalCompositeOperation = 'multiply';
					mCtx.drawImage(canvasMask, 0, 0);
					let heightMap = new CanvasTexture(metalnessCanvas);
					heightMap.flipY = false;
					mat.metalnessMap = heightMap;
					mat.userData.heightMap = heightMap;
				}
				break;
		}
		
		mat.opacity = 1;
		mat.transparent = true;
		mat.depthTest = true;
		mat.needUpdate = true;
		mat.userData.materialData = materialData;
		//faceBend is the tilt in degrees at the middle of an edge of a d6 face
		//the face of a coin is too far from its centre for its thickness, it would become a cone
		if(materialSelected.faceBend && diceobj.shape != "d2")
			mat.defines = { ...mat.defines, DSN_FACE_BEND: (Math.tan(materialSelected.faceBend * Math.PI / 180) * Math.SQRT2).toFixed(6) };
		this._applyInk(mat, materialData, faces, scopedTextureCache, diceobj.shape == 'd4', ownEmissive);
		if(materialSelected.registered && !materialSelected.fallback)
			mat.userData.registeredMaterial = materialSelected.registered;
		this._applyLabelOutline(mat, materialData, faces, layout, diceobj.shape == 'd4');
		const metal = ["metal", "chrome", "iridescent"].includes(shownMaterial) || (mat.userData.registeredMaterial && mat.metalness > 0) || mat.userData.inks?.some(id => DiceLabelInk.inks.get(id)._uses("metalness"));
		if(this.realisticLighting && mat.isMeshStandardMaterial && metal)
			mat.defines = { ...mat.defines, DSN_RELIEF_REFLECTION: "" };

		if(glassMask) {
			let maskTexture = bumpTexture;
			if(canvasMask !== canvasBump) {
				bumpTexture.dispose();
				maskTexture = new CanvasTexture(canvasMask);
				maskTexture.flipY = false;
			}
			mat.transmissionMap = maskTexture;
			mat.transparent = false;
			mat.userData.advancedGlassMask = true;
		} else
			bumpTexture?.dispose();

		if(this.advancedGlass && shownMaterial === 'resin') {
			let resinColor = new Color(materialData.background);
			if(resinColor.getHSL({}).l < 0.05) {
				resinColor = new Color(0.95, 0.95, 1.0);
			}
			mat.attenuationColor = resinColor;
		}

		mat.onBeforeCompile = ShaderUtils.applyDiceSoNiceShader;

		// deprecated shader hook
		Hooks.callAll("diceSoNiceOnMaterialReady", mat, baseMaterialCacheString);

		this.baseMaterialCache[baseMaterialCacheString] = mat;
		return mat;
	}
	
	_applyInk(mat, materialData, faces, scopedTextureCache, d4, ownEmissive) {
		//slot 0 draws the numbers as the material does. Up to three other inks get a slot, the faces of another ink are drawn as slot 0
		const materialInk = this.materialInk(materialData.material);
		//the ink of a slot, 1 if its numbers glow, 1 for a picture
		const slots = [[null, 0, 0]];
		const slotOf = new Map();
		//a lambert material has no highlight: only the color of an ink shows on it, and its glow without realistic lighting
		const drawn = (ink, glow) => mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || (mat.isMeshLambertMaterial && (ink._uses("color", "diceInkLight") || (glow && !this.realisticLighting && ink._uses("glow"))));
		const slot = (id, glow, picture = false) => {
			if(picture == "pack") return 0;
			glow = glow && !ownEmissive;
			const key = id + (glow ? "|glow" : "") + (picture ? "|picture" : "");
			if(!slotOf.has(key)) {
				let ink = id == materialInk ? null : DiceLabelInk.inks.get(id);
				//a picture keeps its look, only the clear coat and the glow of its ink show on it
				if(!ink?.shader || !drawn(ink, glow) || (picture && !ink._uses("clearcoat", "glow")))
					ink = null;
				const free = (glow || ink) && slots.length < 4;
				if(free)
					slots.push([ink, glow ? 1 : 0, picture ? 1 : 0]);
				slotOf.set(key, free ? slots.length - 1 : 0);
			}
			return slotOf.get(key);
		};
		const baseGlows = !!materialData.baseEmissive;
		const glowing = override => override?.emissive === true
			|| (override?.emissive !== false && !!DiceLabelInk.inks.get(override?.labelInk)?.glow)
			|| ((materialData.emissiveLabels || baseGlows) && !(override?.emissive === false && (materialData.baseInkGlow || baseGlows)));
		const dieGlows = materialData.emissiveLabels || baseGlows;
		const isPicture = label => label?.source instanceof HTMLImageElement;
		const pictureOf = face => {
			if(materialData.isGhost) return false;
			const own = !d4 && materialData.perFaceOverrides?.[face.shapeFace];
			if(own?.labelImageObj) return own.labelImageTint ? false : "own";
			const label = face.look.faceLabels?.[face.label];
			return (Array.isArray(label) ? label.length > 0 && label.every(isPicture) : isPicture(label)) ? "pack" : false;
		};
		const labelled = faces.filter(face => !face.edge && face.look.faceLabels?.[face.label] !== undefined);
		const packPictures = labelled.length > 0 && labelled.every(face => pictureOf(face) == "pack");
		const die = slot(materialData.labelInk, dieGlows, packPictures ? "pack" : false);
		//a d4 face with three pictures would be handled like a face of a dice pack, and those never get an ink
		const byCorner = d4 && Object.values(materialData.perFaceOverrides ?? {}).some(override => override.labelImageTint);
		const keys = new Array(32).fill(die);
		for(const face of faces) {
			if(!face.edge && face.key < keys.length && !byCorner)
				keys[face.key] = slot(face.look.faceMaterialData.labelInk, d4 ? dieGlows : glowing(materialData.perFaceOverrides?.[face.shapeFace]), pictureOf(face));
		}
		const perFace = keys.some(key => key !== die);
		//a face of a d4 contains three values, so their inks go by the corner of the die each label is drawn by
		const corners = d4 ? [1, 2, 3, 4].map(value => {
			const override = materialData.perFaceOverrides?.[value];
			return slot(override?.labelInk ?? materialData.labelInk, glowing(override), override?.labelImageTint ? false : packPictures ? "pack" : !materialData.isGhost && override?.labelImageObj ? "own" : false);
		}) : [];
		const perCorner = corners.some(corner => corner !== die);
		const used = perFace || perCorner ? [0, 1, 2, 3].filter(i => slots[i]) : [die];
		const glow = used.some(i => slots[i][1]);
		const inks = [...new Set(used.map(i => slots[i][0]).filter(Boolean))].sort((a, b) => a.id.localeCompare(b.id));
		if(!glow && !inks.length)
			return;
		mat.defines = { ...mat.defines, DSN_INK: "" };
		mat.userData.uniforms ??= {};
		if(glow) {
			mat.defines.DSN_INK_GLOW = "";
			//the glow pass is only done while a die has an emissive color or a material marked as glowing
			mat.userData.glow = true;
		}
		if(inks.length) {
			mat.userData.inks = inks.map(ink => ink.id);
			//three.js doesn't know the code of the inks, and the defines are in its program key
			mat.defines.DSN_INK_SET = DiceSystem.generateHash(inks.map(ink => ink.shader).join());
			ShaderUtils.addUniforms(mat, ...inks);
			for(const ink of inks)
				ShaderUtils.addSettingUniforms(mat, ink, ink.id == materialData.labelInk ? materialData.labelInkSettings : null, this.realisticLighting);
			if(inks.some(ink => ink.animated))
				mat.userData.animated = true;
		}
		const values = i => {
			const [ink, glows, picture] = slots[i] ?? slots[0];
			return new Vector4(ink ? inks.indexOf(ink) + 1 : 0, glows, picture, 0);
		};
		if(perFace || perCorner)
			mat.userData.uniforms.dsnInkSlots = { value: [0, 1, 2, 3].map(values) };
		if(perFace) {
			mat.defines.DSN_INK_FACES = "";
			mat.userData.uniforms.dsnInkFaces = { value: [0, 4, 8, 12, 16, 20, 24, 28].map(i => new Vector4(...keys.slice(i, i + 4))) };
		} else if(perCorner) {
			mat.defines.DSN_INK_CORNERS = "";
			mat.userData.uniforms.dsnInkCorners = { value: new Vector4(...corners) };
		} else
			mat.userData.uniforms.dsnInk = { value: values(die) };
		//three.js puts the clear coat in the program only when the material has one. With the define alone its uniform stays at 0, so the die keeps no coat outside the numbers
		if(inks.some(ink => ink._uses("clearcoat")) && mat.isMeshPhysicalMaterial && !(mat.clearcoat > 0))
			mat.defines.USE_CLEARCOAT = "";
		//a metal on phong reflects the scene cube. We can't set it as its envMap because three.js would no longer light the die with the scene environment
		if(inks.some(ink => ink._uses("metalness")) && mat.isMeshPhongMaterial && !mat.envMap && scopedTextureCache.textureCube?.isCubeTexture && !scopedTextureCache.textureCube.isPMREMTexture) {
			mat.defines.DSN_INK_CUBE = "";
			mat.userData.uniforms.dsnInkCube = { value: scopedTextureCache.textureCube };
		}
	}

	//diceLabelOutline() is diceLabel() plus the half width of the outline stroke, in units of the label field
	_applyLabelOutline(mat, materialData, faces, layout, d4) {
		const labelled = faces.filter(face => !face.edge && face.look.faceLabels?.[face.label] !== undefined);
		if(!labelled.length)
			return;
		const band = NormalMapPass._band(layout.tileSize);
		const size = labelled.reduce((sum, face) => sum + Math.sqrt(face.frame[2] * face.frame[3]), 0) / labelled.length * layout.labelFactor;
		//the field reads -1 everywhere past its band, so a wider outline stops one texel inside it
		const offset = (outline, back, width) => outline != "none" && outline != back && width > 0 ? Math.min(2.5 * width * size / 256 / band, 1 - 1 / band) : 0;
		const isPicture = label => !materialData.isGhost && label?.source instanceof HTMLImageElement;
		const die = offset(materialData.outline, materialData.background, materialData.outlineWidth ?? 1);
		const keys = new Array(32).fill(die);
		let values;
		if(d4) {
			const pictures = labelled.every(face => [face.look.faceLabels[face.label]].flat().every(isPicture));
			values = [1, 2, 3, 4].map(value => {
				const override = materialData.perFaceOverrides?.[value];
				return pictures || (!materialData.isGhost && override?.labelImageObj) ? 0 : offset(override?.outline ?? materialData.outline, materialData.background, override?.outlineWidth ?? materialData.outlineWidth ?? 1);
			});
		} else {
			values = labelled.map(face => {
				const data = face.look.faceMaterialData;
				const value = isPicture(face.look.faceLabels[face.label]) ? 0 : offset(data.outline, face.look.backcolor, data.outlineWidth ?? 1);
				if(face.key < keys.length)
					keys[face.key] = value;
				return value;
			});
		}
		const differ = values.some(value => value !== values[0]);
		const value = differ ? die : values[0];
		if(value) {
			mat.userData.uniforms ??= {};
			mat.userData.uniforms.dsnLabelOutline = { value };
		}
		if(!differ)
			return;
		mat.userData.uniforms ??= {};
		if(d4) {
			mat.userData.labelOutlines = "DSN_LABEL_OUTLINE_CORNERS";
			mat.userData.uniforms.dsnLabelOutlineCorners = { value: new Vector4(...values) };
		} else {
			mat.userData.labelOutlines = "DSN_LABEL_OUTLINE_FACES";
			mat.userData.uniforms.dsnLabelOutlineFaces = { value: [0, 4, 8, 12, 16, 20, 24, 28].map(i => new Vector4(...keys.slice(i, i + 4))) };
		}
	}

	applyCompositeDrawImage(ctx, img, frame, dx, dy, dw, dh, mode, color) {
		if (!mode || mode === 'source-over') {
			DicePainter.drawImage(ctx, img, frame.x, frame.y, frame.w, frame.h, dx, dy, dw, dh);
			return;
		}
		if (mode === 'hueshift') {
			const hsl = DiceColors.hexToHSL(color);
			const saturate = 0.5 + hsl.s * 1.5;
			const brightness = 0.5 + hsl.l;
			ctx.save();
			ctx.filter = `hue-rotate(${hsl.h}deg) saturate(${saturate}) brightness(${brightness})`;
			DicePainter.drawImage(ctx, img, frame.x, frame.y, frame.w, frame.h, dx, dy, dw, dh);
			ctx.restore();
			return;
		}
		if (ctx === DicePainter.NOTHING) return;
		const m = ctx.getTransform();
		const ow = Math.ceil(dw * Math.hypot(m.a, m.b)), oh = Math.ceil(dh * Math.hypot(m.c, m.d));
		const off = DicePainter._canvas(ow, oh);
		DicePainter.drawImage(off, img, frame.x, frame.y, frame.w, frame.h, 0, 0, ow, oh);
		if (mode === 'multiply') {
			off.globalCompositeOperation = 'multiply';
			off.fillStyle = color;
			off.fillRect(0, 0, ow, oh);
			off.globalCompositeOperation = 'destination-in';
			DicePainter.drawImage(off, img, frame.x, frame.y, frame.w, frame.h, 0, 0, ow, oh);
		} else if (mode === 'tint') {
			off.globalCompositeOperation = 'source-atop';
			off.fillStyle = color;
			off.fillRect(0, 0, ow, oh);
		}
		ctx.drawImage(off.canvas, 0, 0, ow, oh, dx, dy, dw, dh);
	}

	_paintTile(context, contextBump, contextEmissive, face, textureBump) {
		const { texture, backcolor } = face.look;
		const contexts = [context, contextBump, contextEmissive];
		for (const ctx of contexts) {
			ctx.save();
			DiceLayout.clip(ctx, face.island);
		}
		context.fillStyle = backcolor;
		context.fillRect(...face.frame);
		contextBump.fillStyle = "#FFFFFF";
		contextBump.fillRect(...face.frame);
		contextEmissive.fillStyle = "#000000";
		contextEmissive.fillRect(...face.frame);
		if (DicePainter.textured(texture)) {
			DicePainter.texture(context, texture, face, false);
			if (texture.bump != '')
				DicePainter.picture(textureBump, texture.bump, face, false);
		}
		for (const ctx of contexts)
			ctx.restore();
	}

	_paintBackground(context, contextBump, contextEmissive, face, diceobj, labels) {
		const d4 = diceobj.shape == 'd4';
		const edgeOffset = (d4 ? labels.length : diceobj.labels.length) - diceobj.values.length;
		if (face.label < edgeOffset)
			return;
		const faceIndex = face.label - edgeOffset;
		const of = list => d4 ? list[0]?.[0]?.[faceIndex] : list[0]?.[faceIndex];
		const bkgBump = of(diceobj.bumps);
		const bkgLabel = of(diceobj.labels);
		const bkgEmissive = of(diceobj.emissiveMaps);
		const [x, y, w, h] = face.frame;
		const contexts = [context, contextBump, contextEmissive];
		for (const ctx of contexts) {
			ctx.save();
			DiceLayout.clip(ctx, face.island);
		}
		if (bkgBump && bkgBump.source instanceof HTMLImageElement) {
			DicePainter.drawImage(contextBump, bkgBump.source, bkgBump.frame.x, bkgBump.frame.y, bkgBump.frame.w, bkgBump.frame.h, x, y, w, h);
		}
		const pictured = bkgLabel && bkgLabel.source instanceof HTMLImageElement;
		if (pictured) {
			this.applyCompositeDrawImage(context, bkgLabel.source, bkgLabel.frame, x, y, w, h, face.look.faceMaterialData.backgroundComposite, face.look.backcolor);
		}
		if (bkgEmissive && bkgEmissive.source instanceof HTMLImageElement) {
			DicePainter.drawImage(contextEmissive, bkgEmissive.source, bkgEmissive.frame.x, bkgEmissive.frame.y, bkgEmissive.frame.w, bkgEmissive.frame.h, x, y, w, h);
		}
		for (const ctx of contexts)
			ctx.restore();
		return pictured;
	}

	static labelFont(diceobj, materialData) {
		return diceobj.font || materialData.font;
	}

	//fontOffset is made for a specific font, so we ignore it if the die uses another one
	static themeOffset(labelFont, font, appearance, colorsetData) {
		return (labelFont === font ? appearance.fontOffset : null) ?? (labelFont === colorsetData.font ? colorsetData.fontOffset : null);
	}

	//the font size is in pt but the canvas is in pixels (1pt = 4/3px)
	static offsetInPixels(offset, fontSize) {
		return offset * fontSize * 4 / 3;
	}

	createTextMaterial(context, contextBump, contextEmissive, layout, face, diceobj, labels, font, materialData, contextLabel = DicePainter.NOTHING, contextMask = null) {
		const index = face.label;
		if (labels[index] === undefined) return null;

		const contexts = [context, contextBump, contextEmissive, contextLabel];
		const ts = layout.tileSize;
		const [x, y, w, h] = layout.packed ? [0, 0, ts, ts] : face.frame;
		//canvas shadows ignore the transform: we scale the offset and the blur manually
		let shadowScale = [1, 1];
		if (layout.packed) {
			const [fx, fy, fw, fh] = face.frame;
			const f = layout.labelFactor;
			shadowScale = [fw / ts * f, fh / ts * f];
			for (const ctx of contexts) {
				ctx.save();
				DiceLayout.clip(ctx, face.island);
				ctx.transform(shadowScale[0], 0, 0, shadowScale[1], fx + fw * (1 - f) / 2, fy + fh * (1 - f) / 2);
			}
		}
		const tileScale = h / 256;
		const buildFontStr = (size, type) => (type === DiceFactory.FA_PRO_FAMILY ? '900 ' : '') + size + 'pt ' + type;

		let forecolor = materialData.foreground;
		let outlinecolor = materialData.outline;
		let backcolor = face.look.backcolor;
		const outlineWidth = materialData.outlineWidth ?? 1;
		//a canvas ignores a lineWidth of 0 and would stroke with the previous one
		const outlined = outlinecolor != 'none' && outlinecolor != backcolor && outlineWidth > 0;

		let text = labels[index];
		let bump = diceobj.bumps[index];
		if (diceobj.shape == 'd4') {
			bump = (materialData._d4SwappedBumps || diceobj.bumps?.[0])?.[index];
		}
		let emissive = (diceobj.shape == 'd4' && materialData._d4SwappedEmissives)
			? materialData._d4SwappedEmissives[index]
			: diceobj.emissiveMaps[index];
		let isTexture = false;
		let margin = 1.0;

		// create text
		context.globalCompositeOperation = 'source-over';
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.lineJoin = "round";

		contextBump.textAlign = "center";
		contextBump.textBaseline = "middle";
		contextBump.lineJoin = "round";

		contextEmissive.textAlign = "center";
		contextEmissive.textBaseline = "middle";
		contextEmissive.lineJoin = "round";

		contextLabel.textAlign = "center";
		contextLabel.textBaseline = "middle";
		contextLabel.fillStyle = "#FFFFFF";
		
		if (diceobj.shape !== 'd4') {
			if(materialData.isGhost && labels[index] != "")
				text = "?";

			//custom texture face
			if(text.source instanceof HTMLImageElement){
				isTexture = true;
				//per-face override: use custom image for bump and emissive too
				if(materialData.labelImageObj) {
					bump = text;
					emissive = materialData.emissive !== false ? text : null;
				}
				//label image with scale, flip and vertical position
				if(materialData.labelImageScale !== undefined) {
					const scale = (materialData.labelImageScale ?? 100) / 100;
					const flip = materialData.labelImageFlip || false;
					const vpos = (materialData.labelImagePosition ?? 50) / 100;
					const drawWidth = w * scale;
					const drawHeight = h * scale;
					const dx = x + (w - drawWidth) / 2;
					//vpos 0=shifted up, 0.5=centered, 1=shifted down
					const maxOffset = h / 2;
					const dy = y + (h - drawHeight) / 2 + (vpos - 0.5) * 2 * maxOffset;
					const drawImg = (ctx, src, compositeMode, compositeColor) => {
						ctx.save();
						DiceLayout.clip(ctx, face.island);
						if(flip) {
							ctx.translate(0, y + h);
							ctx.scale(1, -1);
							if (compositeMode) {
								this.applyCompositeDrawImage(ctx, src.source, src.frame, dx, y + h - dy - drawHeight, drawWidth, drawHeight, compositeMode, compositeColor);
							} else {
								DicePainter.drawImage(ctx, src.source, src.frame.x, src.frame.y, src.frame.w, src.frame.h,
									dx, y + h - dy - drawHeight, drawWidth, drawHeight);
							}
						} else {
							if (compositeMode) {
								this.applyCompositeDrawImage(ctx, src.source, src.frame, dx, dy, drawWidth, drawHeight, compositeMode, compositeColor);
							} else {
								DicePainter.drawImage(ctx, src.source, src.frame.x, src.frame.y, src.frame.w, src.frame.h,
									dx, dy, drawWidth, drawHeight);
							}
						}
						ctx.restore();
					};
					const tint = materialData.labelImageTint ? "tint" : null;
					drawImg(context, text, tint ?? materialData.labelComposite, forecolor);
					if(bump) drawImg(contextBump, bump, tint, "#555555");
					if(contextMask && !tint) drawImg(contextMask, text, "tint", "#555555");
					if(emissive) drawImg(contextEmissive, emissive, tint, "#999999");
					drawImg(contextLabel, text);
				} else if (diceobj.labelScale) {
					//preset-level opt-in scaling for custom presets registered via addDicePreset
					const textureWidth = w * diceobj.labelScale;
					const textureHeight = h * diceobj.labelScale;
					const dx = x + w/2 - textureWidth/2;
					const dy = y + h/2 - textureHeight/2;
					this.applyCompositeDrawImage(context, text.source, text.frame, dx, dy, textureWidth, textureHeight, materialData.labelComposite, forecolor);
					if(bump)
						DicePainter.drawImage(contextBump, bump.source, bump.frame.x, bump.frame.y, bump.frame.w, bump.frame.h, dx, dy, textureWidth, textureHeight);
					if(emissive)
						DicePainter.drawImage(contextEmissive, emissive.source, emissive.frame.x, emissive.frame.y, emissive.frame.w, emissive.frame.h, dx, dy, textureWidth, textureHeight);
					DicePainter.drawImage(contextLabel, text.source, text.frame.x, text.frame.y, text.frame.w, text.frame.h, dx, dy, textureWidth, textureHeight);
				} else {
					this.applyCompositeDrawImage(context, text.source, text.frame, x, y, w, h, materialData.labelComposite, forecolor);
					if(bump)
						DicePainter.drawImage(contextBump, bump.source, bump.frame.x, bump.frame.y, bump.frame.w, bump.frame.h,x,y,w,h);
					if(emissive)
						DicePainter.drawImage(contextEmissive, emissive.source, emissive.frame.x, emissive.frame.y, emissive.frame.w, emissive.frame.h,x,y,w,h);
					DicePainter.drawImage(contextLabel, text.source, text.frame.x, text.frame.y, text.frame.w, text.frame.h,x,y,w,h);
				}
			}
			else{
				//clip text to face tile so it doesn't bleed into neighbours
				context.save();
				DiceLayout.clip(context, face.island);
				contextBump.save();
				DiceLayout.clip(contextBump, face.island);
				contextEmissive.save();
				DiceLayout.clip(contextEmissive, face.island);
				contextLabel.save();
				DiceLayout.clip(contextLabel, face.island);

				//faux-engraved look: shadow only affects fillText/strokeText on the bump canvas
				contextBump.shadowColor = "#000000";
				contextBump.shadowOffsetX = tileScale * shadowScale[0];
				contextBump.shadowOffsetY = tileScale * shadowScale[1];
				contextBump.shadowBlur = 3 * tileScale * (shadowScale[0] + shadowScale[1]) / 2;

				let fontsize = h / (1 + 2 * margin);
				let textstarty = h * layout.metrics.textY;
				let textstartx = (w / 2);

				if(font.scale)
					fontsize *= font.scale;

				let fontStr = buildFontStr(fontsize, font.type);
				context.font = fontStr;
				contextBump.font = fontStr;
				contextEmissive.font = fontStr;
				contextLabel.font = fontStr;

				var lineHeight = fontsize;

				let textlines = text.split?.("\n") ?? [];

				if (textlines.length > 1) {
					fontsize = fontsize / textlines.length;
					fontStr = buildFontStr(fontsize, font.type);
					context.font = fontStr;
					contextBump.font = fontStr;
					contextEmissive.font = fontStr;
					contextLabel.font = fontStr;

					//to find the correct text height for every possible fonts, we have no choice but to use the great (and complex) pixi method
					//First we create a PIXI.TextStyle object, to pass later to the measure method
					let pixiStyle = new PIXI.TextStyle({
						fontFamily: font.type,
						fontSize: fontsize,
						stroke: "#0000FF",
						strokeThickness: outlined ? 1:0
					});
					//Then we call the PIXI measureText method
					let textMetrics = PIXI.TextMetrics.measureText(textlines.join(""),pixiStyle);

					lineHeight = textMetrics.lineHeight;
					if(textlines[0]!=""){
						textstarty -= (lineHeight * textlines.length) / 2;
						textstarty = textstarty * layout.metrics.multilineY;
					}
					else
						textlines.shift();
				}
				textstarty += DiceFactory.offsetInPixels(materialData.fontOffset, fontsize);

				for(let i = 0, l = textlines.length; i < l; i++){
					let textline = textlines[i].trim();

					// attempt to outline the text with a meaningful color
					if (outlined) {
						context.strokeStyle = outlinecolor;
						context.lineWidth = 5 * tileScale * outlineWidth;
						context.strokeText(textlines[i], textstartx+x, textstarty+y);

						contextBump.strokeStyle = "#555555";
						contextBump.lineWidth = 5 * tileScale * outlineWidth;
						contextBump.strokeText(textlines[i], textstartx+x, textstarty+y);

						contextEmissive.strokeStyle = "#999999";
						contextEmissive.lineWidth = 5 * tileScale * outlineWidth;
						contextEmissive.strokeText(textlines[i], textstartx+x, textstarty+y);

						if (textline == '6' || textline == '9') {
							context.strokeText('  .', textstartx+x, textstarty+y);
							contextBump.strokeText('  .', textstartx+x, textstarty+y);
							contextEmissive.strokeText('  .', textstartx+x, textstarty+y);
						}
					}

					context.fillStyle = forecolor;
					context.fillText(textlines[i], textstartx+x, textstarty+y);

					contextBump.fillStyle = "#555555";
					contextBump.fillText(textlines[i], textstartx+x, textstarty+y);

					contextEmissive.fillStyle = "#999999";
					contextEmissive.fillText(textlines[i], textstartx+x, textstarty+y);
					contextLabel.fillText(textlines[i], textstartx+x, textstarty+y);

					if (textline == '6' || textline == '9') {
						context.fillText('  .', textstartx+x, textstarty+y);
						contextBump.fillText('  .', textstartx+x, textstarty+y);
						contextEmissive.fillText('  .', textstartx+x, textstarty+y);
						contextLabel.fillText('  .', textstartx+x, textstarty+y);
					}
					textstarty += (lineHeight * 1.5);
				}
				context.restore();
				contextBump.restore();
				contextEmissive.restore();
				contextLabel.restore();
			}

		} else {

			var hw = (w / 2);
			var hh = (h / 2);
			const baseFontSize = (h / 128 * 24);
			let fontsize = baseFontSize;
			if(font.scale)
				fontsize *= font.scale;
			const baseFontStr = buildFontStr(fontsize, font.type);
			context.font = baseFontStr;
			contextBump.font = baseFontStr;
			contextEmissive.font = baseFontStr;
			contextLabel.font = baseFontStr;

			//d4 triplet → original vertex values. shared constant imported from DicePreset
			//so the row 0 layout used there and the value lookup used here cannot drift.
			const d4ShapeFace = diceobj.shape == 'd4' ? (index - 1) : 0;
			const d4VertexValues = diceobj.shape == 'd4' ? D4_TRIPLET_VALUES[d4ShapeFace - 1] : null;
			const d4Overrides = diceobj.shape == 'd4' ? (materialData.perFaceOverrides || null) : null;
			//glow control only kicks in when emissive is explicitly set per value or a base
			//glow is on - otherwise default #999999 emissive rendering applies to all vertices.
			const d4GlowControl = d4Overrides && (
				!!materialData.baseEmissive || materialData.baseInkGlow ||
				Object.values(d4Overrides).some(ov => ov?.emissive !== undefined)
			);
			const isD4VertexGlowing = (vertexValue) => {
				const ov = d4Overrides?.[String(vertexValue)];
				if (ov?.emissive === true) return true;
				if (ov?.emissive === false) return false;
				return !!materialData.baseEmissive || materialData.baseInkGlow;
			};

			//clip d4 face tile so vertex labels don't bleed into neighbours
			context.save();
			DiceLayout.clip(context, face.island);
			contextBump.save();
			DiceLayout.clip(contextBump, face.island);
			contextEmissive.save();
			DiceLayout.clip(contextEmissive, face.island);
			contextLabel.save();
			DiceLayout.clip(contextLabel, face.island);

			//draw the numbers
			const { corners, cornerOffset } = layout.metrics;
			if (index > 0) {
				for (let i=0;i<text.length;i++) {
					if(materialData.isGhost)
						text[i] = "?";
					const [wShift, hShift] = corners[Math.min(i, corners.length - 1)];
					let destX = hw*wShift+x;
					let destY = (hh - h * cornerOffset)*hShift+y;
					let textY = destY;

					//d4 per-vertex override lookup: font, image options, glow gating.
					//overrides are keyed by the value the vertex originally shows, so every
					//instance of that label across the die inherits the same settings.
					let vertexOv = null;
					let vertexValue = null;
					let vertexDrawEmissive = true;
					if (d4VertexValues) {
						vertexValue = d4VertexValues[i];
						vertexOv = d4Overrides?.[String(vertexValue)] || null;
						vertexDrawEmissive = d4GlowControl ? isD4VertexGlowing(vertexValue) : true;
						let vertexFontType = font.type;
						let vertexFontSize = fontsize;
						if (vertexOv?.font) vertexFontType = vertexOv.font;
						const vertexSize = vertexOv?.fontScale || materialData.dieFontScale;
						if (vertexSize) vertexFontSize = baseFontSize * (font.scale || 1) * (vertexSize / 100);
						const vertexFontStr = buildFontStr(vertexFontSize, vertexFontType);
						context.font = vertexFontStr;
						contextBump.font = vertexFontStr;
						contextEmissive.font = vertexFontStr;
						contextLabel.font = vertexFontStr;
						textY += DiceFactory.offsetInPixels(vertexOv?.fontOffset ?? materialData.fontOffset, vertexFontSize);
					}
					//custom texture face
					if(text[i].source instanceof HTMLImageElement){
						isTexture = true;
						let baseTextureSize = 60 / (text[i].frame.w / h);
						if (diceobj.labelScale) {
							baseTextureSize = 120 * diceobj.labelScale * tileScale;
						}
						//d4 per-value image options: scale, flip, vertical offset along the
						//local y axis (which points from center toward the vertex after rotation)
						let scaleFactor = 1;
						let flipImg = false;
						let vOffset = 0;
						if (vertexOv) {
							if (vertexOv.labelImageScale !== undefined) scaleFactor = (vertexOv.labelImageScale ?? 100) / 100;
							if (vertexOv.labelImageFlip) flipImg = true;
							if (vertexOv.labelImagePosition !== undefined) {
								//0 = pulled toward vertex, 0.5 = default, 1 = pushed toward face center
								vOffset = ((vertexOv.labelImagePosition ?? 50) / 100 - 0.5) * (h / 2);
							}
						}
						const textureSize = baseTextureSize * scaleFactor;
						const imgCenterY = destY + vOffset;

						const drawVertexImg = (ctx, src, tint, color) => {
							if (flipImg) {
								ctx.save();
								ctx.translate(destX, imgCenterY);
								ctx.scale(1, -1);
								this.applyCompositeDrawImage(ctx, src.source, src.frame, -textureSize/2, -textureSize/2, textureSize, textureSize, tint, color);
								ctx.restore();
							} else {
								this.applyCompositeDrawImage(ctx, src.source, src.frame, destX - textureSize/2, imgCenterY - textureSize/2, textureSize, textureSize, tint, color);
							}
						};

						const tint = vertexOv?.labelImageTint ? "tint" : null;
						drawVertexImg(context, text[i], tint, vertexOv?.foreground || forecolor);
						if(bump || tint)
							drawVertexImg(contextBump, tint ? text[i] : bump[i], tint, "#555555");
						if(contextMask && !tint && vertexOv?.labelImageObj)
							drawVertexImg(contextMask, text[i], "tint", "#555555");
						if((emissive || tint) && vertexDrawEmissive)
							drawVertexImg(contextEmissive, text[i], tint, "#999999");
						drawVertexImg(contextLabel, text[i]);
					}

					else{
						//d4 per-label label color / outline color
						let vertexForecolor = forecolor;
						let vertexOutlinecolor = outlinecolor;
						let vertexOutlineWidth = outlineWidth;
						if (vertexOv) {
							if (vertexOv.foreground !== undefined && vertexOv.foreground !== null && vertexOv.foreground !== '') {
								vertexForecolor = vertexOv.foreground;
							}
							if (vertexOv.outline !== undefined && vertexOv.outline !== null) {
								vertexOutlinecolor = vertexOv.outline;
							}
							if (vertexOv.outlineWidth !== undefined && vertexOv.outlineWidth !== null) {
								vertexOutlineWidth = vertexOv.outlineWidth;
							}
						}

						// attempt to outline the text with a meaningful color
						if (vertexOutlinecolor != 'none' && vertexOutlinecolor != backcolor && vertexOutlineWidth > 0) {
							context.strokeStyle = vertexOutlinecolor;

							context.lineWidth = 5 * tileScale * vertexOutlineWidth;
							context.strokeText(text[i], destX, textY);

							contextBump.strokeStyle = "#555555";
							contextBump.lineWidth = 5 * tileScale * vertexOutlineWidth;
							contextBump.strokeText(text[i], destX, textY);

							if (vertexDrawEmissive) {
								contextEmissive.strokeStyle = "#999999";
								contextEmissive.lineWidth = 5 * tileScale * vertexOutlineWidth;
								contextEmissive.strokeText(text[i], destX, textY);
							}
						}

						//draw label in top middle section
						context.fillStyle = vertexForecolor;
						context.fillText(text[i], destX, textY);
						contextBump.fillStyle = "#555555";
						contextBump.fillText(text[i], destX, textY);
						if (vertexDrawEmissive) {
							contextEmissive.fillStyle = "#999999";
							contextEmissive.fillText(text[i], destX, textY);
						}
						contextLabel.fillText(text[i], destX, textY);
						//var img    = canvas.toDataURL("image/png");
						//document.write('<img src="'+img+'"/>');
					}

					//rotate 1/3 for next label
					context.translate(hw+x, hh+y);
					context.rotate(Math.PI * 2 / 3);
					context.translate(-hw-x, -hh-y);

					contextBump.translate(hw+x, hh+y);
					contextBump.rotate(Math.PI * 2 / 3);
					contextBump.translate(-hw-x, -hh-y);

					contextEmissive.translate(hw+x, hh+y);
					contextEmissive.rotate(Math.PI * 2 / 3);
					contextEmissive.translate(-hw-x, -hh-y);

					contextLabel.translate(hw+x, hh+y);
					contextLabel.rotate(Math.PI * 2 / 3);
					contextLabel.translate(-hw-x, -hh-y);
				}
			}

			context.restore();
			contextBump.restore();
			contextEmissive.restore();
			contextLabel.restore();
		}
		if (layout.packed) {
			for (const ctx of contexts)
				ctx.restore();
		}
	}

	namedPack(type, system){
		const namedSystem = this.systems.has(system) ? system : "standard";
		const pack = this.systems.get(namedSystem);
		return {namedSystem, system: pack.dice.has(type) ? namedSystem : "standard", mesh: pack.mesh ?? "legacy"};
	}

	getAppearanceForDice(appearances, dicetype, dicenotation = null, roleContext = null){
		/*
			We use either (by order of priority):
			1) A notation appearance
			2) A flavor/notation colorset
			3) The colorset of the diceobj
			4) The colorset configured by the player for this dice type
			5) The global colorset of the player (package basic defaults are applied in DsnSettings.APPEARANCE)
		*/

		const role = dicenotation?.role ?? "basic";
		if(role !== "basic"){
			const slot = this.resolveRoleSlot(roleContext, role, dicetype);
			if(slot) appearances = {global: appearances.global, [dicetype]: slot};
		}

		let settings;
		if(appearances[dicetype])
			settings = appearances[dicetype];
		else
			settings = appearances.global;

		//To keep compatibility with both older integrations and user settings, we use the DiceColor naming convention from there
		let appearance = {
			colorset: settings.colorset ? settings.colorset : appearances.global.colorset ? appearances.global.colorset : "custom",
			foreground: settings.labelColor ? settings.labelColor:appearances.global.labelColor ? appearances.global.labelColor : "#FFFFFF",
			background: settings.diceColor ? settings.diceColor:appearances.global.diceColor ? appearances.global.diceColor : "#000000",
			//outline: settings.outlineColor ? settings.outlineColor: appearances.global.outlineColor ? appearances.global.outlineColor : "",
			//edge: settings.edgeColor ? settings.edgeColor:appearances.global.edgeColor ? appearances.global.edgeColor:"",
			texture: settings.texture ? settings.texture:appearances.global.texture ? appearances.global.texture : "none",
			material: settings.material ? settings.material:appearances.global.material ? appearances.global.material : "auto",
			font: settings.font ? settings.font:appearances.global.font ? appearances.global.font : "Arial",
			system: settings.system ? settings.system:appearances.global.system ? appearances.global.system : "standard",
			systemSettings: settings.systemSettings ? settings.systemSettings:appearances.global.systemSettings ? appearances.global.systemSettings : {},
			materialSettings: {...(settings.material ? settings.materialSettings : appearances.global.materialSettings)},
			textureRelief: settings.textureRelief ?? appearances.global.textureRelief ?? true,
			labelRelief: settings.labelRelief ?? appearances.global.labelRelief ?? true,
			labelInk: settings.labelInk ?? appearances.global.labelInk,
			labelInkSettings: {...(settings.labelInk != null ? settings.labelInkSettings : appearances.global.labelInkSettings)}
		};
		const slotMaterial = appearance.material;
		const slotInk = appearance.labelInk;
		const slotInkSettings = appearance.labelInkSettings;

		const pack = this.namedPack(dicetype, appearance.system);
		let named = pack.namedSystem;

		//a die that takes no field of the look (the coin, a pack with its own theme and pictures) keeps its reliefs too
		if((!appearance.textureRelief || !appearance.labelRelief) && !this.packDie(dicetype, named)?.fields.size)
			appearance.textureRelief = appearance.labelRelief = true;

		//Merge with the default systemSettings to aply default values
		foundry.utils.mergeObject(appearance.systemSettings, this.systems.get(named).getDefaultSettings(), { overwrite: false });
		appearance.system = pack.system;

		if(appearance.colorset == "custom"){
			appearance.outline = settings.outlineColor ? settings.outlineColor:"";
			appearance.edge = settings.edgeColor ? settings.edgeColor:"";
		} else {
			appearance.outline = settings.outlineColor ? settings.outlineColor: appearances.global.outlineColor ? appearances.global.outlineColor : "";
			appearance.edge = settings.edgeColor ? settings.edgeColor:appearances.global.edgeColor ? appearances.global.edgeColor:"";
		}
		appearance.outlineWidth = settings.outlineWidth ?? appearances.global.outlineWidth;

		if(appearance.colorset && appearance.colorset != "custom"){
			let colorsetData = DiceColors.getColorSet(appearance.colorset);
			appearance.foreground = colorsetData.foreground;
			appearance.background = colorsetData.background;
			appearance.outline = colorsetData.outline;
			appearance.outlineWidth = colorsetData.outlineWidth;
			appearance.edge = colorsetData.edge ? colorsetData.edge : "";
			if(appearance.material == "auto" && colorsetData.material)
				appearance.material = colorsetData.material;
		}
		let diceobj = this.getPresetBySystem(dicetype,appearance.system);
		if(diceobj.colorset)
			this._mergePackTheme(appearance, diceobj.colorset);
		//the colorset changed the material, the saved settings are not for this one
		if(appearance.material !== slotMaterial)
			appearance.materialSettings = {};
		if(appearance.labelInk !== slotInk)
			appearance.labelInkSettings = {};

		let suppressLibraryDie = false;
		if(dicenotation){
			let colorset = null;

			//priority 1: explicit dsn colorset on the term still wins
			if (dicenotation.options.colorset) {
				colorset = dicenotation.options.colorset;
				suppressLibraryDie = true;
			} else if (role === "basic") {
				//priority 2: a type/flavor naming a non damage colorset (1d6[bronze])
				const legacy = [dicenotation.options.type, dicenotation.options.flavor].find(v => typeof v === "string" && COLORSETS[v]);
				if (legacy) {
					colorset = legacy;
					suppressLibraryDie = true;
				}
			}
			if (!colorset && dicenotation.options.appearance?.colorset && COLORSETS[dicenotation.options.appearance.colorset]) {
				//priority 3: explicit colorset on the appearance payload
				colorset = dicenotation.options.appearance.colorset;
			}

			// If we do, we retrieve the colorset data
			if(colorset){
				let colorsetData = DiceColors.getColorSet(colorset);
				colorsetData.edge = colorsetData.edge ? colorsetData.edge : "";
				//save system, systemSettings, relief and ink before we overwrite them. With the ink of the theme, a roll naming a glowing theme would glow, and it never did
				colorsetData.system = appearance.system;
				colorsetData.systemSettings = appearance.systemSettings;
				colorsetData.textureRelief = appearance.textureRelief;
				colorsetData.labelRelief = appearance.labelRelief;
				colorsetData.labelInk = slotInk;
				colorsetData.labelInkSettings = slotInkSettings;
				appearance = colorsetData;
			}

			// Then we overwrite the colorset data with the appearance to let players override the colorset default colors
			if(dicenotation.options.appearance){
				if(!foundry.utils.isEmpty(dicenotation.options.appearance))
					suppressLibraryDie = true;
				const previousSystem = appearance.system;
				const previousMaterial = appearance.material;
				const previousInk = appearance.labelInk;
				const previousFont = appearance.font;
				foundry.utils.mergeObject(appearance, dicenotation.options.appearance,{applyOperators:true});
				if(this.systems.has(dicenotation.options.appearance.system))
					named = dicenotation.options.appearance.system;
				//same thing if the roll appearance changed the material
				if(appearance.material !== previousMaterial && !dicenotation.options.appearance.materialSettings)
					appearance.materialSettings = {};
				//if the override swapped to a different system, re-resolve its diceobj so the correct
				//colorset/textures follow (otherwise we'd render the new system's system id with the old system's textures)
				if(appearance.system && appearance.system !== previousSystem && this.systems.has(appearance.system)){
					const overrideSystem = this.systems.get(appearance.system);
					if(overrideSystem.dice.has(dicetype)){
						//refresh systemSettings unless the caller explicitly set them
						if(!dicenotation.options.appearance.systemSettings){
							appearance.systemSettings = foundry.utils.deepClone(overrideSystem.getDefaultSettings());
						}
						const overrideDiceobj = this.getPresetBySystem(dicetype, appearance.system);
						if(overrideDiceobj?.colorset)
							this._mergePackTheme(appearance, overrideDiceobj.colorset);
						//last: re-apply any explicit overrides from dicenotation.options.appearance on top
						foundry.utils.mergeObject(appearance, dicenotation.options.appearance, {applyOperators:true});
					}
				}
				if(appearance.labelInk !== previousInk && !dicenotation.options.appearance.labelInkSettings)
					appearance.labelInkSettings = {};
				const { font, fontOffset } = dicenotation.options.appearance;
				if(font && font !== previousFont && fontOffset == null)
					delete appearance.fontOffset;
			}
			if(dicenotation.options.ghost){
				appearance.isGhost = true;
			}
		}
		if(!suppressLibraryDie && settings.libraryDieId){
			appearance.libraryDieId = settings.libraryDieId;
		}
		if(!suppressLibraryDie && settings.libraryDieOwner){
			appearance.libraryDieOwner = settings.libraryDieOwner;
		}
		appearance.namedSystem = named;
		appearance.mesh = this.namedPack(dicetype, named).mesh;
		return appearance;
	}

	_mergePackTheme(appearance, colorset){
		let colorsetData = {...DiceColors.getColorSet(colorset)};
		Object.entries(colorsetData).forEach((opt) => {
			if(opt[1] == "custom")
				delete colorsetData[opt[0]];
		});
		//the width goes with the outline color, also when the theme sets no width
		if("outline" in colorsetData)
			appearance.outlineWidth = colorsetData.outlineWidth;
		if("font" in colorsetData)
			appearance.fontOffset = colorsetData.fontOffset;
		appearance.labelInk = DiceColors.themeInk(colorsetData) ?? appearance.labelInk;
		foundry.utils.mergeObject(appearance, colorsetData,{applyOperators:true});
		appearance.colorset = colorset;
	}

	generateMaterialData(diceobj, appearance, diceLibrary = null) {
		let materialData = {};
		let colorindex;
		const pick = length => appearance.firstVariant ? 0 : Math.floor(Math.random() * length);

		if(appearance.texture && !appearance.texture.id)
			appearance.texture = DiceColors.getTexture(appearance.texture);

		let colorsetData = DiceColors.getColorSet(appearance.colorset);

		// ignore custom colorset with unset properties
		if(colorsetData.foreground == "custom")
			colorsetData.foreground = appearance.foreground;
		if(colorsetData.background == "custom")
			colorsetData.background = appearance.background;
		if(colorsetData.material == "custom")
			colorsetData.material = appearance.material;
		if(colorsetData.font == "custom")
			colorsetData.font = appearance.font;


		// set base color first
		if (Array.isArray(appearance.background)) {

			colorindex = pick(appearance.background.length);

			// if color list and label list are same length, treat them as a parallel list
			if (Array.isArray(appearance.foreground) && appearance.foreground.length == appearance.background.length) {
				materialData.foreground = appearance.foreground[colorindex];

				// if label list and outline list are same length, treat them as a parallel list
				if (Array.isArray(appearance.outline) && appearance.outline.length == appearance.foreground.length) {
					materialData.outline = appearance.outline[colorindex];
				}
			}
			// if texture list is same length do the same
			if (Array.isArray(appearance.texture) && appearance.texture.length == appearance.background.length) {
				materialData.texture = appearance.texture[colorindex];
			}

			//if edge list and color list are same length, treat them as a parallel list
			if (Array.isArray(appearance.edge) && appearance.edge.length == appearance.background.length) {
				materialData.edge = appearance.edge[colorindex];
			}

			if (Array.isArray(appearance.material) && appearance.material.length == appearance.background.length) {
				materialData.material = appearance.material[colorindex];
			}

			materialData.background = appearance.background[colorindex];
		} else {
			materialData.background = appearance.background;
		}

		if(!materialData.edge){
			if (Array.isArray(appearance.edge)) {
				colorindex = pick(appearance.edge.length);
				materialData.edge = appearance.edge[colorindex];
			}
			else
				materialData.edge = appearance.edge;
		}

		// if selected label color is still not set, pick one
		if(!materialData.foreground){
			if(Array.isArray(appearance.foreground)){
				colorindex = appearance.foreground[pick(appearance.foreground.length)];

				// if label list and outline list are same length, treat them as a parallel list
				if (Array.isArray(appearance.outline) && appearance.outline.length == appearance.foreground.length) {
					materialData.outline = appearance.outline[colorindex];
				}

				materialData.foreground = appearance.foreground[colorindex];
			}
			else
				materialData.foreground = appearance.foreground;
		}

		// if selected label outline is still not set, pick one
		if (!materialData.outline){
			if(Array.isArray(appearance.outline)) {
				colorindex = appearance.outline[pick(appearance.outline.length)];

				materialData.outline = appearance.outline[colorindex];
			} else {
				materialData.outline = appearance.outline;
			}
		}
		materialData.outlineWidth = diceobj.outlineWidth ?? appearance.outlineWidth;

		// same for textures list
		if(!materialData.texture){
			if (Array.isArray(appearance.texture)) {
				materialData.texture = appearance.texture[pick(appearance.texture.length)];
			} else {
				materialData.texture = DiceFactory.themeTexture(appearance.texture, colorsetData, pick);
			}
		}

		//Same for material
		if(!materialData.material){
			let baseTexture = Array.isArray(materialData.texture) ? materialData.texture[0]:materialData.texture;

			if(appearance.material == "auto" || appearance.material == ""){
				materialData.material = DiceFactory.themeMaterial(colorsetData, baseTexture);
			} else {
				materialData.material = appearance.material;
			}
		}

		//for font, we priorize the dicepreset font, then custom, then coloret
		if(appearance.font == "auto"){
			if(diceobj.font){
				materialData.font = diceobj.font;
			} else {
				materialData.font = colorsetData.font;
			}
		} else {
			materialData.font = appearance.font;
		}

		if(appearance.fontScale)
			materialData.fontScale = appearance.fontScale;
		else if(diceobj.fontScale){
			materialData.fontScale = diceobj.fontScale;
		} else {
			materialData.fontScale = colorsetData.fontScale;
		}

		materialData.fontOffset = diceobj.fontOffset ?? DiceFactory.themeOffset(DiceFactory.labelFont(diceobj, materialData), materialData.font, appearance, colorsetData) ?? 0;

		materialData.isGhost = appearance.isGhost?appearance.isGhost:false;
		materialData.textureRelief = appearance.textureRelief !== false;
		materialData.labelRelief = appearance.labelRelief !== false;
		materialData.labelComposite = colorsetData.labelComposite || 'source-over';
		materialData.backgroundComposite = colorsetData.backgroundComposite || 'source-over';

		//colorset can override its texture's blend mode. the damage-type mapping bakes the colorset into
		//appearance (leaving appearance.colorset unset), so also read it from appearance
		const textureComposite = colorsetData.textureComposite || appearance.textureComposite;
		if(textureComposite && materialData.texture?.name && materialData.texture.name !== "none"){
			materialData.texture = Object.assign({}, materialData.texture, { composite: textureComposite });
		}

		let ink = appearance.labelInk;
		let picked = appearance;
		//per-face overrides from dice library
		if(appearance.libraryDieId) {
			const libraryDie = this.findLibraryDie(appearance, diceLibrary);
			if(libraryDie) {
				//library die overrides the entire appearance
				const base = libraryDie.baseAppearance || {};
				materialData.background = base.diceColor || "#000000";
				materialData.foreground = base.labelColor || "#FFFFFF";
				materialData.outline = base.outlineColor || "";
				materialData.outlineWidth = diceobj.outlineWidth ?? base.outlineWidth;
				ink = base.labelInk;
				picked = base;
				if(base.fontScale) materialData.dieFontScale = base.fontScale;
				materialData.edge = base.edgeColor || "";
				materialData.textureRelief = base.textureRelief !== false;
				materialData.labelRelief = base.labelRelief !== false;
				const ownFont = base.font && base.font !== "auto";
				materialData.font = ownFont ? base.font : colorsetData.font;
				const startOffset = diceobj.fontOffset ?? (!ownFont && DiceFactory.labelFont(diceobj, materialData) === colorsetData.font ? colorsetData.fontOffset : null) ?? 0;
				materialData.fontOffset = startOffset + (base.fontOffset ?? 0);
				materialData.texture = DiceColors.getTexture(base.texture || "none");
				if (base.textureComposite && materialData.texture.name) {
					materialData.texture = Object.assign({}, materialData.texture, { composite: base.textureComposite });
				}
				materialData.material = DiceLibrary.materialOf(base);

				materialData.perFaceOverrides = {};
				if(!materialData.isGhost) {
					for(const [faceValue, faceData] of Object.entries(libraryDie.faces || {})) {
						if(!faceData) continue;
						const override = {};
						if(faceData.foreground !== null && faceData.foreground !== undefined) override.foreground = faceData.foreground;
						if(faceData.background !== null && faceData.background !== undefined) override.background = faceData.background;
						if(faceData.outline !== null && faceData.outline !== undefined) override.outline = faceData.outline;
						if(faceData.outlineWidth !== null && faceData.outlineWidth !== undefined) override.outlineWidth = faceData.outlineWidth;
						if(faceData.labelInk !== null && faceData.labelInk !== undefined) override.labelInk = DiceLabelInk.inks.has(faceData.labelInk) ? faceData.labelInk : this.materialInk(materialData.material);
						if(faceData.font !== null && faceData.font !== undefined) override.font = faceData.font;
						if(faceData.labelText !== null && faceData.labelText !== undefined) override.labelText = faceData.labelText;
						if(faceData.labelImage !== null && faceData.labelImage !== undefined) {
							override.labelImage = faceData.labelImage;
							const loadedImg = DiceLibrary.getLoadedImage(faceData.labelImage);
							if(loadedImg) {
								override.labelImageObj = loadedImg;
								override.labelImageScale = faceData.labelImageScale ?? base.fontScale ?? 100;
								override.labelImageFlip = !!faceData.labelImageFlip;
								override.labelImageTint = !!faceData.labelImageTint;
								override.labelImagePosition = faceData.labelImagePosition ?? 50 + (base.fontOffset ?? 0) * 100;
							}
						}
						if(faceData.backgroundTexture !== null && faceData.backgroundTexture !== undefined) {
							override.texture = DiceColors.getTexture(faceData.backgroundTexture);
							if (faceData.backgroundTextureComposite && override.texture.name) {
								override.texture = Object.assign({}, override.texture, { composite: faceData.backgroundTextureComposite });
							}
						}
						if(faceData.fontScale !== null && faceData.fontScale !== undefined) override.fontScale = faceData.fontScale;
						if(faceData.fontOffset !== null && faceData.fontOffset !== undefined) override.fontOffset = startOffset + faceData.fontOffset;
						for(const field of ["textureRelief", "labelRelief"])
							if(typeof faceData[field] == "boolean") override[field] = faceData[field];
						if(Object.keys(override).length > 0) {
							materialData.perFaceOverrides[faceValue] = override;
						}
					}
				}
				materialData.libraryDieId = appearance.libraryDieId;
				materialData.libraryDieOwner = appearance.libraryDieOwner || "";
				materialData.libraryDieUpdatedAt = libraryDie.updatedAt || "";
				if(libraryDie.baseAppearance?.emissive) {
					materialData.baseEmissive = true;
				}
			}
		}

		const ownInk = [diceobj.labelInk, ink].find(id => id && id != "auto");
		const materialInk = this.materialInk(materialData.material);
		materialData.labelInk = this.resolveInk(ownInk, colorsetData, materialData.material);
		materialData.emissiveLabels = !!DiceLabelInk.inks.get(materialData.labelInk).glow;
		//only the glow of the die's own ink is cut face by face, the glow of a theme or a preset stays on every face
		materialData.baseInkGlow = materialData.emissiveLabels && !!ownInk && ownInk === ink;
		const baseGlows = !!materialData.baseEmissive || materialData.baseInkGlow;
		for(const override of Object.values(materialData.perFaceOverrides ?? {})) {
			if(!override.labelInk) continue;
			if(DiceLabelInk.inks.get(override.labelInk).glow) override.emissive = true;
			else if(baseGlows) override.emissive = false;
		}

		let cacheExtra = materialData.libraryDieId ? (appearance.libraryDieOwner || "") + materialData.libraryDieId + materialData.libraryDieUpdatedAt : "";

		//saved values are only used when the player picked this material, for this slot or for this library die. If it comes from a colorset or a texture, the defaults are used
		//the values go in the cache key (cacheExtra), so each combination gets its own material
		materialData.materialSettings = {};
		const materialEntry = this.material_options[materialData.material];
		const registered = materialEntry?.registered && !materialEntry.fallback ? DiceMaterial.materials.get(materialData.material) : null;
		const settings = registered?.settings;
		if(settings?.length){
			const slotSettings = materialData.material === picked.material ? picked.materialSettings : null;
			for(const setting of settings)
				materialData.materialSettings[setting.id] = slotSettings?.[setting.id] ?? setting.defaultValue;
			cacheExtra += JSON.stringify(materialData.materialSettings);
		}
		appearance.materialSettings = materialData.materialSettings;

		materialData.labelInkSettings = {};
		const inkSettings = DiceLabelInk.inks.get(materialData.labelInk).settings;
		if(inkSettings.length){
			const slotSettings = materialData.labelInk === picked.labelInk ? picked.labelInkSettings : null;
			for(const setting of inkSettings)
				materialData.labelInkSettings[setting.id] = slotSettings?.[setting.id] ?? setting.defaultValue;
			cacheExtra += JSON.stringify(materialData.labelInkSettings);
		}
		appearance.labelInkSettings = materialData.labelInkSettings;

		materialData.mesh = this.resolveMesh(diceobj.shape, appearance)?.name;
		materialData.cacheString = materialData.mesh+appearance.system+materialData.background+materialData.foreground+materialData.outline+materialData.texture.name+(materialData.texture.composite||'')+materialData.edge+materialData.material+materialData.font+materialData.isGhost+materialData.emissiveLabels+materialData.labelComposite+materialData.backgroundComposite+cacheExtra+(materialData.textureRelief ? "" : "flatTexture")+(materialData.labelRelief ? "" : "flatLabels")+((materialData.outlineWidth ?? 1) != 1 ? "|outline"+Number(materialData.outlineWidth) : "")+(materialData.fontOffset ? "|offset"+materialData.fontOffset : "")+(materialData.labelInk != materialInk ? "|ink"+materialData.labelInk : "");
		return materialData;
	}

	findLibraryDie(appearance, diceLibrary = null) {
		if(!appearance.libraryDieId)
			return null;
		if(appearance.libraryDieOwner) {
			const owner = DiceLibrary.resolveOwner(appearance.libraryDieOwner);
			return owner ? DiceLibrary.getFromUser(owner, appearance.libraryDieId) : null;
		}
		return Array.isArray(diceLibrary) ? diceLibrary.find(d => d.id === appearance.libraryDieId) ?? null : null;
	}

	async createGeometry(type, typeScale, scopedScale, mesh = DiceMeshLibrary.get(type, "legacy")) {
		if (!mesh)
			throw new Error(`Invalid geometry type: ${type}`);
		return this.loadGeometry(type, scopedScale, mesh, typeScale);
	}
	
	loadGeometry(type, scopedScale, mesh = DiceMeshLibrary.get(type, "legacy"), typeScale = 1) {
		const bufferGeometry = mesh.geometry();
		//the vertices of legacy are ~100 units per edge
		const k = mesh.unit ? scopedScale * typeScale : scopedScale / 100;
		bufferGeometry.scale(k, k, k);

		//cannon-es Cylinder axis is Y; d2 geometry has its flat faces along Z
		//https://github.com/pmndrs/cannon-es/pull/30
		if (type === 'd2' && !mesh.unit)
			bufferGeometry.rotateX(Math.PI / 2);

		return bufferGeometry;
	}
}
