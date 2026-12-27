import { DiceMaterial } from '../DiceMaterial.js';

//glowing clouds with dark gaps inside the die, and stars at every depth. The stars are points counted in screen pixels, so they stay sharp on any die
export class PocketNebula {

    static VERTEX_PARS = /* glsl */`
        varying vec3 vDsnNebulaPosition;
        varying vec3 vDsnNebulaCamera;
        varying vec3 vDsnNebulaNormal;`;

    static VERTEX_MAIN = /* glsl */`
        vDsnNebulaPosition = transformed / diceSize();
        vDsnNebulaCamera = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz / diceSize();
        vDsnNebulaNormal = objectNormal;`;

    static FRAGMENT_PARS = /* glsl */`
        uniform float dsnNebulaTime;
        uniform vec3 dsnNebulaGas;
        uniform vec3 dsnNebulaSecondGas;
        uniform float dsnNebulaDensity;
        varying vec3 vDsnNebulaPosition;
        varying vec3 vDsnNebulaCamera;
        varying vec3 vDsnNebulaNormal;

        float dsnNebulaHash( vec3 p ) {
            p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
            p += dot( p, p.yxz + 33.33 );
            return fract( ( p.x + p.y ) * p.z );
        }

        vec3 dsnNebulaHash3( vec3 p ) {
            p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
            p += dot( p, p.yxz + 33.33 );
            return fract( ( p.xxy + p.yxx ) * p.zyx );
        }

        float dsnNebulaNoise( vec3 p ) {
            vec3 i = floor( p ), f = fract( p );
            f = f * f * ( 3.0 - 2.0 * f );
            return mix( mix( mix( dsnNebulaHash( i ), dsnNebulaHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( dsnNebulaHash( i + vec3( 0, 1, 0 ) ), dsnNebulaHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( dsnNebulaHash( i + vec3( 0, 0, 1 ) ), dsnNebulaHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( dsnNebulaHash( i + vec3( 0, 1, 1 ) ), dsnNebulaHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
        }

        vec3 dsnNebulaTurn( vec3 p ) {
            float a = dsnNebulaTime * 0.12;
            float s = sin( a ), c = cos( a );
            return vec3( c * p.x - s * p.z, p.y, s * p.x + c * p.z );
        }

        vec3 dsnNebulaSwirl( vec3 p ) {
            float a = dsnNebulaTime * 0.18 + length( p.xz ) * 1.2;
            float s = sin( a ), c = cos( a );
            return vec3( c * p.x - s * p.z, p.y, s * p.x + c * p.z );
        }

        //from blue white to orange, like real stars
        vec3 dsnNebulaStarColour( float k ) {
            vec3 colour = mix( vec3( 0.55, 0.72, 1.0 ), vec3( 1.0, 0.97, 0.92 ), smoothstep( 0.0, 0.45, k ) );
            return mix( colour, vec3( 1.0, 0.62, 0.32 ), smoothstep( 0.6, 1.0, k ) );
        }

        //a sharp point with a faint halo, x in pixels
        float dsnNebulaPoint( float x, float halo ) {
            return exp( - 2.0 * x * x ) + halo * exp( - 1.3 * x );
        }

        float dsnNebulaShare( float share[ 5 ], float along ) {
            float x = clamp( along * 4.0, 0.0, 3.999 );
            int i = int( x );
            return smoothstep( 0.3, 0.7, mix( share[ i ], share[ i + 1 ], x - float( i ) ) );
        }

        float dsnNebulaTwinkle( float h ) {
            return 0.5 + 0.5 * sin( dsnNebulaTime * ( 3.0 + 6.0 * h ) + h * 80.0 );
        }`;

