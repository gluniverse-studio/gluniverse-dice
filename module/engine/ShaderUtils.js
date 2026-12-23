import { DataTexture, LinearFilter, Material, NoColorSpace, RedFormat, ShaderChunk, ShaderLib, Texture, Vector2 } from 'three';
import { DiceLabelInk } from '../DiceLabelInk.js';
import { DiceLibrary } from './DiceLibrary.js';
import { DiceMaterial } from '../DiceMaterial.js';
import { DiceSystem } from '../DiceSystem.js';
import { DiceShapeLibrary } from './DiceShapeLibrary.js';

export class ShaderUtils {

	//the strength of glowing numbers on the die. What they send to the glow pass is game.dice3d.uniforms.labelGlow
	static LABEL_GLOW = 0.4;
	static _noLabels = null;
	static _noPicture = null;
	static _pictures = new Map();
	static animatedAtCompile = 0;
	static OBJECT_BLOOM_TYPES = new Set(["MeshStandardMaterial", "MeshPhysicalMaterial", "MeshPhongMaterial", "MeshLambertMaterial", "MeshToonMaterial"]);
	static _objectBloomMaterials = new WeakSet();

	static copyUniformValue(value) {
		if (value?.isTexture) return value;
		return value?.clone?.() ?? value;
	}

	static addUniforms(material, ...owners) {
		for (const owner of owners) {
			for (const [name, value] of owner?._uniforms ?? []) {
				material.userData.uniforms ??= {};
				material.userData.uniforms[name] = { value: ShaderUtils.copyUniformValue(value) };
			}
		}
	}

	static addSettingUniforms(material, owner, values, realisticLighting) {
		for (const setting of owner?.settings ?? []) {
			if (!setting.uniform) continue;
			const saved = values?.[setting.id] ?? setting.defaultValue;
			let value = setting.type == DiceSystem.SETTING_TYPE.FILE ? ShaderUtils._settingPicture(material, saved) : owner.settingUniform(setting, saved);
			//the colors of a die are only decoded from sRGB with realistic lighting. Without it the shader gets the numbers of the hex code
			if (value?.isColor && !realisticLighting) value = value.clone().convertLinearToSRGB();
			material.userData.uniforms ??= {};
			material.userData.uniforms[setting.uniform] = { value };
		}
	}

	static _settingPicture(material, path) {
		if (!path) return ShaderUtils.noPicture();
		let picture = ShaderUtils._pictures.get(path);
		if (!picture) {
			const loaded = DiceLibrary.getLoadedImage(path)?.source;
			const texture = new Texture(loaded ?? ShaderUtils.noPicture().image);
			texture.generateMipmaps = false;
			texture.minFilter = LinearFilter;
			texture.colorSpace = NoColorSpace;
			texture.needsUpdate = true;
			picture = { texture, users: 0 };
			ShaderUtils._pictures.set(path, picture);
			if (!loaded) DiceLibrary.loadImage(path).then(found => {
				if (!found?.source) return;
				//on the gpu, three.js made the texture at the size of the white pixel and never resizes it
				texture.dispose();
				texture.image = found.source;
				texture.needsUpdate = true;
				game.dice3d.box?.requestDraw();
			}, () => { });
		}
		picture.users++;
		(material.userData.settingPictures ??= []).push(path);
		return picture.texture;
	}

	static freeSettingPictures(material) {
		const paths = material.userData.settingPictures ?? [];
		delete material.userData.settingPictures;
		for (const path of paths) {
			const picture = ShaderUtils._pictures.get(path);
			if (--picture.users) continue;
			picture.texture.dispose();
			ShaderUtils._pictures.delete(path);
		}
	}

	static noPicture() {
		if (!ShaderUtils._noPicture) {
			const white = new OffscreenCanvas(1, 1);
			const context = white.getContext("2d");
			context.fillStyle = "#ffffff";
			context.fillRect(0, 0, 1, 1);
			ShaderUtils._noPicture = new Texture(white);
			ShaderUtils._noPicture.colorSpace = NoColorSpace;
			ShaderUtils._noPicture.needsUpdate = true;
		}
		return ShaderUtils._noPicture;
	}

