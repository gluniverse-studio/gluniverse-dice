// GLUniverse Dice: the shader all damage dice share (FORK.md "Damage dice"). What is special to a damage type is in elements.js.
//
// A die is a glass shell with something inside, or a carved metal. The shader knows the flat faces of the die, so it can follow the
// view into the glass to the face where it leaves, and tell how far a point is from an edge of the die.
import { Vector4 } from 'three';
import { noiseVolume } from './NoiseVolume.js';

//a d20 has the most faces
const MAX_FACES = 20;

const VERTEX_PARS = /* glsl */`
varying vec3 vGdePosition;
varying vec3 vGdeCamera;
varying vec3 vGdeNormal;
varying vec3 vGdeX;
varying vec3 vGdeY;
varying vec3 vGdeZ;`;

const VERTEX = /* glsl */`
vGdePosition = position / diceSize();
vGdeCamera = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz / diceSize();
vGdeNormal = objectNormal;
vGdeX = normalize(modelMatrix[0].xyz);
vGdeY = normalize(modelMatrix[1].xyz);
vGdeZ = normalize(modelMatrix[2].xyz);`;

const FRAGMENT_PARS = /* glsl */`
uniform highp sampler3D gdeNoise;
uniform vec4 gdeFaces[${MAX_FACES}];
uniform int gdeFaceCount;
uniform float gdeClock;
uniform float gdeCalm;
uniform float gdeFine;
uniform float gluSurge;
uniform vec3 gdeMain;
uniform vec3 gdeAccent;
varying vec3 vGdePosition;
varying vec3 vGdeCamera;
varying vec3 vGdeNormal;
varying vec3 vGdeX;
varying vec3 vGdeY;
varying vec3 vGdeZ;

//what an element makes of a point of the surface
struct Gde {
    vec3 color;      //lit by the room
    float metal;
    float rough;
    vec3 light;      //its own light, and what is seen inside
    vec3 glow;       //what blooms around the die
    vec3 bump;       //the slope of the relief, in the space of the die
};

//the point: all lengths are in radii of the die
vec3 gdeP;           //on the surface
vec3 gdeN;           //the face
vec3 gdeV;           //the view
vec3 gdeR;           //the view inside the glass
float gdeOut;        //how far it goes until it leaves
vec3 gdeBack;        //the face where it leaves
float gdeEdge;       //to the nearest edge of the die
vec3 gdeSide;        //the face on the other side of that edge
float gdeInner;      //from the middle of the face to its edge
float gdeWay;        //how long the way of the light inside is, with one mirroring on the far side
vec2 gdeUv;          //on the face, from its middle
vec3 gdeA;           //the two axes of gdeUv
vec3 gdeB;
float gdePixel;      //the size of a pixel
float gdeTime;
float gdeGrain;      //another value on each pixel, hides the steps of a march
mat3 gdeWorld;       //from the space of the die to the table: +y up, -z the top of the screen

vec4 gdeTex(vec3 p) { return textureLod(gdeNoise, p, 0.0); }
float gdeHash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
}
vec3 gdeHash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
}
//a line this wide, never thinner than a pixel: a thin line gets fainter instead of jagged
float gdeLine(float d, float width) {
    float w = max(width, gdePixel);
    return (1.0 - smoothstep(w * 0.4, w * 1.4, abs(d))) * min(1.0, width / gdePixel);
}
vec3 gdeRoom(vec3 direction, float roughness) {
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    return textureLod(envMap, envMapRotation * (gdeWorld * direction), roughnessToMip(roughness)).rgb * envMapIntensity * environmentLight;
#else
    return vec3(0.35) * environmentLight;
#endif
}
//what the far side of the glass shows: the room, mirrored by the face the view would leave through, split into its colors a little
vec3 gdeFarSide(float roughness) {
    vec3 way = reflect(gdeR, gdeBack);
    vec3 room = gdeRoom(way, roughness);
    //a lamp would fill a whole facet
    return min(vec3(gdeRoom(normalize(way - gdeN * 0.012), roughness).r, room.g, gdeRoom(normalize(way + gdeN * 0.012), roughness).b), vec3(0.7));
}
//a point on the way of the light inside: it goes to the far side, is mirrored there and goes on, as in a cut stone
vec3 gdeAt(float t) {
    return gdeP + gdeR * min(t, gdeOut) + reflect(gdeR, gdeBack) * max(t - gdeOut, 0.0);
}
//what is left of the light after the mirror
float gdeKept(float t) { return t < gdeOut ? 1.0 : 0.62; }
int gdeSteps(float steps) { return int(steps * gdeFine + 0.5); }
//clouds with detail down to the size of a pixel
float gdeCloud(vec3 p) {
    return gdeTex(p).r * 0.5 + gdeTex(p * 2.3 + 0.31).g * 0.28 + gdeTex(p * 5.1 + 0.67).r * 0.22;
}
//how far a point of the face is from the edges, without the nearest edge if other is that side
float gdeEdgeAt(vec3 p, vec3 other) {
    float best = 1.0;
    for (int i = 0; i < gdeFaceCount; i++) {
        float same = dot(gdeFaces[i].xyz, gdeN);
        if (same < 0.97 && dot(gdeFaces[i].xyz, other) < 0.97)
            best = min(best, max(gdeFaces[i].w - dot(gdeFaces[i].xyz, p), 0.0) / sqrt(1.0 - same * same));
    }
    return best;
}
//the slope of an edge that is ground round, this wide
vec3 gdeBevel(float width) {
    float same = dot(gdeSide, gdeN);
    vec3 way = gdeSide - gdeN * same;
    float l = dot(way, way);
    if (l < 1e-4) return vec3(0.0);
    float round = 1.0 - clamp(gdeEdge / width, 0.0, 1.0);
    return -way / sqrt(l) * sqrt((1.0 - same) / (1.0 + same)) * round;
}
//a groove or a ridge along the edges, at this distance from them: x its mask, y its slope towards the edge
vec2 gdeFrame(float at, float width) {
    float d = (gdeEdge - at) / width;
    return vec2(1.0 - smoothstep(1.0 - gdePixel / width, 1.0 + gdePixel / width, abs(d)), clamp(d, -1.0, 1.0));
}
vec3 gdeOutwards() {
    vec3 way = gdeSide - gdeN * dot(gdeSide, gdeN);
    return way / max(length(way), 1e-3);
}
mat2 gdeTurn(float angle) { float c = cos(angle), s = sin(angle); return mat2(c, s, -s, c); }
//from smouldering to the hottest part of a flame
vec3 gdeHeat(float x) {
    vec3 c = gdeMain * vec3(0.5, 0.08, 0.1) * smoothstep(0.0, 0.3, x);
    c = mix(c, gdeMain * vec3(0.95, 0.62, 0.2), smoothstep(0.25, 0.6, x));
    c = mix(c, mix(gdeMain, gdeAccent, 0.45), smoothstep(0.55, 0.85, x));
    return mix(c, gdeAccent, smoothstep(0.85, 1.0, x));
}
//how near two clouds came to both cross their middle between two steps of a march. That is a line in space, and it stays whole
float gdeThread(vec2 before, vec2 now) {
    vec2 way = now - before;
    return length(before + way * clamp(-dot(before, way) / max(dot(way, way), 1e-7), 0.0, 1.0));
}
//the first ball the ray meets in a grid with at most one ball in a cell: t < 0 for none
float gdeBalls(vec3 origin, vec3 ray, float far, float grid, float share, float small, float large, out vec3 normal, out float which) {
    vec3 o = origin * grid;
    vec3 cell = floor(o), side = sign(ray);
    vec3 across = 1.0 / max(abs(ray), vec3(1e-4));
    vec3 next = (side * (cell - o) + max(side, 0.0)) * across;
    for (int i = 0; i < 16; i++) {
        float h = gdeHash(cell + 3.1);
        if (h < share) {
            vec3 k = gdeHash3(cell + 7.7);
            float radius = mix(small, large, k.x * k.x);
            vec3 centre = cell + radius + (1.0 - 2.0 * radius) * gdeHash3(cell + 1.9);
            vec3 to = o - centre;
            float b = dot(to, ray), d = b * b - dot(to, to) + radius * radius;
            float t = -b - sqrt(max(d, 0.0));
            if (d > 0.0 && t > 0.0) {
                if (t > far * grid) break;
                normal = (to + ray * t) / radius;
                which = k.y;
                return t / grid;
            }
        }
        vec3 m = step(next.xyz, next.yzx) * step(next.xyz, next.zxy);
        if (dot(next, m) > far * grid) break;
        cell += m * side;
        next += m * across;
    }
    return -1.0;
}
void gdeLook() {
    gdeP = vGdePosition;
    gdeN = normalize(vGdeNormal);
    //a rounded edge belongs to the face it is nearest to
    float gdeBest = -1.0;
    vec3 gdeFlat = gdeN;
    for (int i = 0; i < gdeFaceCount; i++) {
        float same = dot(gdeFaces[i].xyz, gdeN);
        if (same > gdeBest) { gdeBest = same; gdeFlat = gdeFaces[i].xyz; }
    }
    gdeN = gdeFlat;
    gdeV = normalize(vGdePosition - vGdeCamera);
    gdeR = refract(gdeV, gdeN, 0.68);
    if (dot(gdeR, gdeR) < 1e-4) gdeR = gdeV;
    gdeWorld = mat3(normalize(vGdeX), normalize(vGdeY), normalize(vGdeZ));
    gdeGrain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 0.36 + 0.32;
    //the coin and unknown shapes have no flat faces here: a ball
    float along = dot(gdeP, gdeR);
    gdeOut = max(-2.0 * along, 0.05);
    gdeBack = normalize(gdeP + gdeR * gdeOut);
    gdeEdge = 1.0;
    gdeSide = gdeN;
    if (gdeFaceCount > 0) gdeOut = 4.0;
    for (int i = 0; i < gdeFaceCount; i++) {
        vec4 face = gdeFaces[i];
        float height = max(face.w - dot(face.xyz, gdeP), 0.0);
        float towards = dot(face.xyz, gdeR);
        if (towards > 1e-3 && height / towards < gdeOut) {
            gdeOut = height / towards;
            gdeBack = face.xyz;
        }
        float same = dot(face.xyz, gdeN);
        if (same < 0.97) {
            float edge = height / sqrt(1.0 - same * same);
            if (edge < gdeEdge) { gdeEdge = edge; gdeSide = face.xyz; }
        }
    }
    gdeWay = min(gdeOut + 0.9 * gdeFine, 2.3);
    gdeA = normalize(cross(gdeN, abs(gdeN.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    gdeB = cross(gdeN, gdeA);
    gdeUv = vec2(dot(gdeP, gdeA), dot(gdeP, gdeB));
    gdeInner = gdeFaceCount > 0 ? max(gdeEdgeAt(gdeN * dot(gdeP, gdeN), gdeN), 0.05) : 0.9;
}`;

