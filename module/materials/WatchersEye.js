import { DiceMaterial } from '../DiceMaterial.js';
import { WatchersEyeReaction } from './WatchersEyeReaction.js';

//an eye traced inside a smoky glass die. It turns to the player, glances around, blinks when the die has finished rolling, glares on a max and dozes off on a min
export class WatchersEye {

    static VERTEX_DECLARATIONS = /* glsl */`
        varying vec3 vDsnWatcherPosition;
        varying vec3 vDsnWatcherCamera;
        varying vec3 vDsnWatcherNormal;
        varying vec3 vDsnWatcherUp;
        varying vec3 vDsnWatcherAxisX;
        varying vec3 vDsnWatcherAxisY;
        varying vec3 vDsnWatcherAxisZ;`;

    static VERTEX = /* glsl */`
        {
            mat4 dsnWatcherInverse = inverse( modelMatrix );
            vDsnWatcherPosition = transformed / diceSize();
            vDsnWatcherCamera = ( dsnWatcherInverse * vec4( cameraPosition, 1.0 ) ).xyz / diceSize();
            vDsnWatcherNormal = objectNormal;
            //the top of the screen, for the eyelids
            vDsnWatcherUp = ( dsnWatcherInverse * vec4( ( inverse( viewMatrix ) * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz, 0.0 ) ).xyz;
            vDsnWatcherAxisX = modelMatrix[ 0 ].xyz;
            vDsnWatcherAxisY = modelMatrix[ 1 ].xyz;
            vDsnWatcherAxisZ = modelMatrix[ 2 ].xyz;
        }`;

    //a d2 is too thin for a ball, so its eye is drawn in a space stretched along the axis of the die
    static VERTEX_FLAT = /* glsl */`
        {
            //half the thickness of a d2 is 0.05 of its radius
            vec3 stretch = vec3( 0.62, dsnWatcherSize * 1.2 / 0.05, 0.62 );
            vDsnWatcherPosition *= stretch;
            vDsnWatcherCamera *= stretch;
            vDsnWatcherNormal /= stretch;
            vDsnWatcherUp *= stretch;
        }`;

    static FRAGMENT_DECLARATIONS = /* glsl */`
        uniform float dsnWatcherTime;
        uniform float dsnWatcherRage;
        uniform float dsnWatcherSleep;
        uniform float dsnWatcherLanded;
        uniform float dsnWatcherMoodAt;
        uniform float dsnWatcherSeed;
        uniform float dsnWatcherSize;
        uniform vec3 dsnWatcherIris;
        varying vec3 vDsnWatcherPosition;
        varying vec3 vDsnWatcherCamera;
        varying vec3 vDsnWatcherNormal;
        varying vec3 vDsnWatcherUp;
        varying vec3 vDsnWatcherAxisX;
        varying vec3 vDsnWatcherAxisY;
        varying vec3 vDsnWatcherAxisZ;

        vec3 dsnWatcherEnvironment( vec3 direction, float roughness ) {
            vec3 world = normalize( normalize( vDsnWatcherAxisX ) * direction.x + normalize( vDsnWatcherAxisY ) * direction.y + normalize( vDsnWatcherAxisZ ) * direction.z );
            #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
                return textureLod( envMap, envMapRotation * world, roughnessToMip( roughness ) ).rgb * envMapIntensity * environmentLight;
            #else
                return vec3( 0.35 ) * ( 0.6 + 0.4 * world.y );
            #endif
        }

        float dsnWatcherHash( float n ) {
            return fract( sin( n ) * 43758.5453 );
        }

        float dsnWatcherNoise( vec2 p ) {
            vec2 i = floor( p );
            vec2 f = fract( p );
            f = f * f * ( 3.0 - 2.0 * f );
            float n = i.x + i.y * 57.0;
            return mix( mix( dsnWatcherHash( n ), dsnWatcherHash( n + 1.0 ), f.x ), mix( dsnWatcherHash( n + 57.0 ), dsnWatcherHash( n + 58.0 ), f.x ), f.y );
        }

        float dsnWatcherBlink( float u ) {
            return smoothstep( 0.0, 0.1, u ) * ( 1.0 - smoothstep( 0.14, 0.36, u ) );
        }

        //slower than the other blinks: frames often drop right when a throw ends
        float dsnWatcherBlinkLanding( float u ) {
            return smoothstep( 0.0, 0.14, u ) * ( 1.0 - smoothstep( 0.22, 0.5, u ) );
        }

        //where the eye looks on its k-th glance, around the player, often back at the player
        vec2 dsnWatcherGlance( float k ) {
            if ( dsnWatcherHash( k * 7.13 + dsnWatcherSeed * 113.0 ) < 0.4 ) return vec2( 0.0 );
            float a = 6.2832 * dsnWatcherHash( k * 3.71 + dsnWatcherSeed * 57.0 );
            float r = 0.2 + 0.22 * dsnWatcherHash( k * 5.19 + dsnWatcherSeed * 29.0 );
            return vec2( cos( a ), sin( a ) * 0.7 ) * r;
        }`;