	static applyDiceSoNiceShader(shader) {

		//before the callbacks, so they find them in shader.uniforms
		for (const [name, uniform] of Object.entries(this.userData.uniforms ?? {}))
			shader.uniforms[name] = uniform;

        if(this.emissive !== undefined) {
            ShaderUtils.labelLightShaderFragment(shader, this);
            if(game.dice3d.DiceFactory.realisticLighting)
                ShaderUtils.selectiveBloomShaderFragment(shader);
        }

        ShaderUtils.environmentLightShaderFragment(shader);

		if (this.defines?.DSN_FACE_BEND !== undefined)
			ShaderUtils.faceBendShaderFragment(shader);

		if (this.defines?.DSN_RELIEF_REFLECTION !== undefined)
			ShaderUtils.reliefReflectionShaderFragment(shader, this);

		ShaderUtils.reliefGlintShaderFragment(shader);

		//before the normal blending: on a material with a normal map of its own it replaces the include the holographic shift follows
		if (this.defines?.DSN_INK !== undefined)
			ShaderUtils.inkShaderFragment(shader, this);

        // This is the old iridescent shader, which is now deprecated.
        if (this.userData.iridescent) {
            ShaderUtils.iridescentShaderFragment(shader);
        }

        if (shader.shaderName == "MeshPhysicalMaterial" && shader.iridescence) {
            ShaderUtils.iridescenceShaderFragment(shader);
        }

        if (this.userData.advancedGlassMask) {
            ShaderUtils.glassMaskShaderFragment(shader);
        }

        if (this.userData.uniforms?.dsnModelScale) {
            ShaderUtils.modelScaleShaderFragment(shader);
        }

        if (this.userData.uniforms?.detailNormalMap) {
            shader.uniforms.normalMapUvOffset = { value: this.normalMap?.offset ?? new Vector2(0, 0) };
            shader.uniforms.normalMapUvRepeat = { value: this.normalMap?.repeat ?? new Vector2(1, 1) };
            ShaderUtils.normalBlendingShaderFragment(shader);
        }

		ShaderUtils.diceLabelShaderFragment(shader, this);

		// deprecated shader hook
        Hooks.callAll("diceSoNiceShaderOnBeforeCompile", shader, this);

		//material callbacks before the system ones, the docs say so (api/shaders.md)
		const material = DiceMaterial.materials.get(this.userData.registeredMaterial);
		const fragmentShader = shader.fragmentShader;
		const vertexShader = shader.vertexShader;
		const programKey = this.customProgramCacheKey();
		material?._beforeShaderCompile(shader, this);

		// new shader hook system
		if(this.userData.system && game.dice3d.DiceFactory.systems.has(this.userData.system)) {
			const system = game.dice3d.DiceFactory.systems.get(this.userData.system);
			system.beforeShaderCompile(shader, this);
		}

		//packs made before setAnimated animate their shader with our time uniform, without telling us
		//dsnInkTime doesn't count because every ink binds it, animated or not
		const time = game.dice3d.uniforms.time;
		if (!this.userData.animated && Object.entries(shader.uniforms).some(([name, uniform]) => uniform === time && name !== "dsnInkTime")) {
			this.userData.animated = true;
			ShaderUtils.animatedAtCompile++;
		}

		if(fragmentShader != shader.fragmentShader || vertexShader != shader.vertexShader) {
			//without its own cache key, three.js reuses this program for the dice with no shader edits, and the edits leak to them
			if(material) {
				this.userData.shaderCacheKey = DiceSystem.generateHash(shader.fragmentShader+shader.vertexShader);
				this.customProgramCacheKey = () => this.userData.shaderCacheKey;
				this.needsUpdate = true;
			}
			//three.js already picked the cache key for this program. We only keep the changes if it's the key of the modified shader
			if(programKey !== this.userData.shaderCacheKey) {
				shader.fragmentShader = fragmentShader;
				shader.vertexShader = vertexShader;
			}
		}
    }

