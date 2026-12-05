import {
	DataTexture,
	FloatType,
	GLSL3,
	LinearFilter,
	LinearMipmapLinearFilter,
	NoBlending,
	RawShaderMaterial,
	RedFormat,
	RGFormat,
	WebGLRenderTarget
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export class NormalMapPass {

	///!\ The first two vertical blurs are done in place, each row reading the row above already blurred. The dice look like that since 6.0, so we keep it /!\
	static STEPS = {
		x: ["blur", "blur", "blur"],
		y: ["blurInPlace", "blurInPlace", "blur"]
	};
	static SMALL_FACE_STEPS = { x: [], y: [] };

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

	//passes for each renderer: a renderer that draws a material or a texture adds its dispose listener to it, a pass shared by all of them would keep every replaced renderer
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

	//texels of the distance on each side of an edge: 8 on the faces of 256 px of the board, so a distance is the same place on the die at another size
	static _band(tileSize) {
		return Math.max(2, Math.round(8 * tileSize / 256));
	}

	//r is the nearest texel covered by a label on the row, g the nearest one not fully covered
	static _LABEL_X = /* glsl */`
		uniform highp sampler2D label;
		void main() {
			ivec2 p = ivec2( gl_FragCoord.xy );
			ivec2 size = textureSize( label, 0 );
			vec2 found = vec2( 255.0 );
			for ( int k = 0; k <= LABEL_BAND; k ++ ) {
				for ( int side = 1; side >= - 1; side -= 2 ) {
					int x = p.x + k * side;
					if ( x < 0 || x >= size.x || ( k == 0 && side < 0 ) ) continue;
					float a = texelFetch( label, ivec2( x, p.y ), 0 ).a;
					if ( found.r > 254.0 && a > 0.002 ) found.r = float( k * side + LABEL_BAND );
					if ( found.g > 254.0 && a < 0.998 ) found.g = float( k * side + LABEL_BAND );
				}
			}
			color = vec4( found / 255.0, 0.0, 0.0 );
		}`;

	//the distance to the edge of a label. See Gustavson and Strand, "Anti-aliased Euclidean distance transform", 2011
	//the edge is at 0.5, inside is above
	static _LABEL_Y = /* glsl */`
		uniform highp sampler2D label;
		uniform highp sampler2D edges;
		float labelCover( ivec2 q ) {
			return texelFetch( label, clamp( q, ivec2( 0 ), textureSize( label, 0 ) - 1 ), 0 ).a;
		}
		float labelEdge( vec2 g, float a ) {
			if ( g.x == 0.0 || g.y == 0.0 ) return 0.5 - a;
			g = abs( normalize( g ) );
			if ( g.x < g.y ) g = g.yx;
			float a1 = 0.5 * g.y / g.x;
			if ( a < a1 ) return 0.5 * ( g.x + g.y ) - sqrt( 2.0 * g.x * g.y * a );
			if ( a < 1.0 - a1 ) return ( 0.5 - a ) * g.x;
			return - 0.5 * ( g.x + g.y ) + sqrt( 2.0 * g.x * g.y * ( 1.0 - a ) );
		}
		float labelField( ivec2 p ) {
			float a = labelCover( p );
			float d;
			if ( a > 0.002 && a < 0.998 ) {
				float s = 1.41421356;
				vec2 g = vec2(
					labelCover( p + ivec2( 1, - 1 ) ) + s * labelCover( p + ivec2( 1, 0 ) ) + labelCover( p + ivec2( 1, 1 ) ) - labelCover( p + ivec2( - 1, - 1 ) ) - s * labelCover( p + ivec2( - 1, 0 ) ) - labelCover( p + ivec2( - 1, 1 ) ),
					labelCover( p + ivec2( - 1, 1 ) ) + s * labelCover( p + ivec2( 0, 1 ) ) + labelCover( p + ivec2( 1, 1 ) ) - labelCover( p + ivec2( - 1, - 1 ) ) - s * labelCover( p + ivec2( 0, - 1 ) ) - labelCover( p + ivec2( 1, - 1 ) ) );
				d = - labelEdge( g, a );
			} else {
				bool inside = a >= 0.998;
				int height = textureSize( edges, 0 ).y;
				float best = float( LABEL_BAND + 1 );
				for ( int t = - LABEL_BAND; t <= LABEL_BAND; t ++ ) {
					int y = p.y + t;
					if ( y < 0 || y >= height ) continue;
					vec2 e = texelFetch( edges, ivec2( p.x, y ), 0 ).rg;
					float o = floor( ( inside ? e.g : e.r ) * 255.0 + 0.5 );
					if ( o > float( 2 * LABEL_BAND ) ) continue;
					vec2 v = vec2( o - float( LABEL_BAND ), float( t ) );
					float aq = labelCover( ivec2( p.x + int( v.x ), y ) );
					best = min( best, length( v ) + labelEdge( v, inside ? 1.0 - aq : aq ) );
				}
				d = ( inside ? 1.0 : - 1.0 ) * max( 0.0, best );
			}
			return floor( clamp( 0.5 + d / float( 2 * LABEL_BAND ), 0.0, 1.0 ) * 255.0 + 0.5 ) / 255.0;
		}`;

	static _create(steps) {
		const x = NormalMapPass._kernels(steps.x);
		const y = NormalMapPass._kernels(steps.y);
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
		const material = (name, fragmentShader, uniforms, band = null) => new RawShaderMaterial({
			name,
			glslVersion: GLSL3,
			defines: band === null ? defines : { ...defines, LABEL_BAND: band },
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
		const field = () => ({ label: { value: null }, edges: { value: null } });
		const bands = new Map();
		const labels = band => {
			if (!bands.has(band)) bands.set(band, {
				edges: material("DiceSoNiceLabelX", NormalMapPass._LABEL_X, { label: { value: null } }, band),
				alongY: material("DiceSoNiceNormalMapY", /* glsl */`
					uniform highp sampler2D lines;
					uniform float strength;
					${NormalMapPass._LABEL_Y}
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
						color = vec4( floor( ( n * 0.5 + 0.5 ) * 255.0 + 0.5 ) / 255.0, labelField( p ) );
					}`, { lines: { value: null }, strength: { value: 1 }, ...field() }, band),
				alone: material("DiceSoNiceLabelField", /* glsl */`
					${NormalMapPass._LABEL_Y}
					void main() {
						color = vec4( labelField( ivec2( gl_FragCoord.xy ) ) );
					}`, field(), band)
			});
			return bands.get(band);
		};
		return { quad: new FullScreenQuad(), alongX, labels };
	}

	static _pass(renderer, steps = NormalMapPass.STEPS) {
		let passes = NormalMapPass._passes.get(renderer);
		if (!passes) NormalMapPass._passes.set(renderer, passes = new Map());
		if (!passes.has(steps)) passes.set(steps, NormalMapPass._create(steps));
		return passes.get(steps);
	}

	//labelTexture: the labels alone. Their distance goes in the alpha channel, 0.5 on their edge, 0 and 1 a band of texels out and in
	static fromBump(renderer, bumpTexture, labelTexture, tileSize, strength, anisotropy) {
		const { width, height } = bumpTexture.image;
		const normalMap = new DataTexture(new Uint8Array(width * height * 4), width, height);
		normalMap.magFilter = LinearFilter;
		normalMap.minFilter = LinearMipmapLinearFilter;
		normalMap.generateMipmaps = true;
		normalMap.anisotropy = anisotropy;
		const band = NormalMapPass._band(tileSize);
		//a texel of a smaller face is wider on the die, so we skip the blurs and lower the strength
		const steps = tileSize < 256 ? NormalMapPass.SMALL_FACE_STEPS : NormalMapPass.STEPS;
		NormalMapPass._whenDrawable(renderer, [bumpTexture, labelTexture], (bump, labels) => NormalMapPass._draw(renderer, bump, labels, band, steps, strength * tileSize / 256, normalMap));
		return normalMap;
	}

	static labelField(renderer, labelTexture, tileSize, anisotropy) {
		const { width, height } = labelTexture.image;
		const field = new DataTexture(new Uint8Array(width * height), width, height, RedFormat);
		field.magFilter = LinearFilter;
		field.minFilter = LinearMipmapLinearFilter;
		field.generateMipmaps = true;
		field.anisotropy = anisotropy;
		const band = NormalMapPass._band(tileSize);
		NormalMapPass._whenDrawable(renderer, [labelTexture], labels => NormalMapPass._drawField(renderer, labels, band, field));
		return field;
	}

	//a lost context draws nothing, so we draw when it comes back
	//we keep copies of the textures because the material may free them before that
	static _whenDrawable(renderer, textures, draw) {
		if (!renderer.getContext().isContextLost())
			return draw(...textures);
		const copies = textures.map(texture => texture.clone());
		renderer.domElement.addEventListener("webglcontextrestored", () => {
			draw(...copies);
			for (const copy of copies) copy.dispose();
		}, { once: true });
	}

	//uploading the data again takes longer than the whole pass, so this renderer gets a copy made on the gpu. The data is for the next uploads: another renderer, after a dispose or a lost context
	//not copyTextureToTexture: its framebuffers belong to the first context of the renderer, after a lost context it copies nothing
	static _keep(renderer, texture) {
		texture.source.dataReady = false;
		texture.needsUpdate = true;
		renderer.initTexture(texture);
		renderer.copyFramebufferToTexture(texture);
		//an update without data only makes the mipmaps, from what was copied
		texture.needsUpdate = true;
		renderer.initTexture(texture);
		texture.source.dataReady = true;
	}

	static _edges(renderer, pass, labels, labelTexture, material) {
		const { width, height } = labelTexture.image;
		const edges = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false, format: RGFormat });
		labels.edges.uniforms.label.value = labelTexture;
		pass.quad.material = labels.edges;
		renderer.setRenderTarget(edges);
		pass.quad.render(renderer);
		labels.edges.uniforms.label.value = null;
		material.uniforms.label.value = labelTexture;
		material.uniforms.edges.value = edges.texture;
		return edges;
	}

	static _draw(renderer, bumpTexture, labelTexture, band, steps, strength, normalMap) {
		const pass = NormalMapPass._pass(renderer, steps);
		const labels = pass.labels(band);
		const { alongY } = labels;
		const { width, height, data } = normalMap.image;
		const lines = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false });
		const normals = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false });
		const target = renderer.getRenderTarget();
		let edges = null;
		try {
			pass.alongX.uniforms.bump.value = bumpTexture;
			pass.quad.material = pass.alongX;
			renderer.setRenderTarget(lines);
			pass.quad.render(renderer);

			edges = NormalMapPass._edges(renderer, pass, labels, labelTexture, alongY);
			alongY.uniforms.lines.value = lines.texture;
			alongY.uniforms.strength.value = strength;
			pass.quad.material = alongY;
			renderer.setRenderTarget(normals);
			pass.quad.render(renderer);
			renderer.readRenderTargetPixels(normals, 0, 0, width, height, data);
			NormalMapPass._keep(renderer, normalMap);
		} finally {
			renderer.setRenderTarget(target);
			pass.alongX.uniforms.bump.value = null;
			alongY.uniforms.lines.value = null;
			alongY.uniforms.label.value = null;
			alongY.uniforms.edges.value = null;
			edges?.dispose();
			lines.dispose();
			normals.dispose();
		}
	}

	static _drawField(renderer, labelTexture, band, field) {
		const pass = NormalMapPass._pass(renderer);
		const labels = pass.labels(band);
		const { alone } = labels;
		const { width, height, data } = field.image;
		const out = new WebGLRenderTarget(width, height, { depthBuffer: false, generateMipmaps: false, format: RedFormat });
		const target = renderer.getRenderTarget();
		let edges = null;
		try {
			edges = NormalMapPass._edges(renderer, pass, labels, labelTexture, alone);
			pass.quad.material = alone;
			renderer.setRenderTarget(out);
			pass.quad.render(renderer);
			renderer.readRenderTargetPixels(out, 0, 0, width, height, data);
			NormalMapPass._keep(renderer, field);
		} finally {
			renderer.setRenderTarget(target);
			alone.uniforms.label.value = null;
			alone.uniforms.edges.value = null;
			edges?.dispose();
			out.dispose();
		}
	}
}
