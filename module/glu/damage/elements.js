// GLUniverse Dice: what each Pathfinder 2e damage type looks like (FORK.md "Damage dice").
//
// Each element is a function gdeElement(inout Gde die) for the shader in DamageShader.js, which says what the names starting with
// gde are. main and accent are the two colors a player can change. Without Realistic Lighting the die shows `fallback` instead.
//
// What is inside a glass die is read in the space of the table (gdeWorld), so flames rise and bubbles float up while the die tumbles
// around them. What is carved or frozen is read in the space of the die, and turns with it.

const LIQUID = { base: { metalness: 0, roughness: 0.12, clearcoat: 0.45, clearcoatRoughness: 0.03, specularIntensity: 0.4 }, fallback: 'glass', weight: 2 };
const METAL = { base: { metalness: 1, roughness: 0.35, clearcoat: 0 }, fallback: 'metal', weight: 7, sounds: 'metal' };

export const ELEMENTS = {
    bludgeoning: {
        ...METAL, still: true, main: '#4c4a4d', accent: '#a8632f', label: '#f4efe4', outline: '#0b0a0a', edge: '#77736f',
        //black iron beaten with a hammer: overlapping dents, rust in the seams, bright metal on the worn edges
        shader: /* glsl */`
//the blow this point belongs to: every blow leaves a round dent, and where two meet stays a ridge. xyz: from its middle, w: to the ridge
vec4 gdeDent(vec3 p, out float which) {
    vec3 cell = floor(p), at = fract(p), near = vec3(0.0);
    float first = 9.0, ridge = 9.0;
    vec3 others[27];
    for (int i = 0; i < 27; i++) {
        vec3 c = vec3(i % 3, (i / 3) % 3, i / 9) - 1.0;
        vec3 h = gdeHash3(cell + c + 17.0);
        others[i] = at - c - 0.12 - 0.76 * h;
        float d = dot(others[i], others[i]);
        if (d < first) { first = d; near = others[i]; which = h.x; }
    }
    for (int i = 0; i < 27; i++) {
        vec3 to = near - others[i];
        float l = dot(to, to);
        if (l > 1e-4) ridge = min(ridge, (dot(others[i], others[i]) - first) / (2.0 * sqrt(l)));
    }
    return vec4(near, ridge);
}
void gdeElement(inout Gde die) {
    vec4 grime = gdeTex(gdeP * 0.8 + 0.3), pits = gdeTex(gdeP * 2.6);
    float big;
    vec4 a = gdeDent(gdeP * 2.9 + 20.0 + (grime.rgr - 0.5) * 0.3, big);
    //the slope of a round dent is the way from its middle
    die.bump = a.xyz * (0.55 + 0.4 * big) + (pits.rgr - 0.5) * 0.2;
    float seam = 1.0 - smoothstep(0.0, 0.1, a.w);
    float lip = smoothstep(0.0, 0.03, a.w) * (1.0 - smoothstep(0.03, 0.09, a.w));
    float rust = clamp(smoothstep(0.54, 0.68, grime.r + 0.07 * seam + 0.16 * (pits.g - 0.5)), 0.0, 1.0) * (0.55 + 0.45 * seam);
    float worn = 1.0 - smoothstep(0.008, 0.032 + 0.05 * (grime.g - 0.45), gdeEdge);
    die.color = gdeMain * (1.5 + 0.9 * big) * (0.75 + 0.5 * pits.g) * (1.0 - 0.55 * seam);
    die.color = mix(die.color, vec3(0.8, 0.78, 0.75), max(worn * 0.85, lip * 0.28));
    die.color = mix(die.color, gdeAccent * (0.45 + 0.7 * pits.r), rust * (1.0 - worn) * 0.85);
    die.metal = 1.0 - 0.8 * rust * (1.0 - worn);
    die.rough = mix(0.38 + 0.12 * pits.g, 0.8, rust) * (1.0 - 0.3 * worn);
    //a little light of the room from the side, so the dents show on the faces in the shade too
    die.light = die.color * gdeRoom(normalize(gdeN - die.bump * 1.2), 0.9) * 0.22;
}`
    },
    piercing: {
        ...METAL, still: true, main: '#5d7896', accent: '#e8f2ff', label: '#ffffff', outline: '#070b12', edge: '#c3d3e6',
        //blued steel with needles of bright steel that run from every edge to a point in the middle of the face
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 a, b;
    gdeAxes(a, b);
    vec3 foot = gdeN * dot(gdeP, gdeN);
    vec3 from = gdeP - foot;
    float far = length(from), angle = atan(dot(from, b), dot(from, a));
    float turn = angle / 6.28318 * 24.0;
    float which = floor(turn), across = (fract(turn) - 0.5) * 2.0;
    float odd = mod(which, 2.0);
    //a needle: a ridge that gets thinner towards the middle
    float tip = mix(0.16, 0.34, odd);
    float width = 0.86 * smoothstep(tip, tip + 0.75, far) + 0.02;
    float arc = far * 6.28318 / 24.0 * 0.5;
    float inside = (width - abs(across)) * arc;
    float needle = smoothstep(-gdePixel, gdePixel, inside) * step(tip, far);
    vec3 tangent = -sin(angle) * a + cos(angle) * b;
    float shown = clamp(arc / gdePixel * 0.35, 0.0, 1.0);
    die.bump = tangent * sign(across) * needle * 0.42 * shown;
    float brushed = gdeTex(vec3(far * 1.2, angle * 3.0, which * 0.37)).r;
    float scratch = gdeTex(gdeP * vec3(3.1, 2.7, 2.9)).g;
    vec3 blued = mix(gdeMain * 0.24, gdeMain * vec3(0.55, 0.62, 0.95), smoothstep(0.1, 0.75, far + 0.3 * (scratch - 0.5)));
    float edge = 1.0 - smoothstep(0.02, 0.045, gdeEdge);
    die.color = mix(blued, gdeAccent * (0.7 + 0.3 * brushed), max(needle * 0.92, edge));
    //the bright line where two sides of a needle meet
    die.light = gdeAccent * gdeLine(across * arc, 0.004) * needle * 0.16 * environmentLight;
    die.metal = 1.0;
    die.rough = mix(0.3, 0.17 + 0.16 * brushed, needle);
}`
    },
    slashing: {
        ...METAL, main: '#8d949c', accent: '#ff5a1f', label: '#ffffff', outline: '#08090a', edge: '#d7dde2',
        //folded steel, etched so its layers show, with cuts from a blade that are still hot
        shader: /* glsl */`
float gdeCut(vec3 at, vec3 way, vec3 across, float width, out float side) {
    vec3 to = gdeP - at;
    side = dot(to, across) + 0.03 * sin(dot(to, way) * 3.0);
    float reach = abs(dot(to, way));
    return width * (1.0 - smoothstep(0.35, 0.95, reach)) - abs(side);
}
void gdeElement(inout Gde die) {
    vec4 warp = gdeTex(gdeP * 0.3 + 0.21);
    vec4 fine = gdeTex(gdeP * 0.8 + 0.4);
    float height = gdeP.y * 0.9 + gdeP.x * 0.35 + (warp.r - 0.5) * 2.1 + (fine.g - 0.5) * 0.32;
    float layers = height * 13.0;
    float blur = clamp(fwidth(layers) * 1.2, 0.05, 1.0);
    float wave = abs(fract(layers) - 0.5) * 2.0;
    float bright = mix(smoothstep(0.5 - blur, 0.5 + blur, wave), 0.5, smoothstep(0.5, 1.0, blur));
    float thin = abs(fract(layers * 3.0 + fine.r) - 0.5) * 2.0;
    die.color = mix(gdeMain * 0.16, gdeMain * 1.15, bright) * (0.85 + 0.25 * thin * (1.0 - blur));
    die.metal = 1.0;
    die.rough = mix(0.44, 0.2, bright);
    vec3 grain = normalize(vec3(0.35, 0.9, 0.0));
    die.bump = grain * (bright - 0.5) * 0.1;

    float best = -1.0, side = 0.0, s;
    vec3 way = vec3(0.0);
    vec3 cutWay[3] = vec3[](normalize(vec3(0.8, 0.5, 0.33)), normalize(vec3(-0.3, 0.75, 0.6)), normalize(vec3(0.55, -0.4, 0.74)));
    vec3 cutAcross[3] = vec3[](normalize(vec3(-0.53, 0.85, 0.0)), normalize(vec3(0.93, 0.37, 0.0)), normalize(vec3(0.59, 0.81, 0.0)));
    float cutAt[3] = float[](0.22, -0.3, 0.42);
    for (int i = 0; i < 3; i++) {
        //the cut goes all the way through: where a plane meets the surface
        vec3 across = normalize(cross(cutWay[i], cross(cutAcross[i], cutWay[i])));
        float d = gdeCut(across * cutAt[i], cutWay[i], across, 0.032, s);
        if (d > best) { best = d; side = s; way = across; }
    }
    float open = smoothstep(-gdePixel, gdePixel, best);
    float lip = smoothstep(-0.022, 0.0, best) * (1.0 - open);
    die.bump = mix(die.bump, way * sign(side) * -1.1, open) + way * sign(side) * lip * 0.5;
    die.color = mix(die.color, vec3(0.02), open * 0.9);
    die.color = mix(die.color, vec3(0.95), lip * 0.8);
    float hot = open * smoothstep(0.0, 0.022, best) * (0.75 + 0.25 * sin(gdeTime * 1.7 + gdeP.x * 5.0));
    float haze = exp(-max(-best, 0.0) / 0.05) * step(-0.5, best);
    die.light = gdeAccent * (hot * 1.6 + haze * 0.1) + vec3(1.0, 0.75, 0.4) * hot * hot * 0.9;
    die.glow = gdeAccent * hot * 0.55;
    float edge = 1.0 - smoothstep(0.015, 0.04, gdeEdge);
    die.color = mix(die.color, vec3(0.85, 0.88, 0.9), edge * 0.85);
}`
    },
    bleed: {
        ...LIQUID, main: '#a30010', accent: '#ff2a2a', label: '#ffe9e2', outline: '#1c0003', edge: '#5a0008',
        //thick blood: dark in the middle, bright red where it is thin, clots that drift, and a slow heartbeat
        shader: /* glsl */`
float gdeRuns(vec3 p) {
    vec3 w = gdeWorld * p;
    vec4 n = gdeTex(vec3(w.x * 0.85, w.y * 0.3, w.z * 0.22 - gdeTime * 0.018));
    return smoothstep(0.5, 0.75, n.r) + 0.35 * smoothstep(0.55, 0.8, gdeTex(w * vec3(1.6, 0.7, 0.5) - vec3(0.0, 0.0, gdeTime * 0.03)).g);
}
void gdeElement(inout Gde die) {
    const float E = 0.03;
    float runs = gdeRuns(gdeP);
    die.bump = (vec3(gdeRuns(gdeP + vec3(E, 0, 0)), gdeRuns(gdeP + vec3(0, E, 0)), gdeRuns(gdeP + vec3(0, 0, E))) - runs) / E * -0.05;
    float beat = fract(gdeTime * 0.75);
    float pulse = exp(-beat * 9.0) + 0.6 * exp(-abs(beat - 0.24) * 14.0);
    vec3 light = vec3(0.0);
    float through = 1.0;
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float stride = min(gdeOut, 1.5) / 9.0;
    for (int i = 0; i < 9; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        vec4 fold = gdeTex(p * 0.3 + gdeTime * 0.01);
        vec4 n = gdeTex(p * vec3(0.5, 0.5, 0.26) + (fold.grg - 0.5) * 0.5 + vec3(0.0, -gdeTime * 0.02, gdeTime * 0.012));
        float clot = smoothstep(0.47, 0.6, n.r * 0.65 + n.g * 0.35);
        float thick = 2.4 + 9.0 * clot;
        float heart = exp(-dot(p, p) * 5.0) * pulse;
        light += through * stride * (gdeMain * (0.35 + 1.0 * (1.0 - clot)) + gdeAccent * heart * 1.6) * (1.0 - 0.9 * clot);
        through *= exp(-thick * stride);
    }
    //light that gets through the thin glass at the edges
    float rim = exp(-gdeEdge / 0.09);
    light += through * gdeAccent * gdeFarSide(0.3) * 0.15;
    die.light = light * mix(vec3(0.55), environmentLight, 0.5) + gdeAccent * rim * 0.12 * environmentLight;
    die.glow = gdeAccent * exp(-2.0 * gdeOut) * pulse * 0.06;
    die.color = gdeMain * 0.18 + gdeAccent * runs * 0.05;
    die.rough = 0.1;
}`
    },
    acid: {
        ...LIQUID, main: '#7ee000', accent: '#e6ff4a', label: '#ffffff', outline: '#0c2400', edge: '#3f8a00',
        //a vial of acid: it glows, swirls and fizzes
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    //up is towards the eye and towards the top of the screen
    vec3 rise = vec3(0.0, 0.5, -0.85) * gdeTime * 0.13;
    float stride = min(gdeOut, 1.7) / 9.0;
    vec3 light = vec3(0.0);
    float through = 1.0;
    for (int i = 0; i < 9; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        vec4 warp = gdeTex(p * 0.3 + vec3(gdeTime * 0.02));
        vec4 n = gdeTex(p * 0.5 + (warp.rgr - 0.5) * 0.5 - rise * 0.25);
        float swirl = smoothstep(0.38, 0.68, n.r);
        vec3 c = mix(gdeMain * vec3(0.05, 0.12, 0.05), gdeMain * 0.8, swirl) + gdeAccent * pow(swirl, 5.0) * 0.45;
        light += through * c * stride * 1.45;
        through *= exp(-stride * 2.0);
    }
    vec3 n1, n2;
    float id1, id2;
    float near = gdeBalls(o - rise + 9.0, r, min(gdeOut, 1.4), 3.1, 0.5, 0.16, 0.42, n1, id1);
    float small = gdeBalls(o - rise * 1.7 + 4.0, r, min(gdeOut, 0.9), 8.0, 0.34, 0.12, 0.36, n2, id2);
    if (small > 0.0) {
        float f = 1.0 - abs(dot(n2, r));
        light = mix(light, light * 0.45 + gdeAccent * (0.1 + 1.5 * f * f * f), exp(-small * 1.4) * 0.8);
        light += pow(max(dot(n2, normalize(vec3(-0.4, 0.8, -0.45))), 0.0), 24.0) * exp(-small * 1.5) * 0.8;
    }
    if (near > 0.0) {
        float f = 1.0 - abs(dot(n1, r));
        vec3 room = gdeRoom(transpose(gdeWorld) * reflect(r, n1), 0.05);
        vec3 bubble = light * (0.5 + 0.25 * f) + gdeAccent * pow(f, 4.0) * 1.7 + room * (0.06 + 0.5 * f * f);
        bubble += pow(max(dot(n1, normalize(vec3(-0.4, 0.8, -0.45))), 0.0), 40.0) * 1.6;
        light = mix(light, bubble, exp(-near * 1.1));
    }
    light += through * gdeMain * gdeFarSide(0.15) * 0.4;
    die.light = light * mix(1.0, 0.6, smoothstep(0.0, 0.1, 0.1 - gdeEdge)) + gdeAccent * exp(-gdeEdge / 0.03) * 0.18;
    die.glow = gdeMain * 0.012 + gdeAccent * smoothstep(0.35, 1.1, light.g) * 0.05;
    die.color = gdeMain * 0.06;
    die.rough = 0.08;
}`
    },
    cold: {
        ...LIQUID, still: true, main: '#5fc4f2', accent: '#f2fcff', label: '#ffffff', outline: '#062a4d', edge: '#bdeaff',
        //a block of ice: cracks that cross it, air trapped in it, frost that grows from its edges
        shader: /* glsl */`
float gdeFrost(vec3 p) { vec4 n = gdeTex(p * 1.6), m = gdeTex(p * 3.7 + 0.4); return n.a * 0.6 + m.a * 0.4 + m.r * 0.3; }
void gdeElement(inout Gde die) {
    vec3 light = vec3(0.0);
    float far = min(gdeOut, 1.8), stride = far / 8.0, through = 1.0;
    vec3 deep = gdeMain * vec3(0.05, 0.2, 0.45);
    for (int i = 0; i < 8; i++) {
        vec3 p = gdeP + gdeR * (float(i) + gdeGrain) * stride;
        vec4 n = gdeTex(p * 0.45 + 0.6);
        float milk = smoothstep(0.62, 0.95, n.r + 0.25 * exp(-dot(p, p) * 4.0));
        light += through * stride * (deep * 0.9 + mix(gdeMain, gdeAccent, 0.5) * milk * 0.75);
        through *= exp(-stride * (0.6 + 2.6 * milk));
    }
    //cracks: planes through the ice, bent a little, broken up, that catch the light
    for (int i = 0; i < 6; i++) {
        vec3 h = gdeHash3(vec3(float(i) * 3.1 + 1.0, 7.0, 2.0)), n = normalize(h * 2.0 - 1.0);
        float off = (gdeHash(vec3(float(i), 4.0, 9.0)) - 0.5) * 1.1;
        float down = dot(n, gdeR), t = (off - dot(n, gdeP)) / (abs(down) < 0.05 ? 0.05 : down);
        if (t <= 0.0 || t >= far) continue;
        vec3 q = gdeP + gdeR * t;
        vec4 m = gdeTex(q * 0.55 + h);
        t += (m.r - 0.5) * 0.25;
        q = gdeP + gdeR * t;
        vec4 k = gdeTex(q * 0.9 + h.zxy);
        float there = smoothstep(0.5, 0.62, m.g + 0.12 * k.r);
        float feather = 0.25 + 0.75 * (1.0 - smoothstep(0.0, 0.16, k.a));
        float glint = pow(1.0 - abs(down), 2.0) + 0.25;
        vec3 c = mix(gdeMain, gdeAccent, 0.7) * feather * glint * 0.16 + gdeRoom(reflect(gdeR, n), 0.12) * 0.05;
        light += c * there * exp(-t * 0.9) * environmentLight;
        light += gdeAccent * smoothstep(0.045, 0.0, abs(m.g + 0.12 * k.r - 0.56)) * exp(-t) * 0.42;
    }
    vec3 bubble;
    float id, t = gdeBalls(gdeP + 5.0, gdeR, far, 7.0, 0.16, 0.08, 0.3, bubble, id);
    if (t > 0.0) light += gdeAccent * (pow(1.0 - abs(dot(bubble, gdeR)), 2.0) * 0.9 + 0.12) * exp(-t * 1.3);
    light += through * gdeFarSide(0.08) * gdeMain * 0.22;

    const float E = 0.02;
    float h = gdeFrost(gdeP);
    float frost = smoothstep(0.2, 0.0, gdeEdge + (h - 0.45) * 0.3);
    float crystal = 1.0 - smoothstep(0.0, 0.32, gdeTex(gdeP * 1.6).a);
    frost *= 0.55 + 0.45 * crystal;
    die.bump = (vec3(gdeFrost(gdeP + vec3(E, 0, 0)), gdeFrost(gdeP + vec3(0, E, 0)), gdeFrost(gdeP + vec3(0, 0, E))) - h) / E * 0.05 * frost;
    //single crystals flash as the die turns
    vec3 flake = floor(gdeP * 34.0);
    vec3 facet = normalize(gdeHash3(flake) - 0.5);
    float flash = pow(max(dot(facet, normalize(gdeN - gdeV)), 0.0), 60.0) * clamp(0.012 / gdePixel, 0.0, 1.0);
    die.light = light * (1.0 - 0.72 * frost) * mix(vec3(0.6), environmentLight, 0.7) + gdeAccent * flash * (0.25 + frost) * 1.1;
    die.glow = gdeMain * (0.012 + frost * 0.018) + gdeAccent * flash * 0.15;
    die.color = mix(gdeMain * 0.05, gdeAccent * 0.82, frost * 0.85);
    die.rough = mix(0.06, 0.75, frost);
}`
    },
    electricity: {
        ...LIQUID, main: '#5a4dff', accent: '#d9ecff', label: '#ffffff', outline: '#0a0630', edge: '#3a2fc0', quiet: 0.6,
        //a storm in dark glass: bolts that jump from place to place around a charged heart
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float far = min(gdeOut, 1.8), stride = far / 16.0;
    //the bolts move in jumps, each one a little after the other
    float beat = gdeTime * 2.8, jump = floor(beat), fade = exp(-fract(beat) * 1.6);
    float strike = mix(0.35 + 0.95 * fade * step(0.35, gdeHash(vec3(jump, 3.0, 1.0))), 0.7, gdeCalm);
    vec3 leap = mix(gdeHash3(vec3(jump, 1.0, 5.0)), vec3(gdeTime * 0.03), gdeCalm);
    vec3 light = vec3(0.0);
    float core = 0.0, halo = 0.0;
    vec2 a0, b0;
    for (int i = 0; i < 16; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        vec4 fray = gdeTex(p * 1.3 + leap.zxy);
        vec3 q = p + (fray.rgr - 0.5) * 0.16;
        //a bolt is a thread between two clouds
        vec4 a = gdeTex(q * 0.24 + leap * 0.35 + gdeTime * 0.01), b = gdeTex(q * 0.24 + 0.47 + leap.yzx * 0.2);
        vec2 a1 = a.rg - 0.5, b1 = b.gr - vec2(0.5, 0.52);
        if (i == 0) { a0 = a1; b0 = b1; }
        float d = gdeThread(a0, a1), e = gdeThread(b0, b1);
        a0 = a1;
        b0 = b1;
        float shown = smoothstep(1.15, 0.5, length(p));
        core = max(core, shown * max(smoothstep(0.03, 0.006, d) * strike, smoothstep(0.024, 0.004, e) * (1.3 - strike)));
        halo += shown * stride * (0.0009 / (d * d + 0.0009) * strike + 0.0006 / (e * e + 0.0006) * (1.2 - strike));
        light += gdeMain * smoothstep(0.45, 0.8, a.b) * stride * (0.05 + 0.22 * exp(-dot(p, p) * 5.0) * strike);
    }
    float middle = length(o - r * dot(o, r));
    light += gdeMain * exp(-middle * middle * 9.0) * (0.02 + 0.12 * strike);
    light += gdeMain * halo * 0.85 + mix(gdeMain, gdeAccent, 0.8) * core * 2.3;
    light += gdeFarSide(0.1) * gdeMain * 0.12;
    //the charge creeps along the edges
    float creep = smoothstep(0.62, 0.8, gdeTex(o * 0.8 + leap).r) * exp(-gdeEdge / 0.025) * strike;
    die.light = light + gdeAccent * creep * 0.9;
    die.glow = gdeMain * (halo * 0.35 + creep * 0.3) + gdeAccent * core * 0.28;
    die.color = gdeMain * 0.025;
    die.rough = 0.07;
}`
    },
    fire: {
        ...LIQUID, base: { ...LIQUID.base, clearcoat: 0.2, specularIntensity: 0.25 }, main: '#ff7a1a', accent: '#ffd76a', label: '#fff6dc', outline: '#2b0500', edge: '#8c1c00', quiet: 0.6,
        //flames in smoked glass that always burn upwards, embers that rise with them, and edges that glow with the heat
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    const vec3 UP = vec3(0.0, 0.42, -0.91);
    float far = min(gdeOut, 1.8), stride = far / 14.0, through = 1.0, heat = 0.0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < 14; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        float high = dot(p, UP);
        //tongues: long along the way up, wide at the foot and torn at the top
        vec3 q = p - UP * high * 0.55;
        vec4 warp = gdeTex(q * 0.42 - UP * gdeTime * 0.17);
        vec4 n = gdeTex(q * 0.4 + (warp.rgr - 0.5) * vec3(0.4, 0.15, 0.25) - UP * gdeTime * 0.24);
        vec4 torn = gdeTex(q * 1.05 + (warp.grg - 0.5) * 0.4 - UP * gdeTime * 0.62);
        //a sheet of flame is thin: bright where a cloud crosses its middle
        float body = 1.0 - 0.45 * high - 0.5 * dot(p - UP * high, p - UP * high);
        float sheet = 1.0 - abs(n.r - 0.5) * 9.0 + (torn.g - 0.5) * 1.5;
        float flame = clamp(sheet, 0.0, 1.0) * clamp(body, 0.0, 1.0);
        flame *= smoothstep(0.44, 0.64, n.g + 0.1 * exp(-dot(p, p) * 4.0));
        light += through * gdeHeat(flame * (1.02 - 0.2 * high)) * flame * stride * 7.5;
        heat += through * flame * stride;
        through *= exp(-stride * (0.5 + 6.0 * flame));
    }
    vec3 ember;
    float id, t = gdeBalls(o - UP * gdeTime * 0.33 + 7.0, r, far, 7.5, 0.2, 0.03, 0.11, ember, id);
    if (t > 0.0) light += gdeAccent * 2.4 * (0.5 + 0.5 * sin(gdeTime * 7.0 + id * 40.0) * (1.0 - gdeCalm)) * exp(-t * 0.8);
    vec4 soot = gdeTex(gdeP * 0.7 + 0.2);
    float hot = exp(-max(gdeEdge - 0.012, 0.0) / (0.02 + 0.05 * soot.r));
    float breath = 0.75 + 0.25 * sin(gdeTime * 1.3 + soot.g * 9.0);
    light += gdeFarSide(0.2) * vec3(0.5, 0.1, 0.02) * through * 0.2;
    die.light = light + gdeHeat(0.6 * breath) * hot * 0.26;
    die.glow = gdeHeat(clamp(heat * 1.1, 0.0, 0.8)) * smoothstep(0.1, 0.8, heat) * 0.16 + gdeHeat(0.5) * hot * 0.1 * breath;
    die.color = vec3(0.02, 0.008, 0.005);
    die.rough = 0.1 + 0.25 * smoothstep(0.55, 0.8, soot.r);
}`
    },
    sonic: {
        ...METAL, main: '#c8862e', accent: '#ffe2a0', label: '#fffaf0', outline: '#241200', edge: '#f0c673',
        //a struck bell: waves spread from the middle of every face, meet, and stand in the bronze like sand on a ringing plate
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    float h = 0.0;
    vec3 slope = vec3(0.0);
    float shown = clamp(1.6 - gdePixel * 46.0 * 0.55, 0.0, 1.0);
    for (int i = 0; i < gdeFaceCount; i++) {
        vec3 to = gdeP - gdeFaces[i].xyz * gdeFaces[i].w;
        float d = length(to);
        float reach = exp(-d * d * 2.6);
        if (reach < 0.02) continue;
        float phase = d * 46.0 - gdeTime * 2.4;
        h += sin(phase) * reach;
        slope += to / max(d, 0.05) * cos(phase) * reach;
    }
    h *= shown;
    //every so often it is struck again
    float strike = fract(gdeTime * 0.42), front = strike * 1.7;
    float own = length(gdeP - gdeN * dot(gdeP, gdeN));
    float ring = exp(-pow((own - front) / 0.07, 2.0)) * (1.0 - strike);
    vec4 patina = gdeTex(gdeP * 0.6 + 0.35);
    float still = 1.0 - smoothstep(0.05, 0.4, abs(h));
    die.bump = slope * shown * (0.2 + 0.5 * ring);
    die.color = mix(gdeMain * 0.38, gdeMain * 1.1, smoothstep(-0.7, 0.8, h));
    die.color = mix(die.color, vec3(0.1, 0.34, 0.29), still * smoothstep(0.5, 0.72, patina.r) * 0.75);
    float edge = 1.0 - smoothstep(0.015, 0.05, gdeEdge);
    die.color = mix(die.color, gdeAccent, max(edge * 0.8, 0.45 * smoothstep(0.5, 1.0, h)));
    die.metal = 1.0 - 0.6 * still * smoothstep(0.5, 0.72, patina.r);
    die.rough = 0.2 + 0.22 * patina.g + 0.2 * still;
    die.light = gdeAccent * ring * (0.18 + 0.65 * smoothstep(0.0, 1.0, h));
    die.glow = gdeMain * ring * smoothstep(-0.2, 1.0, h) * 0.32;
}`
    },
    vitality: {
        ...LIQUID, main: '#ffb52e', accent: '#fff3c4', label: '#ffffff', outline: '#5a2c00', edge: '#ffe9a8', quiet: 0.62,
        //bottled sunlight: rays that turn slowly around a bright heart, and a gold web of light on the glass
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float far = min(gdeOut, 1.8), stride = far / 12.0;
    float c = cos(gdeTime * 0.13), s = sin(gdeTime * 0.13);
    mat3 turn = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
    vec3 light = vec3(0.0);
    float sum = 0.0;
    for (int i = 0; i < 12; i++) {
        vec3 p = turn * (o + r * (float(i) + gdeGrain) * stride);
        float d = length(p);
        //along a ray the noise only changes with its direction
        vec4 beam = gdeTex(p / max(d, 0.05) * 0.95 + vec3(0.0, gdeTime * 0.01, 0.0));
        float rays = pow(smoothstep(0.48, 0.76, beam.r), 1.7) * 3.4;
        float strength = rays * exp(-d * 1.9) + 2.2 * exp(-d * d * 30.0);
        vec3 tint = mix(gdeAccent, gdeMain, smoothstep(0.1, 0.75, d));
        //new growth: a breath of green where the light ends
        tint = mix(tint, vec3(0.42, 0.72, 0.12), 0.5 * smoothstep(0.65, 1.05, d));
        light += tint * strength * stride * 0.72;
        sum += strength * stride;
    }
    vec3 mote;
    float id, t = gdeBalls(turn * o + 3.0 - vec3(0.0, gdeTime * 0.05, 0.0), turn * r, far, 7.0, 0.16, 0.03, 0.09, mote, id);
    if (t > 0.0) light += gdeAccent * 1.5 * exp(-t * 0.7);
    vec4 wave = gdeTex(gdeP * 0.35 + gdeTime * 0.008);
    float web = 1.0 - smoothstep(0.0, 0.13, gdeTex(gdeP * 0.48 + (wave.rgr - 0.5) * 0.3 + vec3(0.0, gdeTime * 0.012, 0.0)).a);
    light += mix(gdeMain, gdeAccent, web * 0.6) * web * web * (0.12 + 0.4 * exp(-gdeEdge * 5.0));
    light += gdeMain * vec3(0.4, 0.15, 0.03) * 0.16 + gdeFarSide(0.12) * gdeMain * 0.08;
    die.light = light + gdeAccent * exp(-gdeEdge / 0.03) * 0.5;
    die.glow = gdeMain * (sum * 0.09 + 0.01) + gdeAccent * web * web * 0.03;
    die.color = gdeMain * 0.12;
    die.rough = 0.08;
}`
    },
    void: {
        ...LIQUID, base: { ...LIQUID.base, clearcoat: 0.15, specularIntensity: 0.15 }, main: '#7a3cff', accent: '#e4d4ff', label: '#efe6ff', outline: '#000000', edge: '#1a0c33', quiet: 0.25,
        //a hole in the world: what little light there is falls in, around a thin ring and a black that shows nothing
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    //the ray bends towards the middle, the nearer the more
    vec3 nearest = o - r * dot(o, r);
    float miss = length(nearest);
    const float HOLE = 0.27;
    vec3 light = vec3(0.0);
    float through = 1.0, far = min(gdeOut, 1.9);
    for (int i = 0; i < 5; i++) {
        //the disc, in layers: it lies flat on the table and tilts a little
        vec3 up = normalize(vec3(0.22, 1.0, 0.38));
        float level = (float(i) - 2.0 + gdeGrain - 0.5) * 0.05;
        float t = (level - dot(o, up)) / min(dot(r, up), -0.15);
        if (t < 0.0 || t > far) continue;
        vec3 p = o + r * t;
        float d = length(p);
        float pull = 0.5 / max(d, 0.12);
        float a = atan(p.z, p.x) + gdeTime * 0.32 + pull * 2.6;
        vec3 q = vec3(cos(a) * d, d * 1.1 - gdeTime * -0.05, sin(a) * d);
        vec4 n = gdeTex(q * 0.55 + float(i) * 0.03), k = gdeTex(q * 1.4);
        float arms = smoothstep(0.4, 0.78, n.r * 0.7 + k.g * 0.3);
        float ring = smoothstep(HOLE, HOLE + 0.07, d) * exp(-(d - HOLE) * 2.6);
        vec3 c = mix(gdeMain, gdeAccent, ring * ring * 0.8);
        light += through * c * arms * ring * 0.7;
        through *= 1.0 - 0.45 * arms * ring;
    }
    //the hole hides what is behind it, and light that just escapes makes the ring
    float hole = smoothstep(HOLE - 0.012, HOLE + 0.012, miss);
    light *= mix(0.05, 1.0, hole);
    float ring = exp(-pow((miss - HOLE - 0.012) / max(0.012, gdePixel), 2.0));
    light += gdeAccent * ring * 1.15;
    //pale smoke on the glass that crawls inwards from the edges
    vec4 crawl = gdeTex(gdeP * 0.7 + gdeN * gdeTime * 0.02);
    float smoke = smoothstep(0.52, 0.8, crawl.r) * exp(-gdeEdge * 6.0);
    light += gdeMain * smoke * 0.3 + gdeMain * exp(-gdeEdge / 0.02) * 0.22;
    die.light = light;
    die.glow = gdeMain * ring * 0.4 + light * 0.05;
    die.color = vec3(0.003, 0.002, 0.006);
    die.rough = 0.14;
}`
    },
    force: {
        ...LIQUID, main: '#e02bff', accent: '#ffc9ff', label: '#ffffff', outline: '#3a0048', edge: '#ff9dff', quiet: 0.6,
        //pure magic held in shape: layers of a glowing lattice behind every face, with pulses that run across them
        shader: /* glsl */`