    static FRAGMENT_MAIN = /* glsl */`
        {
            float dsnNebulaNumbers = smoothstep( -0.06, 0.06, diceLabelOutline() );
            vec3 dsnNebulaTint = diffuseColor.rgb;
            //one screen pixel inside the die, measured out of the branch below where the derivatives would be undefined
            //a face seen from the side squeezes many stars into few pixels, they are dimmed there
            float dsnNebulaPixelX = length( dFdx( vDsnNebulaPosition ) ), dsnNebulaPixelY = length( dFdy( vDsnNebulaPosition ) );
            float dsnNebulaPixel = max( min( dsnNebulaPixelX, dsnNebulaPixelY ), 1e-4 );
            float dsnNebulaSqueeze = clamp( dsnNebulaPixel / max( max( dsnNebulaPixelX, dsnNebulaPixelY ), 1e-4 ), 0.25, 1.0 );
            vec3 dsnNebulaLight = vec3( 0.0 );
            vec3 dsnNebulaGlow = vec3( 0.0 );
            if ( dsnNebulaNumbers < 0.999 ) {
                //the faint stars drop out on a small die, so a pixel gets as many stars as on a die of the default size
                float thin = clamp( ( 0.0135 / dsnNebulaPixel ) * ( 0.0135 / dsnNebulaPixel ), 0.0, 1.0 );

                vec3 origin = vDsnNebulaPosition;
                vec3 ray = refract( normalize( vDsnNebulaPosition - vDsnNebulaCamera ), normalize( vDsnNebulaNormal ), 0.7 );
                if ( dot( ray, ray ) < 1e-4 ) ray = normalize( vDsnNebulaPosition - vDsnNebulaCamera );
                ray = normalize( ray );

                const float RADIUS = 0.9;
                float b = dot( origin, ray );
                float disc = max( b * b - ( dot( origin, origin ) - RADIUS * RADIUS ), 0.0 );
                float near = max( - b - sqrt( disc ), 0.0 );
                float far = max( - b + sqrt( disc ), near );
                //the steps are as long on every ray: a short ray across the edge of the cloud takes fewer
                //the glow pass is blurred: a few long steps and the brightest stars are enough there
                bool glowPass = diceGlowPass();
                const int STEPS = 16;
                int count = clamp( int( ceil( ( far - near ) * ( glowPass ? 6.0 : float( STEPS ) ) / ( 2.0 * RADIUS ) ) ), 1, STEPS );
                float stepLength = max( ( far - near ) / float( count ), 1e-4 );
                vec3 gas = vec3( 0.0 );
                float through = 1.0;
                //how much of a star at each step gets through the gas: stars are far brighter than the gas, so they shine through more of it
                float starThrough[ STEPS + 1 ];
                starThrough[ 0 ] = 1.0;
                float jitter = dsnNebulaHash( vec3( gl_FragCoord.xy, 1.0 ) );
                //the two gases change slowly: their share is read at five points along the ray, and blended in between
                float share[ 5 ];
                for ( int i = 0; i < 5; i++ ) share[ i ] = dsnNebulaNoise( dsnNebulaSwirl( origin + ray * mix( near, far, 0.25 * float( i ) ) ) * 1.3 + 5.0 );
                for ( int i = 0; i < STEPS; i++ ) {
                    if ( i == count ) break;
                    float along = ( float( i ) + jitter ) / float( count );
                    vec3 p = origin + ray * ( near + ( float( i ) + jitter ) * stepLength );
                    vec3 q = dsnNebulaSwirl( p ) * 2.6;
                    //the clouds start at 0.56 of the three octaves: the next octaves are only read when they can still get there
                    float clouds = 0.5 * dsnNebulaNoise( q );
                    if ( clouds > 0.115 ) {
                        clouds += 0.25 * dsnNebulaNoise( q * 2.03 + 1.7 );
                        if ( clouds > 0.365 ) {
                            clouds += 0.125 * dsnNebulaNoise( q * 4.01 + 3.1 );
                            if ( clouds > 0.49 ) {
                                float edge = smoothstep( RADIUS, RADIUS * 0.35, length( p ) );
                                float density = pow( ( clouds / 0.875 - 0.56 ) * 2.8, 1.6 ) * edge * dsnNebulaDensity * 9.0;
                                vec3 glow = mix( dsnNebulaGas, dsnNebulaSecondGas, dsnNebulaShare( share, along ) );
                                gas += through * glow * density * stepLength * 1.05;
                                through *= exp( - density * stepLength * 1.6 );
                            }
                        }
                    }
                    starThrough[ i + 1 ] = sqrt( through );
                }

                vec3 stars = vec3( 0.0 );
                vec3 starGlow = vec3( 0.0 );
                vec3 start = dsnNebulaTurn( origin + ray * near );
                vec3 direction = dsnNebulaTurn( ray );
                float span = far - near;

                //the cells of a grid crossed by the ray, one star in some of them: each star is found once, never cut by a cell wall
                const float GRID = 6.5;
                vec3 gridStart = start * GRID;
                vec3 cell = floor( gridStart );
                vec3 side = step( 0.0, direction ) * 2.0 - 1.0;
                vec3 across = 1.0 / max( abs( direction ), vec3( 1e-5 ) );
                vec3 next = ( side * ( cell - gridStart ) + max( side, 0.0 ) ) * across;
                for ( int i = 0; i < 30; i++ ) {
                    if ( glowPass ) break;
                    float h = dsnNebulaHash( cell );
                    if ( h < 0.36 ) {
                        vec3 v = ( cell + 0.18 + 0.64 * dsnNebulaHash3( cell + 1.3 ) ) / GRID - start;
                        float along = dot( v, direction );
                        float x = length( v - direction * along ) / dsnNebulaPixel;
                        if ( x < 6.0 && along > 0.0 && along < span ) {
                            float u = h / 0.36;
                            float k = dsnNebulaHash( cell + 8.7 );
                            //most stars are faint, a few are bright, as on a photo of the sky
                            float magnitude = ( 0.3 + 14.0 * pow( k, 8.0 ) ) * smoothstep( 0.92 - thin, 1.08 - thin, k );
                            float shown = starThrough[ clamp( int( along / stepLength - jitter + 1.0 ), 0, count ) ];
                            vec3 star = dsnNebulaStarColour( u ) * magnitude * dsnNebulaSqueeze * dsnNebulaPoint( x, 0.12 * smoothstep( 2.0, 10.0, magnitude ) ) * shown * dsnNebulaTwinkle( fract( u * 3.7 + k ) );
                            stars += star;
                            starGlow += star * smoothstep( 3.0, 10.0, magnitude ) * 0.25;
                        }
                    }
                    vec3 m = step( next.xyz, next.yzx ) * step( next.xyz, next.zxy );
                    if ( dot( next, m ) > span * GRID ) break;
                    cell += m * side;
                    next += m * across;
                }

                //six bright stars that shine through the gas
                const vec3 BRIGHT[ 6 ] = vec3[]( vec3( 0.42, 0.18, -0.21 ), vec3( -0.33, -0.36, 0.25 ), vec3( 0.05, 0.47, 0.38 ), vec3( -0.46, 0.22, -0.30 ), vec3( 0.28, -0.40, -0.44 ), vec3( 0.12, -0.05, 0.55 ) );
                for ( int k = 0; k < 6; k++ ) {
                    vec3 v = BRIGHT[ k ] - start;
                    float along = dot( v, direction );
                    if ( along > 0.0 && along < span ) {
                        float fk = float( k ) / 5.0;
                        float shown = starThrough[ clamp( int( along / stepLength - jitter + 1.0 ), 0, count ) ];
                        float twinkle = 0.35 + 0.65 * dsnNebulaTwinkle( fract( fk * 0.618 + 0.21 ) );
                        vec3 colour = dsnNebulaStarColour( fract( fk * 0.73 + 0.1 ) );
                        float core = dsnNebulaPoint( length( v - direction * along ) / dsnNebulaPixel, 0.15 );
                        stars += colour * 14.0 * core * shown * twinkle;
                        starGlow += colour * core * shown * twinkle * 0.6;
                    }
                }

                vec3 space = dsnNebulaTint * 0.07 + vec3( 0.003, 0.004, 0.009 );
                dsnNebulaLight = gas + stars + space * through;
                dsnNebulaGlow = starGlow + gas * 0.1;
            }
            diffuseColor.rgb = mix( dsnNebulaTint * 0.03, diffuseColor.rgb, dsnNebulaNumbers );
            totalEmissiveRadiance += ( 1.0 - dsnNebulaNumbers ) * dsnNebulaLight;
            diceGlow += ( 1.0 - dsnNebulaNumbers ) * dsnNebulaGlow;
        }`;

