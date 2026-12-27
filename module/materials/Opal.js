import { DiceMaterial } from '../DiceMaterial.js';

//the play of color is made of two layers of cells under the surface. Each cell is a small grating that lights up when the reflected view meets its own direction
export class Opal {

    static VERTEX_PARS = /* glsl */`
        varying vec3 vDsnOpalPosition;
        varying vec3 vDsnOpalCamera;
        varying vec3 vDsnOpalNormal;`;

    static VERTEX_MAIN = /* glsl */`
        vDsnOpalPosition = transformed / diceSize();
        vDsnOpalCamera = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz / diceSize();
        vDsnOpalNormal = objectNormal;`;

    static FRAGMENT_PARS = /* glsl */`
        uniform float dsnOpalFire;
        uniform float dsnOpalPatch;
        varying vec3 vDsnOpalPosition;
        varying vec3 vDsnOpalCamera;
        varying vec3 vDsnOpalNormal;

        vec3 dsnOpalHash( vec3 p ) {
            p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
            p += dot( p, p.yxz + 33.33 );
            return fract( ( p.xxy + p.yxx ) * p.zyx );
        }

        //walked back and forth, so a patch tilted past an end turns back instead of sticking to it
        vec3 dsnOpalRange( float t, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e ) {
            t = 4.0 * ( 1.0 - abs( 1.0 - mod( t, 2.0 ) ) );
            vec3 colour = mix( a, b, clamp( t, 0.0, 1.0 ) );
            colour = mix( colour, c, clamp( t - 1.0, 0.0, 1.0 ) );
            colour = mix( colour, d, clamp( t - 2.0, 0.0, 1.0 ) );
            colour = mix( colour, e, clamp( t - 3.0, 0.0, 1.0 ) );
            return pow( colour, vec3( 2.2 ) );
        }

        float dsnOpalLobe( float x, float mu, float a, float b ) {
            float t = ( x - mu ) / ( x < mu ? a : b );
            return exp( -0.5 * t * t );
        }

        //the colour of a wavelength in nm, as a real opal sends it back
        vec3 dsnOpalSpectrum( float nm ) {
            float x = 1.056 * dsnOpalLobe( nm, 599.8, 37.9, 31.0 ) + 0.362 * dsnOpalLobe( nm, 442.0, 16.0, 26.7 ) - 0.065 * dsnOpalLobe( nm, 501.1, 20.4, 26.2 );
            float y = 0.821 * dsnOpalLobe( nm, 568.8, 46.9, 40.5 ) + 0.286 * dsnOpalLobe( nm, 530.9, 16.3, 31.1 );
            float z = 1.217 * dsnOpalLobe( nm, 437.0, 11.8, 36.0 ) + 0.681 * dsnOpalLobe( nm, 459.0, 26.0, 13.8 );
            vec3 colour = max( vec3( 3.2406 * x - 1.5372 * y - 0.4986 * z, -0.9689 * x + 1.8758 * y + 0.0415 * z, 0.0557 * x - 0.2040 * y + 1.0570 * z ), 0.0 );
            colour /= max( max( colour.r, max( colour.g, colour.b ) ), 1e-4 );
            return colour * smoothstep( 405.0, 445.0, nm ) * ( 1.0 - smoothstep( 665.0, 715.0, nm ) );
        }

        //tilt is 0 when the patch faces the eye
        vec3 dsnOpalColour( float start, float tilt, float ribbon ) {
            if ( dsnOpalFire < 0.5 )
                return dsnOpalRange( 0.12 + 0.88 * start - 0.45 * ( tilt - 0.3 ) + 0.2 * ribbon,
                    vec3( 0.416, 0.353, 1.0 ), vec3( 0.227, 0.486, 1.0 ), vec3( 0.078, 0.706, 1.0 ), vec3( 0.047, 0.847, 0.753 ), vec3( 0.188, 0.863, 0.471 ) );
            if ( dsnOpalFire < 1.5 )
                return dsnOpalRange( 0.6 * pow( start, 1.6 ) + 0.9 * ( tilt - 0.3 ) + 0.16 * ribbon,
                    vec3( 0.847, 0.063, 0.165 ), vec3( 1.0, 0.235, 0.078 ), vec3( 1.0, 0.510, 0.0 ), vec3( 1.0, 0.769, 0.078 ), vec3( 0.180, 0.824, 0.353 ) );
            if ( dsnOpalFire < 2.5 )
                return dsnOpalSpectrum( mix( 470.0, 700.0, start ) * sqrt( 1.0 - ( 1.0 - ( 1.0 - tilt ) * ( 1.0 - tilt ) ) / 2.1 ) + 22.0 * ribbon );
            return dsnOpalRange( start + 0.45 * ( tilt - 0.3 ) + 0.2 * ribbon,
                vec3( 0.094, 0.824, 0.784 ), vec3( 0.227, 0.565, 1.0 ), vec3( 0.502, 0.345, 1.0 ), vec3( 0.816, 0.290, 0.878 ), vec3( 1.0, 0.353, 0.588 ) );
        }

        vec3 dsnOpalLayer( vec3 p, vec3 reflected, vec3 view, float scale ) {
            vec3 g = p * scale;
            vec3 i = floor( g ), f = fract( g );
            float best = 8.0, second = 8.0;
            vec3 id = vec3( 0.0 );
            for ( int z = -1; z <= 1; z++ ) for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
                vec3 o = vec3( float( x ), float( y ), float( z ) );
                vec3 r = o + dsnOpalHash( i + o ) - f;
                float d = dot( r, r );
                if ( d < best ) { second = best; best = d; id = i + o; }
                else if ( d < second ) second = d;
            }
            vec3 h = dsnOpalHash( id + 17.0 );
            vec3 h2 = dsnOpalHash( id + 41.0 );
            vec3 axis = normalize( h * 2.0 - 1.0 );
            float flash = pow( max( dot( reflected, axis ), 0.0 ), 3.0 );
            float ribbon = sin( dot( g, axis ) * 3.0 + h2.y * 6.283 );
            float seam = smoothstep( 0.0, 0.25, sqrt( second ) - sqrt( best ) );
            //the fine stripes fade out where they get finer than a pixel, or they make a moire
            float stripes = dot( g, vec3( 37.0, 41.0, 29.0 ) );
            float stripe = 0.75 + 0.25 * sin( stripes ) * clamp( 1.5 - fwidth( stripes ) * 0.5, 0.0, 1.0 );
            vec3 colour = dsnOpalColour( h2.x, 1.0 + dot( view, axis ), ribbon );
            //blue, violet and red look much darker than green at the same strength
            colour *= max( 1.0, sqrt( 0.3 / max( dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.02 ) ) );
            return colour * flash * mix( 0.35, 1.0, seam ) * stripe * ( 0.5 + 0.9 * h.y );
        }`;

