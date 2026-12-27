import { AddEquation, Color, CustomBlending, OneFactor } from 'three';
import { DiceMaterial } from '../DiceMaterial.js';
import { DiceSFX } from '../sfx/DiceSFX.js';

class HologramSignalLoss extends DiceSFX {
    static id = "HologramSignalLoss";

    async play() {
        if (this.moment === "throw") {
            this.dicemesh.material.userData.uniforms.dsnHologramGlitch.value = 0;
            return;
        }
        const own = this.dicemesh.die?.isolateMaterial();
        if (own) own.userData.uniforms.dsnHologramGlitch.value = 1;
    }
}

//a hacked hologram made of light added to the table, colors split apart, slices that slip and blocks of data
export class Netrunner {

    //an integer hash, because the board's time gets large in a long session and a float hash loses its decimals
    static HASH = /* glsl */`
        float dsnHologramHash( vec2 p ) {
            uvec2 q = uvec2( ivec2( floor( p ) ) ) * uvec2( 1597334673u, 3812015801u );
            return float( ( q.x ^ q.y ) * 1597334673u ) / 4294967295.0;
        }`;

    static VERTEX_PARS = /* glsl */`
        uniform float dsnHologramTime;
        uniform float dsnHologramGlitch;
        varying vec3 vDsnHologramWorld;
        varying vec3 vDsnHologramNormal;
        varying vec3 vDsnHologramCentre;
        varying float vDsnHologramRadius;
        ${Netrunner.HASH}`;

    static VERTEX_MAIN = /* glsl */`
        vDsnHologramWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vDsnHologramNormal = normalize( mat3( modelMatrix ) * objectNormal );
        vDsnHologramCentre = ( modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
        vDsnHologramRadius = diceSize() * length( modelMatrix[ 0 ].xyz );`;

    static VERTEX_JUMP = /* glsl */`
        {
            float dsnHologramTick = floor( dsnHologramTime * 10.0 );
            float dsnHologramJump = step( 0.93 - 0.25 * dsnHologramGlitch, dsnHologramHash( vec2( dsnHologramTick, 9.0 ) ) );
            gl_Position.x += dsnHologramJump * ( dsnHologramHash( vec2( dsnHologramTick, 17.0 ) ) - 0.5 ) * 0.012 * gl_Position.w;
        }`;

    static FRAGMENT_PARS = /* glsl */`
        uniform float dsnHologramTime;
        uniform float dsnHologramGlitch;
        uniform vec3 dsnHologramTint;
        varying vec3 vDsnHologramWorld;
        varying vec3 vDsnHologramNormal;
        varying vec3 vDsnHologramCentre;
        varying float vDsnHologramRadius;
        ${Netrunner.HASH}

        //a colour as a light: its hue at full brightness. Greys and black give white light
        vec3 dsnHologramLight( vec3 colour ) {
            float top = max( max( colour.r, colour.g ), colour.b );
            float low = min( min( colour.r, colour.g ), colour.b );
            if ( top < 1e-4 ) return vec3( 1.0 );
            return mix( vec3( 1.0 ), colour / top, ( top - low ) / top );
        }

        float dsnHologramLines( float y ) {
            float phase = fract( y / 4.0 );
            return smoothstep( 0.0, 0.2, phase ) * smoothstep( 0.7, 0.5, phase );
        }`;

