import { DiceMaterial } from '../DiceMaterial.js';

//a spiral galaxy turns inside the die. It is a thin tilted disc with two arms, dust lanes and a gold core, and two shells of stars around it
export class PocketGalaxy {

    static VERTEX_DECLARATIONS = /* glsl */`
        varying vec3 vDsnGalaxyPosition;
        varying vec3 vDsnGalaxyRay;`;

    static FRAGMENT_DECLARATIONS = /* glsl */`
        uniform vec3 dsnGalaxyRim;
        uniform vec3 dsnGalaxyCore;
        uniform float dsnGalaxyBrightness;
        uniform float dsnGalaxyStars;
        uniform float dsnGalaxyTime;
        varying vec3 vDsnGalaxyPosition;
        varying vec3 vDsnGalaxyRay;

        vec4 dsnGalaxyHash( vec3 p ) {
            vec4 q = vec4( dot( p, vec3( 127.1, 311.7, 74.7 ) ), dot( p, vec3( 269.5, 183.3, 246.1 ) ), dot( p, vec3( 113.5, 271.9, 124.6 ) ), dot( p, vec3( 19.9, 47.3, 211.7 ) ) );
            return fract( sin( q ) * 43758.5453123 );
        }

        float dsnGalaxyNoise( vec3 p ) {
            vec3 i = floor( p );
            vec3 f = fract( p );
            f = f * f * ( 3.0 - 2.0 * f );
            return mix(
                mix( mix( dsnGalaxyHash( i ).x, dsnGalaxyHash( i + vec3( 1, 0, 0 ) ).x, f.x ), mix( dsnGalaxyHash( i + vec3( 0, 1, 0 ) ).x, dsnGalaxyHash( i + vec3( 1, 1, 0 ) ).x, f.x ), f.y ),
                mix( mix( dsnGalaxyHash( i + vec3( 0, 0, 1 ) ).x, dsnGalaxyHash( i + vec3( 1, 0, 1 ) ).x, f.x ), mix( dsnGalaxyHash( i + vec3( 0, 1, 1 ) ).x, dsnGalaxyHash( i + vec3( 1, 1, 1 ) ).x, f.x ), f.y ),
                f.z );
        }

        //stars where the ray crosses a sphere, never smaller than a pixel
        vec3 dsnGalaxyStarShell( vec3 origin, vec3 ray, float radius, float cells, float seed, float share, float pixel ) {
            float b = dot( origin, ray );
            float h = b * b - dot( origin, origin ) + radius * radius;
            if ( h < 0.0 ) return vec3( 0.0 );
            h = sqrt( h );
            vec3 light = vec3( 0.0 );
            for ( int k = 0; k < 2; k++ ) {
                float t = k == 0 ? - b - h : - b + h;
                if ( t < 0.0 ) continue;
                vec3 cell = floor( ( origin + ray * t ) * cells );
                vec4 hash = dsnGalaxyHash( cell + seed );
                if ( hash.w < 1.0 - share ) continue;
                vec3 star = ( cell + 0.3 + 0.4 * hash.xyz ) / cells;
                float d = length( cross( star - origin, ray ) );
                float size = max( ( 0.04 + 0.04 * hash.y ) / cells, pixel * 0.8 );
                float twinkle = 0.5 + 0.5 * sin( dsnGalaxyTime * ( 2.5 + 5.0 * hash.z ) + hash.x * 40.0 );
                vec3 tint = mix( vec3( 0.8, 0.88, 1.0 ), vec3( 1.0, 0.9, 0.75 ), hash.z );
                light += tint * ( exp( - d * d / ( size * size ) ) + 0.1 * exp( - d * d / ( 9.0 * size * size ) ) ) * twinkle * ( k == 0 ? 1.0 : 0.4 );
            }
            return light;
        }

        vec3 dsnGalaxy() {
            //1.068 keeps the galaxy of a d20 at the size it was drawn for
            vec3 origin = vDsnGalaxyPosition / diceSize() * 1.068;
            vec3 ray = normalize( vDsnGalaxyRay );
            vec3 dx = dFdx( origin );
            vec3 dy = dFdy( origin );
            float pixel = max( 0.5 * ( length( dx - ray * dot( dx, ray ) ) + length( dy - ray * dot( dy, ray ) ) ), 1e-6 );
            vec3 axis = normalize( vec3( 0.3, 1.0, 0.25 ) );
            vec3 u = normalize( cross( axis, vec3( 0.0, 0.0, 1.0 ) ) );
            vec3 v = cross( axis, u );
            float spin = dsnGalaxyTime * 0.45;
            float cs = cos( spin );
            float sn = sin( spin );
            vec3 light = vec3( 0.0 );
            float through = 1.0;
            //the march only runs where the ray is inside the slab of the disc, past it the disc gives no light
            const float HALF_THICKNESS = 0.12;
            float h0 = dot( origin, axis );
            float hd = dot( ray, axis );
            float b = dot( origin, ray );
            float disc = b * b - dot( origin, origin ) + 0.64;
            if ( disc > 0.0 ) {
                float sq = sqrt( disc );
                float t0 = max( - b - sq, 0.0 );
                float t1 = - b + sq;
                if ( abs( hd ) > 1e-4 ) {
                    float ta = ( - HALF_THICKNESS - h0 ) / hd;
                    float tb = ( HALF_THICKNESS - h0 ) / hd;
                    t0 = max( t0, min( ta, tb ) );
                    t1 = min( t1, max( ta, tb ) );
                } else if ( abs( h0 ) > HALF_THICKNESS ) t1 = - 1.0;
                if ( t1 > t0 ) {
                    //the steps are never longer than on a ray along the whole disc, a ray across it takes fewer
                    int count = clamp( int( ceil( ( t1 - t0 ) * float( DSN_GALAXY_STEPS ) / 1.6 ) ), DSN_GALAXY_STEPS * 2 / 5, DSN_GALAXY_STEPS );
                    float dt = ( t1 - t0 ) / float( count );
                    float t = t0 + dt * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
                    for ( int i = 0; i < DSN_GALAXY_STEPS; i++ ) {
                        if ( i == count ) break;
                        vec3 p = origin + ray * t;
                        float h = dot( p, axis );
                        vec2 xy = vec2( dot( p, u ), dot( p, v ) );
                        xy = vec2( cs * xy.x + sn * xy.y, cs * xy.y - sn * xy.x );
                        float r = length( xy );
                        float phase = 2.0 * atan( xy.y, xy.x ) - 5.5 * log( max( r, 0.02 ) );
                        float arm = pow( 0.5 + 0.5 * cos( phase ), 4.0 );
                        //thinner than a few pixels, an arm flickers: it becomes a plain glow
                        arm = mix( 0.25, arm, smoothstep( 2.0, 5.0, r * 1.07 / pixel ) );
                        float envelope = exp( - r / 0.21 ) * smoothstep( 0.85, 0.45, r );
                        float knots = smoothstep( 0.62, 0.85, dsnGalaxyNoise( vec3( xy * 10.0, h * 10.0 ) ) ) * arm;
                        float disk = envelope * exp( - h * h / 0.0025 ) * ( 0.15 + arm * ( 1.0 + knots ) ) * dsnGalaxyBrightness;
                        float bulge = exp( - ( r * r + h * h * 4.0 ) / 0.006 ) * dsnGalaxyBrightness;
                        float dust = envelope * exp( - h * h / 0.0007 ) * pow( 0.5 + 0.5 * cos( phase - 0.8 ), 4.0 ) * dsnGalaxyBrightness;
                        //the core stays below the white of the numbers, the top number always sits over it
                        vec3 color = mix( dsnGalaxyCore, dsnGalaxyRim, min( smoothstep( 0.12, 0.5, r ) * 0.85 + knots * 0.6, 1.0 ) ) * disk * 40.0 + vec3( 1.0, 0.72, 0.4 ) * bulge * 16.0;
                        light += through * color * dt;
                        through *= exp( - ( dust * 30.0 + disk * 6.0 ) * dt );
                        t += dt;
                    }
                }
            }
            vec3 stars = dsnGalaxyStarShell( origin, ray, 0.85, 4.0, 0.0, 0.28, pixel ) * 2.2 + dsnGalaxyStarShell( origin, ray, 0.6, 5.0, 13.0, 0.2, pixel ) * 1.4;
            return light + stars * dsnGalaxyStars * ( 0.4 + 0.6 * through );
        }`;