    static FRAGMENT_MAIN = /* glsl */`
        if ( ! diceGlowPass() ) {
            float dsnOpalNumbers = smoothstep( -0.06, 0.06, diceLabelOutline() );
            vec3 dsnOpalView = normalize( vDsnOpalPosition - vDsnOpalCamera );
            vec3 dsnOpalNormal = normalize( vDsnOpalNormal );
            vec3 dsnOpalInside = refract( dsnOpalView, dsnOpalNormal, 0.69 );
            if ( dot( dsnOpalInside, dsnOpalInside ) < 1e-4 ) dsnOpalInside = dsnOpalView;
            vec3 dsnOpalReflected = reflect( dsnOpalView, dsnOpalNormal );
            vec3 dsnOpalLight = dsnOpalLayer( vDsnOpalPosition + dsnOpalInside * 0.05, dsnOpalReflected, dsnOpalView, dsnOpalPatch ) * 0.7
                + dsnOpalLayer( vDsnOpalPosition + dsnOpalInside * 0.16 + 3.7, dsnOpalReflected, dsnOpalView, dsnOpalPatch * 0.8 ) * 0.5;
            totalEmissiveRadiance += ( 1.0 - dsnOpalNumbers ) * dsnOpalLight * 1.2;
        }`;

    static create() {
        const opal = new DiceMaterial("opal", "DICESONICE.MaterialOpal")
            .setBase("physical", { metalness: 0, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.04 })
            .setFallback("pristine")
            .setWeight(1.5);
        opal.addSettingSelect({
            id: "fire",
            name: "DICESONICE.OpalFire",
            defaultValue: "0",
            options: { 0: "DICESONICE.OpalFireBlueGreen", 1: "DICESONICE.OpalFireRed", 2: "DICESONICE.OpalFireSpectrum", 3: "DICESONICE.OpalFireVioletAurora" },
            uniform: "dsnOpalFire"
        });
        opal.addSettingRange({ id: "patchSize", name: "DICESONICE.OpalPatchSize", defaultValue: 5, min: 2, max: 12, step: 0.5, uniform: "dsnOpalPatch" });
        opal.registerBeforeShaderCompileCallback(shader => {
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\n" + Opal.VERTEX_PARS)
                .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + Opal.VERTEX_MAIN);
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n" + Opal.FRAGMENT_PARS)
                .replace("#include <lights_physical_fragment>", Opal.FRAGMENT_MAIN + "\n#include <lights_physical_fragment>");
        });
        return opal;
    }
}
