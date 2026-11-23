import {
	DataTexture,
	FloatType,
	GLSL3,
	LinearFilter,
	LinearMipmapLinearFilter,
	NoBlending,
	RawShaderMaterial,
	RedFormat,
	WebGLRenderTarget
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export class NormalMapPass {

	///!\ The first two vertical blurs are done in place, each row reading the row above already blurred. The dice look like that since 6.0, so we keep it /!\
	static STEPS = {
		x: ["blur", "blur", "blur"],
		y: ["blurInPlace", "blurInPlace", "blur"]
	};

	static _filters = {
		blur: a => a.map((c, i) => (a[Math.max(i - 1, 0)] + 2 * c + a[Math.min(i + 1, a.length - 1)]) * 0.25),
		blurInPlace: a => {
			const o = [...a];
			for (let i = 0; i < a.length; i++)
				o[i] = (o[Math.max(i - 1, 0)] + 2 * a[i] + a[Math.min(i + 1, a.length - 1)]) * 0.25;
			return o;
		},
		smooth: a => a.map((c, i) => a[Math.max(i - 1, 0)] + 2 * c + a[Math.min(i + 1, a.length - 1)]),
		slope: a => a.map((c, i) => a[Math.min(i + 1, a.length - 1)] - a[Math.max(i - 1, 0)])
	};

	//one pass for each renderer: a renderer that draws a material or a texture adds its dispose listener to it, a pass shared by all of them would keep every replaced renderer
	static _passes = new WeakMap();

	//the filter is a kernel along x times a kernel along y, with other weights close to the edges because each step clamps there. We find them by filtering a single white pixel
	static _kernels(steps, size = 64, epsilon = 1e-6) {
		const kernels = { smooth: [], slope: [] };
		for (let p = 0; p < size; p++) {
			for (const last of ["smooth", "slope"]) {
				let line = Array.from({ length: size }, (_, i) => i == p ? 1 : 0);
				for (const step of [...steps, last])
					line = NormalMapPass._filters[step](line);
				for (let o = 0; o < size; o++)
					(kernels[last][o] ??= [])[p] = line[o];
			}
		}
		const middle = size >> 1;
		const used = kernels.smooth[middle].map((w, p) => Math.abs(w) > epsilon || Math.abs(kernels.slope[middle][p]) > epsilon);
		const from = used.indexOf(true) - middle;
		const taps = used.lastIndexOf(true) - middle - from + 1;
		const outputs = [middle, ...Array.from({ length: -from }, (_, i) => i), ...Array.from({ length: taps - 1 + from }, (_, i) => size - 1 - i)];
		const weights = outputs.map(o => ["smooth", "slope"].map(last => Array.from({ length: taps }, (_, t) => kernels[last][o][o + from + t] ?? 0)));
		const range = Math.max(...weights.map(([, slope]) => slope.reduce((sum, w) => sum + Math.abs(w), 0)));
		return { from, taps, first: -from, last: taps - 1 + from, weights, range };
	}

	static _create() {
		const x = NormalMapPass._kernels(NormalMapPass.STEPS.x);
		const y = NormalMapPass._kernels(NormalMapPass.STEPS.y);
		const width = Math.max(x.taps, y.taps);
		const rows = [...x.weights, ...y.weights].flat();
		const data = new Float32Array(width * rows.length);
		rows.forEach((row, r) => data.set(row, r * width));
		const weights = new DataTexture(data, width, rows.length, RedFormat, FloatType);
		weights.needsUpdate = true;

		const defines = {
			X_FROM: x.from, X_TAPS: x.taps, X_FIRST: x.first, X_LAST: x.last,
			Y_FROM: y.from, Y_TAPS: y.taps, Y_FIRST: y.first, Y_LAST: y.last,
			Y_ROW: x.weights.length * 2,
			SLOPE_RANGE: x.range.toFixed(8)
		};
		const vertexShader = /* glsl */`
			in vec3 position;
			void main() {
				gl_Position = vec4( position.xy, 0.0, 1.0 );
			}`;
		const common = /* glsl */`
			precision highp float;
			precision highp int;
			uniform highp sampler2D weights;
			out vec4 color;
			int row( int p, int size, int first, int last ) {
				if ( p < first ) return 2 + p * 2;
				if ( size - 1 - p < last ) return 2 + ( first + size - 1 - p ) * 2;
				return 0;
			}
			//8 bits are not enough between the two passes: a value takes two channels
			vec2 bytes( float k ) {
				float high = floor( k / 256.0 );
				return vec2( high, k - high * 256.0 ) / 255.0;
			}
			float word( vec2 c ) {
				vec2 b = floor( c * 255.0 + 0.5 );
				return b.x * 256.0 + b.y;
			}`;
		const material = (name, fragmentShader, uniforms) => new RawShaderMaterial({
			name,
			glslVersion: GLSL3,
			defines,
			uniforms: { weights: { value: weights }, ...uniforms },
			vertexShader,
			fragmentShader: common + fragmentShader,
			depthTest: false,
			depthWrite: false,
			blending: NoBlending
		});
		//the height of the pixel is taken off before the sums, so a flat area gets a slope of exactly 0: its normal is at 127.5, the smallest error rounds it the other way
		const alongX = material("DiceSoNiceNormalMapX", /* glsl */`
			uniform highp sampler2D bump;
			void main() {
				ivec2 p = ivec2( gl_FragCoord.xy );
				ivec2 size = textureSize( bump, 0 );
				int r = row( p.x, size.x, X_FIRST, X_LAST );
				float center = texelFetch( bump, p, 0 ).r;
				float smoothed = 0.0;
				float slope = 0.0;
				for ( int t = 0; t < X_TAPS; t ++ ) {
					float h = texelFetch( bump, ivec2( clamp( p.x + X_FROM + t, 0, size.x - 1 ), p.y ), 0 ).r;
					smoothed += texelFetch( weights, ivec2( t, r ), 0 ).r * h;
					slope += texelFetch( weights, ivec2( t, r + 1 ), 0 ).r * ( h - center );
				}
				color = vec4( bytes( floor( smoothed / 4.0 * 65535.0 + 0.5 ) ), bytes( 32768.0 + floor( slope / SLOPE_RANGE * 32767.0 + 0.5 ) ) );
			}`, { bump: { value: null } });
		const alongY = material("DiceSoNiceNormalMapY", /* glsl */`
			uniform highp sampler2D lines;
			uniform float strength;
			void main() {
				ivec2 p = ivec2( gl_FragCoord.xy );
				ivec2 size = textureSize( lines, 0 );
				int r = Y_ROW + row( p.y, size.y, Y_FIRST, Y_LAST );
				float center = word( texelFetch( lines, p, 0 ).rg );
				float gx = 0.0;
				float gy = 0.0;
				for ( int t = 0; t < Y_TAPS; t ++ ) {
					vec4 line = texelFetch( lines, ivec2( p.x, clamp( p.y + Y_FROM + t, 0, size.y - 1 ) ), 0 );
					gx += texelFetch( weights, ivec2( t, r ), 0 ).r * ( word( line.ba ) - 32768.0 ) / 32767.0 * SLOPE_RANGE;
					gy += texelFetch( weights, ivec2( t, r + 1 ), 0 ).r * ( word( line.rg ) - center ) / 65535.0 * 4.0;
				}
				vec3 n = normalize( vec3( - gx * strength, - gy * strength, 1.0 ) );
				color = vec4( floor( ( n * 0.5 + 0.5 ) * 255.0 + 0.5 ) / 255.0, 1.0 );
			}`, { lines: { value: null }, strength: { value: 1 } });
		return { quad: new FullScreenQuad(), alongX, alongY };
	}

	static fromBump(renderer, bumpTexture, strength, anisotropy) {
		const { width, height } = bumpTexture.image;
		const normalMap = new DataTexture(new Uint8Array(width * height * 4), width, height);
		normalMap.magFilter = LinearFilter;
		normalMap.minFilter = LinearMipmapLinearFilter;
		normalMap.generateMipmaps = true;
		normalMap.anisotropy = anisotropy;
		//a lost context draws nothing, so we draw when it comes back. With a copy of the bump texture: the material may free the bump texture before that
		if (renderer.getContext().isContextLost()) {
			const bump = bumpTexture.clone();
			renderer.domElement.addEventListener("webglcontextrestored", () => {
				NormalMapPass._draw(renderer, bump, strength, normalMap);
				bump.dispose();
			}, { once: true });
		} else
			NormalMapPass._draw(renderer, bumpTexture, strength, normalMap);
		return normalMap;
	}

	static _draw(renderer, bumpTexture, strength, normalMap) {
		let pass = NormalMapPass._passes.get(renderer);
		if (!pass) NormalMapPass._passes.set(renderer, pass = NormalMapPass._create());
		const { width, height, data } = normalMap.image;
		const lines = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false });
		const normals = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false });
		const target = renderer.getRenderTarget();
		try {
			pass.alongX.uniforms.bump.value = bumpTexture;
			pass.quad.material = pass.alongX;
			renderer.setRenderTarget(lines);
			pass.quad.render(renderer);

			pass.alongY.uniforms.lines.value = lines.texture;
			pass.alongY.uniforms.strength.value = strength;
			pass.quad.material = pass.alongY;
			renderer.setRenderTarget(normals);
			pass.quad.render(renderer);
			renderer.readRenderTargetPixels(normals, 0, 0, width, height, data);
			//uploading the data again takes longer than the whole pass, so this renderer gets a copy made on the gpu. The data is for the next uploads: another renderer, after a dispose or a lost context
			//not copyTextureToTexture: its framebuffers belong to the first context of the renderer, after a lost context it copies nothing
			normalMap.source.dataReady = false;
			normalMap.needsUpdate = true;
			renderer.initTexture(normalMap);
			renderer.copyFramebufferToTexture(normalMap);
			//an update without data only makes the mipmaps, from what was copied
			normalMap.needsUpdate = true;
			renderer.initTexture(normalMap);
			normalMap.source.dataReady = true;
		} finally {
			renderer.setRenderTarget(target);
			pass.alongX.uniforms.bump.value = null;
			pass.alongY.uniforms.lines.value = null;
			lines.dispose();
			normals.dispose();
		}
	}
}
