import {
	DataTexture,
	FloatType,
	GLSL3,
	LinearFilter,
	LinearMipmapLinearFilter,
	NearestFilter,
	NoBlending,
	NoColorSpace,
	RawShaderMaterial,
	UnsignedByteType,
	WebGLRenderTarget
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

//Toksvig: the roughness texture of a 3D model gets mip levels of its own, rougher where its normal map is busy
//from afar, the relief a pixel cannot show turns satin instead of sparkling
export class ToksvigPass {

	static _passes = new WeakMap();
	static _baked = new WeakMap();

	static _create() {
		const vertexShader = /* glsl */`
			in vec3 position;
			void main() {
				gl_Position = vec4( position.xy, 0.0, 1.0 );
			}`;
		const material = (name, fragmentShader, uniforms) => new RawShaderMaterial({
			name,
			glslVersion: GLSL3,
			uniforms,
			vertexShader,
			fragmentShader: /* glsl */`
				precision highp float;
				precision highp int;
				out vec4 color;
				${fragmentShader}`,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending
		});
		//the mean over 2 x 2 texels of the unit normal, decoded as three.js does with normalScale, and of alpha^2: 8 bits leave the normals a little longer or shorter, that would read as a spread
		const first = material("DiceSoNiceToksvigFirst", /* glsl */`
			uniform sampler2D normalMap;
			uniform sampler2D roughnessMap;
			uniform vec2 size;
			uniform vec2 normalScale;
			uniform float roughness;
			vec4 texel( ivec2 p ) {
				vec2 uv = ( vec2( p ) + 0.5 ) / size;
				vec3 t = textureLod( normalMap, uv, 0.0 ).xyz * 2.0 - 1.0;
				float r = textureLod( roughnessMap, uv, 0.0 ).g * roughness;
				return vec4( normalize( vec3( t.xy * normalScale, t.z ) ), r * r * r * r );
			}
			void main() {
				ivec2 p = ivec2( gl_FragCoord.xy ) * 2;
				ivec2 last = ivec2( size ) - 1;
				color = 0.25 * ( texel( min( p, last ) ) + texel( min( p + ivec2( 1, 0 ), last ) )
					+ texel( min( p + ivec2( 0, 1 ), last ) ) + texel( min( p + ivec2( 1, 1 ), last ) ) );
			}`, { normalMap: { value: null }, roughnessMap: { value: null }, size: { value: null }, normalScale: { value: null }, roughness: { value: 1 } });
		const down = material("DiceSoNiceToksvigDown", /* glsl */`
			uniform highp sampler2D previous;
			void main() {
				ivec2 p = ivec2( gl_FragCoord.xy ) * 2;
				ivec2 last = textureSize( previous, 0 ) - 1;
				color = 0.25 * ( texelFetch( previous, min( p, last ), 0 ) + texelFetch( previous, min( p + ivec2( 1, 0 ), last ), 0 )
					+ texelFetch( previous, min( p + ivec2( 0, 1 ), last ), 0 ) + texelFetch( previous, min( p + ivec2( 1, 1 ), last ), 0 ) );
			}`, { previous: { value: null } });
		//kappa of the lobe of the normals from the length of their mean (Banerjee's estimate)
		//1 / (2 kappa) on alpha^2 is the nearest to a supersampled die, 2 / kappa blurs too much
		const out = material("DiceSoNiceToksvigOut", /* glsl */`
			uniform highp sampler2D chain;
			uniform sampler2D roughnessMap;
			uniform vec2 size;
			uniform vec2 offset;
			uniform float level;
			uniform float roughness;
			void main() {
				vec2 p = gl_FragCoord.xy - offset;
				vec4 source = textureLod( roughnessMap, p / size, level );
				if ( level == 0.0 ) {
					color = vec4( source.r, source.g * roughness, source.ba );
					return;
				}
				vec4 mean = texelFetch( chain, ivec2( p ), 0 );
				float r = length( mean.xyz );
				float alpha2 = mean.w;
				if ( r < 0.99999 ) alpha2 += 0.5 * ( 1.0 - r * r ) / ( 3.0 * r - r * r * r );
				color = vec4( source.r, pow( min( alpha2, 1.0 ), 0.25 ), source.ba );
			}`, { chain: { value: null }, roughnessMap: { value: null }, size: { value: null }, offset: { value: null }, level: { value: 0 }, roughness: { value: 1 } });
		return { quad: new FullScreenQuad(), first, down, out };
	}

	static applyTo(material, renderer) {
		const { roughnessMap, normalMap, normalScale } = material;
		if (!renderer || !material.isMeshStandardMaterial || !roughnessMap?.image || !normalMap?.image) return;
		if (!ToksvigPass._sameUvs(roughnessMap, normalMap) || renderer.getContext().isContextLost()) return;
		let baked = ToksvigPass._baked.get(roughnessMap);
		if (!baked) ToksvigPass._baked.set(roughnessMap, baked = new Map());
		const key = normalMap.uuid + "|" + material.roughness + "|" + normalScale.x + "|" + normalScale.y;
		let texture = baked.get(key);
		if (!texture) {
			texture = ToksvigPass._bake(renderer, roughnessMap, normalMap, material.roughness, normalScale);
			if (!texture) return;
			baked.set(key, texture);
		}
		if (material.metalnessMap === roughnessMap) material.metalnessMap = texture;
		material.roughnessMap = texture;
		material.roughness = 1;
		//another map of this material may still use it
		if (!Object.values(material).includes(roughnessMap)) roughnessMap.dispose();
	}

	static _sameUvs(a, b) {
		return a.channel === b.channel && a.rotation === b.rotation && a.offset.equals(b.offset) && a.repeat.equals(b.repeat) && a.center.equals(b.center);
	}

	//made on the gpu and read back. As a data texture it is still there in the other renderers and after a lost context
	static _bake(renderer, roughnessMap, normalMap, roughness, normalScale) {
		//the spread is read from float targets, half floats are too coarse for it
		if (!renderer.extensions.has("EXT_color_buffer_float")) return null;
		let pass = ToksvigPass._passes.get(renderer);
		if (!pass) ToksvigPass._passes.set(renderer, pass = ToksvigPass._create());
		const { width, height } = roughnessMap.image;
		const shift = Math.max(0, Math.round(Math.log2(normalMap.image.width / width)));
		const sizes = [[width, height]];
		while (sizes.at(-1).some(side => side > 1)) sizes.push(sizes.at(-1).map(side => Math.max(1, side >> 1)));
		renderer.initTexture(roughnessMap);
		renderer.initTexture(normalMap);
		const target = renderer.getRenderTarget();
		const chain = [];
		//each read back waits for the gpu, so every level is drawn first (those above 0 side by side in one target), then they are read back twice
		const full = ToksvigPass._bytes(width, height);
		const others = sizes.length > 1 ? ToksvigPass._bytes(sizes.slice(1).reduce((sum, [w]) => sum + w, 0), sizes[1][1]) : null;
		const levels = [];
		try {
			ToksvigPass._level(renderer, pass, null, roughnessMap, roughness, 0, sizes[0], full, 0);
			for (let w = width << shift, h = height << shift, x = 0; chain.length - shift < sizes.length - 1; ) {
				w = Math.max(1, w >> 1);
				h = Math.max(1, h >> 1);
				const link = new WebGLRenderTarget(w, h, { type: FloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false });
				if (chain.length) {
					pass.down.uniforms.previous.value = chain.at(-1).texture;
					pass.quad.material = pass.down;
				} else {
					pass.first.uniforms.size.value = [width << shift, height << shift];
					pass.first.uniforms.normalMap.value = normalMap;
					pass.first.uniforms.roughnessMap.value = roughnessMap;
					pass.first.uniforms.normalScale.value = [normalScale.x, normalScale.y];
					pass.first.uniforms.roughness.value = roughness;
					pass.quad.material = pass.first;
				}
				chain.push(link);
				renderer.setRenderTarget(link);
				pass.quad.render(renderer);
				const level = chain.length - shift;
				if (level > 0) {
					ToksvigPass._level(renderer, pass, link, roughnessMap, roughness, level, sizes[level], others, x);
					x += sizes[level][0];
				}
			}
			levels.push({ data: ToksvigPass._read(renderer, full), width, height });
			const all = others && ToksvigPass._read(renderer, others);
			for (let level = 1, x = 0; level < sizes.length; x += sizes[level++][0]) {
				const [w, h] = sizes[level];
				const data = new Uint8Array(w * h * 4);
				for (let row = 0; row < h; row++)
					data.set(all.subarray((row * others.width + x) * 4, (row * others.width + x + w) * 4), row * w * 4);
				levels.push({ data, width: w, height: h });
			}
		} finally {
			renderer.setRenderTarget(target);
			for (const link of chain) link.dispose();
			full.dispose();
			others?.dispose();
			pass.first.uniforms.normalMap.value = pass.first.uniforms.roughnessMap.value = pass.down.uniforms.previous.value = null;
			pass.out.uniforms.chain.value = pass.out.uniforms.roughnessMap.value = null;
		}
		if (renderer.getContext().isContextLost()) return null;
		const texture = new DataTexture(levels[0].data, width, height);
		texture.mipmaps = levels;
		texture.generateMipmaps = false;
		texture.minFilter = LinearMipmapLinearFilter;
		texture.magFilter = LinearFilter;
		texture.colorSpace = NoColorSpace;
		for (const key of ["wrapS", "wrapT", "anisotropy", "channel", "rotation"])
			texture[key] = roughnessMap[key];
		for (const key of ["offset", "repeat", "center"])
			texture[key].copy(roughnessMap[key]);
		texture.needsUpdate = true;
		return texture;
	}

	static _bytes(width, height) {
		return new WebGLRenderTarget(width, height, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: false });
	}

	static _read(renderer, bytes) {
		const data = new Uint8Array(bytes.width * bytes.height * 4);
		renderer.readRenderTargetPixels(bytes, 0, 0, bytes.width, bytes.height, data);
		return data;
	}

	static _level(renderer, pass, link, roughnessMap, roughness, level, [width, height], bytes, x) {
		const uniforms = pass.out.uniforms;
		uniforms.chain.value = link?.texture ?? null;
		uniforms.roughnessMap.value = roughnessMap;
		uniforms.size.value = [width, height];
		uniforms.offset.value = [x, 0];
		uniforms.level.value = level;
		uniforms.roughness.value = roughness;
		pass.quad.material = pass.out;
		bytes.viewport.set(x, 0, width, height);
		//the clear of the renderer ignores the viewport. Without the scissor each level would erase the others
		bytes.scissor.set(x, 0, width, height);
		bytes.scissorTest = true;
		renderer.setRenderTarget(bytes);
		pass.quad.render(renderer);
	}
}