const MAIN = shade => /* glsl */`
{
    float gdeNumbers = smoothstep(-0.06, 0.06, diceLabelOutline());
    //out of the branch: a derivative inside it is not defined
    gdePixel = max(length(dFdx(vGdePosition)), length(dFdy(vGdePosition)));
    float gdeField = diceLabelOutline();
    float gdeFieldPixel = fwidth(gdeField);
    if (gdeNumbers < 0.999) {
        gdeTime = gdeClock * mix(1.0, 0.35, gdeCalm);
        gdeLook();
        Gde gde = Gde(diffuseColor.rgb, 0.0, 0.3, vec3(0.0), vec3(0.0), vec3(0.0));
        gdeElement(gde);
        //the die is darker right around the numbers, so they read on the brightest of them
        float gdeQuiet = 1.0 - GDE_QUIET * smoothstep(-1.0, -0.1, gdeField);
        float gdeBody = 1.0 - gdeNumbers;
        float gdeSurged = 1.0 + 1.1 * gluSurge;
        //nothing that is held stays perfect: fine scratches and the marks of fingers
        vec4 gdeHeld = gdeTex(gdeP * 0.55 + 0.77);
        vec4 gdeScratch = gdeTex(gdeP * vec3(0.35, 5.5, 0.9) + gdeHeld.rgr * 0.12);
        gde.rough += 0.13 * smoothstep(0.5, 0.75, gdeHeld.g) * smoothstep(0.35, 0.65, gdeScratch.r);
        gde.bump += (gdeScratch.grg - 0.5) * 0.035;
        //the numbers sit in a thin polished setting
        float gdeRim = smoothstep(-0.34, -0.26, gdeField) * (1.0 - gdeNumbers) * (1.0 - smoothstep(0.1, 0.3, gdeFieldPixel));
        gde.color = mix(gde.color, GDE_RIM, gdeRim);
        gde.light *= 1.0 - 0.85 * gdeRim;
        gde.metal = mix(gde.metal, 1.0, gdeRim);
        gde.rough = mix(gde.rough, 0.2, gdeRim);
        diffuseColor.rgb = mix(gde.color * gdeQuiet * ${shade}, diffuseColor.rgb, gdeNumbers);
        metalnessFactor = mix(gde.metal, metalnessFactor, gdeNumbers);
        roughnessFactor = mix(gde.rough, roughnessFactor, gdeNumbers);
        vec3 gdeSlope = gde.bump - gdeN * dot(gde.bump, gdeN);
        normal = normalize(normal - gdeBody * (viewMatrix * vec4(gdeWorld * gdeSlope, 0.0)).xyz);
        totalEmissiveRadiance += gdeBody * gde.light * gdeQuiet * ${shade} * gdeSurged;
        diceGlow += gdeBody * gde.glow * ${shade} * gdeSurged;
    }
}`;