    static create() {
        const nebula = new DiceMaterial("pocket_nebula", "DICESONICE.MaterialPocketNebula")
            .setBase("physical", { metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03 })
            .setFallback("glass")
            .setAnimated()
            .setGlow()
            .setWeight(2);
        nebula.addSettingColor({ id: "gas", name: "DICESONICE.NebulaGas", defaultValue: "#2fb8ff", uniform: "dsnNebulaGas" });
        nebula.addSettingColor({ id: "secondGas", name: "DICESONICE.NebulaSecondGas", defaultValue: "#ff3d9a", uniform: "dsnNebulaSecondGas" });
        nebula.addSettingRange({ id: "density", name: "DICESONICE.NebulaDensity", defaultValue: 1, min: 0.2, max: 2, step: 0.1, uniform: "dsnNebulaDensity" });
        nebula.registerBeforeShaderCompileCallback(shader => {
            shader.uniforms.dsnNebulaTime = game.dice3d.uniforms.time;
            shader.vertexShader = shader.vertexShader
                .replace("#include <common>", "#include <common>\n" + PocketNebula.VERTEX_PARS)
                .replace("#include <begin_vertex>", "#include <begin_vertex>\n" + PocketNebula.VERTEX_MAIN);
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <clipping_planes_pars_fragment>", "#include <clipping_planes_pars_fragment>\n" + PocketNebula.FRAGMENT_PARS)
                .replace("#include <lights_physical_fragment>", PocketNebula.FRAGMENT_MAIN + "\n#include <lights_physical_fragment>");
        });
        return nebula;
    }
}