	static selectiveBloomShaderFragment(shader) {
		shader.uniforms.globalBloom = game.dice3d.uniforms.globalBloom;
		const glowSetting = !!shader.uniforms.dsnMaterialGlow;
		shader.fragmentShader = /* glsl */`
			uniform float globalBloom;
			${glowSetting ? "uniform float dsnMaterialGlow;" : ""}
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <dithering_fragment>`,
			/* glsl */`#include <dithering_fragment>
			if (globalBloom > 0.5) {
				${!glowSetting ? "" : shader.fragmentShader.includes("dsnLabelGlow") ? "diceGlow = mix( dsnLabelGlow, diceGlow, dsnMaterialGlow );" : "diceGlow *= dsnMaterialGlow;"}
				#ifdef USE_EMISSIVEMAP
					gl_FragColor.rgb = emissiveColor.rgb * emissive * ( totalEmissiveRadiance - diceLabelLight ) + diceGlow;
				#else
					gl_FragColor.rgb = diceGlow;
				#endif
			}
		`
		);
	}

	static hasObjectBloom(material) {
		return ShaderUtils._objectBloomMaterials.has(material);
	}

	static addObjectBloom(material) {
		if (!ShaderUtils.OBJECT_BLOOM_TYPES.has(material.type) || material.onBeforeCompile === ShaderUtils.applyDiceSoNiceShader || ShaderUtils._objectBloomMaterials.has(material)) return;
		ShaderUtils._objectBloomMaterials.add(material);
		const compile = material.onBeforeCompile;
		const key = material.customProgramCacheKey;
		material.onBeforeCompile = function (shader, renderer) {
			compile.call(this, shader, renderer);
			ShaderUtils.environmentLightShaderFragment(shader);
			//without realistic lighting there is no bloom composer, and globalBloom stays at 1: the object would only draw its glow
			if (game.dice3d?.DiceFactory?.realisticLighting) ShaderUtils.objectBloomShaderFragment(shader);
		};
		//the default key of three.js is the source of onBeforeCompile, which would now be the function above for every material
		material.customProgramCacheKey = function () {
			return (key === Material.prototype.customProgramCacheKey ? compile.toString() : key.call(this)) + "|dsnObjectBloom";
		};
		material.needsUpdate = true;
	}

	static objectBloomShaderFragment(shader) {
		shader.uniforms.globalBloom = game.dice3d.uniforms.globalBloom;
		shader.fragmentShader = /* glsl */`
			uniform float globalBloom;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <dithering_fragment>`,
			/* glsl */`#include <dithering_fragment>
			if (globalBloom > 0.5) gl_FragColor.rgb = totalEmissiveRadiance;
		`
		);
	}

	static environmentLightShaderFragment(shader) {
		shader.uniforms.environmentLight = game.dice3d.uniforms.environmentLight;
		shader.fragmentShader = /* glsl */`
			uniform vec3 environmentLight;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <lights_fragment_maps>`,
			//irradiance already has the light of the scene in it, only what the environment adds is dimmed
			/* glsl */`#ifdef RE_IndirectDiffuse
				vec3 irradianceWithoutEnvironment = irradiance;
			#endif
			#include <lights_fragment_maps>
			#ifdef USE_ENVMAP
				#ifdef RE_IndirectDiffuse
					irradiance = irradianceWithoutEnvironment + ( irradiance - irradianceWithoutEnvironment ) * environmentLight;
				#endif
				#ifdef RE_IndirectSpecular
					radiance *= environmentLight;
					clearcoatRadiance *= environmentLight;
				#endif
			#endif`
		).replace(
			/* glsl */`#include <envmap_fragment>`,
			//phong and lambert with a cube map mix or add it to the light once lit. A multiply only scales the light, already dimmed
			/* glsl */`#ifdef USE_ENVMAP
				vec3 lightWithoutEnvironment = outgoingLight;
			#endif
			#include <envmap_fragment>
			#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_CUBE ) && !defined( ENVMAP_BLENDING_MULTIPLY )
				#ifdef ENVMAP_BLENDING_MIX
					lightWithoutEnvironment *= 1.0 - specularStrength * reflectivity;
				#endif
				outgoingLight = lightWithoutEnvironment + ( outgoingLight - lightWithoutEnvironment ) * environmentLight;
			#endif`
		);
	}

	static iridescenceShaderFragment(shader) {
		// We only need to change the color channel used by the ThreeJS shader for the iridescenceMap from red to blue.
		// This is because we want to use the metallic channel for the iridescenceMap.
		shader.fragmentShader = shader.fragmentShader.replace(/* glsl */`#include <lights_physical_fragment>`,
			/* glsl */`#include <lights_physical_fragment>
				#ifdef USE_IRIDESCENCE
					material.iridescence = iridescence;
					#ifdef USE_IRIDESCENCEMAP
						material.iridescence *= texture2D( iridescenceMap, vUv ).b;
					#endif
				#endif`);
	}
	// This is the old iridescent shader, which is now deprecated.
	static iridescentShaderFragment(shader) {
		shader.uniforms.iridescenceLookUp = game.dice3d.uniforms.iridescenceLookUp;
		shader.uniforms.iridescenceNoise = game.dice3d.uniforms.iridescenceNoise;
		shader.uniforms.boost = game.dice3d.uniforms.boost;

		shader.vertexShader = /* glsl */`
			varying vec3 viWorldPosition;
			varying vec3 viWorldNormal;
			${shader.vertexShader}
		`.replace(
			/* glsl */`#include <fog_vertex>`,
			/* glsl */`#include <fog_vertex>
			viWorldPosition = worldPosition.xyz;
			viWorldNormal = mat3(modelMatrix) * normalize(normal);
			`
		);

		shader.fragmentShader = /* glsl */`
			varying vec3 viWorldPosition;
			varying vec3 viWorldNormal;
			
			uniform sampler2D iridescenceLookUp;
			uniform sampler2D iridescenceNoise;
			uniform float boost;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <transmission_fragment>`,
			/* glsl */`vec3 viewWorldDir = normalize(viWorldPosition - cameraPosition);
			vec3 iNormal = normalize(viWorldNormal); 
			float NdotV = max(-dot(viewWorldDir, iNormal), 0.0);
			float fresnelFactor = pow(1.0 - NdotV, 5.0);
			float noise = texture2D(iridescenceNoise, vUv/2.0).r;
			vec3 airy = texture2D(iridescenceLookUp, vec2(NdotV * .99, noise)).xyz;
			
			if(metalnessFactor >= 1.0) {
				totalSpecular = totalSpecular  * airy * boost;
			}

			#include <transmission_fragment>`
		);
	}

	//advanced glass: inline the transmission_fragment chunk with a contrast curve on
	//the transmissionMap sample. the bump canvas (white bg / grey #555 labels) is
	//bound as transmissionMap, so the curve crushes labels to 0 (solid) while the
	//body stays at 1 (full transmission). everything else matches the stock chunk.
	static glassMaskShaderFragment(shader) {
		shader.fragmentShader = shader.fragmentShader.replace(
			/* glsl */`#include <transmission_fragment>`,
			/* glsl */`#ifdef USE_TRANSMISSION

				material.transmission = transmission;
				material.transmissionAlpha = 1.0;
				material.thickness = thickness;
				material.attenuationDistance = attenuationDistance;
				material.attenuationColor = attenuationColor;

				#ifdef USE_TRANSMISSIONMAP
					material.transmission *= smoothstep( 0.6, 0.9, texture2D( transmissionMap, vTransmissionMapUv ).r );
				#endif

				#ifdef USE_THICKNESSMAP
					material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
				#endif

				vec3 pos = vWorldPosition;
				vec3 v = normalize( cameraPosition - pos );
				vec3 n = transformNormalByInverseViewMatrix( normal, viewMatrix );

				vec4 transmitted = getIBLVolumeRefraction(
					n, v, material.roughness, material.diffuseContribution, material.specularColorBlended, material.specularF90,
					pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
					material.attenuationColor, material.attenuationDistance );

				material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );

				totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );

			#endif`
		);
	}

	//gltf models are scaled down by a container.
	//this create an issue for attenuationDistance that works in world units, so we scale it
	static modelScaleShaderFragment(shader) {
		shader.fragmentShader = /* glsl */`
			uniform float dsnModelScale;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <transmission_fragment>`,
			ShaderChunk.transmission_fragment
		).replace(
			/* glsl */`material.attenuationDistance = attenuationDistance;`,
			/* glsl */`material.attenuationDistance = attenuationDistance * ( dsnModelScale > 0.0 ? dsnModelScale : 1.0 );`
		);
	}

	//materials with the same program key share one source: the body of diceLabel() only follows what is in the key (a normal map, a color map, a model, a normal map of its own)
	static diceLabelShaderFragment(shader, material) {
		const uniforms = material.userData.uniforms;
		let field = null;
		let declarations = "";
		if (!uniforms?.dsnModelScale) {
			if (uniforms?.detailNormalMap && material.normalMap)
				field = /* glsl */`texture2D( detailNormalMap, ( vNormalMapUv - normalMapUvOffset ) / normalMapUvRepeat ).a`;
			else if (material.normalMap)
				field = /* glsl */`texture2D( normalMap, vNormalMapUv ).a`;
			else if (material.map) {
				//a material without a field (an effect model) reads an empty one: White Glow calls diceLabel() in every material
				shader.uniforms.diceLabelMap = { value: material.userData.labelMap ?? ShaderUtils.noLabels() };
				declarations = /* glsl */`uniform sampler2D diceLabelMap;`;
				field = /* glsl */`texture2D( diceLabelMap, vMapUv ).r`;
			}
		}
		if (field) {
			shader.uniforms.dsnLabelOutline = uniforms?.dsnLabelOutline ?? { value: 0 };
			declarations += /* glsl */`
				uniform float dsnLabelOutline;
				#ifdef DSN_LABEL_OUTLINE_FACES
					uniform vec4 dsnLabelOutlineFaces[ 8 ];
				#endif
				#ifdef DSN_LABEL_OUTLINE_CORNERS
					uniform vec4 dsnLabelOutlineCorners;
				#endif`;
		}
		const size = /* glsl */`
			uniform float dsnDieSize;
			float diceSize() {
				return dsnDieSize;
			}`;
		shader.vertexShader = /* glsl */`
			#if defined( DSN_INK ) || defined( DSN_LABEL_OUTLINE_CORNERS )
				varying vec3 vDsnInkPosition;
			#endif
			#if defined( DSN_INK_FACES ) || defined( DSN_LABEL_OUTLINE_FACES )
				attribute float dsnFaceKey;
				flat varying float vDsnFaceKey;
			#endif
			${size}
			${shader.vertexShader}
		`.replace(
			/* glsl */`#include <begin_vertex>`,
			/* glsl */`#include <begin_vertex>
			#if defined( DSN_INK ) || defined( DSN_LABEL_OUTLINE_CORNERS )
				vDsnInkPosition = normalize( position );
			#endif
			#if defined( DSN_INK_FACES ) || defined( DSN_LABEL_OUTLINE_FACES )
				vDsnFaceKey = dsnFaceKey;
			#endif`
		);
		//declared at the top so that a function placed after #include <common> can call it
		shader.fragmentShader = /* glsl */`
			${field ? "#define DICE_LABEL" : ""}
			${declarations}
			#if defined( DSN_INK ) || defined( DSN_LABEL_OUTLINE_CORNERS )
				varying vec3 vDsnInkPosition;
			#endif
			#if defined( DSN_INK_FACES ) || defined( DSN_LABEL_OUTLINE_FACES )
				flat varying float vDsnFaceKey;
			#endif
			float diceLabel();
			float diceLabelOutline();
			bool diceGlowPass();
			vec3 diceGlow = vec3( 0.0 );
			${size}
			${shader.fragmentShader}
		`.replace(/* glsl */`void main() {`, /* glsl */`float diceLabel() {
				return ${field ? `${field} * 2.0 - 1.0` : "-1.0"};
			}
			bool diceGlowPass() {
				return ${shader.uniforms.globalBloom ? "globalBloom > 0.5" : "false"};
			}
			#if defined( DSN_INK_CORNERS ) || defined( DSN_LABEL_OUTLINE_CORNERS )
				//the corners of the d4 that show 1, 2, 3 and 4: a label is drawn by the corner of its value
				float dsnD4Corner( vec4 values ) {
					vec4 near = vec4(
						${DiceShapeLibrary.D4_CORNERS.map(corner => `dot( vDsnInkPosition, vec3( ${corner.map(value => value < 0 ? "- 1.0" : "1.0").join(", ")} ) )`).join(",\n\t\t\t\t\t\t")}
					);
					float best = max( max( near.x, near.y ), max( near.z, near.w ) );
					return near.x == best ? values.x : near.y == best ? values.y : near.z == best ? values.z : values.w;
				}
			#endif
			float diceLabelOutline() {
				${field ? /* glsl */`#if defined( DSN_LABEL_OUTLINE_FACES )
					int key = int( vDsnFaceKey + 0.5 );
					return diceLabel() + ( key < 32 ? dsnLabelOutlineFaces[ key / 4 ][ key % 4 ] : dsnLabelOutline );
				#elif defined( DSN_LABEL_OUTLINE_CORNERS )
					return diceLabel() + dsnD4Corner( dsnLabelOutlineCorners );
				#else
					return diceLabel() + dsnLabelOutline;
				#endif` : "return -1.0;"}
			}
			void main() {`);
	}

	static noLabels() {
		if (!ShaderUtils._noLabels) {
			ShaderUtils._noLabels = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat);
			ShaderUtils._noLabels.needsUpdate = true;
		}
		return ShaderUtils._noLabels;
	}

	//White Glow is compiled in every die so that its first play compiles nothing: the effect only sets diceBright on the material of its die
	static labelLightShaderFragment(shader, material) {
		if (!shader.fragmentShader.includes(/* glsl */`#include <emissivemap_fragment>`)) return;
		material.userData.uniforms ??= {};
		shader.uniforms.diceBright = material.userData.uniforms.diceBright ??= { value: 0 };
		shader.uniforms.diceLabelGlow = game.dice3d.uniforms.labelGlow;
		shader.fragmentShader = /* glsl */`
			uniform float diceBright;
			uniform float diceLabelGlow;
			${shader.fragmentShader}
		`.replace(/* glsl */`#include <emissivemap_fragment>`, /* glsl */`#include <emissivemap_fragment>
			vec3 diceLabelLight = vec3( 0.0 );
			vec3 dsnLabelGlow = vec3( 0.0 );
			#ifdef DSN_INK_GLOW
			{
				//the numbers glow in their color at full brightness, so a dark red glows as much as a light one. A grey has no color: it glows as bright as it is, black not at all
				float top = max( max( diffuseColor.r, diffuseColor.g ), diffuseColor.b );
				float low = min( min( diffuseColor.r, diffuseColor.g ), diffuseColor.b );
				vec3 hue = top > 1e-4 ? mix( diffuseColor.rgb, diffuseColor.rgb / top, ( top - low ) / top ) : vec3( 0.0 );
				float glow = dsnInkWeight * dsnInkValue.glow * dsnInkSlot.y;
				diceLabelLight += ${ShaderUtils.LABEL_GLOW.toFixed(3)} * glow * hue;
				dsnLabelGlow += diceLabelGlow * glow * hue;
			}
			#endif
			if ( diceBright > 0.0 ) {
				float label = diceLabel();
				float edge = max( fwidth( label ), 0.02 );
				float numbers = smoothstep( - edge, edge, label );
				diceLabelLight += 0.8 * diceBright * mix( saturate( 1.0 + label ), 1.0, numbers );
				dsnLabelGlow += vec3( 0.6 * diceBright * numbers );
			}
			diceGlow += dsnLabelGlow;
			//the glow pass keeps the emissive of the die apart, what a package adds to it later included
			totalEmissiveRadiance += diceLabelLight;`);
	}

	//a flat metal face mirrors the same patch of the environment all over, so its normal leans away from the middle of the face
	static faceBendShaderFragment(shader) {
		shader.vertexShader = /* glsl */`
			varying vec3 vDsnCentre;
			${shader.vertexShader}
		`.replace(
			/* glsl */`#include <project_vertex>`,
			/* glsl */`#include <project_vertex>
			vDsnCentre = ( modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;`
		);
		shader.fragmentShader = /* glsl */`
			varying vec3 vDsnCentre;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <emissivemap_fragment>`,
			/* glsl */`#ifndef FLAT_SHADED
			{
				vec3 dsnFace = normalize( vNormal );
				vec3 dsnPoint = - vViewPosition - vDsnCentre;
				float dsnHeight = dot( dsnPoint, dsnFace );
				if ( dsnHeight > 0.0 ) normal = normalize( normal + DSN_FACE_BEND * ( dsnPoint - dsnFace * dsnHeight ) / length( dsnPoint ) );
			}
			#endif
			#include <emissivemap_fragment>`
		);
	}

	static RELIEF_SAMPLES = [[-0.4375, -0.3125], [0.0625, -0.4375], [0.3125, -0.0625], [-0.1875, 0.0625], [-0.3125, 0.4375], [0.1875, 0.3125], [0.4375, 0.1875], [-0.0625, -0.1875]];

	//on metal, a pixel on the walls of the numbers reflects one point of the room, and it flickers when the die moves
	//so we average the reflection of the room over the relief inside the pixel
	static reliefReflectionShaderFragment(shader, material) {
		const detail = !!material.userData.uniforms?.detailNormalMap;
		const map = detail ? "detailNormalMap" : "normalMap";
		const reliefNormal = texel => detail
			? /* glsl */`normalize( tbn * vec3( dsnBase.xy + ( ${texel} ).xy * detailNormalScale, dsnBase.z ) )`
			: /* glsl */`normalize( tbn * vec3( ( ${texel} ).xy * normalScale, ( ${texel} ).z ) )`;
		const scale = (1 / Math.sqrt(ShaderUtils.RELIEF_SAMPLES.length)).toFixed(4);
		const samples = ShaderUtils.RELIEF_SAMPLES.map(([x, y]) => /* glsl */`{
						vec3 dsnSample = textureGrad( ${map}, dsnUv + dsnDx * ${x.toFixed(4)} + dsnDy * ${y.toFixed(4)}, dsnDx * ${scale}, dsnDy * ${scale} ).xyz * 2.0 - 1.0;
						dsnRadiance += getIBLRadiance( geometryViewDir, normalize( normal + ${reliefNormal("dsnSample")} - dsnCentre ), material.roughness );
					}`).join("\n");
		shader.fragmentShader = shader.fragmentShader.replace(/* glsl */`#include <lights_fragment_maps>`, /* glsl */`#include <lights_fragment_maps>
			#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( USE_NORMALMAP_TANGENTSPACE ) && ! defined( USE_ANISOTROPY )
			{
				vec2 dsnUv = ${detail ? "( vNormalMapUv - normalMapUvOffset ) / normalMapUvRepeat" : "vNormalMapUv"};
				vec2 dsnDx = dFdx( dsnUv ), dsnDy = dFdy( dsnUv );
				vec4 dsnTexel = texture2D( ${map}, dsnUv );
				${detail ? /* glsl */`vec3 dsnBase = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
				dsnBase.xy *= normalScale;` : ""}
				//the label field is between in and out on the walls of the numbers, and a filtered normal of a texture relief is short
				if ( material.metalness > 0.1 && ( ( dsnTexel.a > 0.02 && dsnTexel.a < 0.98 ) || length( dsnTexel.xyz * 2.0 - 1.0 ) < 0.995 ) ) {
					vec3 dsnCentre = ${reliefNormal("dsnTexel.xyz * 2.0 - 1.0")};
					vec3 dsnRadiance = vec3( 0.0 );
					${samples}
					radiance = dsnRadiance / ${ShaderUtils.RELIEF_SAMPLES.length.toFixed(1)};
				}
			}
			#endif`);
	}

	//a pixel of a relief that reflects a window of the room is a white dot, so the reflection of the room is limited where the relief tilts the surface
	static reliefGlintShaderFragment(shader) {
		shader.fragmentShader = shader.fragmentShader.replace(/* glsl */`#include <lights_fragment_end>`, /* glsl */`#if defined( RE_IndirectSpecular )
			{
				float dsnTilt = smoothstep( 0.02, 0.15, length( normal - nonPerturbedNormal ) );
				float dsnPeak = max( max( radiance.r, radiance.g ), radiance.b );
				if ( dsnPeak > 6.0 ) radiance = mix( radiance, radiance * ( 6.0 / dsnPeak ), dsnTilt );
			}
			#endif
			#include <lights_fragment_end>`);
	}

	//the code of every ink of the material is in its shader, and the slot of a face tells which one draws its numbers
	static inkShaderFragment(shader, material) {
		const inks = (material.userData.inks ?? []).map(id => DiceLabelInk.inks.get(id));
		const code = inks.map((ink, i) => ink.shader.replace(/\bdiceInkLight\b/g, `dsnInkLight${i + 1}`).replace(/\bdiceInk\b/g, `dsnInk${i + 1}`)).join("\n");
		const call = (name, args, used = () => true) => inks.map((ink, i) => used(ink) ? /* glsl */`if ( dsnInkCode == ${i + 1} ) ${name}${i + 1}( ${args} );` : "").filter(Boolean).join(" else ");
		const light = call("dsnInkLight", "dsnInkLit, dsnInkValue, dsnInkInfo", ink => ink._uses("diceInkLight"));
		shader.uniforms.dsnInkTime = game.dice3d.uniforms.time;
		shader.fragmentShader = /* glsl */`
			uniform vec4 dsnInk;
			uniform float dsnInkTime;
			#if defined( DSN_INK_FACES ) || defined( DSN_INK_CORNERS )
				uniform vec4 dsnInkSlots[ 4 ];
			#endif
			#ifdef DSN_INK_FACES
				uniform vec4 dsnInkFaces[ 8 ];
			#endif
			#ifdef DSN_INK_CORNERS
				uniform vec4 dsnInkCorners;
			#endif
			#ifdef DSN_INK_CUBE
				uniform samplerCube dsnInkCube;
			#endif
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <common>`,
			/* glsl */`#include <common>
			struct DiceInk {
				vec3 color;
				float metalness;
				float roughness;
				float clearcoat;
				float glow;
			};
			struct DiceInkInfo {
				float label;
				vec3 position;
				vec3 normal;
				vec3 view;
				float time;
			};
			${code}`
		).replace(
			/* glsl */`#include <normal_fragment_maps>`,
			//fwidth is 0 where the field is flat, and smoothstep needs two different edges. It is huge across an edge of the die: the ink stays near the numbers
			/* glsl */`#include <normal_fragment_maps>
			float dsnInkLabel = diceLabel();
			float dsnInkEdge = clamp( fwidth( dsnInkLabel ), 1e-4, 0.5 );
			//x is the ink of the slot, y is 1 if its numbers glow, z is 1 for a picture
			#ifdef DSN_INK_FACES
				int dsnInkKey = int( vDsnFaceKey + 0.5 );
				vec4 dsnInkSlot = dsnInkSlots[ dsnInkKey < 32 ? int( dsnInkFaces[ dsnInkKey / 4 ][ dsnInkKey % 4 ] ) : 0 ];
			#elif defined( DSN_INK_CORNERS )
				vec4 dsnInkSlot = dsnInkSlots[ int( dsnD4Corner( dsnInkCorners ) ) ];
			#else
				vec4 dsnInkSlot = dsnInk;
			#endif
			float dsnInkWeight = smoothstep( - dsnInkEdge, dsnInkEdge, dsnInkLabel );
			float dsnInkSurface = dsnInkWeight * ( 1.0 - dsnInkSlot.z );
			float dsnInkCoat = 0.0;
			#ifdef STANDARD
				#ifdef USE_CLEARCOAT
					dsnInkCoat = clearcoat;
				#endif
				DiceInk dsnInkValue = DiceInk( diffuseColor.rgb, metalnessFactor, roughnessFactor, dsnInkCoat, dsnInkSlot.y );
			#elif defined( PHONG )
				//the roughness of an exponent s is sqrt( 2 / ( s + 2 ) )
				DiceInk dsnInkValue = DiceInk( diffuseColor.rgb, 0.0, sqrt( 2.0 / ( shininess + 2.0 ) ), 0.0, dsnInkSlot.y );
			#else
				DiceInk dsnInkValue = DiceInk( diffuseColor.rgb, 0.0, 1.0, 0.0, dsnInkSlot.y );
			#endif
			DiceInkInfo dsnInkInfo = DiceInkInfo( dsnInkLabel, vDsnInkPosition, normal, normalize( vViewPosition ), dsnInkTime );
			int dsnInkCode = int( dsnInkSlot.x + 0.5 );
			${call("dsnInk", "dsnInkValue, dsnInkInfo")}
			float dsnInkMetal = dsnInkValue.metalness * dsnInkSurface;
			#ifdef STANDARD
				metalnessFactor = mix( metalnessFactor, dsnInkValue.metalness, dsnInkSurface );
				roughnessFactor = mix( roughnessFactor, dsnInkValue.roughness, dsnInkSurface );
			#endif
			diffuseColor.rgb = mix( diffuseColor.rgb, dsnInkValue.color, dsnInkSurface );`
		).replace(
			/* glsl */`#include <lights_physical_fragment>`,
			/* glsl */`#include <lights_physical_fragment>
			#ifdef USE_CLEARCOAT
				material.clearcoat = saturate( material.clearcoat + ( dsnInkValue.clearcoat - dsnInkCoat ) * dsnInkWeight );
				material.clearcoatRoughness = mix( material.clearcoatRoughness, 0.045, dsnInkWeight * saturate( dsnInkValue.clearcoat - dsnInkCoat ) );
			#endif`
		).replace(
			/* glsl */`#include <lights_phong_fragment>`,
			//phong has no metalness, so the color of the numbers goes into the highlight and the reflection
			//the exponent of a roughness r is 2 / r^2 - 2
			/* glsl */`#include <lights_phong_fragment>
			material.diffuseColor *= 1.0 - dsnInkMetal;
			material.specularColor = mix( material.specularColor, diffuseColor.rgb, dsnInkMetal );
			material.specularShininess = mix( material.specularShininess, 2.0 / pow2( max( dsnInkValue.roughness, 0.05 ) ) - 2.0, dsnInkSurface );`
		).replace(
			/* glsl */`#include <opaque_fragment>`,
			//x is flipped as three.js does for a cube map that is not a render target
			/* glsl */`#ifdef DSN_INK_CUBE
				vec3 dsnInkReflect = transformDirectionByInverseViewMatrix( reflect( - geometryViewDir, normal ), viewMatrix );
				outgoingLight += textureCube( dsnInkCube, vec3( - dsnInkReflect.x, dsnInkReflect.yz ) ).rgb * environmentLight * diffuseColor.rgb * dsnInkMetal;
			#elif defined( PHONG ) && defined( ENVMAP_TYPE_CUBE )
				outgoingLight += envColor.rgb * environmentLight * diffuseColor.rgb * dsnInkMetal;
			#endif
			${light ? /* glsl */`vec3 dsnInkLit = outgoingLight;
			${light}
			outgoingLight = mix( outgoingLight, dsnInkLit, dsnInkSurface );` : ""}
			#include <opaque_fragment>`
		);
	}

	static normalBlendingShaderFragment(shader) {
		shader.fragmentShader = /* glsl */`
			uniform sampler2D detailNormalMap;
			uniform float detailNormalScale;
			uniform vec2 normalMapUvOffset;
			uniform vec2 normalMapUvRepeat;
			${shader.fragmentShader}
		`.replace(
			/* glsl */`#include <normal_fragment_maps>`,
			/* glsl */`#ifdef USE_NORMALMAP_OBJECTSPACE

				normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;

				#ifdef FLIP_SIDED
					normal = - normal;
				#endif

				#ifdef DOUBLE_SIDED
					normal = normal * faceDirection;
				#endif

				normal = normalize( normalMatrix * normal );

			#elif defined( USE_NORMALMAP_TANGENTSPACE )

				vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;

				#if defined( USE_PACKED_NORMALMAP )
					mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
				#endif

				mapN.xy *= normalScale;

				vec2 detailUv = (vNormalMapUv - normalMapUvOffset) / normalMapUvRepeat;
				vec3 detailN = texture2D( detailNormalMap, detailUv ).xyz * 2.0 - 1.0;
				detailN.xy *= detailNormalScale;
				mapN = normalize( vec3( mapN.xy + detailN.xy, mapN.z ) );

				normal = normalize( tbn * mapN );

			#elif defined( USE_BUMPMAP )

				normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );

			#endif`
		);
	}
}

//three.js r188 changed metals to also reflect the ambient and hemisphere lights, which makes them brighter. We turn it off to keep the same visuals
ShaderChunk.lights_fragment_begin = /* glsl */`#define getIndirectLightRadiance( direction, normal, roughness ) vec3( 0.0 )
	${ShaderChunk.lights_fragment_begin}`;

//under MSAA a pixel on the outline of a die is lit from a point outside of its triangle and it shows as a white dot
//centroid keeps this point inside the triangle
for (const lib of [ShaderLib.standard, ShaderLib.physical]) {
	lib.vertexShader = /* glsl */`#undef varying
	#define varying centroid out
	${lib.vertexShader}`;
		lib.fragmentShader = /* glsl */`#undef varying
	#define varying centroid in
	${lib.fragmentShader}`;
}