/** The faces of a die for the shader: directions, and distances from the middle in radii of the die. */
export function faceUniform(faces, radius) {
    const flat = faces.length > 3 && faces.length <= MAX_FACES ? faces : [];
    return {
        planes: Array.from({ length: MAX_FACES }, (_, i) => flat[i] ? new Vector4(flat[i].normal.x, flat[i].normal.y, flat[i].normal.z, flat[i].normal.dot(flat[i].centre) / radius) : new Vector4()),
        count: flat.length
    };
}

/** Put an element in the shader of a die. Runs after the result glow and the burn (DiceShader.js) have been put in. */
export function addElement(shader, element) {
    shader.uniforms.gdeNoise = { value: noiseVolume() };
    shader.uniforms.gdeClock = game.dice3d.uniforms.time;
    shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>${VERTEX_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>${VERTEX}`);
    //the result glow darkens the die around the number that is lit
    const shade = shader.fragmentShader.includes('float gluShade') ? 'gluShade' : '1.0';
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <clipping_planes_pars_fragment>', () => `#include <clipping_planes_pars_fragment>
#define GDE_QUIET ${(element.quiet ?? 0.45).toFixed(2)}
#define GDE_RIM vec3(${element.rim.map(v => v.toFixed(3)).join(', ')})
${FRAGMENT_PARS}
${element.shader}`)
        .replace('#include <lights_physical_fragment>', () => `${MAIN(shade)}\n#include <lights_physical_fragment>`);
}