vec3 gdeHex(vec2 p) {
    const vec2 S = vec2(1.0, 1.7320508);
    vec4 cells = floor(vec4(p, p - vec2(0.5, 1.0)) / S.xyxy) + 0.5;
    vec4 at = vec4(p - cells.xy * S, p - (cells.zw + 0.5) * S);
    bool first = dot(at.xy, at.xy) < dot(at.zw, at.zw);
    vec2 q = abs(first ? at.xy : at.zw);
    return vec3(0.5 - max(dot(q, S * 0.5), q.x), first ? cells.xy : cells.zw + 0.5);
}
void gdeElement(inout Gde die) {
    vec3 a, b;
    gdeAxes(a, b);
    vec3 light = vec3(0.0), o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float glow = 0.0, down = max(-dot(gdeR, gdeN), 0.25);
    for (int i = 0; i < 4; i++) {
        float t = (0.015 + 0.17 * float(i)) / down;
        if (t > gdeOut) break;
        vec3 p = gdeP + gdeR * t;
        float grid = 5.0 + float(i) * 0.8;
        vec3 hex = gdeHex(vec2(dot(p, a), dot(p, b)) * grid + float(i) * 0.37);
        float line = gdeLine(hex.x / grid, 0.007), soft = exp(-hex.x / grid / 0.022);
        float d = length(p - gdeN * dot(p, gdeN));
        float pulse = pow(0.5 + 0.5 * sin(d * 7.0 - gdeTime * 2.6 + float(i) * 1.1), 5.0);
        float cell = pow(gdeTex(vec3(hex.yz * 0.13, gdeTime * 0.06 + float(i) * 0.21)).r, 5.0) * 3.4;
        float dim = exp(-float(i) * 0.62);
        float on = (0.4 + 1.5 * pulse) * dim;
        light += mix(gdeMain, gdeAccent, 0.35 + 0.6 * pulse) * line * on * 0.95;
        light += gdeMain * (soft * on * 0.2 + cell * dim * 0.22 * smoothstep(0.0, 0.05, hex.x / grid));
        glow += line * on;
    }
    float miss = length(o - r * dot(o, r));
    float heart = exp(-miss * miss * 8.0) * (0.85 + 0.15 * sin(gdeTime * 1.9));
    vec4 n = gdeTex(o * 0.5 + r * 0.3 + gdeTime * 0.03);
    light += mix(gdeMain, gdeAccent, heart * 0.6) * heart * (0.1 + 0.6 * n.r * n.r);
    light += gdeMain * 0.015 + gdeFarSide(0.1) * gdeMain * 0.18;
    float edge = exp(-gdeEdge / 0.022);
    die.light = light + mix(gdeMain, gdeAccent, 0.6) * edge * 0.85;
    die.glow = gdeMain * (glow * 0.09 + heart * 0.04 + edge * 0.12);
    die.color = gdeMain * 0.03;
    die.rough = 0.08;
}`
    },
    mental: {
        ...LIQUID, main: '#ff4fae', accent: '#3fd0ff', label: '#ffffff', outline: '#24003f', edge: '#8a35d8',
        //a thought that never holds still: bands of color that fold into each other below a pearl surface
        shader: /* glsl */`