    static FRAGMENT = /* glsl */`
        {
            float keep = smoothstep( - 0.06, 0.06, diceLabelOutline() );
            //a rim of the die color around the numbers, as wide as diceLabel() reaches: they read on it like on a plain die of that color
            float label = diceLabel();
            float rim = clamp( ( label + 0.985 ) / max( fwidth( label ), 1e-4 ) + 0.5, 0.0, 1.0 );
            float show = 1.0 - max( keep, rim );
            vec3 tint = diffuseColor.rgb;
            vec3 origin = vDsnWatcherPosition;
            vec3 ray = refract( normalize( vDsnWatcherPosition - vDsnWatcherCamera ), normalize( vDsnWatcherNormal ), 0.68 );
            if ( dot( ray, ray ) < 1e-4 ) ray = normalize( vDsnWatcherPosition - vDsnWatcherCamera );

            float t = dsnWatcherTime;
            //20 pi is a whole number of turns of both waves: the time of a long session is wrapped before sin()
            float wrapped = mod( t, 62.83185 );
            //below 0 while the die rolls, very large on a die that was never thrown
            float since = t - dsnWatcherLanded;
            float moodSince = t - dsnWatcherMoodAt;
            float rage = dsnWatcherRage * smoothstep( 0.05, 0.45, moodSince );
            float sleep = dsnWatcherSleep * smoothstep( 0.15, 1.5, moodSince );

            vec3 camera = normalize( vDsnWatcherCamera );
            vec3 up = normalize( vDsnWatcherUp - camera * dot( vDsnWatcherUp, camera ) );
            vec3 right = cross( up, camera );

            float period = 0.65 + 0.3 * dsnWatcherSeed;
            float phase = t / period + dsnWatcherSeed * 17.0;
            float k = floor( phase );
            float move = smoothstep( 0.0, 0.16, fract( phase ) * period );
            vec2 glance = mix( dsnWatcherGlance( mod( k - 1.0, 512.0 ) ), dsnWatcherGlance( mod( k, 512.0 ) ), move );
            //once landed it looks straight at the player for a moment
            float settle = smoothstep( 0.0, 0.25, since ) * ( 1.0 - smoothstep( 1.1, 1.5, since ) );
            glance *= 1.0 - max( settle, rage );
            glance = mix( glance, vec2( 0.05, - 0.38 ), sleep );
            vec3 forward = normalize( camera + right * glance.x + up * glance.y );
            vec3 irisUp = normalize( up - forward * dot( up, forward ) );

            float blink = max( dsnWatcherBlink( mod( t + dsnWatcherSeed * 23.0, 3.3 + 1.4 * dsnWatcherSeed ) ) * ( 1.0 - rage ), dsnWatcherBlinkLanding( since ) );
            float openUpper = mix( mix( mix( 0.6, 0.8, rage ), 0.04, sleep ), - 0.85, blink );
            float openLower = mix( mix( mix( 0.62, 0.74, rage ), 0.5, sleep ), 0.42, blink );

            float b = dot( origin, ray );
            float disc = b * b - dot( origin, origin ) + dsnWatcherSize * dsnWatcherSize;
            vec3 color = dsnWatcherEnvironment( ray, 0.35 ) * mix( vec3( 0.18 ), tint * 0.4, 0.5 );
            //in the glow pass the eye only matters when it glares
            if ( disc > 0.0 && ( dsnWatcherRage > 0.0 || ! diceGlowPass() ) ) {
                float depth = - b - sqrt( disc );
                vec3 s = normalize( origin + ray * max( depth, 0.0 ) );
                float ca = dot( s, forward );
                vec3 side = s - forward * ca;
                float angle = atan( dot( side, cross( forward, irisUp ) ), dot( side, irisUp ) );
                float r = acos( clamp( ca, - 1.0, 1.0 ) );

                float veins = smoothstep( 0.55, 0.9, dsnWatcherNoise( vec2( angle * 9.0, r * 14.0 ) ) * dsnWatcherNoise( vec2( angle * 23.0, r * 5.0 ) ) * 2.0 ) * smoothstep( 0.6, 1.4, r );
                vec3 base = mix( vec3( 0.74, 0.70, 0.63 ), vec3( 0.65, 0.08, 0.06 ), veins * 0.8 );
                vec3 irisColor = mix( dsnWatcherIris, vec3( 1.0, 0.12, 0.02 ), rage );
                const float IRIS = 0.6;
                float throb = 0.5 + 0.5 * sin( wrapped * 7.0 );
                float pupil = mix( mix( 0.22, 0.09, rage ), 0.3, sleep ) + 0.02 * sin( wrapped * 1.3 + dsnWatcherSeed * 6.0 ) + 0.03 * rage * throb;
                float fibers = dsnWatcherNoise( vec2( angle * 40.0, r * 6.0 ) ) * 0.6 + dsnWatcherNoise( vec2( angle * 90.0, r * 20.0 ) ) * 0.4;
                vec3 iris = mix( irisColor * 0.35, irisColor * 1.3, fibers ) * mix( 1.0, 0.4, smoothstep( IRIS - 0.12, IRIS, r ) );
                iris = mix( iris, irisColor * 1.8, smoothstep( pupil + 0.12, pupil, r ) * 0.6 );
                base = mix( base, iris, smoothstep( IRIS + 0.015, IRIS - 0.015, r ) );
                base = mix( base, vec3( 0.01 ), smoothstep( pupil + 0.015, pupil - 0.015, r ) );
                vec3 light = dsnWatcherEnvironment( s, 1.0 ) * 1.2 + 0.08;
                vec3 eye = base * light * mix( 0.35, 1.0, smoothstep( 0.0, 0.6, dot( s, - ray ) ) );
                float fresnel = 0.04 + 0.96 * pow( 1.0 - abs( dot( ray, s ) ), 5.0 );
                eye = mix( eye, dsnWatcherEnvironment( reflect( ray, s ), 0.03 ), fresnel * 0.8 );
                float flare = rage * ( 0.35 + 0.65 * throb ) * smoothstep( IRIS, pupil, r ) * step( pupil, r );
                eye += irisColor * 1.5 * flare;

                //the lids keep facing the player while the eye turns under them
                float lx = dot( s, right );
                float ly = dot( s, up );
                float edgeUpper = ly - openUpper - 0.4 * dot( forward, up ) + 0.45 * lx * lx;
                float edgeLower = - ly - openLower + 0.3 * lx * lx;
                float lid = smoothstep( - 0.1, 0.2, dot( s, camera ) ) * max( smoothstep( - 0.03, 0.03, edgeUpper ), smoothstep( - 0.03, 0.03, edgeLower ) );
                vec3 skin = tint * light * 0.7 * mix( 0.3, 1.0, smoothstep( 0.02, 0.1, max( edgeUpper, edgeLower ) ) );
                eye = mix( eye, skin, lid );

                color = mix( color, eye, 0.92 * exp( - max( depth, 0.0 ) * 1.5 ) + 0.08 );
                diceGlow += show * irisColor * 0.8 * flare * ( 1.0 - lid );
            }
            diffuseColor.rgb = mix( tint * 0.04, diffuseColor.rgb, 1.0 - show );
            totalEmissiveRadiance += show * color;
        }`;

