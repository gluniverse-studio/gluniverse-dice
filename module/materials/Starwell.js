import { DiceLabelInk } from '../DiceLabelInk.js';

//each number is a hole onto a sky fixed to the eye. Every die of the table looks onto the same sky, and its stars drift past in three layers
export class Starwell {

    static SHADER = /* glsl */`
        uniform vec3 dsnStarwellNebula;
        uniform float dsnStarwellDepth;
        uniform float dsnStarwellSpeed;
        vec3 dsnStarwellSpace;
        float dsnStarwellWall;
        float dsnStarwellShade;

        float dsnStarwellHash( vec2 p ) {
            vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
            q += dot( q, q.yzx + 33.33 );
            return fract( ( q.x + q.y ) * q.z );
        }

        float dsnStarwellNoise( vec2 x ) {
            vec2 i = floor( x );
            vec2 f = fract( x );
            f = f * f * ( 3.0 - 2.0 * f );
            return mix( mix( dsnStarwellHash( i ), dsnStarwellHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( dsnStarwellHash( i + vec2( 0.0, 1.0 ) ), dsnStarwellHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
        }

        //one star at most per cell, its size in pixels. rare: the share of cells with no star
        float dsnStarwellStars( vec2 q, float cellPixels, float time, float seed, float rare ) {
            vec2 cell = floor( q );
            float h = dsnStarwellHash( cell + seed );
            if ( h < rare ) return 0.0;
            float k = ( h - rare ) / ( 1.0 - rare );
            vec2 at = vec2( dsnStarwellHash( cell + seed + 17.3 ), dsnStarwellHash( cell + seed + 41.9 ) ) * 0.6 + 0.2;
            float d = length( fract( q ) - at ) * cellPixels;
            float size = 0.45 + 0.75 * k;
            float twinkle = 0.5 + 0.5 * sin( time * ( 2.0 + 4.0 * fract( h * 13.7 ) ) + h * 60.0 );
            return exp( - d * d / ( size * size ) ) * ( 0.25 + 1.5 * k * k ) * twinkle;
        }

        void diceInk( inout DiceInk ink, in DiceInkInfo info ) {
            vec3 r = dFdx( info.position );
            vec3 u = dFdy( info.position );
            vec2 slope = vec2( dFdx( info.label ), dFdy( info.label ) );
            vec2 sky = - info.view.xy / info.view.z;
            float skyPixel = max( length( dFdx( sky ) ), 1e-7 );
            dsnStarwellSpace = vec3( 0.0 );
            dsnStarwellWall = 1.0;
            dsnStarwellShade = 1.0;
            //the ink is not drawn away from the numbers. The derivatives are read above, out of this branch
            if ( info.label <= - clamp( abs( slope.x ) + abs( slope.y ), 1e-4, 0.5 ) ) return;
            float rr = dot( r, r );
            float uu = dot( u, u );
            float ru = dot( r, u );
            //the walls of the hole: k is the squared size of a pixel on a plane facing the eye, the stretch of r and u beyond it is the tilt of the face
            float k = max( 0.5 * ( rr + uu - sqrt( ( rr - uu ) * ( rr - uu ) + 4.0 * ru * ru ) ), 1e-12 );
            vec2 tilt = vec2( sqrt( max( rr / k - 1.0, 0.0 ) ), sqrt( max( uu / k - 1.0, 0.0 ) ) * ( ru < 0.0 ? - 1.0 : 1.0 ) );
            vec2 lean = ( info.normal - info.view * dot( info.normal, info.view ) ).xy;
            tilt *= dot( tilt, lean ) < 0.0 ? - 1.0 : 1.0;
            float perUnit = inversesqrt( k );
            vec2 shift = tilt * inversesqrt( 1.0 + dot( tilt, tilt ) ) * perUnit;
            vec2 wallShift = shift * min( 1.0, 0.55 * perUnit / max( length( shift ), 1e-6 ) );
            float foot = info.label + dsnStarwellDepth * dot( wallShift, slope );
            dsnStarwellWall = smoothstep( 0.65, 0.45, foot );
            dsnStarwellShade = pow( 1.0 - clamp( foot / 0.55, 0.0, 1.0 ), 1.6 );
            vec2 screen = sky / skyPixel;
            float t = info.time * dsnStarwellSpeed;
            vec2 drift = vec2( - 0.88, - 0.47 );
            float nearStars = dsnStarwellStars( ( screen - drift * t * 44.0 ) / 9.0, 9.0, info.time, 0.0, 0.55 );
            dsnStarwellSpace = vec3( 0.001, 0.0015, 0.004 ) + vec3( 1.0, 0.96, 0.9 ) * nearStars * 2.4;
            //only the near stars glow: the glow pass needs nothing else
            if ( ! diceGlowPass() ) {
                float midStars = dsnStarwellStars( ( screen - drift * t * 24.0 ) / 6.0, 6.0, info.time + 3.0, 11.0, 0.5 ) * 0.6;
                float farStars = dsnStarwellStars( ( screen - drift * t * 11.0 ) / 4.0, 4.0, info.time + 7.0, 23.0, 0.4 ) * 0.35;
                vec2 deep = ( screen - drift * t * 20.0 ) / 34.0;
                float cloud = dsnStarwellNoise( deep ) * 0.55 + dsnStarwellNoise( deep * 2.7 + 3.1 ) * 0.3 + dsnStarwellNoise( deep * 7.1 + 8.3 ) * 0.15;
                float dust = dsnStarwellNoise( deep * 3.3 + 1.7 );
                vec3 glow = mix( dsnStarwellNebula, vec3( 0.2, 0.7, 1.0 ), smoothstep( 0.4, 0.75, dsnStarwellNoise( deep * 1.3 + 6.0 ) ) );
                dsnStarwellSpace += glow * smoothstep( 0.35, 0.85, cloud ) * 0.75 * mix( 1.0, 0.1, smoothstep( 0.4, 0.65, dust ) ) + vec3( 0.85, 0.9, 1.0 ) * ( midStars + farStars ) * 2.0;
            }
            //the wall keeps the color of the numbers and is lit by the room, the stars are not
            bool onWall = dsnStarwellWall > 0.02;
            ink.color = onWall ? ink.color : dsnStarwellSpace;
            ink.metalness = 0.0;
            ink.roughness = 0.75;
            ink.clearcoat = 0.0;
            ink.glow *= onWall ? 0.0 : clamp( nearStars * 1.5, 0.0, 1.0 );
        }

        void diceInkLight( inout vec3 light, in DiceInk ink, in DiceInkInfo info ) {
            light = mix( dsnStarwellSpace, light * dsnStarwellShade, dsnStarwellWall );
        }`;

    static create() {
        const ink = new DiceLabelInk("starwell", "DICESONICE.InkStarwell").setGlow().setAnimated().setShader(Starwell.SHADER);
        ink.addSettingColor({ id: "nebula", name: "DICESONICE.InkStarwellNebula", defaultValue: "#7a3cc8", uniform: "dsnStarwellNebula" });
        ink.addSettingRange({ id: "depth", name: "DICESONICE.InkStarwellDepth", defaultValue: 0.04, min: 0, max: 0.12, step: 0.005, uniform: "dsnStarwellDepth" });
        ink.addSettingRange({ id: "speed", name: "DICESONICE.InkStarwellSpeed", defaultValue: 0.5, min: 0, max: 3, step: 0.1, uniform: "dsnStarwellSpeed" });
        return ink;
    }
}
