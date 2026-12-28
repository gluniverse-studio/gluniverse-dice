import {
	Timer,
	Color,
	CubeTextureLoader,
	DirectionalLight,
	HalfFloatType,
	LinearFilter,
	NoColorSpace,
	HemisphereLight,
	Layers,
	Mesh,
	MeshBasicMaterial,
	NeutralToneMapping,
	NoToneMapping,
	PCFShadowMap,
	PerspectiveCamera,
	PlaneGeometry,
	PMREMGenerator,
	Raycaster,
	Scene,
	ShaderMaterial,
	ShadowMaterial,
	SRGBColorSpace,
	TextureLoader,
	Vector2,
	Vector3,
	WebGLRenderer,
	WebGLRenderTarget
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { LEGACY_TO_METERS, BARRIERS_SCALE } from './SceneConstants.js';
import { ShaderUtils } from './ShaderUtils.js';
import { BlobShadows } from './BlobShadows.js';
import { RollArea } from './RollArea.js';
import { AssetsLoader } from '../AssetsLoader.js';

//shared rendering foundation: scene, renderer, camera, lighting, shadow plane, display
export class DiceScene {

	static environments = new Map();
	static DEFAULT_ENVIRONMENT = "foyer_1k";

	static FOV = 20;
	static _decodedFiles = new Map();

	//the default environments are registered at the bottom of this file, before any package, so a package can't replace them
	static addEnvironment(environment) {
		if (!this.environments.has(environment.id))
			this.environments.set(environment.id, environment);
	}

	//static: the board, the showcase and the editor use the same environment. Never reset, which works because changing the ambiance requires a reload (Utils.RELOAD_REQUIRED_IF_MODIFIED)
	static _environment = null;
	static _loadedEnvironment = null;

	//unknown id: it may come from a package, wait for the diceSoNiceReady hook (see the note on Dice3D._readyHook)
	static async _resolveEnvironment(id) {
		if (!DiceScene.environments.has(id))
			await game.dice3d._readyHook;
		return DiceScene.environments.get(id) ?? DiceScene.environments.get(DiceScene.DEFAULT_ENVIRONMENT);
	}

	//metal only reflects the environment and the hemisphere light only lights the rest
	//a map that gives more light to metal gives more to plastic too, so its hemisphere light is lower
	static AMBIENT_INTENSITY = { "foyer_1k": 0.9, "warm_restaurant_night_1k": 0.9, "shanghai_bund_1k": 0.9 };

	static LIGHTS = {
		realistic: { ambient: 0xf0f0f0, ground: 0x080820, spotlight: 0xffd7a0, get ambientIntensity() { return DiceScene.AMBIENT_INTENSITY[DiceScene._loadedEnvironment] ?? 1.5; }, intensity: 0.1 },
		basic: { ambient: 0xffffff, ground: 0x080820, spotlight: 0xffffff, ambientIntensity: 7.0, intensity: 0.2 }
	};

	//Immersive Darkness: how far the light of the dice goes from white to the color of the scene, and the light left at full darkness
	static TINT_STRENGTH = 0.5;
	static DARKNESS_FLOOR = 0.6;

	static BLOOM_BLEND = /* glsl */`
		const float GLOW_CUT = 0.02;
		vec4 addBloom( vec4 base_color, vec4 bloom_color ) {
			float glow = max( bloom_color.r, max( bloom_color.g, bloom_color.b ) );
			bloom_color.rgb *= glow * ( 1.0 + GLOW_CUT ) / ( glow + GLOW_CUT );
			float lum = 0.21 * bloom_color.r + 0.71 * bloom_color.g + 0.07 * bloom_color.b;
			return vec4( base_color.rgb + bloom_color.rgb, max( base_color.a, lum ) );
		}`;

	static GAMMA_SHADER = {
		name: 'GammaCorrectionWithAlphaFixShader',
		uniforms: {
			tDiffuse: { value: null },
			tBloom: { value: null },
			bloom: { value: false }
		},
		vertexShader: /* glsl */`
			varying vec2 vUv;
			void main() {
				vUv = uv;
				gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
			}`,
		//three.js only tone maps a material drawn to the screen, and the dice are drawn in the target of the composer
		//so we do it here
		fragmentShader: /* glsl */`
			uniform sampler2D tDiffuse;
			uniform sampler2D tBloom;
			uniform bool bloom;
			varying vec2 vUv;
			#ifndef TONE_MAPPING
			#include <tonemapping_pars_fragment>
			#endif
			${DiceScene.BLOOM_BLEND}
			void main() {
				vec4 tex = texture2D( tDiffuse, vUv );
				if ( bloom ) tex = addBloom( tex, texture2D( tBloom, vUv ) );
				tex.rgb = NeutralToneMapping( tex.rgb );
				gl_FragColor = sRGBTransferOETF( tex );
				gl_FragColor.a = max( gl_FragColor.a, max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) ) );
			}`
	};

	static _rendererQuality(factory) {
		return `${factory.realisticLighting}|${factory.advancedGlass}|${factory.useHighDPI}`;
	}

	static _offscreenScenes = {};
	static _starting = {};

	static needsFrames(object) {
		let needed = false;
		object.traverse(obj => {
			if (!needed && (obj.mixer || obj.material?.mixer || obj.material?.userData?.animated || obj.userData?.animated))
				needed = true;
		});
		return needed;
	}

	static castsShadow(dicemesh) {
		return [dicemesh.material].flat().every(material => material?.depthWrite !== false);
	}

	static setPixelRatio(renderer, pixelRatio) {
		renderer.setPixelRatio(pixelRatio);
		//a page zoomed out has a pixel ratio below 1, and the capture of glass dice must not get bigger than the canvas
		renderer.transmissionResolutionScale = Math.min(1, 1 / pixelRatio);
	}

	static initTextures(renderer, object) {
		object.traverse(mesh => {
			if (!mesh.isMesh) return;
			for (const material of [mesh.material].flat()) {
				const uniforms = Object.values(material.userData.uniforms ?? {}).map(uniform => uniform.value);
				for (const value of [...Object.values(material), ...uniforms])
					if (value?.isTexture) renderer.initTexture(value);
			}
		});
	}

	constructor(container, diceFactory, config) {
		this.container = container;
		this.dicefactory = diceFactory;
		this.config = config;

		this.raycaster = new Raycaster();

		this.display = {
			currentWidth: null,
			currentHeight: null,
			containerWidth: null,
			containerHeight: null,
			innerWidth: null,
			innerHeight: null,
			aspect: null,
			scale: null
		};

		this.cameraHeight = {
			max: null,
			close: null,
			medium: null,
			far: null
		};

		this.timer = new Timer();

		this.renderer = null;
		this.camera = null;
		this.light = null;
		this.light_amb = null;
		this.light_rect = null;
		this.desk = null;
		this.blobShadows = null;
		this.scene = null;
		this.anisotropy = null;

		this.toneMappingExposureDefault = 1.0;

		this.lightSet = null;
		this.sceneLight = null;
		this.environmentLight = new Color(1, 1, 1);

		//set by consumers to delegate the actual render call (e.g. bloom pipeline)
		this.compositorRender = null;

		this.glowHidden = new Set();

		//set by consumers when animated dice are present (skips mixer updates when false)
		this.animatedDiceDetected = false;

		this.rollShape = null;
		this.areaOutline = null;
		//set while a tray is drawn, the rim's size in world units
		this.trayFloor = false;
		this.rimWidth = 0;
		this.rimHeight = 0;
	}

	initialize() {
		if (!this.config.offscreen) return this._start();
		//a renderer is only cached once its textures are loaded. Scenes that share one start one after the other, or each one would create its own
		const cacheKey = this.config.rendererCacheKey;
		return DiceScene._starting[cacheKey] = Promise.resolve(DiceScene._starting[cacheKey]).then(() => this._start());
	}

	_start() {
		return new Promise(async resolve => {
			this.scene = new Scene();
			const cacheKey = this.config.rendererCacheKey;

			//antialias and tone mapping are only set when a renderer is made (below): a cached renderer made at another quality is replaced, unless it is in use
			const cached = game.dice3d.dice3dRenderers[cacheKey];
			const inUse = cached?.domElement.isConnected || DiceScene._offscreenScenes[cacheKey] > 0;
			if (cached?.getContext().isContextLost()) {
				cached.dispose();
				this.dicefactory.disposeCachedMaterials(cacheKey);
				game.dice3d.dice3dRenderers[cacheKey] = null;
			}
			else if (cached && !inUse && cached.scopedTextureCache?.quality !== DiceScene._rendererQuality(this.dicefactory)) {
				cached.forceContextLoss();
				cached.dispose();
				game.dice3d.dice3dRenderers[cacheKey] = null;
			}

			if (game.dice3d.dice3dRenderers[cacheKey] != null) {
				this.renderer = game.dice3d.dice3dRenderers[cacheKey];
				this.scene.environment = this.renderer.scopedTextureCache.textureCube;
				this.scene.traverse(object => {
					if (object.type === 'Mesh') object.material.needsUpdate = true;
				});
			}
			else {
				const preserveDrawingBuffer = game.user.getFlag("dice-so-nice", "preserveDrawingBuffer") || false;
				this.renderer = new WebGLRenderer({
					//with Realistic Lighting the canvas only gets the last pass of the composer, so its anti-aliasing smooths nothing
					//only the board, because a preview keeps its renderer when Realistic Lighting is turned off in its window, and then draws straight to the canvas
					antialias: !!this.dicefactory.advancedGlass && !(this.dicefactory.realisticLighting && cacheKey === "board"),
					alpha: true,
					powerPreference: "high-performance",
					preserveDrawingBuffer: preserveDrawingBuffer,
					logarithmicDepthBuffer: true
				});
				if (!this.dicefactory.realisticLighting)
					this.renderer.toneMapping = NeutralToneMapping;
				this.renderer.toneMappingExposure = this.toneMappingExposureDefault;
				const capabilities = this.renderer.capabilities;
				this.anisotropy = capabilities.getMaxAnisotropy() < 16 ? capabilities.getMaxAnisotropy() : 16;
				await this.loadContextScopedTextures(cacheKey);
				this.renderer.scopedTextureCache.quality = DiceScene._rendererQuality(this.dicefactory);
				this.dicefactory.initializeMaterials();
				game.dice3d.dice3dRenderers[cacheKey] = this.renderer;
			}

			this.attach();
			this.setScene(this.config.dimensions);
			if (this.config.offscreen) {
				DiceScene._offscreenScenes[cacheKey] = (DiceScene._offscreenScenes[cacheKey] ?? 0) + 1;
				this._holding = true;
			}

			resolve();
		});
	}

	release() {
		if (!this._holding) return;
		this._holding = false;
		DiceScene._offscreenScenes[this.config.rendererCacheKey]--;
	}

	pixelRatio() {
		//the screen of the window the scene is drawn in: the tray's own window can be on another screen
		const pixelRatio = this.dicefactory.useHighDPI ? this.container.ownerDocument.defaultView.devicePixelRatio : 1;
		return Math.min(pixelRatio, this.config.maxPixelRatio ?? Infinity);
	}

	async prepare(objects) {
		const renderer = this.renderer;
		const target = renderer.getRenderTarget();
		const toneMapping = renderer.toneMapping;
		let compiled;
		//with a composer the dice are drawn in its target, and the shaders depend on it
		renderer.setRenderTarget(this.finalComposer?.renderTarget2 ?? null);
		try {
			for (const object of objects) DiceScene.initTextures(renderer, object);
			//a shader edited by a system or a material gets its edits on the second compile, see ShaderUtils.applyDiceSoNiceShader
			for (const object of objects) renderer.compile(object, this.camera, this.scene);
			compiled = objects.map(object => renderer.compileAsync(object, this.camera, this.scene));
			if (this.drawsDirect) {
				renderer.setRenderTarget(null);
				renderer.toneMapping = NeutralToneMapping;
				for (const object of objects) compiled.push(renderer.compileAsync(object, this.camera, this.scene));
			}
		} finally {
			renderer.setRenderTarget(target);
			renderer.toneMapping = toneMapping;
		}
		await Promise.all(compiled);
	}

	attach() {
		DiceScene.setPixelRatio(this.renderer, this.pixelRatio());
		if (!this.config.offscreen) this.container.appendChild(this.renderer.domElement);
		this.renderer.shadowMap.enabled = this.dicefactory.shadows;
		this.renderer.shadowMap.type = PCFShadowMap;
		this.renderer.setClearColor(0x000000, 0.0);
		if (this.display.currentWidth) this.renderer.setSize(this.display.currentWidth, this.display.currentHeight);
	}

	loadContextScopedTextures(type) {
		return new Promise(resolve => {
			this.renderer.scopedTextureCache = { type: type, renderer: this.renderer };
			if (this.dicefactory.realisticLighting) {

				this._loadPbrAtlas().then(async () => {
					this.pmremGenerator = new PMREMGenerator(this.renderer);
					this.pmremGenerator.compileEquirectangularShader();

					const environment = await (DiceScene._environment ??= DiceScene._resolveEnvironment(this.dicefactory.ambiance));
					let loaded = environment.id;
					const texture = await this._loadHDR(environment.src)
						.catch(() => this._loadHDR(DiceScene.environments.get(loaded = DiceScene.DEFAULT_ENVIRONMENT).src));
					DiceScene._loadedEnvironment = loaded;
					const target = this.pmremGenerator.fromEquirectangular(texture);
					this.renderer.scopedTextureCache.textureCube = target.texture;
					this.renderer.scopedTextureCache.textureCube.colorSpace = SRGBColorSpace;
					this.scene.environment = this.renderer.scopedTextureCache.textureCube;
					texture.dispose();
					this.pmremGenerator.dispose();
					//three.js gives the render targets back empty after a lost context, and the materials still use this one
					const renderer = this.renderer;
					renderer.domElement.addEventListener("webglcontextrestored", () => {
						const pmrem = new PMREMGenerator(renderer);
						pmrem.fromEquirectangular(texture, target);
						pmrem.dispose();
						texture.dispose();
					});
					resolve();
				}).catch(e => {
					console.error('Dice So Nice | PBR texture load failed completely', e);
					resolve();
				});
			} else {
				let loader = new CubeTextureLoader();
				loader.setPath('modules/dice-so-nice/textures/cubemap/');

				this.renderer.scopedTextureCache.textureCube = loader.load([
					'px.webp', 'nx.webp',
					'py.webp', 'ny.webp',
					'pz.webp', 'nz.webp'
				]);
				resolve();
			}
		});
	}

	static _decoded(key, decode) {
		if (!DiceScene._decodedFiles.has(key)) {
			DiceScene._decodedFiles.set(key, decode().catch(error => {
				DiceScene._decodedFiles.delete(key);
				throw error;
			}));
		}
		return DiceScene._decodedFiles.get(key);
	}

	_loadHDR(src) {
		return DiceScene._decoded(src, () => new Promise((resolve, reject) => {
			new HDRLoader().setDataType(HalfFloatType).load(src, resolve, undefined, reject);
		}));
	}

	async _loadPbrAtlas() {
		const cache = this.renderer.scopedTextureCache;
		try {
			const { manifest, atlasTexture } = await DiceScene._decoded('modules/dice-so-nice/textures/pbr-maps.json', async () => {
				const response = await fetch('modules/dice-so-nice/textures/pbr-maps.json');
				if (!response.ok) throw new Error(`HTTP ${response.status} loading pbr-maps.json`);
				const manifest = await response.json();
				const atlasTexture = await new Promise((resolve, reject) => {
					new TextureLoader().load(
						`modules/dice-so-nice/textures/${manifest.meta.image}`,
						resolve, undefined, reject
					);
				});
				atlasTexture.generateMipmaps = false;
				atlasTexture.minFilter = LinearFilter;
				atlasTexture.colorSpace = NoColorSpace;
				await AssetsLoader.decode(atlasTexture.image);
				return { manifest, atlasTexture };
			});
			const atlasW = manifest.meta.size.w;
			const atlasH = manifest.meta.size.h;

			cache._atlasFrames = {};

			for (const [frameKey, frameData] of Object.entries(manifest.frames)) {
				const key = frameKey.replace(/\.webp$/, '');
				const { x, y, w, h } = frameData.frame;

				const clone = atlasTexture.clone();
				clone.repeat.set(w / atlasW, h / atlasH);
				clone.offset.set(x / atlasW, (atlasH - y - h) / atlasH);
				clone.anisotropy = this.anisotropy;
				cache[key] = clone;
				cache._atlasFrames[key] = { x, y, w, h };
			}
		} catch (e) {
			console.error('Dice So Nice | PBR atlas load failed', e);
		}
	}

	setScene(dimensions) {
		this.display.currentWidth = this.container.clientWidth > 0 ? this.container.clientWidth : parseInt(this.container.style.width);
		this.display.currentHeight = this.container.clientHeight > 0 ? this.container.clientHeight : parseInt(this.container.style.height);

		let containerPxW, containerPxH, marginPx;
		if (dimensions) {
			containerPxW = dimensions.width;
			containerPxH = dimensions.height;
			marginPx = dimensions.margin || null;

			if (!this.display.currentWidth || !this.display.currentHeight) {
				this.display.currentWidth = dimensions.width;
				this.display.currentHeight = dimensions.height;
			}
		} else {
			containerPxW = this.display.currentWidth;
			containerPxH = this.display.currentHeight;
			marginPx = this.display.containerMarginPx || null;
		}

		this.display.containerMarginPx = marginPx;
		this.display.containerWidth = containerPxW * LEGACY_TO_METERS;
		this.display.containerHeight = containerPxH * LEGACY_TO_METERS;
		this.display.containerMargin = marginPx ? {
			top: (marginPx.top || 0) * LEGACY_TO_METERS,
			bottom: (marginPx.bottom || 0) * LEGACY_TO_METERS,
			left: (marginPx.left || 0) * LEGACY_TO_METERS,
			right: (marginPx.right || 0) * LEGACY_TO_METERS
		} : null;

		this.updateInnerDimensions();

		this.display.aspect = Math.min(this.display.currentWidth / containerPxW, this.display.currentHeight / containerPxH);

		this.updateScale(this.config.scale, this.config.autoscale);

		this.renderer.setSize(this.display.currentWidth, this.display.currentHeight);

		const cameraFovDeg = DiceScene.FOV;
		this.cameraHeight.max = this.display.containerHeight / this.display.aspect / Math.tan((cameraFovDeg / 2) * Math.PI / 180);

		this.cameraHeight.medium = this.cameraHeight.max / 1.5;
		this.cameraHeight.far = this.cameraHeight.max;
		this.cameraHeight.close = this.cameraHeight.max / 2;

		if (this.camera) this.scene.remove(this.camera);
		this.camera = new PerspectiveCamera(cameraFovDeg, this.display.currentWidth / this.display.currentHeight, 0.01, this.cameraHeight.max * 1.3);

		//camera looks down -Y which is singular for the default up=(0,1,0),
		//so override up to (0,0,-1) for a stable orientation
		this.camera.up.set(0, 0, -1);
		this.camera.position.set(0, this.cameraHeight.far, 0);
		this.camera.lookAt(new Vector3(0, 0, 0));

		const maxwidth = Math.max(this.display.containerWidth / 2, this.display.containerHeight / 2);

		if (this.light) this.scene.remove(this.light);
		if (this.light_amb) this.scene.remove(this.light_amb);
		if (this.light_rect) this.scene.remove(this.light_rect);

		//the settings window changes the quality of the shared factory for its preview, so the board keeps the set it was built with
		const lights = this.lightSet = this.dicefactory.realisticLighting ? DiceScene.LIGHTS.realistic : DiceScene.LIGHTS.basic;

		this.light_amb = new HemisphereLight(lights.ambient, lights.ground, lights.ambientIntensity);
		this.scene.add(this.light_amb);

		this.light = new DirectionalLight(lights.spotlight, lights.intensity);
		this.light.position.set(-this.display.containerWidth / 20, maxwidth * 2, -this.display.containerHeight / 20);
		this.light.target.position.set(0, 0, 0);
		this.light.distance = 0;
		this.light.castShadow = this.dicefactory.shadows;
		this.light.shadow.camera.up.set(0, 0, -1);
		this.light.shadow.camera.near = maxwidth / 10;
		this.light.shadow.camera.far = maxwidth * 5;
		this.light.shadow.camera.fov = 50;
		this.light.shadow.bias = -0.00005;
		this._setShadowMapSize();

		const halfWidth  = this.display.containerWidth  / 2;
		const halfHeight = this.display.containerHeight / 2;
		const margin = 2.0;
		this.light.shadow.camera.left   = -halfWidth  * margin;
		this.light.shadow.camera.right  =  halfWidth  * margin;
		this.light.shadow.camera.top    =  halfHeight * margin;
		this.light.shadow.camera.bottom = -halfHeight * margin;
		this.scene.add(this.light);
		this._applySceneLight();

		if (this.desk)
			this.scene.remove(this.desk);

		let shadowplane = new ShadowMaterial();
		shadowplane.opacity = 0.5;
		shadowplane.depthWrite = false;
		//PlaneGeometry defaults to XY, rotate to XZ so it lies flat
		this.desk = new Mesh(new PlaneGeometry(this.display.containerWidth * 3, this.display.containerHeight * 3, 1, 1), shadowplane);
		this.desk.receiveShadow = this.dicefactory.shadows;
		this.desk.rotation.x = -Math.PI / 2;
		this.desk.position.set(0, 0, 0);
		this.scene.add(this.desk);
		this._updateBlobShadows();

		this.renderScene();
	}

	setSceneLight(sceneLight) {
		this.sceneLight = sceneLight;
		if (this.light) this._applySceneLight();
	}

	_applySceneLight() {
		const lights = this.lightSet;
		const tint = this.environmentLight.setRGB(1, 1, 1);
		let level = 1;
		if (this.sceneLight) {
			const { color, darkness } = this.sceneLight;
			const peak = Math.max(color.r, color.g, color.b);
			if (peak > 0) tint.setRGB(...[color.r, color.g, color.b].map(value => 1 + (value / peak - 1) * DiceScene.TINT_STRENGTH));
			level = 1 - darkness * (1 - DiceScene.DARKNESS_FLOOR);
		}
		this.light.color.set(lights.spotlight).multiply(tint);
		this.light.intensity = lights.intensity * level;
		this.light_amb.color.set(lights.ambient).multiply(tint);
		this.light_amb.groundColor.set(lights.ground).multiply(tint);
		this.light_amb.intensity = lights.ambientIntensity * level;
		tint.multiplyScalar(level);
	}

	renderScene() {
		//update animated dice mixers
		if (this.animatedDiceDetected) {
			let animatedMaterials = new Set();
			this.timer.update();
			let delta = this.timer.getDelta();

			this.scene.traverse(obj => {
				if(obj.mixer)
					obj.mixer.update(delta);
				if(obj.material?.mixer)
					animatedMaterials.add(obj.material);
			});

			for (const material of animatedMaterials) {
				material.mixer.update(delta);
			}
		}

		//update time uniform
		game.dice3d.uniforms.time.value = performance.now() / 1000;

		//the uniform is shared by every view and only the board has a scene light, so we set it for its draw only
		const environment = this.sceneLight ? game.dice3d.uniforms.environmentLight.value : null;
		environment?.copy(this.environmentLight);

		//delegate to compositor if set, otherwise direct render
		if (this.compositorRender) {
			this.compositorRender();
		} else {
			this.renderer.render(this.scene, this.camera);
		}
		environment?.setRGB(1, 1, 1);

		if (this._animatedAtCompile !== ShaderUtils.animatedAtCompile) {
			this._animatedAtCompile = ShaderUtils.animatedAtCompile;
			this.animatedDiceDetected ||= DiceScene.needsFrames(this.scene);
		}
	}

	clearScene() {
		while (this.scene.children.length > 0) {
			this.scene.remove(this.scene.children[0]);
		}
		this.desk.material.dispose();
		this.desk.geometry.dispose();
		this.light.shadow.map?.dispose();
		this.blobShadows?.dispose();
		this.blobShadows = null;
		this._disposeBloomPipeline();
	}

	updateBoundaries(dimensions) {
		const prevPxW = this.display.containerWidth / LEGACY_TO_METERS;
		const prevPxH = this.display.containerHeight / LEGACY_TO_METERS;
		const prevMarginPx = this.display.containerMarginPx || { top:0, bottom:0, left:0, right:0 };

		const newPxDimensions = {
			width: dimensions.width ?? prevPxW,
			height: dimensions.height ?? prevPxH,
			margin: {
				top: dimensions.margin?.top ?? prevMarginPx.top ?? 0,
				bottom: dimensions.margin?.bottom ?? prevMarginPx.bottom ?? 0,
				left: dimensions.margin?.left ?? prevMarginPx.left ?? 0,
				right: dimensions.margin?.right ?? prevMarginPx.right ?? 0
			}
		};

		this.display.containerMarginPx = newPxDimensions.margin;
		this.display.containerWidth = newPxDimensions.width * LEGACY_TO_METERS;
		this.display.containerHeight = newPxDimensions.height * LEGACY_TO_METERS;
		this.display.containerMargin = {
			top: newPxDimensions.margin.top * LEGACY_TO_METERS,
			bottom: newPxDimensions.margin.bottom * LEGACY_TO_METERS,
			left: newPxDimensions.margin.left * LEGACY_TO_METERS,
			right: newPxDimensions.margin.right * LEGACY_TO_METERS
		};

		this.updateInnerDimensions();
		this.updateScale(this.config.scale, this.config.autoscale);

		return {
			width: this.display.containerWidth,
			height: this.display.containerHeight,
			margin: this.display.containerMargin
		};
	}

	//update shadow and renderer quality after dicefactory settings change
	updateRenderSettings() {
		this.renderer.shadowMap.enabled = this.dicefactory.shadows;
		this.renderer.shadowMap.type = PCFShadowMap;
		this.light.castShadow = this.dicefactory.shadows;
		this.desk.receiveShadow = this.dicefactory.shadows;
		this._setShadowMapSize();
		this._updateBlobShadows();
	}

	//three.js keeps the map it made at the first size: a new size needs a new map
	_setShadowMapSize() {
		const size = Math.min({ high: 4096, medium: 2048 }[this.dicefactory.shadowQuality] || 1024, this.config.maxShadowMapSize ?? Infinity);
		const shadow = this.light.shadow;
		if (shadow.mapSize.width === size) return;
		shadow.mapSize.set(size, size);
		shadow.map?.dispose();
		shadow.map = null;
	}

	_updateBlobShadows() {
		const wanted = this.dicefactory.blobShadows;
		if (wanted && !this.blobShadows) this.blobShadows = new BlobShadows(this.scene);
		if (!wanted && this.blobShadows) {
			this.blobShadows.dispose();
			this.blobShadows = null;
		}
		this.blobShadows?.setLight(this.light);
		//without shadows on it, the desk would only draw transparent pixels over the whole screen
		//a tray has its own floor for the shadows
		this.desk.visible = this.dicefactory.shadows && !this.trayFloor;
	}

	//set up bloom, gamma correction, and AA post-processing pipeline
	//consumers call this after initialize()
	setupBloomPipeline() {
		if (!this.dicefactory.realisticLighting) return;

		this._bloomBlackColor = new Color(0, 0, 0);
		this._bloomDarkMaterial = new MeshBasicMaterial({ color: 'black' });
		this._bloomHiddenMaterial = new MeshBasicMaterial({ visible: false });
		this._bloomMaterials = {};
		this._bloomLayer = new Layers();
		this._bloomLayer.set(1);

		let renderScene = new RenderPass(this.scene, this.camera);
		const canvasSize = new Vector2(this.display.currentWidth, this.display.currentHeight);
		this.bloomPass = new UnrealBloomPass(canvasSize, game.dice3d.uniforms.bloomStrength.value, game.dice3d.uniforms.bloomRadius.value, game.dice3d.uniforms.bloomThreshold.value);

		this.gammaPass = new ShaderPass(DiceScene.GAMMA_SHADER);
		//a swap after the last pass would draw the next frame in the other target, so both would be allocated
		this.gammaPass.needsSwap = false;

		let size = canvasSize.multiplyScalar(this.renderer.getPixelRatio());
		let options = {
			type: HalfFloatType,
			samples: this.dicefactory.aa == "msaa" ? 4 : 0,
			anisotropy: this.anisotropy,
			resolveDepthBuffer: false
		};
		if (navigator.userAgent.indexOf('Mac OS X') != -1 && navigator.userAgent.indexOf('Chrome') != -1) {
			options.stencilBuffer = true;
			//untested since 6.5.0 rework. may be useless
			options.resolveDepthBuffer = true;
		}
		this.composerTarget = new WebGLRenderTarget(size.x, size.y, options);

		this.bloomComposer = new EffectComposer(this.renderer, this.composerTarget);
		this.bloomComposer.renderToScreen = false;
		//we don't run the antialiasing on bloom pass because everything gets blurred anyway
		this.bloomComposer.renderTarget2.samples = 0;
		this.bloomComposer.addPass(renderScene);
		this.bloomComposer.addPass(this.bloomPass);

		this.finalComposer = new EffectComposer(this.renderer, this.composerTarget);
		this.finalComposer.addPass(renderScene);

		//SMAA has to run on the image with the glow in it, so the glow gets its own pass before SMAA
		this.blendingPass = null;
		if (this.dicefactory.aa == "smaa") {
			this.blendingPass = new ShaderPass(
				new ShaderMaterial({
					uniforms: {
						baseTexture: { value: null },
						bloomTexture: { value: this.bloomComposer.renderTarget2.texture },
					},
					vertexShader: /* glsl */`
						varying vec2 vUv;
						void main() {
							vUv = uv;
							gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
						}
					`,
					fragmentShader: /* glsl */`
						uniform sampler2D baseTexture;
						uniform sampler2D bloomTexture;
						varying vec2 vUv;
						${DiceScene.BLOOM_BLEND}
						void main() {
							gl_FragColor = addBloom(texture2D(baseTexture, vUv), texture2D(bloomTexture, vUv));
						}
					`,
					defines: {}
				}), "baseTexture"
			);
			this.blendingPass.needsSwap = true;
			this.finalComposer.addPass(this.blendingPass);

			this.AAPass = new SMAAPass();
			this.AAPass.renderToScreen = true;
			this.finalComposer.addPass(this.AAPass);
		} else {
			this.gammaPass.uniforms.tBloom.value = this.bloomComposer.renderTarget2.texture;
		}

		this.finalComposer.addPass(this.gammaPass);
		this.setComposerSize(this.display.currentWidth, this.display.currentHeight);

		//a mesh drawn black in the bloom pass (see _darkenNonBloomed): its emissive color doesn't count
		const black = this._bloomBlackColor;
		const bloomLayer = this._bloomLayer;
		const glows = (material, object) => material.userData?.glow || (material.emissive != undefined && !material.emissive.equals(black) && (bloomLayer.test(object.layers) || ShaderUtils.hasObjectBloom(material)));

		//set the compositor render delegate
		this.compositorRender = () => {
			if (this.drawsDirect?.()) {
				game.dice3d.uniforms.globalBloom.value = 0;
				this.renderer.toneMapping = NeutralToneMapping;
				this.renderer.render(this.scene, this.camera);
				this.renderer.toneMapping = NoToneMapping;
				return;
			}
			game.dice3d.uniforms.globalBloom.value = 1;
			if (!this.finalComposer) return;

			let hasEmissive = false;
			if (this.dicefactory.glow) this.scene.traverseVisible(function (object) {
				if (object.material && (object.material.isMaterial ? glows(object.material, object) : Array.isArray(object.material) && object.material.some(material => glows(material, object)))) {
					hasEmissive = true;
					return;
				}
			});
			if (hasEmissive) {
				const hidden = [this.blobShadows?.mesh, this.desk, ...this.glowHidden].filter(object => object?.visible);
				for (const object of hidden) object.visible = false;
				this.scene.traverseVisible(this._darkenNonBloomed.bind(this));
				//three.js draws the shadow maps again at each render, and the glow pass has no use for them
				const shadows = this.renderer.shadowMap.autoUpdate;
				this.renderer.shadowMap.autoUpdate = false;
				this.bloomComposer.render();
				this.renderer.shadowMap.autoUpdate = shadows;
				this.scene.traverseVisible(this._restoreMaterial.bind(this));
				for (const object of hidden) object.visible = true;
			}
			if (this.blendingPass) this.blendingPass.enabled = hasEmissive;
			else this.gammaPass.uniforms.bloom.value = hasEmissive;
			game.dice3d.uniforms.globalBloom.value = 0;
			this.finalComposer.render();
		};
	}

	//three.js reads the size of the target we give to a composer as css pixels, but ours is in device pixels
	//so we set the size again here, in css pixels
	setComposerSize(width, height) {
		this.bloomComposer.setSize(width, height);
		this.finalComposer.setSize(width, height);
		//the bloom pass stays in css pixels so the glow looks the same on a high density screen
		this.bloomPass.setSize(width, height);
	}

	_darkenNonBloomed(obj) {
		if ((obj.isMesh || obj.isLine || obj.isPoints || obj.isSprite) && this._bloomLayer.test(obj.layers) === false && !this._objectGlows(obj.material)) {
			this._bloomMaterials[obj.uuid] = obj.material;
			if (!obj.isMesh) obj.material = this._bloomHiddenMaterial;
			else if (obj.material.isMaterial) obj.material = this._bloomDarkMaterial;
			else obj.material = obj.material.map(material => this._objectGlows(material) ? material : this._bloomDarkMaterial);
		}
	}

	//tabletop objects and effects are out of the bloom layer: a material keeps its own shader with userData.glow, or with the glow edit and an emissive color
	_objectGlows(material) {
		return material.userData?.glow || (ShaderUtils.hasObjectBloom(material) && !material.emissive.equals(this._bloomBlackColor));
	}

	_restoreMaterial(obj) {
		if (this._bloomMaterials[obj.uuid]) {
			obj.material = this._bloomMaterials[obj.uuid];
			delete this._bloomMaterials[obj.uuid];
		}
	}

	_disposeBloomPipeline() {
		if (this.composerTarget)
			this.composerTarget.dispose();
		if (this.bloomPass)
			this.bloomPass.dispose();
		if (this.AAPass)
			this.AAPass.dispose();
		if (this.bloomComposer) {
			this.bloomComposer.renderTarget1.dispose();
			this.bloomComposer.renderTarget2.dispose();
		}
		if (this.finalComposer) {
			this.finalComposer.renderTarget1.dispose();
			this.finalComposer.renderTarget2.dispose();
		}
		this.compositorRender = null;
	}

	updateScale(scale = 100, autoscale = false) {
		this.config.autoscale = autoscale;
		this.config.scale = scale;
		if (autoscale) {
			this.display.scale = this.computeAutoScale();
		} else {
			const autoScaleReference = this.computeAutoScale();
			const BASE = 75;
			const pct = Math.min(100, Math.max(0, scale));
			const normalizedScale = autoScaleReference * (pct / BASE) || 1;
			this.display.scale = normalizedScale;
		}
	}

	//the diagonal of the canvas, or of the roll area the box was built for when the dice size follows it
	computeAutoScale() {
		const reference = this.config.dimensions?.sizeReference;
		const w = reference ? reference.width * LEGACY_TO_METERS : this.display.containerWidth;
		const h = reference ? reference.height * LEGACY_TO_METERS : this.display.containerHeight;
		return Math.sqrt(w * w + h * h) / 13;
	}

	updateInnerDimensions() {
		const m = this.display.containerMargin || { top:0,bottom:0,left:0,right:0 };
		this.display.innerWidth = Math.max(0, this.display.containerWidth - (m.left||0) - (m.right||0));
		this.display.innerHeight = Math.max(0, this.display.containerHeight - (m.top||0) - (m.bottom||0));
		if (!this.display.innerWidth) this.display.innerWidth = this.display.containerWidth;
		if (!this.display.innerHeight) this.display.innerHeight = this.display.containerHeight;
	}

	//position in the roll area: x from 0 (left wall) to 1 (right wall), y from 0 (top wall) to 1 (bottom wall)
	areaToWorld({ x, y }) {
		const walls = this._areaWalls();
		return {
			x: walls.left + x * (walls.right - walls.left),
			z: walls.top + y * (walls.bottom - walls.top)
		};
	}

	worldToArea(x, z) {
		const walls = this._areaWalls();
		return {
			x: (x - walls.left) / (walls.right - walls.left),
			y: (z - walls.top) / (walls.bottom - walls.top)
		};
	}

	areaWalls(area) {
		const margin = area.margins(this.display.containerWidth / LEGACY_TO_METERS, this.display.containerHeight / LEGACY_TO_METERS);
		return this._areaWalls({ top: margin.top * LEGACY_TO_METERS, bottom: margin.bottom * LEGACY_TO_METERS, left: margin.left * LEGACY_TO_METERS, right: margin.right * LEGACY_TO_METERS });
	}

	depthInArea(x, z) {
		return RollArea.depth(this._areaOutline(), x, z);
	}

	clampDie(dicemesh, x, z, inset = BlobShadows.radiusOf(dicemesh)) {
		const [cx, cz] = RollArea.clamp(this.insetArea(inset), x, z);
		return { x: cx, z: cz };
	}

	insetArea(inset) {
		return RollArea.inset(this._areaOutline(), inset);
	}

	//the camera looks straight down on the middle of the layer: a point this high above the floor, in css pixels, is drawn farther from that middle by this part of its foot's distance
	lean(height) {
		return height / (DiceScene.cameraAbove(this.display.currentHeight, this.camera.fov) - height);
	}

	static cameraAbove(layerHeight, fov = DiceScene.FOV) {
		return layerHeight / (2 * Math.tan(fov * Math.PI / 360));
	}

	_areaOutline() {
		return this.areaOutline ?? RollArea.boundary(null, this._areaWalls());
	}

	//same formulas as PhysicsWorker.addBarriers, -Z is the top of the screen
	_areaWalls(m = this.display.containerMargin || { top:0,bottom:0,left:0,right:0 }) {
		const width = this.display.containerWidth;
		const height = this.display.containerHeight;
		return {
			left: (-width + m.left * 2) * BARRIERS_SCALE,
			right: (width - m.right * 2) * BARRIERS_SCALE,
			top: (-height + m.top * 2) * BARRIERS_SCALE,
			bottom: (height - m.bottom * 2) * BARRIERS_SCALE
		};
	}
}

const BUILTIN_ENVIRONMENTS = {
	"foyer_1k": "DICESONICE.AmbianceNeutral",
	"warm_restaurant_night_1k": "DICESONICE.AmbianceTavern",
	"shanghai_bund_1k": "DICESONICE.AmbianceNeon"
};
for (const [id, name] of Object.entries(BUILTIN_ENVIRONMENTS))
	DiceScene.addEnvironment({ id, name, src: `modules/dice-so-nice/textures/equirectangular/${id}.hdr` });