    static create() {
        const material = new DiceMaterial("pocket_galaxy", "DICESONICE.MaterialPocketGalaxy")
            .setBase("physical", { metalness: 0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 })
            .setFallback("glass")
            .setAnimated()
            .setWeight(2);
        material.addSettingColor({ id: "rim", name: "DICESONICE.MaterialPocketGalaxyRim", defaultValue: "#d04cff", uniform: "dsnGalaxyRim" });
        material.addSettingColor({ id: "core", name: "DICESONICE.MaterialPocketGalaxyCore", defaultValue: "#3fa8ff", uniform: "dsnGalaxyCore" });
        material.addSettingRange({ id: "brightness", name: "DICESONICE.MaterialPocketGalaxyBrightness", defaultValue: 1, min: 0, max: 2, step: 0.1, uniform: "dsnGalaxyBrightness" });
        material.addSettingRange({ id: "stars", name: "DICESONICE.MaterialPocketGalaxyStars", defaultValue: 1, min: 0, max: 2, step: 0.1, uniform: "dsnGalaxyStars" });
        material.registerBeforeShaderCompileCallback(shader => {
            shader.uniforms.dsnGalaxyTime = game.dice3d.uniforms.time;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>${PocketGalaxy.VERTEX_DECLARATIONS}`)
                .replace("#include <begin_vertex>", /* glsl */`#include <begin_vertex>
                    vDsnGalaxyPosition = position;`)
                .replace("#include <project_vertex>", /* glsl */`#include <project_vertex>
                    vDsnGalaxyRay = transpose( mat3( modelViewMatrix ) ) * mvPosition.xyz;`);
            const steps = game.dice3d.getQuality().imageQuality === "high" ? 24 : 14;
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", `#include <common>
                    #define DSN_GALAXY_STEPS ${steps}
                    ${PocketGalaxy.FRAGMENT_DECLARATIONS}`)
                .replace("#include <map_fragment>", /* glsl */`#include <map_fragment>
                    float dsnGalaxyOnLabel = smoothstep( - 0.05, 0.05, diceLabelOutline() );
                    //the shell keeps the die color, dark enough for the inside to show
                    diffuseColor.rgb = mix( diffuseColor.rgb * 0.18, diffuseColor.rgb, dsnGalaxyOnLabel );`)
                .replace("#include <emissivemap_fragment>", /* glsl */`#include <emissivemap_fragment>
                    //the galaxy gives no glow: the glow pass skips it
                    if ( ! diceGlowPass() ) totalEmissiveRadiance += dsnGalaxy() * ( 1.0 - dsnGalaxyOnLabel );`);
        });
        return material;
    }
}