    static FRAGMENT_MAIN = /* glsl */`
        {
            vec3 dsnHologramN = normalize( vDsnHologramNormal );
            float facing = abs( dot( dsnHologramN, normalize( cameraPosition - vDsnHologramWorld ) ) );
            float rim = pow( 1.0 - facing, 2.0 );
            vec3 tint = dsnHologramLight( dsnHologramTint );
            float y = ( vDsnHologramCentre.z - vDsnHologramWorld.z ) / vDsnHologramRadius;
            float tick = floor( dsnHologramTime * 10.0 );
            float slip = step( 0.975 - 0.3 * dsnHologramGlitch, dsnHologramHash( vec2( floor( y * 8.0 ), tick ) ) );
            float split = 1.2 + 0.9 * sin( dsnHologramTime * 1.9 ) + slip * 2.5;
            float label = diceLabel();
            float labelX = dFdx( label );
            float labelEdge = max( fwidth( label ), 0.02 );
            vec3 numbers = vec3( smoothstep( - labelEdge, labelEdge, label + labelX * split ), smoothstep( - labelEdge, labelEdge, label ), smoothstep( - labelEdge, labelEdge, label - labelX * split ) );
            float outline = diceLabelOutline();
            float outlineX = dFdx( outline );
            float framed = max( smoothstep( - labelEdge, labelEdge, outline - outlineX * split ), smoothstep( - labelEdge, labelEdge, outline + outlineX * split ) );
            //lines locked to the screen, crawling up
            float screenY = gl_FragCoord.y - dsnHologramTime * 5.0 + slip * 2.0;
            vec3 lines = vec3( dsnHologramLines( screenY + 0.5 * split ), dsnHologramLines( screenY ), dsnHologramLines( screenY - 0.5 * split ) );
            vec3 body = tint * lines * ( 0.08 + 0.45 * ( 1.0 - facing ) + 0.5 * rim );
            //the silhouette splits too: magenta on the left, cyan on the right
            body += rim * mix( vec3( 1.0, 0.1, 0.8 ), vec3( 0.1, 0.9, 1.0 ), step( 0.0, ( viewMatrix * vec4( dsnHologramN, 0.0 ) ).x ) ) * 0.35;
            vec2 cell = floor( gl_FragCoord.xy / vec2( 9.0, 4.0 ) );
            float block = step( 0.994 - 0.06 * dsnHologramGlitch, dsnHologramHash( cell + vec2( tick * 7.0, tick ) ) );
            vec3 light = body * ( 1.0 - framed ) * ( 1.0 + 0.8 * slip );
            light += dsnHologramLight( diffuseColor.rgb ) * numbers * ( 0.45 + 1.15 * pow( facing, 4.0 ) );
            light = mix( light, mix( vec3( 1.0, 0.1, 0.8 ), tint, step( 0.5, dsnHologramHash( cell + 3.0 ) ) ) * 0.8, block );
            diffuseColor.rgb = vec3( 0.0 );
            totalEmissiveRadiance = light;
            diceGlow += 0.1 * light;
        }`;

    static FRAGMENT_END = /* glsl */`
        gl_FragColor.rgb *= gl_FragColor.a;
        #ifdef TONE_MAPPING
            gl_FragColor.a = max( gl_FragColor.r, max( gl_FragColor.g, gl_FragColor.b ) );
        #else
            gl_FragColor.a = 0.0;
        #endif`;

    static create() {
        const hologram = new DiceMaterial("hologram", "DICESONICE.MaterialHologram")
            .setBase("lambert", {})
            .setFallback("glass")
            .setAnimated()
            .setGlow()
            .setWeight(0.5)
            .addUniform("dsnHologramGlitch", 0)
            .addUniform("dsnHologramTint", new Color("#1ef0dc"))
            .addReaction({ formula: "d*", specialEffect: HologramSignalLoss, moment: "throw" })
            .addReaction({ formula: "d* == min", specialEffect: HologramSignalLoss });
        hologram.registerProcessMaterialCallback((diceType, material) => {
            material.userData.uniforms.dsnHologramTint.value = new Color(material.userData.materialData.background);
            Object.assign(material, {
                transparent: true,
                depthWrite: false,
                blending: CustomBlending,
                blendEquation: AddEquation,
                blendSrc: OneFactor,
                blendDst: OneFactor,
                blendSrcAlpha: OneFactor,
                blendDstAlpha: OneFactor
            });
        });
        hologram.registerBeforeShaderCompileCallback(shader => {
            shader.uniforms.dsnHologramTime = game.dice3d.uniforms.time;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\n" + Netrunner.VERTEX_PARS)
                .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + Netrunner.VERTEX_MAIN)
                .replace("#include <project_vertex>", "#include <project_vertex>\n" + Netrunner.VERTEX_JUMP);
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", "#include <common>\n" + Netrunner.FRAGMENT_PARS)
                .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + Netrunner.FRAGMENT_MAIN)
                .replace("#include <opaque_fragment>", "outgoingLight = totalEmissiveRadiance;\n#include <opaque_fragment>")
                .replace(/}\s*$/, Netrunner.FRAGMENT_END + "\n}");
        });
        return hologram;
    }
}