vec3 gdeMind(vec3 p, out float line) {
    float t = gdeTime * 0.022;
    vec4 a = gdeTex(p * 0.17 + vec3(t, 0.0, -t));
    vec4 b = gdeTex(p * 0.15 + (a.rgr - 0.5) * 0.7 + vec3(0.3, t * 1.3, 0.1));
    float fold = b.r * 0.7 + a.g * 0.3 + dot(p, vec3(0.09, 0.05, -0.07));
    float bands = fold * 4.5 - gdeTime * 0.16;
    float w = 0.5 + 0.5 * sin(bands * 6.28318);
    vec3 violet = vec3(0.16, 0.035, 0.5);
    vec3 c = mix(violet, gdeMain, smoothstep(0.35, 0.72, b.r));
    c = mix(c, gdeAccent, smoothstep(0.52, 0.72, a.g) * 0.85);
    line = smoothstep(0.72, 1.0, w);
    return c * (0.28 + 0.8 * w) + mix(gdeMain, vec3(1.0), 0.65) * line * 0.28;
}
void gdeElement(inout Gde die) {
    float l1, l2;
    vec3 top = gdeMind(gdeP + gdeR * 0.04, l1);
    vec3 low = gdeMind(gdeP + gdeR * min(0.3, gdeOut * 0.5) + 0.6, l2);
    float facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    vec3 light = mix(low * 0.6, top, 0.35 + 0.65 * l1) + low * 0.25;
    //pearl: the sheen changes color with the angle
    vec3 sheen = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + facing * 1.6 + l1 * 0.2));
    light += sheen * pow(1.0 - facing, 2.0) * 0.55;
    die.light = light * 0.72 + gdeAccent * exp(-gdeEdge / 0.03) * 0.25;
    die.glow = mix(gdeMain, gdeAccent, l2) * (0.025 + 0.06 * l1);
    die.color = light * 0.22;
    die.rough = 0.16;
}`
    },
    poison: {
        ...LIQUID, main: '#2f8f3a', accent: '#8b2fc9', label: '#e9ffd2', outline: '#0a1206', edge: '#1d3a1a',
        //venom: heavy green and purple that will not mix, in murky glass, with spores that glow in it
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float far = min(gdeOut, 1.6), stride = far / 11.0, through = 1.0;
    vec3 light = vec3(0.0);
    float t = gdeTime * 0.03;
    for (int i = 0; i < 11; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        vec4 a = gdeTex(p * 0.27 + vec3(t, -t, 0.5 * t));
        vec3 q = p * 0.26 + (a.rgr - 0.5) * 0.75 + vec3(0.0, t, 0.0);
        vec4 b = gdeTex(q);
        float green = smoothstep(0.54, 0.64, b.r), purple = smoothstep(0.46, 0.6, b.g) * (1.0 - green);
        //a bright skin where the two touch
        float skin = smoothstep(0.05, 0.0, abs(b.r - 0.54));
        vec3 c = gdeMain * green * 1.0 + gdeAccent * purple * 0.95 + mix(gdeMain, vec3(0.75, 1.0, 0.3), 0.55) * skin * 0.75;
        float dense = 0.5 + 5.0 * max(green, purple);
        light += through * c * stride * 1.6;
        through *= exp(-dense * stride);
    }
    vec3 spore;
    float id, hit = gdeBalls(o + vec3(sin(gdeTime * 0.3) * 0.05, -gdeTime * 0.03, 0.0) + 6.0, r, min(far, 0.8), 6.0, 0.15, 0.04, 0.13, spore, id);
    float lit = hit > 0.0 ? exp(-hit * 1.2) * (0.6 + 0.4 * sin(gdeTime * 1.5 + id * 30.0)) : 0.0;
    light += vec3(0.7, 1.0, 0.25) * lit * 1.3;
    light += through * gdeFarSide(0.25) * mix(gdeMain, gdeAccent, 0.4) * 0.14;
    //a film of oil on the glass
    float facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    vec4 film = gdeTex(gdeP * 0.5 + 0.2);
    vec3 oil = 0.5 + 0.5 * cos(6.28318 * (vec3(0.1, 0.4, 0.75) + facing * 1.2 + film.r * 1.6));
    light += oil * vec3(0.55, 1.0, 0.7) * pow(1.0 - facing, 1.5) * 0.3 * environmentLight;
    die.light = light + gdeMain * exp(-gdeEdge / 0.04) * 0.3;
    die.glow = vec3(0.45, 1.0, 0.2) * lit * 0.16 + gdeMain * 0.02;
    die.color = gdeMain * 0.05;
    die.rough = 0.13 + 0.2 * smoothstep(0.55, 0.8, film.g);
}`
    },
    spirit: {
        ...LIQUID, main: '#38d9c0', accent: '#eafff8', label: '#ffffff', outline: '#003a3a', edge: '#a8fff0', quiet: 0.6,
        //souls in moonstone: pale wisps that rise, trail and fade
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    const vec3 UP = vec3(0.0, 0.42, -0.91);
    float far = min(gdeOut, 1.8), stride = far / 13.0;
    vec3 light = vec3(0.0);
    float wisps = 0.0, veil = 0.0;
    vec2 a0;
    for (int i = 0; i < 13; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        float high = dot(p, UP);
        vec3 q = p - UP * high * 0.68;
        vec4 warp = gdeTex(p * 0.3 - UP * gdeTime * 0.03);
        q += (warp.rgr - 0.5) * 0.55 * (0.7 + high * 0.5);
        vec4 a = gdeTex(q * 0.36 - UP * gdeTime * 0.055);
        vec2 a1 = a.rg - 0.5;
        if (i == 0) a0 = a1;
        float d = gdeThread(a0, a1);
        a0 = a1;
        float shown = smoothstep(1.1, 0.45, length(p));
        wisps += shown * stride * smoothstep(0.06, 0.0, d) * 2.6;
        veil += shown * stride * smoothstep(0.24, 0.0, d);
    }
    vec3 hue = mix(gdeMain, gdeAccent, clamp(wisps * 1.1, 0.0, 1.0));
    light += hue * wisps * 1.25 + gdeMain * veil * 0.28;
    //moonstone: a blue sheen that floats below the surface and follows the eye
    vec3 side = normalize(gdeWorld * gdeN + vec3(0.25, 0.9, 0.3));
    float moon = pow(clamp(dot(side, normalize(vec3(-0.2, 1.0, -0.35))), 0.0, 1.0), 6.0);
    light += vec3(0.32, 0.6, 0.85) * moon * 0.07;
    light += gdeMain * vec3(0.1, 0.1, 0.18) * 0.25 + gdeFarSide(0.2) * gdeMain * 0.1;
    die.light = light + gdeAccent * exp(-gdeEdge / 0.03) * 0.3;
    die.glow = gdeMain * (wisps * 0.13 + veil * 0.01);
    die.color = mix(gdeMain, gdeAccent, 0.4) * 0.06;
    die.rough = 0.14;
}`
    },
    untyped: {
        ...LIQUID, main: '#e9e2dc', accent: '#c9a35a', label: '#2a2420', outline: '#fffaf2', edge: '#c9a35a', fallback: 'pristine', quiet: 0.0, still: true,
        //mother of pearl set in gold: no element, only quality
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 q = gdeP + gdeR * 0.05;
    vec4 a = gdeTex(q * 0.26 + 0.4);
    vec4 b = gdeTex(q * 0.34 + (a.rgr - 0.5) * 0.9);
    float layers = (b.r + dot(q, vec3(0.2, 0.33, 0.1))) * 9.0;
    float wave = 0.5 + 0.5 * sin(layers * 6.28318);
    float facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + facing * 1.3 + b.g * 2.3 + wave * 0.16));
    vec3 pearl = gdeMain * mix(vec3(0.62), 0.58 + 0.62 * film, 0.62) * (0.8 + 0.2 * wave);
    die.color = pearl * 0.8;
    die.light = film * gdeMain * (0.05 + 0.2 * pow(1.0 - facing, 2.0)) * environmentLight;
    die.rough = 0.24;
    float gold = 1.0 - smoothstep(0.05 - gdePixel, 0.05 + gdePixel, gdeEdge);
    float groove = gdeLine(gdeEdge - 0.075, 0.008);
    die.color = mix(die.color, gdeAccent, max(gold, groove));
    die.light *= 1.0 - max(gold, groove);
    die.metal = max(gold, groove);
    die.rough = mix(die.rough, 0.22 + 0.2 * b.g, gold);
}`
    }
};