    static create() {
        const material = new DiceMaterial("watcher", "DICESONICE.MaterialWatcher")
            .setBase("physical", { metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04 })
            .setFallback("glass")
            .setAnimated()
            .setWeight(2)
            .addUniform("dsnWatcherRage", 0)
            .addUniform("dsnWatcherSleep", 0)
            .addUniform("dsnWatcherLanded", WatchersEyeReaction.NEVER_THROWN)
            .addUniform("dsnWatcherMoodAt", WatchersEyeReaction.NEVER_THROWN)
            .addUniform("dsnWatcherSeed", 0.37)
            .addReaction({ formula: "d*", specialEffect: WatchersEyeReaction, moment: "throw" })
            .addReaction({ formula: "d*", specialEffect: WatchersEyeReaction })
            .addReaction({ formula: "d* == max", specialEffect: WatchersEyeReaction, options: { mood: "rage" } })
            .addReaction({ formula: "d* == min", specialEffect: WatchersEyeReaction, options: { mood: "sleep" } });
        material.addSettingColor({ id: "iris", name: "DICESONICE.MaterialWatcherIris", defaultValue: "#d8a020", uniform: "dsnWatcherIris" });
        material.addSettingRange({ id: "size", name: "DICESONICE.MaterialWatcherSize", defaultValue: 0.48, min: 0.3, max: 0.7, step: 0.02, uniform: "dsnWatcherSize" });
        material.registerBeforeShaderCompileCallback((shader, threeMaterial, diceType, appearance) => {
            shader.uniforms.dsnWatcherTime = game.dice3d.uniforms.time;
            const flat = game.dice3d.DiceFactory.resolvePreset(diceType, appearance).shape === "d2";
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", `#include <common>${WatchersEye.VERTEX_DECLARATIONS}${flat ? "uniform float dsnWatcherSize;" : ""}`)
                .replace("#include <begin_vertex>", `#include <begin_vertex>${WatchersEye.VERTEX}${flat ? WatchersEye.VERTEX_FLAT : ""}`);
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <clipping_planes_pars_fragment>", `#include <clipping_planes_pars_fragment>${WatchersEye.FRAGMENT_DECLARATIONS}`)
                .replace("#include <lights_physical_fragment>", `${WatchersEye.FRAGMENT}
                    #include <lights_physical_fragment>`);
        });
        return material;
    }
}
