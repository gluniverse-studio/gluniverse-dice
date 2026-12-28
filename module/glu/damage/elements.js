// GLUniverse Dice: what each Pathfinder 2e damage type looks like (FORK.md "Damage dice").
//
// Each element is a function gdeElement(inout Gde die) for the shader in DamageShader.js, which says what the names starting with
// gde are. main and accent are the two colors a player can change, rim is the metal around the numbers. Without Realistic Lighting the
// die shows `fallback` instead, in the color `plain` (or main) with `edge` along its edges.
//
// What is inside a glass die is read in the space of the table (gdeWorld), so flames rise and bubbles float up while the die tumbles
// around them. What is carved or frozen is read in the space of the die, and turns with it.

const LIQUID = { base: { metalness: 0, roughness: 0.12, clearcoat: 0.45, clearcoatRoughness: 0.03, specularIntensity: 0.4 }, fallback: 'glass', weight: 2 };
const METAL = { base: { metalness: 1, roughness: 0.35, clearcoat: 0 }, fallback: 'metal', weight: 7, sounds: 'metal' };
//linear
const SILVER = [0.72, 0.74, 0.78], GOLD = [0.83, 0.55, 0.2], COPPER = [0.72, 0.34, 0.18], IRON = [0.3, 0.29, 0.28];

export const ELEMENTS = {
    bludgeoning: {
        ...METAL, still: true, main: '#343236', accent: '#a8632f', label: '#f4efe4', outline: '#0b0a0a', edge: '#77736f', rim: IRON,
        //the head of a mace: black iron beaten with a hammer, held by bands with rivets, rust where the hammer never reached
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
    vec4 grime = gdeTex(gdeP * 0.8 + 0.3), pits = gdeTex(gdeP * 3.4), grit = gdeTex(gdeP * 8.3 + 0.2);
    vec3 out1 = gdeOutwards(), along = cross(gdeN, out1);
    float wide = min(0.115, gdeInner * 0.3);
    float band = 1.0 - smoothstep(-gdePixel, gdePixel, gdeEdge - wide);
    //the face
    float big;
    vec4 a = gdeDent(gdeP * 3.4 + 20.0 + (grime.rgr - 0.5) * 0.25, big);
    float seam = 1.0 - smoothstep(0.0, 0.07, a.w);
    vec3 relief = a.xyz * (0.55 + 0.45 * big) + (pits.rgr - 0.5) * 0.3 + (grit.grg - 0.5) * 0.18;
    //the shadow of the band on the face
    float under = band < 0.5 ? exp(-(gdeEdge - wide) / 0.022) : 0.0;
    float rust = smoothstep(0.6, 0.76, grime.r * 0.8 + 0.22 * pits.g + 0.12 * seam + 0.16 * under);
    vec3 color = gdeMain * (1.5 + 1.1 * big) * (0.7 + 0.6 * pits.g) * (1.0 - 0.6 * seam) * (1.0 - 0.75 * under);
    float metal = 1.0, rough = 0.3 + 0.16 * pits.g;
    //the band, its lip, and a rivet every so often, but not where two bands meet
    if (band > 0.5) {
        float lip = 1.0 - smoothstep(0.0, 0.014, wide - gdeEdge);
        relief = (grit.rgr - 0.5) * 0.3 + (gdeTex(gdeP * 1.9).grg - 0.5) * 0.35 + out1 * lip * 0.9 + gdeBevel(0.022) * 1.1;
        color = gdeMain * (2.0 + 1.2 * pits.r) * (0.75 + 0.5 * grit.g);
        rust *= 0.45;
        const float GAP = 0.2;
        float s = dot(gdeP, along), nearest = (floor(s / GAP) + 0.5) * GAP, radius = wide * 0.29;
        vec3 rivet = gdeP + along * (nearest - s) + out1 * (gdeEdge - wide * 0.5);
        if (gdeEdgeAt(rivet, gdeSide) > wide * 0.75) {
            vec3 to = gdeP - rivet;
            float d = length(to) / radius;
            float head = 1.0 - smoothstep(1.0 - gdePixel / radius, 1.0 + gdePixel / radius, d);
            color *= 1.0 - 0.7 * exp(-max(d - 1.0, 0.0) * 3.5) * (1.0 - head);
            color = mix(color, vec3(0.5, 0.48, 0.45) * (0.7 + 0.4 * pits.r), head);
            relief = mix(relief, -to / radius * 1.25, head);
            rust *= 1.0 - head;
            rough = mix(rough, 0.26, head);
        }
    }
    float worn = 1.0 - smoothstep(0.004, 0.02 + 0.02 * grime.g, gdeEdge);
    float high = band < 0.5 ? smoothstep(0.0, 0.02, a.w) * (1.0 - smoothstep(0.02, 0.06, a.w)) * grime.g : 0.0;
    color = mix(color, vec3(0.5, 0.48, 0.46), max(worn * 0.8, high * 0.5));
    rust *= 1.0 - worn;
    color = mix(color, gdeAccent * mix(vec3(0.35, 0.22, 0.2), vec3(1.15, 0.9, 0.6), grit.r) * (0.35 + 0.9 * pits.r), rust * 0.85);
    die.color = color;
    die.bump = relief;
    die.metal = metal - 0.85 * rust;
    die.rough = mix(rough, 0.85, rust) * (1.0 - 0.35 * worn);
    //a little light of the room from the side, so the relief shows on the faces in the shade too
    die.light = color * gdeRoom(normalize(gdeN - die.bump), 0.8) * 0.2;
}`
    },
    piercing: {
        ...METAL, still: true, main: '#a9bccd', plain: '#e3ebf2', accent: '#e8f2ff', label: '#ffffff', outline: '#070b12', edge: '#33475c', rim: SILVER,
        //steel blued in the fire, with the colors heat leaves on it, and needles that run from every edge to a point in the middle
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    float far = length(gdeUv), angle = atan(gdeUv.y, gdeUv.x), scale = gdeInner;
    float turn = angle / 6.28318 * 30.0;
    float which = floor(turn), across = (fract(turn) - 0.5) * 2.0;
    float kind = mod(which, 3.0);
    float tip = scale * (kind < 0.5 ? 0.42 : kind < 1.5 ? 0.78 : 0.62);
    float width = 0.96 * smoothstep(tip, tip + scale * 0.6, far) + 0.03;
    float arc = far * 6.28318 / 30.0 * 0.5;
    float needle = smoothstep(-gdePixel, gdePixel, (width - abs(across)) * arc) * step(tip, far);
    vec3 outwards = (gdeUv.x * gdeA + gdeUv.y * gdeB) / max(far, 0.02), tangent = cross(gdeN, outwards);
    float shown = clamp(arc / gdePixel * 0.35, 0.0, 1.0);
    vec4 cloud = gdeTex(gdeP * 0.9 + 0.2);
    //brushed around the middle, so the light makes a turning fan
    float ring = gdeTex(vec3(far * 9.0, 0.3, which * 0.01)).r, fine = gdeTex(vec3(far * 27.0, 0.7, 0.2)).g;
    die.bump = outwards * ((ring - 0.5) * 0.35 + (fine - 0.5) * 0.3) * (1.0 - needle);
    float along = gdeTex(vec3(across * 2.1, which * 0.37, far * 0.35)).r;
    die.bump += tangent * (sign(across) * 0.45 * shown + (along - 0.5) * 0.4) * needle;
    //straw, bronze, purple and blue: the further from the needles' points the hotter it was
    float heat = clamp(far / scale * 0.72 + (cloud.r - 0.5) * 0.5, 0.0, 1.4);
    vec3 temper = mix(gdeMain * vec3(0.1, 0.12, 0.15), gdeMain * vec3(0.3, 0.38, 0.52), smoothstep(0.15, 0.8, heat));
    temper = mix(temper, vec3(0.32, 0.09, 0.4), smoothstep(0.7, 0.95, heat) * 0.35);
    temper = mix(temper, vec3(0.75, 0.42, 0.12), smoothstep(0.95, 1.2, heat) * 0.3);
    die.color = mix(temper * (0.8 + 0.5 * ring), gdeAccent * (0.92 + 0.35 * along), needle * 0.97);
    //the shadow beside a needle
    float beside = (abs(across) - width) * arc;
    die.color *= 1.0 - 0.65 * (1.0 - needle) * step(tip, far) * exp(-max(beside, 0.0) / 0.007);
    die.light = gdeAccent * gdeLine(across * arc, 0.003) * needle * 0.22 * environmentLight;
    die.metal = 1.0;
    die.rough = mix(0.24 + 0.12 * cloud.g, 0.14 + 0.16 * along, needle);
    die.light += die.color * gdeRoom(normalize(gdeN - die.bump), 0.7) * 0.42 * (0.3 + 0.7 * needle);
    //a polished frame, with a fine groove
    float frame = 1.0 - smoothstep(0.036 - gdePixel, 0.036 + gdePixel, gdeEdge);
    vec2 groove = gdeFrame(0.046, 0.007);
    die.color = mix(die.color, gdeAccent * 0.85, frame);
    die.bump = mix(die.bump, gdeBevel(0.03) * 1.1, frame);
    die.color *= 1.0 - 0.8 * groove.x;
    die.light *= 1.0 - max(frame, groove.x);
    die.rough = mix(die.rough, 0.16, frame);
}`
    },
    slashing: {
        ...METAL, main: '#8d949c', plain: '#7d8288', accent: '#ff5a1f', label: '#ffffff', outline: '#08090a', edge: '#ff5a1f', rim: SILVER,
        //folded steel, etched so its layers show, with cuts from a blade that are still hot and have colored the steel around them
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec4 warp = gdeTex(gdeP * 0.3 + 0.21), fine = gdeTex(gdeP * 0.8 + 0.4), grit = gdeTex(gdeP * 6.1);
    float height = gdeP.y * 0.9 + gdeP.x * 0.35 + (warp.r - 0.5) * 2.1 + (fine.g - 0.5) * 0.36 + (grit.r - 0.5) * 0.014;
    float layers = height * 15.0;
    float blur = clamp(fwidth(layers) * 1.2, 0.04, 1.0);
    float wave = abs(fract(layers) - 0.5) * 2.0;
    //no two layers are as thick
    float thick = 0.32 + 0.36 * gdeHash(vec3(floor(layers), 3.0, 8.0));
    float bright = mix(smoothstep(thick - blur, thick + blur, wave), 0.5, smoothstep(0.5, 1.0, blur));
    float hair = layers * 5.0, soft = clamp(fwidth(hair) * 1.2, 0.05, 1.0);
    float thin = mix(smoothstep(0.5 - soft, 0.5 + soft, abs(fract(hair) - 0.5) * 2.0), 0.5, smoothstep(0.4, 1.0, soft));
    die.color = mix(gdeMain * mix(0.1, 0.26, thin), gdeMain * mix(1.1, 1.6, thin), bright);
    die.metal = 1.0;
    die.rough = mix(0.5, 0.17, bright) + (grit.g - 0.5) * 0.12;
    //the acid ate the dark layers away: they lie lower
    vec3 up = vec3(0.35, 0.9, 0.0);
    die.bump = up * (thick - wave) * exp(-abs(wave - thick) * 7.0) * 1.3 * (1.0 - smoothstep(0.2, 0.7, blur)) + (grit.rgr - 0.5) * 0.12;

    float best = -1.0, side = 0.0, reach = 0.0;
    vec3 way = vec3(0.0);
    vec3 cutWay[4] = vec3[](vec3(0.8, 0.5, 0.33), vec3(-0.3, 0.75, 0.6), vec3(0.55, -0.4, 0.74), vec3(0.7, 0.62, 0.36));
    vec3 cutAcross[4] = vec3[](vec3(-0.53, 0.85, 0.0), vec3(0.93, 0.37, 0.0), vec3(0.59, 0.81, 0.0), vec3(-0.5, 0.8, 0.1));
    float cutAt[4] = float[](0.22, -0.3, 0.42, 0.33);
    float cutWide[4] = float[](0.05, 0.044, 0.04, 0.018);
    for (int i = 0; i < 4; i++) {
        //the cut goes all the way through: where a plane meets the surface
        vec3 w = normalize(cutWay[i]), across = normalize(cross(w, cross(cutAcross[i], w)));
        vec3 to = gdeP - across * cutAt[i];
        float s = dot(to, across) + 0.03 * sin(dot(to, w) * 3.0) + (grit.g - 0.5) * 0.006;
        float d = cutWide[i] * (1.0 - smoothstep(0.35, 0.95, abs(dot(to, w)))) - abs(s);
        if (d > best) { best = d; side = s; way = across; reach = cutWide[i]; }
    }
    //the colors heat leaves on steel: straw, purple, blue, further and further from the cut
    float cool = max(-best, 0.0) + (fine.r - 0.5) * 0.03;
    vec3 temper = mix(vec3(1.25, 0.72, 0.25), vec3(0.7, 0.36, 0.5), smoothstep(0.015, 0.05, cool));
    temper = mix(temper, vec3(0.6, 0.72, 1.0), smoothstep(0.05, 0.085, cool));
    die.color *= mix(vec3(1.0), temper, 1.0 - smoothstep(0.075, 0.14, cool));

    float open = smoothstep(-gdePixel, gdePixel, best);
    float lip = smoothstep(-0.02, 0.0, best) * (1.0 - open);
    die.bump = mix(die.bump, way * sign(side) * -1.3, open) + way * sign(side) * lip * 0.7;
    die.color = mix(die.color, vec3(0.02), open * 0.9);
    die.color = mix(die.color, vec3(0.95), lip * 0.8);
    //molten in the depth, with a crust that breaks up
    vec4 melt = gdeTex(gdeP * 2.6 + vec3(gdeTime * 0.03));
    float depth = clamp(best / max(reach, 0.01), 0.0, 1.0);
    float hot = open * smoothstep(0.05, 0.75, depth) * (0.55 + 0.9 * smoothstep(0.35, 0.65, melt.r)) * (0.85 + 0.15 * sin(gdeTime * 1.7 + gdeP.x * 5.0));
    float haze = exp(-max(-best, 0.0) / 0.045);
    die.light = gdeAccent * (hot * 1.6 + haze * 0.2) + vec3(1.0, 0.75, 0.4) * hot * hot * 0.9;
    die.glow = gdeAccent * hot * 0.6;
    //edges ground to a blade
    die.light += die.color * gdeRoom(normalize(gdeN - die.bump), 0.7) * 0.25 * (1.0 - open);
    float edge = 1.0 - smoothstep(0.03 - gdePixel, 0.03 + gdePixel, gdeEdge);
    edge *= 1.0 - open;
    die.color = mix(die.color, vec3(0.8, 0.83, 0.86) * (0.8 + 0.35 * grit.r), edge * 0.9);
    die.bump = mix(die.bump, gdeBevel(0.03) + gdeOutwards() * (gdeTex(gdeP * vec3(4.0, 5.0, 4.4)).r - 0.5) * 0.25, edge);
    die.rough = mix(die.rough, 0.16, edge);
}`
    },
    bleed: {
        ...LIQUID, main: '#a30010', accent: '#ff2a2a', label: '#ffe9e2', outline: '#1c0003', edge: '#5a0008', rim: COPPER,
        //thick blood in a cut stone: veins that branch below the surface, cells that drift, and a slow heartbeat that runs through it
        shader: /* glsl */`
float gdeVeins(vec3 p, float scale, float width) {
    vec4 bend = gdeTex(p * 0.6 * scale);
    vec4 n = gdeTex(p * 0.3 * scale + (bend.rgr - 0.5) * 0.16);
    return smoothstep(width, width * 0.25, abs(n.r - 0.5)) * smoothstep(0.3, 0.46, n.g);
}
void gdeElement(inout Gde die) {
    float beat = fract(gdeTime * 0.75);
    float pulse = exp(-beat * 9.0) + 0.6 * exp(-abs(beat - 0.24) * 14.0);
    vec3 light = vec3(0.0);
    float through = 1.0;
    int steps = gdeSteps(14.0);
    float stride = min(gdeWay, 1.9) / float(steps);
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeWorld * gdeAt(t);
        vec4 fold = gdeTex(p * 0.3 + gdeTime * 0.01);
        vec4 n = gdeTex(p * vec3(0.5, 0.5, 0.26) + (fold.grg - 0.5) * 0.55 + vec3(0.0, -gdeTime * 0.02, gdeTime * 0.012));
        float clot = smoothstep(0.46, 0.6, n.r * 0.65 + n.g * 0.35);
        float silk = smoothstep(0.05, 0.0, abs(n.g - 0.5)) * (1.0 - clot);
        float heart = exp(-dot(p, p) * 5.0) * (0.25 + pulse);
        light += through * gdeKept(t) * stride * (gdeMain * (0.18 + 0.95 * (1.0 - clot)) + gdeAccent * (heart * 1.7 + silk * 0.75)) * (1.0 - 0.92 * clot);
        through *= exp(-(1.5 + 7.0 * clot) * stride);
    }
    //cells: small flat discs with a dent in the middle
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR, n;
    float id, t = gdeBalls(o + vec3(gdeTime * 0.02, 3.0, gdeTime * 0.03), r, min(gdeOut, 0.75), 9.0, 0.3, 0.1, 0.24, n, id);
    if (t > 0.0) {
        vec3 axis = normalize(gdeHash3(vec3(id * 91.0, 2.0, 5.0)) - 0.5);
        float middle = abs(dot(n, axis)), rim = 1.0 - abs(dot(n, r));
        vec3 cell = gdeMain * (0.35 + 0.8 * smoothstep(0.95, 0.4, middle)) + gdeAccent * (0.1 + 0.9 * rim * rim * rim);
        light = mix(light, cell, exp(-t * 3.2) * 0.75);
    }
    //veins, in two layers, and the beat that runs along them
    vec3 below = gdeP + gdeR * 0.07;
    float vein = max(gdeVeins(gdeP + gdeR * 0.02, 1.5, 0.035), gdeVeins(gdeP + 0.3, 3.4, 0.045) * 0.6), deep = gdeVeins(below + 0.4, 1.1, 0.06);
    float wave = exp(-pow((length(gdeUv) - beat * 1.3) / 0.16, 2.0)) * (1.0 - beat);
    light = mix(light * 0.62, gdeMain * 0.03, deep * 0.7);
    light = mix(light, gdeAccent * (0.55 + wave * 1.2), vein * 0.9);
    light += gdeAccent * gdeFarSide(0.12) * (0.1 + 0.35 * through);
    die.light = light * mix(vec3(0.6), environmentLight, 0.5) + gdeAccent * exp(-gdeEdge / 0.035) * 0.22;
    die.glow = gdeAccent * (exp(-2.0 * gdeOut) * pulse * 0.06 + vein * wave * 0.12);
    die.color = gdeMain * 0.12;
    die.bump = gdeBevel(0.03) * 0.9;
    die.rough = 0.07;
}`
    },
    acid: {
        ...LIQUID, main: '#7ee000', accent: '#e6ff4a', label: '#ffffff', outline: '#0c2400', edge: '#3f8a00', rim: IRON,
        //a vial of acid: it glows, swirls and fizzes, and eats at the glass that holds it
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    //up is towards the eye and towards the top of the screen
    vec3 rise = vec3(0.0, 0.5, -0.85) * gdeTime * 0.13;
    int steps = gdeSteps(14.0);
    float stride = min(gdeWay, 2.0) / float(steps);
    vec3 light = vec3(0.0);
    float through = 1.0;
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeWorld * gdeAt(t);
        vec4 warp = gdeTex(p * 0.3 + vec3(gdeTime * 0.02));
        vec4 n = gdeTex(p * 0.5 + (warp.rgr - 0.5) * 0.65 - rise * 0.25);
        float swirl = smoothstep(0.38, 0.68, n.r);
        //threads of light where the liquids of different strength slide along each other
        float thread = smoothstep(0.035, 0.0, abs(n.g - 0.5)) * swirl;
        vec3 c = mix(gdeMain * vec3(0.03, 0.09, 0.05), gdeMain * 0.72, swirl) + gdeAccent * (pow(swirl, 5.0) * 0.4 + thread * 0.9);
        light += through * gdeKept(t) * c * stride * 1.4;
        through *= exp(-stride * 1.9);
    }
    vec3 lamp = normalize(vec3(-0.4, 0.8, -0.45));
    float scales[3] = float[](11.0, 5.5, 2.6), shares[3] = float[](0.1, 0.26, 0.6), speeds[3] = float[](2.2, 1.6, 1.0), reach[3] = float[](0.45, 0.8, 1.4);
    for (int i = gdeFine < 0.9 ? 1 : 0; i < 3; i++) {
        vec3 n;
        float id, t = gdeBalls(o - rise * speeds[i] + 4.0 + float(i) * 2.5, r, min(gdeOut, reach[i]), scales[i], shares[i], 0.12, 0.44, n, id);
        if (t < 0.0) continue;
        float f = 1.0 - abs(dot(n, r));
        vec3 room = gdeRoom(transpose(gdeWorld) * reflect(r, n), 0.03);
        //a bubble is a lens: dark near its rim, bright at the rim, and it shows the light on both of its sides
        vec3 bubble = light * (1.1 - 0.85 * smoothstep(0.25, 0.75, f)) + gdeAccent * smoothstep(0.72, 0.97, f) * 1.2 + room * (0.05 + 0.6 * f * f);
        bubble += pow(max(dot(n, lamp), 0.0), 70.0) * 2.2 + gdeAccent * pow(max(dot(refract(r, n, 0.75), -lamp), 0.0), 9.0) * 0.5;
        light = mix(light, bubble, exp(-t * 1.0) * 0.95);
    }
    light += through * gdeMain * gdeFarSide(0.1) * 0.7;
    //etched glass along the edges
    float etched = gdeCloud(gdeP * 1.3 + 0.2), eaten = smoothstep(0.075, 0.0, gdeEdge + (etched - 0.5) * 0.36);
    vec4 bite = gdeTex(gdeP * 3.1);
    die.light = light * (1.0 - 0.6 * eaten) + gdeAccent * smoothstep(0.012, 0.0, abs(gdeEdge + (etched - 0.5) * 0.36 - 0.075)) * 0.35 + gdeAccent * exp(-gdeEdge / 0.015) * 0.25;
    die.glow = gdeMain * 0.012 + gdeAccent * smoothstep(0.35, 1.1, light.g) * 0.05;
    die.bump = gdeBevel(0.03) + (bite.rgr - 0.5) * 0.9 * eaten;
    die.color = gdeMain * (0.05 + 0.2 * eaten * bite.b);
    die.rough = 0.05 + 0.4 * eaten;
}`
    },
    cold: {
        ...LIQUID, still: true, main: '#5fc4f2', accent: '#f2fcff', label: '#ffffff', outline: '#062a4d', edge: '#bdeaff', rim: SILVER,
        //deep clear ice: a snow crystal grown on every face, cracks that catch the light, trapped air, and frost along the edges
        shader: /* glsl */`
//a snow crystal: a sixth of it, with its mirror image. x: the arms, y: the plate between them
vec2 gdeCrystal(vec2 at, float size, float kind) {
    float r = length(at), turn = mod(atan(at.y, at.x), 1.0471976) - 0.5235988;
    vec2 q = r * vec2(cos(turn), abs(sin(turn)));
    float thin = size * 0.03, d = max(q.y - thin * (1.4 - q.x / size), q.x - size);
    //the arms have arms of their own, 60 degrees apart
    float gap = size * (0.15 + 0.03 * kind), foot = q.x - q.y * 0.57735;
    float step1 = floor(foot / gap), base = (step1 + 0.5) * gap;
    float grown = gdeHash(vec3(step1, kind * 31.0, 4.0));
    float reach = base < size * 0.16 ? 0.0 : (0.16 + 0.34 * grown) * min(size - base, base * 0.95);
    d = min(d, max(abs(foot - base) * 0.866 - thin * 0.62, q.y - reach));
    float twig = gap * 0.34, side = q.y / 0.866;
    float t = abs(mod(side, twig) - twig * 0.5), off = abs(foot - base);
    d = min(d, max(max(t * 0.866 - thin * 0.3, off - gap * 0.3 * (1.0 - side / max(reach * 1.2, 1e-3))), q.y - reach * 0.85));
    float plate = q.x - size * (0.17 + 0.06 * kind);
    float ring = min(abs(plate), abs(plate + size * 0.07));
    d = min(d, ring - thin * 0.5);
    return vec2(1.0 - smoothstep(-gdePixel, gdePixel, d), 1.0 - smoothstep(-gdePixel, gdePixel, plate));
}
void gdeElement(inout Gde die) {
    vec3 light = vec3(0.0);
    int steps = gdeSteps(12.0);
    float far = min(gdeWay, 2.1), stride = far / float(steps), through = 1.0;
    vec3 deep = gdeMain * vec3(0.03, 0.17, 0.4);
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeAt(t);
        vec4 n = gdeTex(p * 0.45 + 0.6), k = gdeTex(p * 1.1);
        float milk = smoothstep(0.62, 0.95, n.r + 0.22 * exp(-dot(p, p) * 4.0) + 0.18 * (k.g - 0.5));
        light += through * gdeKept(t) * stride * (deep * 1.7 + mix(gdeMain, gdeAccent, 0.5) * milk * 0.25);
        through *= exp(-stride * (0.5 + 2.2 * milk));
    }
    //cracks: planes through the ice, bent a little, broken up, that catch the light
    for (int i = 0; i < 7; i++) {
        vec3 h = gdeHash3(vec3(float(i) * 3.1 + 1.0, 7.0, 2.0)), n = normalize(h * 2.0 - 1.0);
        float off = (gdeHash(vec3(float(i), 4.0, 9.0)) - 0.5) * 1.1;
        float down = dot(n, gdeR), t = (off - dot(n, gdeP)) / (abs(down) < 0.05 ? 0.05 : down);
        if (t <= 0.0 || t >= gdeOut) continue;
        vec4 m = gdeTex((gdeP + gdeR * t) * 0.55 + h);
        t += (m.r - 0.5) * 0.25;
        vec3 q = gdeP + gdeR * t;
        vec4 k = gdeTex(q * 0.9 + h.zxy), fine = gdeTex(q * 3.0 + h);
        float front = m.g + 0.12 * k.r + 0.05 * fine.g;
        float there = smoothstep(0.52, 0.6, front);
        float feather = 0.2 + 0.8 * pow(abs(sin(front * 60.0 + fine.r * 3.0)), 6.0) + 0.4 * smoothstep(0.55, 0.7, fine.r);
        float glint = pow(1.0 - abs(down), 2.0) + 0.2;
        vec3 split = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + front * 5.0 + abs(down)));
        vec3 c = mix(gdeMain, gdeAccent, 0.7) * feather * glint * 0.1 + gdeRoom(reflect(gdeR, n), 0.08) * mix(vec3(1.0), split, 0.6) * 0.05;
        light += c * there * exp(-t * 0.8) * environmentLight;
        light += gdeAccent * smoothstep(0.02, 0.0, abs(front - 0.56)) * exp(-t) * 0.22;
    }
    for (int i = 0; i < 2; i++) {
        vec3 bubble;
        float id, t = gdeBalls(gdeP + 5.0 + float(i), gdeR, min(gdeOut, 1.4), i == 0 ? 11.0 : 6.0, 0.07, 0.08, 0.3, bubble, id);
        if (t > 0.0) light += gdeAccent * (pow(1.0 - abs(dot(bubble, gdeR)), 3.0) * 1.1 + pow(max(dot(bubble, normalize(gdeN - gdeR)), 0.0), 40.0)) * exp(-t * 1.3);
    }
    light += through * gdeFarSide(0.04) * mix(gdeMain, vec3(1.0), 0.3) * 0.5;

    //the crystal, with its shadow in the ice
    float kind = gdeHash(floor(gdeN * 7.0 + 0.5) + 3.0), size = gdeInner * 1.12;
    mat2 turned = gdeTurn(kind * 6.0);
    vec2 on = gdeCrystal(turned * gdeUv, size, kind);
    vec3 below = gdeP + gdeR * 0.06;
    vec2 shadow = gdeCrystal(turned * vec2(dot(below, gdeA), dot(below, gdeB)), size, kind);
    light *= 1.0 - 0.4 * shadow.x * (1.0 - on.x);

    float h = gdeTex(gdeP * 1.6).a * 0.5 + gdeTex(gdeP * 3.7 + 0.4).a * 0.5;
    float frost = smoothstep(0.07, 0.0, gdeEdge + (h - 0.28) * 0.22);
    float needles = 1.0 - smoothstep(0.0, 0.3, gdeTex(gdeP * 4.4).a);
    frost *= 0.45 + 0.55 * needles;
    //single crystals flash as the die turns
    vec3 facet = normalize(gdeHash3(floor(gdeP * 48.0)) - 0.5);
    float flash = pow(max(dot(facet, normalize(gdeN - gdeV)), 0.0), 60.0) * clamp(0.009 / gdePixel, 0.0, 1.0);
    float white = max(frost, on.x * 0.8 + on.y * 0.1);
    die.bump = gdeBevel(0.035) * (1.0 - frost) + (gdeTex(gdeP * 5.0).rgr - 0.5) * 1.1 * frost + (facet * 0.25 + (gdeTex(gdeP * 9.0).grg - 0.5) * 0.5) * on.x;
    die.light = light * (1.0 - 0.8 * white) * mix(vec3(0.6), environmentLight, 0.7) + gdeAccent * flash * (0.15 + white) * 1.2 + mix(gdeMain, gdeAccent, 0.6) * on.x * 0.55;
    die.glow = gdeMain * (0.008 + white * 0.014) + gdeAccent * flash * 0.12;
    die.color = mix(gdeMain * 0.04, gdeAccent * 0.85, white * 0.85);
    die.rough = mix(0.04, 0.6, white);
}`
    },
    electricity: {
        ...LIQUID, base: { ...LIQUID.base, clearcoat: 0.25, specularIntensity: 0.25 }, main: '#2f49ff', plain: '#ffd92e', accent: '#ffe75e', label: '#ffffff', outline: '#0a0630', edge: '#1c2a9c', quiet: 0.6, rim: COPPER,
        //a storm at night in dark blue glass: fine branching yellow bolts that jump from place to place around a charged heart, caught by a copper frame
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    int steps = gdeSteps(17.0);
    float far = min(gdeWay, 2.0), stride = far / float(steps);
    //the bolts move in jumps, each one a little after the other
    float beat = gdeTime * 2.8, jump = floor(beat), fade = exp(-fract(beat) * 1.6);
    float strike = mix(0.35 + 0.95 * fade * step(0.35, gdeHash(vec3(jump, 3.0, 1.0))), 0.7, gdeCalm);
    vec3 leap = mix(gdeHash3(vec3(jump, 1.0, 5.0)), vec3(gdeTime * 0.03), gdeCalm);
    vec3 light = vec3(0.0);
    float core = 0.0, twigs = 0.0, halo = 0.0;
    vec2 a0, b0, c0;
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeWorld * gdeAt(t);
        vec4 fray = gdeTex(p * 1.6 + leap.zxy);
        vec3 q = p + (fray.rgr - 0.5) * 0.22;
        //a bolt is a thread between two clouds; the twigs grow near it
        vec4 a = gdeTex(q * 0.24 + leap * 0.35 + gdeTime * 0.01), b = gdeTex(q * 0.24 + 0.47 + leap.yzx * 0.2);
        vec4 c = gdeTex(q * 0.55 + leap.zxy * 0.4);
        vec2 a1 = a.rg - 0.5, b1 = b.gr - vec2(0.5, 0.52), c1 = c.rg - 0.5;
        if (i == 0) { a0 = a1; b0 = b1; c0 = c1; }
        float d = gdeThread(a0, a1), e = gdeThread(b0, b1), f = gdeThread(c0, c1);
        a0 = a1;
        b0 = b1;
        c0 = c1;
        float shown = smoothstep(1.15, 0.5, length(p)) * gdeKept(t);
        core = max(core, shown * max(smoothstep(0.016, 0.002, d) * strike, smoothstep(0.013, 0.002, e) * (1.3 - strike)));
        twigs = max(twigs, shown * smoothstep(0.012, 0.001, f) * smoothstep(0.12, 0.02, min(d, e)));
        halo += shown * stride * (0.0007 / (d * d + 0.0007) * strike + 0.0005 / (e * e + 0.0005) * (1.2 - strike));
        light += gdeMain * smoothstep(0.42, 0.8, a.b * 0.6 + fray.g * 0.4) * stride * (0.02 + 0.12 * exp(-dot(p, p) * 5.0) * strike + 0.12 * smoothstep(0.2, 0.0, d) * strike);
    }
    //the heart: a small ball of plasma
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float middle = length(o - r * dot(o, r));
    light += mix(gdeMain, gdeAccent, 0.8) * (exp(-middle * middle * 260.0) * 1.3 + exp(-middle * middle * 14.0) * 0.12) * (0.5 + 0.5 * strike);
    light += mix(gdeMain, gdeAccent, 0.3) * halo * 0.35 + gdeAccent * (core * 2.6 + twigs * 0.4);
    light += gdeFarSide(0.05) * gdeMain * 0.12;
    //a copper frame, and the charge that creeps along it
    float frame = 1.0 - smoothstep(0.03 - gdePixel, 0.03 + gdePixel, gdeEdge);
    vec2 wire = gdeFrame(0.05, 0.008);
    float metal = max(frame, wire.x);
    float creep = smoothstep(0.035, 0.0, abs(gdeTex(o * 0.9 + leap).r - 0.5)) * exp(-gdeEdge / 0.045) * strike;
    die.light = light * (1.0 - 0.94 * metal) + gdeAccent * creep * 1.3;
    die.glow = (gdeMain * halo * 0.15 + gdeAccent * (core * 0.3 + twigs * 0.07)) * (1.0 - metal) + gdeMain * creep * 0.35;
    die.color = mix(gdeMain * 0.02, vec3(0.75, 0.33, 0.15), metal);
    die.metal = metal;
    die.bump = gdeBevel(0.03) + gdeOutwards() * wire.y * -0.9 * wire.x;
    die.rough = 0.05 + 0.17 * metal;
}`
    },
    fire: {
        ...LIQUID, base: { ...LIQUID.base, clearcoat: 0.2, specularIntensity: 0.25 }, main: '#ff7a1a', accent: '#ffd76a', label: '#fff6dc', outline: '#2b0500', edge: '#8c1c00', quiet: 0.6, rim: GOLD,
        //flames in smoked glass that always burn upwards, embers that rise with them, held in a crust of lava that is still cracking
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    const vec3 UP = vec3(0.0, 0.42, -0.91);
    int steps = gdeSteps(16.0);
    float stride = min(gdeWay, 2.0) / float(steps), through = 1.0, heat = 0.0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeWorld * gdeAt(t);
        float high = dot(p, UP);
        //tongues: long along the way up, wide at the foot and torn at the top
        vec3 q = p - UP * high * 0.6;
        vec4 warp = gdeTex(q * 0.42 - UP * gdeTime * 0.17);
        vec3 bent = q + (warp.rgr - 0.5) * vec3(1.0, 0.3, 0.6);
        vec4 n = gdeTex(bent * 0.4 - UP * gdeTime * 0.24);
        vec4 torn = gdeTex(bent * 1.15 - UP * gdeTime * 0.62), lick = gdeTex(bent * 2.7 - UP * gdeTime * 1.1);
        //a sheet of flame is thin: bright where a cloud crosses its middle
        float body = 1.0 - 0.45 * high - 0.5 * dot(p - UP * high, p - UP * high);
        float sheet = 1.0 - abs(n.r - 0.5) * 9.5 + (torn.g - 0.5) * 1.8 + (lick.r - 0.5) * 0.9;
        float flame = clamp(sheet, 0.0, 1.0) * clamp(body, 0.0, 1.0);
        flame *= smoothstep(0.42, 0.6, n.g + 0.1 * exp(-dot(p, p) * 4.0));
        light += through * gdeKept(t) * gdeHeat(flame * (1.08 - 0.2 * high)) * flame * stride * 9.0;
        heat += through * flame * stride;
        through *= exp(-stride * (0.5 + 6.5 * flame));
    }
    for (int i = 0; i < 2; i++) {
        vec3 ember;
        float id, t = gdeBalls(o - UP * gdeTime * (0.33 + 0.2 * float(i)) + 7.0, r, min(gdeOut, 1.6), i == 0 ? 7.5 : 14.0, 0.17, 0.03, 0.1, ember, id);
        if (t > 0.0) light += gdeAccent * 2.4 * (0.5 + 0.5 * sin(gdeTime * 7.0 + id * 40.0) * (1.0 - gdeCalm)) * exp(-t * 0.8);
    }
    light += gdeFarSide(0.12) * vec3(0.6, 0.14, 0.03) * through * 0.35;

    //the crust: plates of basalt that end in the glass, with the heat in the cracks between them
    vec4 rock = gdeTex(gdeP * 1.05 + 0.2), rubble = gdeTex(gdeP * 3.3 + 0.6), grit = gdeTex(gdeP * 8.7);
    float reach = min(0.1, gdeInner * 0.24) + (rock.r - 0.5) * 0.12 + (rubble.g - 0.5) * 0.05;
    float crust = smoothstep(0.004 + gdePixel, -gdePixel, gdeEdge - reach);
    float crack = 1.0 - smoothstep(0.0, 0.11, rock.a), hairline = 1.0 - smoothstep(0.0, 0.08, rubble.a);
    float breath = 0.75 + 0.25 * sin(gdeTime * 1.3 + rock.g * 9.0);
    float hot = crust * clamp(crack + 0.3 * hairline * smoothstep(0.4, 0.6, rock.g), 0.0, 1.0) * breath;
    float shore = exp(-abs(gdeEdge - reach) / 0.008) * breath;
    die.color = mix(vec3(0.012, 0.005, 0.003), vec3(0.055, 0.045, 0.042) * (0.5 + rubble.b), crust);
    die.bump = mix(vec3(0.0), (rubble.rgr - 0.5) * 1.3 + (grit.grg - 0.5) * 0.7 + gdeBevel(0.03) * 0.8, crust * (1.0 - hot));
    die.light = light * (1.0 - crust) + gdeHeat(0.35 + 0.6 * hot) * hot * 1.5 + gdeHeat(0.65) * shore * 0.55;
    die.glow = gdeHeat(clamp(heat * 1.1, 0.0, 0.8)) * smoothstep(0.1, 0.8, heat) * 0.15 * (1.0 - crust) + gdeHeat(0.55) * (hot * 0.3 + shore * 0.08);
    die.rough = mix(0.07, 0.75, crust);
}`
    },
    sonic: {
        ...METAL, main: '#bf8f3c', accent: '#ffe9b0', label: '#fffaf0', outline: '#241200', edge: '#1f8f80', rim: GOLD,
        //a struck bell: waves spread from the middle of every face, and golden sand gathers where the bronze stands still
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    float h = 0.0;
    vec3 slope = vec3(0.0);
    float shown = clamp(1.8 - gdePixel * 58.0 * 0.55, 0.0, 1.0);
    for (int i = 0; i < gdeFaceCount; i++) {
        vec3 to = gdeP - gdeFaces[i].xyz * gdeFaces[i].w;
        float d = length(to);
        float reach = exp(-d * d * 2.9);
        if (reach < 0.02) continue;
        float phase = d * 58.0 - gdeTime * 2.4;
        h += sin(phase) * reach;
        slope += to / max(d, 0.05) * cos(phase) * reach;
    }
    h *= shown;
    //every so often it is struck again
    float strike = fract(gdeTime * 0.42), front = strike * 1.7;
    float own = length(gdeUv);
    float ring = exp(-pow((own - front) / 0.06, 2.0)) * (1.0 - strike);
    vec4 patina = gdeTex(gdeP * 0.6 + 0.35), stain = gdeTex(gdeP * 2.2), grit = gdeTex(gdeP * 7.3);
    float still = 1.0 - smoothstep(0.03, 0.3, abs(h));
    //turned on a lathe
    float lathe = gdeTex(vec3(own * 11.0, 0.4, 0.1)).r - 0.5;
    vec3 outwards = (gdeUv.x * gdeA + gdeUv.y * gdeB) / max(own, 0.02);
    die.bump = slope * shown * (0.32 + 0.5 * ring) + outwards * lathe * 0.3 + (grit.rgr - 0.5) * 0.1;
    die.color = mix(gdeMain * vec3(0.5, 0.4, 0.32), gdeMain * vec3(1.35, 1.2, 1.0), smoothstep(-0.8, 0.8, h));
    float green = smoothstep(0.5, 0.62, patina.r * 0.75 + stain.g * 0.3) * smoothstep(0.35, -0.5, h);
    die.color = mix(die.color, vec3(0.06, 0.42, 0.38) * (0.6 + 0.9 * stain.r), green * 0.85);
    die.metal = 1.0 - 0.8 * green;
    die.rough = 0.17 + 0.12 * patina.g + 0.45 * green;
    //the sand
    vec3 where = gdeP * 62.0, cell = floor(where), grain = gdeHash3(cell);
    float lies = step(1.0 - still * 0.85, grain.x) * (1.0 - smoothstep(0.24, 0.42, length(fract(where) - 0.5))) * clamp(0.011 / gdePixel, 0.0, 1.0);
    float glitter = pow(max(dot(normalize(grain - 0.5), normalize(gdeN - gdeV)), 0.0), 18.0);
    die.color = mix(die.color, gdeAccent, lies);
    die.metal = mix(die.metal, 1.0, lies);
    die.bump += (grain - 0.5) * lies * 0.8;
    float edge = 1.0 - smoothstep(0.034 - gdePixel, 0.034 + gdePixel, gdeEdge);
    vec2 groove = gdeFrame(0.044, 0.007);
    die.color = mix(die.color, gdeAccent * 0.95, edge) * (1.0 - 0.75 * groove.x);
    die.metal = mix(die.metal, 1.0, edge);
    die.bump = mix(die.bump, gdeBevel(0.034) * 1.1 + (grit.rgr - 0.5) * 0.08, edge);
    die.rough = mix(die.rough, 0.16, edge);
    die.light = gdeAccent * (ring * (0.12 + 0.6 * smoothstep(0.0, 1.0, h)) * (1.0 - edge) + lies * glitter * 1.6 * environmentLight);
    die.light += die.color * gdeRoom(normalize(gdeN - die.bump), 0.7) * 0.18;
    die.glow = gdeMain * ring * smoothstep(-0.2, 1.0, h) * 0.32 + gdeAccent * lies * glitter * 0.1;
}`
    },
    vitality: {
        ...LIQUID, main: '#ffc83a', plain: '#fff0b8', accent: '#fff3c4', label: '#ffffff', outline: '#5a2c00', edge: '#5fbf2a', quiet: 0.62, rim: GOLD,
        //bottled sunlight: a small sun with its corona, rays that turn slowly, and green veins, as of a leaf, that grow over the glass
        shader: /* glsl */`
//the veins of a leaf along one edge: a stem in the middle, veins that leave it and get finer
float gdeLeaf(vec3 p) {
    vec4 bend = gdeTex(p * 0.7 + 0.1);
    vec3 q = p + (bend.rgr - 0.5) * 0.3;
    float large = gdeTex(q * 0.42 + 0.3).a, small = gdeTex(q * 1.15).a;
    float near = 1.0 - smoothstep(0.03, 0.16, gdeEdge);
    return max((1.0 - smoothstep(0.025, 0.05, large)) * smoothstep(0.24, 0.14, gdeEdge), (1.0 - smoothstep(0.03, 0.08, small)) * near * smoothstep(0.012, 0.005, gdePixel));
}
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    int steps = gdeSteps(18.0);
    float stride = min(gdeWay, 2.0) / float(steps);
    float c = cos(gdeTime * 0.13), s = sin(gdeTime * 0.13);
    mat3 turn = mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
    vec3 light = vec3(0.0);
    float sum = 0.0;
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = turn * (gdeWorld * gdeAt(t));
        float d = length(p);
        //along a ray the noise only changes with its direction
        vec3 way = p / max(d, 0.05);
        vec4 beam = gdeTex(way * 0.95 + vec3(0.0, gdeTime * 0.01, 0.0)), fine = gdeTex(way * 2.3 + d * 0.06);
        float rays = pow(smoothstep(0.47, 0.72, beam.r * 0.72 + fine.g * 0.3), 1.8) * 4.2;
        float strength = rays * exp(-d * 2.1) * gdeKept(t);
        vec3 tint = mix(gdeAccent, gdeMain * vec3(1.0, 0.8, 0.5), smoothstep(0.08, 0.6, d));
        //new growth: a breath of green where the light ends
        tint = mix(tint, vec3(0.32, 0.6, 0.08), 0.6 * smoothstep(0.6, 1.0, d));
        light += tint * strength * stride * 0.72;
        sum += strength * stride;
    }
    //the sun itself, a ball with a boiling skin
    const float SUN = 0.26;
    float along = -dot(o, r);
    vec3 nearest = o + r * along;
    float miss = length(nearest);
    if (miss < SUN) {
        vec3 skin = nearest - r * sqrt(SUN * SUN - miss * miss);
        float boil = gdeCloud(turn * skin * 2.6 + gdeTime * 0.02);
        light = mix(gdeMain * vec3(1.0, 0.6, 0.25), gdeAccent * 1.7, smoothstep(0.35, 0.62, boil)) * (0.55 + 0.6 * sqrt(1.0 - miss / SUN));
    }
    light += gdeAccent * exp(-max(miss - SUN, 0.0) / 0.06) * 0.9 * step(SUN, miss) + gdeMain * exp(-max(miss - SUN, 0.0) / 0.2) * 0.12;
    for (int i = 0; i < 2; i++) {
        vec3 mote;
        float id, t = gdeBalls(turn * o + 3.0 - vec3(0.0, gdeTime * 0.05, 0.0), turn * r, min(gdeOut, 1.5), i == 0 ? 7.0 : 13.0, 0.14, 0.03, 0.09, mote, id);
        if (t > 0.0) light += gdeAccent * 1.6 * exp(-t * 0.7);
    }
    light += gdeMain * vec3(0.3, 0.1, 0.02) * 0.12 + gdeFarSide(0.06) * gdeMain * 0.3;
    //the veins are green, with their shadow in the glass
    float leaf = gdeLeaf(gdeP);
    float shadow = gdeLeaf(gdeP + gdeR * 0.05);
    light *= 1.0 - 0.3 * shadow * (1.0 - leaf);
    float frame = 1.0 - smoothstep(0.024 - gdePixel, 0.024 + gdePixel, gdeEdge);
    leaf = max(smoothstep(0.25, 0.6, leaf), frame);
    vec3 grown = mix(vec3(0.1, 0.42, 0.06), vec3(1.0, 0.7, 0.28), frame);
    die.light = light * (1.0 - 0.9 * leaf) + grown * leaf * 0.35;
    die.glow = gdeMain * (sum * 0.07 + 0.008) + gdeAccent * smoothstep(SUN, SUN * 0.6, miss) * 0.25;
    die.color = mix(gdeMain * 0.04, grown, leaf);
    die.metal = frame;
    die.bump = gdeBevel(0.026) + (gdeTex(gdeP * 6.0).rgr - 0.5) * 0.5 * leaf;
    die.rough = 0.05 + 0.2 * leaf;
}`
    },
    void: {
        ...LIQUID, base: { ...LIQUID.base, clearcoat: 0.15, specularIntensity: 0.15 }, main: '#5b3da8', plain: '#2a1a55', accent: '#e4d4ff', label: '#efe6ff', outline: '#000000', edge: '#b9a3f0', quiet: 0.25, rim: [0.2, 0.16, 0.3],
        //a hole in the world: a disc of dying light that falls in, a black that shows nothing, and the stars behind it bent around it
        shader: /* glsl */`
vec3 gdeStars(vec3 way, float grid, float share) {
    vec3 at = way * grid, cell = floor(at), h = gdeHash3(cell + 5.0);
    float d = length(fract(at) - 0.25 - 0.5 * h), size = 0.1 + 0.12 * h.y * h.y;
    float on = step(1.0 - share, gdeHash(cell + 2.0));
    return mix(vec3(1.0, 0.75, 0.6), vec3(0.65, 0.8, 1.0), h.z) * on * (smoothstep(size, 0.0, d) * (0.3 + 1.4 * h.x));
}
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    vec3 nearest = o - r * dot(o, r);
    float miss = length(nearest);
    const float HOLE = 0.3;
    //the ray bends towards the middle, the nearer the more
    vec3 bent = normalize(r - nearest / max(miss, 0.02) * 0.075 / max(miss, 0.12));
    //space behind it: dust and stars
    vec3 sky = normalize(bent + o * 0.22);
    float dust = gdeCloud(sky * 0.55 + 0.1), lane = gdeCloud(sky * 0.9 + 0.5);
    vec3 light = gdeMain * vec3(0.55, 0.2, 0.8) * pow(smoothstep(0.42, 0.75, dust), 1.5) * 0.06 + vec3(0.12, 0.16, 0.6) * pow(smoothstep(0.45, 0.75, lane), 2.0) * 0.12;
    light += gdeStars(sky, 24.0, 0.09) * 1.1 + gdeStars(sky.zxy, 45.0, 0.07) * 0.55;
    float hole = smoothstep(HOLE - gdePixel, HOLE + gdePixel, miss);
    light *= hole;
    float through = 1.0, far = min(gdeOut, 1.9);
    vec3 disc = vec3(0.0);
    vec3 up = normalize(vec3(0.22, 1.0, 0.38));
    int layers = gdeSteps(8.0);
    for (int i = 0; i < layers; i++) {
        float level = ((float(i) + gdeGrain) / float(layers) - 0.5) * 0.16;
        float t = (level - dot(o, up)) / min(dot(r, up), -0.15);
        if (t < 0.0 || t > far) continue;
        vec3 p = o + r * t;
        float d = length(p);
        //the light is drawn out into threads, faster the further in
        float a = atan(p.z, p.x) + gdeTime * 0.32 + 1.3 / max(d, 0.12);
        vec3 q = vec3(cos(a), d * 3.4, sin(a));
        vec4 n = gdeTex(q * vec3(0.34, 0.5, 0.34) + float(i) * 0.02), k = gdeTex(q * vec3(0.55, 1.9, 0.55) + 0.3);
        float arms = smoothstep(0.42, 0.72, n.r * 0.62 + k.g * 0.4);
        float ring = smoothstep(HOLE + 0.01, HOLE + 0.07, d) * exp(-(d - HOLE) * 9.0) * exp(-level * level * 160.0);
        //the side that comes towards the eye is brighter
        float beam = 1.0 + 0.55 * p.x / max(d, 0.1);
        vec3 c = mix(gdeMain, gdeAccent, clamp(ring * ring * 1.1 * beam, 0.0, 1.0));
        disc += through * c * arms * ring * beam * 1.1;
        through *= 1.0 - 0.4 * arms * ring;
    }
    light = light * through + disc * mix(0.03, 1.0, hole);
    //light that just escapes: a thin ring, and a second one inside it
    float ring = exp(-pow((miss - HOLE - 0.01) / max(0.007, gdePixel), 2.0));
    float halo = exp(-abs(miss - HOLE - 0.01) / 0.035) * hole;
    light += gdeAccent * (ring * 1.5 + halo * 0.18);
    //black glass that has cracked along its edges
    vec4 shard = gdeTex(gdeP * 0.95 + 0.15);
    float reach = 1.0 - smoothstep(0.02, 0.2, gdeEdge + (shard.g - 0.5) * 0.25);
    float crack = (1.0 - smoothstep(0.0, 0.035, shard.a)) * reach;
    float pulse = 0.6 + 0.4 * sin(gdeTime * 0.9 + shard.r * 14.0);
    light = light * (1.0 - 0.35 * reach) + mix(gdeMain, gdeAccent, 0.35) * crack * pulse * 0.9;
    die.light = light + gdeMain * exp(-gdeEdge / 0.012) * 0.45;
    die.glow = gdeMain * (ring * 0.35 + halo * 0.03 + crack * pulse * 0.1) + disc * 0.05;
    die.color = vec3(0.003, 0.002, 0.006);
    die.bump = gdeBevel(0.026) + (shard.rgr - 0.5) * 0.35 * reach;
    die.rough = 0.07;
}`
    },
    force: {
        ...LIQUID, main: '#e02bff', accent: '#ffc9ff', label: '#ffffff', outline: '#3a0048', edge: '#ff9dff', quiet: 0.6, rim: [0.75, 0.42, 0.8],
        //pure magic held in shape: a turning circle of runes on every face, over layers of a glowing lattice with pulses that run through it
        shader: /* glsl */`
vec3 gdeHex(vec2 p) {
    const vec2 S = vec2(1.0, 1.7320508);
    vec4 cells = floor(vec4(p, p - vec2(0.5, 1.0)) / S.xyxy) + 0.5;
    vec4 at = vec4(p - cells.xy * S, p - (cells.zw + 0.5) * S);
    bool first = dot(at.xy, at.xy) < dot(at.zw, at.zw);
    vec2 q = abs(first ? at.xy : at.zw);
    return vec3(0.5 - max(dot(q, S * 0.5), q.x), first ? cells.xy : cells.zw + 0.5);
}
//a rune is a few strokes between nine points, others for each number. at: 0 to 1
float gdeRune(vec2 at, float which) {
    float d = 1.0;
    for (int i = 0; i < 4; i++) {
        vec3 h = gdeHash3(vec3(which, float(i), 6.0));
        vec2 a = vec2(floor(h.x * 2.99), floor(h.y * 2.99)) * 0.5, b = vec2(floor(h.z * 2.99), floor(fract(h.x * 7.7) * 2.99)) * 0.5;
        if (i == 0) { a = vec2(0.5 * floor(h.x * 2.99), 0.0); b = vec2(a.x, 1.0); }
        vec2 way = b - a, to = at - a;
        d = min(d, length(to - way * clamp(dot(to, way) / max(dot(way, way), 1e-3), 0.0, 1.0)));
    }
    return d;
}
float gdeCircle(vec2 uv, float size) {
    float r = length(uv), line = 0.0;
    line = max(gdeLine(r - size, size * 0.014), gdeLine(r - size * 0.76, size * 0.012));
    line = max(line, gdeLine(r - size * 1.05, size * 0.007) * 0.7);
    //runes between two rings
    vec2 q = gdeTurn(gdeTime * 0.12) * uv;
    float turn = atan(q.y, q.x) / 6.28318 * 18.0, cell = floor(turn), wide = 6.28318 * size * 0.88 / 18.0;
    vec2 at = vec2((fract(turn) - 0.5) * wide / (size * 0.105) + 0.5, (r - size * 0.81) / (size * 0.14));
    line = max(line, gdeLine(gdeRune(at, cell) * size * 0.12, size * 0.013));
    //a star of two triangles that turns the other way
    q = gdeTurn(-gdeTime * 0.2) * uv;
    for (int i = 0; i < 2; i++) {
        float side = max(max(q.y, dot(q, vec2(0.8660254, -0.5))), dot(q, vec2(-0.8660254, -0.5)));
        line = max(line, gdeLine(side - size * 0.38, size * 0.01) * 0.85);
        q = -q;
    }
    return line;
}
void gdeElement(inout Gde die) {
    vec3 light = vec3(0.0), o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    float glow = 0.0, down = max(-dot(gdeR, gdeN), 0.25);
    for (int i = 0; i < 5; i++) {
        float t = (0.09 + 0.15 * float(i)) / down;
        if (t > gdeOut) break;
        vec3 p = gdeP + gdeR * t;
        float grid = 6.0 + float(i) * 0.9;
        vec3 hex = gdeHex(vec2(dot(p, gdeA), dot(p, gdeB)) * grid + float(i) * 0.37);
        float line = gdeLine(hex.x / grid, 0.0055), soft = exp(-hex.x / grid / 0.018);
        float d = length(p - gdeN * dot(p, gdeN));
        float pulse = pow(0.5 + 0.5 * sin(d * 7.0 - gdeTime * 2.6 + float(i) * 1.1), 5.0);
        float cell = pow(gdeTex(vec3(hex.yz * 0.13, gdeTime * 0.06 + float(i) * 0.21)).r, 5.0) * 3.6;
        float dim = exp(-float(i) * 0.5);
        float on = (0.22 + 1.3 * pulse) * dim;
        light += mix(gdeMain, gdeAccent, 0.2 + 0.7 * pulse) * line * on * 0.5;
        light += gdeMain * (soft * on * 0.16 + cell * dim * 0.2 * smoothstep(0.0, 0.05, hex.x / grid));
        glow += line * on;
    }
    //the circle floats a little below the glass, with a haze of its own light
    vec3 p = gdeP + gdeR * 0.03 / down;
    vec2 uv = vec2(dot(p, gdeA), dot(p, gdeB));
    float circle = gdeCircle(uv, gdeInner * 0.86), breath = 0.8 + 0.2 * sin(gdeTime * 1.6);
    float haze = exp(-abs(length(uv) - gdeInner * 0.76) / (gdeInner * 0.13));
    light += mix(gdeMain, gdeAccent, 0.75) * circle * breath * 1.9 + gdeMain * haze * 0.1;
    float miss = length(o - r * dot(o, r));
    float heart = exp(-miss * miss * 8.0) * (0.85 + 0.15 * sin(gdeTime * 1.9));
    float smoke = gdeCloud(o * 0.5 + r * 0.3 + gdeTime * 0.03);
    light += mix(gdeMain, gdeAccent, heart * 0.6) * heart * (0.05 + 1.2 * pow(smoothstep(0.35, 0.75, smoke), 2.0));
    light += gdeMain * 0.012 + gdeFarSide(0.05) * gdeMain * 0.4;
    float edge = exp(-gdeEdge / 0.013);
    die.light = light + mix(gdeMain, gdeAccent, 0.6) * edge * 0.8 + gdeMain * gdeFrame(0.032, 0.004).x * 0.7;
    die.glow = gdeMain * (glow * 0.07 + heart * 0.03 + edge * 0.12 + circle * 0.22);
    die.color = gdeMain * 0.03;
    die.bump = gdeBevel(0.028);
    die.rough = 0.05;
}`
    },
    mental: {
        ...LIQUID, main: '#ff4fae', accent: '#3fd0ff', label: '#ffffff', outline: '#24003f', edge: '#8a35d8', rim: [0.62, 0.5, 0.85],
        //a thought that never holds still: bands of color that fold into each other, with sparks that jump along them
        shader: /* glsl */`
vec3 gdeMind(vec3 p, out float line, out float bands) {
    float t = gdeTime * 0.022;
    vec4 a = gdeTex(p * 0.17 + vec3(t, 0.0, -t));
    vec4 b = gdeTex(p * 0.15 + (a.rgr - 0.5) * 0.8 + vec3(0.3, t * 1.3, 0.1));
    float fold = b.r * 0.7 + a.g * 0.3 + dot(p, vec3(0.09, 0.05, -0.07)) + (gdeTex(p * 0.9).g - 0.5) * 0.03;
    bands = fold * 5.0 - gdeTime * 0.16;
    float w = 0.5 + 0.5 * sin(bands * 6.28318);
    vec3 violet = vec3(0.12, 0.02, 0.45);
    vec3 c = mix(violet, gdeMain, smoothstep(0.38, 0.66, b.r));
    c = mix(c, gdeAccent, smoothstep(0.5, 0.66, a.g) * 0.9);
    //each band is made of finer ones
    float hair = bands * 7.0, blur = clamp(fwidth(hair), 0.0, 1.0);
    float thin = mix(0.5 + 0.5 * cos(hair * 6.28318), 0.5, smoothstep(0.25, 0.8, blur));
    line = smoothstep(0.86, 1.0, w);
    return c * (0.1 + 0.85 * w * w) * (0.68 + 0.5 * thin) + mix(c, vec3(1.0), 0.6) * line * 0.4;
}
void gdeElement(inout Gde die) {
    float l1, l2, l3, b1, b2, b3;
    vec3 top = gdeMind(gdeP + gdeR * 0.03, l1, b1);
    //every face draws the eye into a spiral
    float far = length(gdeUv) / gdeInner, wind = atan(gdeUv.y, gdeUv.x) / 6.28318 * 3.0;
    b1 = wind + 2.1 * log(far + 0.12) + (gdeTex(gdeP * 0.45 + gdeTime * 0.015).r - 0.5) * 1.1 - gdeTime * 0.13;
    float whirl = 0.5 + 0.5 * sin(b1 * 6.28318), hair = b1 * 5.0, blur = clamp(fwidth(hair), 0.0, 1.0);
    float thin = mix(0.5 + 0.5 * cos(hair * 6.28318), 0.5, smoothstep(0.25, 0.8, blur));
    vec3 bright = mix(gdeMain, gdeAccent, smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(b1 * 2.0943951 + far)));
    l1 = smoothstep(0.9, 1.0, whirl);
    top = bright * (0.45 + 0.35 * thin) + mix(bright, vec3(1.0), 0.6) * (0.25 * whirl + 0.35 * l1);
    vec3 low = gdeMind(gdeAt(min(0.32, gdeOut * 0.5)) + 0.6, l2, b2);
    vec3 deep = gdeMind(gdeAt(min(0.8, gdeWay)) * 1.3 + 1.7, l3, b3);
    float facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    //the upper bands are glass: between them one sees the lower ones, in their shadow
    float solid = smoothstep(0.42, 0.58, 0.5 + 0.5 * sin(b1 * 6.28318));
    vec3 light = mix((low * 0.45 + deep * 0.25) * (0.55 + 0.45 * (1.0 - solid)), top, 0.06 + 0.9 * solid);
    //pearl: the sheen changes color with the angle
    vec3 sheen = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + facing * 1.6 + b1 * 0.6));
    light += sheen * (pow(1.0 - facing, 2.0) * 0.5 + 0.09 * solid);
    //thoughts: sparks on the lines
    float run = pow(0.5 + 0.5 * sin(gdeTex(gdeP * 0.7).r * 40.0 + gdeTime * 2.2), 14.0);
    light += mix(gdeAccent, vec3(1.0), 0.6) * l1 * run * 1.3;
    vec3 mote;
    float id, t = gdeBalls(gdeWorld * gdeP + vec3(gdeTime * 0.02, 4.0, 0.0), gdeWorld * gdeR, min(gdeOut, 0.9), 11.0, 0.12, 0.05, 0.12, mote, id);
    if (t > 0.0) light += mix(gdeAccent, vec3(1.0), 0.5) * exp(-t * 1.5) * (0.5 + 0.5 * sin(gdeTime * 1.7 + id * 40.0));
    light += gdeFarSide(0.08) * mix(gdeMain, gdeAccent, 0.5) * 0.16;
    die.light = light * 0.85 + mix(gdeAccent, vec3(1.0), 0.3) * exp(-gdeEdge / 0.014) * 0.35;
    die.glow = mix(gdeMain, gdeAccent, l2) * (0.02 + 0.05 * l1) + gdeAccent * l1 * run * 0.25;
    die.color = light * 0.16;
    die.bump = gdeBevel(0.032);
    die.rough = 0.08;
}`
    },
    poison: {
        ...LIQUID, main: '#2f8f3a', accent: '#8b2fc9', label: '#e9ffd2', outline: '#0a1206', edge: '#8b2fc9', rim: [0.34, 0.4, 0.2],
        //the skin of a viper cut from glass: every scale is a lens over venom, green and purple that will not mix
        shader: /* glsl */`
//scales in rows that lie over each other. xy: from the middle of the scale, z: 0 in its middle, 1 at its rim, w: another number for each
vec4 gdeScale(vec2 uv, float grid) {
    vec2 p = uv * grid;
    float row = floor(p.y);
    vec4 found = vec4(0.0, 0.0, 1.0, 0.0);
    for (int i = 1; i < 3; i++) {
        float here = row + float(i), shift = 0.5 * mod(here, 2.0);
        vec2 centre = vec2(floor(p.x - shift) + 0.5 + shift, here);
        vec2 to = (p - centre) * vec2(1.0, 0.62);
        float d = length(to) / 0.82;
        if (d < 1.0) found = vec4(to, d, gdeHash(vec3(centre, 5.0)));
    }
    return found;
}
void gdeElement(inout Gde die) {
    float grid = 2.6 / max(gdeInner, 0.32);
    vec4 scale = gdeScale(gdeUv + (gdeTex(gdeP * 0.4).rg - 0.5) * 0.12, grid);
    //the scales leave room for a smooth border
    float border = 1.0 - smoothstep(0.03 - gdePixel, 0.03 + gdePixel, gdeEdge);
    float dome = scale.z;
    float gap = smoothstep(0.86, 0.99, dome);
    //a scale bends the view into the glass
    vec3 lens = (gdeA * scale.x + gdeB * scale.y) * (1.0 - border);
    vec3 r1 = normalize(gdeR - lens * 0.55);
    vec3 o = gdeWorld * (gdeP + gdeA * (scale.w - 0.5) * 0.08), r = gdeWorld * r1;
    int steps = gdeSteps(15.0);
    float far = min(gdeOut, 1.5), stride = far / float(steps), through = 1.0;
    vec3 light = vec3(0.0);
    float t = gdeTime * 0.03;
    for (int i = 0; i < steps; i++) {
        vec3 p = o + r * (float(i) + gdeGrain) * stride;
        vec4 a = gdeTex(p * 0.27 + vec3(t, -t, 0.5 * t));
        vec3 q = p * 0.3 + (a.rgr - 0.5) * 0.85 + vec3(0.0, t, 0.0);
        vec4 b = gdeTex(q);
        float green = smoothstep(0.52, 0.6, b.r), purple = smoothstep(0.44, 0.56, b.g) * (1.0 - green);
        //a bright skin where the two touch
        float skin = smoothstep(0.035, 0.0, abs(b.r - 0.52));
        vec3 c = gdeMain * green * 1.25 + gdeAccent * purple * 1.15 + mix(gdeMain, vec3(0.75, 1.0, 0.3), 0.65) * skin * 1.5;
        light += through * c * stride * 1.9;
        through *= exp(-(0.4 + 4.5 * max(green, purple)) * stride);
    }
    for (int i = 0; i < 2; i++) {
        vec3 spore;
        float id, hit = gdeBalls(o + vec3(sin(gdeTime * 0.3) * 0.05, -gdeTime * 0.03, 0.0) + 6.0, r, min(far, 0.9), i == 0 ? 6.0 : 13.0, 0.15, 0.04, 0.13, spore, id);
        if (hit > 0.0) light += vec3(0.7, 1.0, 0.25) * exp(-hit * 1.2) * (0.6 + 0.4 * sin(gdeTime * 1.5 + id * 30.0)) * 1.4;
    }
    light += through * gdeFarSide(0.12) * mix(gdeMain, gdeAccent, 0.4) * 0.4;
    //the film of oil on a snake: its color changes with the slope of the scale
    float facing = clamp(-dot(gdeV, normalize(gdeN + lens * 1.1)), 0.0, 1.0);
    vec3 oil = 0.5 + 0.5 * cos(6.28318 * (vec3(0.05, 0.4, 0.8) + facing * 1.9 + dome * 0.5 + scale.w * 0.25));
    float scaly = 1.0 - border;
    light *= mix(1.0, (0.7 + 0.6 * scale.w) * (1.15 - 0.4 * dome), scaly);
    light += oil * vec3(0.4, 1.0, 0.6) * (0.05 + 0.4 * pow(1.0 - facing, 2.0)) * environmentLight * scaly;
    light *= 1.0 - 0.88 * gap * scaly;
    float keel = gdeLine(scale.x / grid, 0.004) * smoothstep(0.75, 0.2, dome) * scaly;
    float lit = smoothstep(0.35, 0.95, light.g);
    die.light = light + mix(gdeMain, vec3(0.7, 1.0, 0.3), 0.4) * (keel * 0.12 + exp(-gdeEdge / 0.012) * 0.2);
    die.glow = vec3(0.45, 1.0, 0.2) * lit * 0.05 + gdeMain * 0.02;
    die.color = gdeMain * mix(0.05, 0.1, scaly);
    die.bump = mix((gdeA * scale.x + gdeB * scale.y) * -0.75 + (gdeTex(gdeP * 6.0).rgr - 0.5) * 0.12, gdeBevel(0.03), border);
    die.rough = 0.09 + 0.45 * gap * scaly;
}`
    },
    spirit: {
        ...LIQUID, main: '#7fe6e0', plain: '#c9fffa', accent: '#eafff8', label: '#ffffff', outline: '#003a3a', edge: '#1aa59a', quiet: 0.6, rim: SILVER,
        //souls in moonstone: threads of pale light that rise, trail and fade, and wake small lights as they pass
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 o = gdeWorld * gdeP, r = gdeWorld * gdeR;
    const vec3 UP = vec3(0.0, 0.42, -0.91);
    int steps = gdeSteps(17.0);
    float stride = min(gdeWay, 2.0) / float(steps);
    vec3 light = vec3(0.0);
    float wisps = 0.0, threads = 0.0, veil = 0.0;
    vec2 a0, b0;
    for (int i = 0; i < steps; i++) {
        float t = (float(i) + gdeGrain) * stride;
        vec3 p = gdeWorld * gdeAt(t);
        float high = dot(p, UP);
        vec3 q = p - UP * high * 0.7;
        vec4 warp = gdeTex(p * 0.3 - UP * gdeTime * 0.03);
        q += (warp.rgr - 0.5) * 0.6 * (0.7 + high * 0.5);
        vec4 a = gdeTex(q * 0.36 - UP * gdeTime * 0.055), b = gdeTex(q * 0.8 - UP * gdeTime * 0.09 + 0.4);
        vec2 a1 = a.rg - 0.5, b1 = b.rg - 0.5;
        if (i == 0) { a0 = a1; b0 = b1; }
        float d = gdeThread(a0, a1), e = gdeThread(b0, b1);
        a0 = a1;
        b0 = b1;
        float shown = smoothstep(1.1, 0.45, length(p)) * gdeKept(t);
        wisps += shown * stride * smoothstep(0.045, 0.0, d) * 3.4;
        //finer threads, only around a soul
        threads = max(threads, shown * smoothstep(0.022, 0.002, e) * smoothstep(0.3, 0.06, d));
        veil += shown * stride * smoothstep(0.24, 0.0, d) * (0.5 + b.b * 0.7);
    }
    vec3 hue = mix(gdeMain, gdeAccent, clamp(wisps * 1.0, 0.0, 1.0));
    light += hue * wisps * 1.25 + mix(gdeMain, gdeAccent, 0.6) * threads * 0.4 + gdeMain * vec3(0.7, 0.85, 1.1) * veil * 0.3;
    for (int i = 0; i < 2; i++) {
        vec3 mote;
        float id, t = gdeBalls(o - UP * gdeTime * 0.06 + 3.0, r, min(gdeOut, 1.4), i == 0 ? 8.0 : 15.0, 0.13, 0.04, 0.1, mote, id);
        if (t > 0.0) light += gdeAccent * exp(-t) * (0.7 + 0.7 * sin(gdeTime * 1.1 + id * 40.0));
    }
    //moonstone: a blue sheen that floats below the surface in thin layers and follows the eye
    float layers = gdeCloud(gdeP * 0.4 + gdeR * 0.1), facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    vec3 side = normalize(gdeWorld * gdeN + (layers - 0.5) * vec3(1.6, 0.4, 1.1) + vec3(0.25, 0.9, 0.3));
    float moon = pow(clamp(dot(side, normalize(vec3(-0.2, 1.0, -0.35))), 0.0, 1.0), 9.0);
    light += vec3(0.28, 0.55, 0.95) * moon * (0.06 + 0.1 * smoothstep(0.4, 0.6, layers));
    light += gdeMain * vec3(0.06, 0.08, 0.16) * 0.3 + gdeFarSide(0.08) * mix(gdeMain, vec3(0.6, 0.8, 1.0), 0.5) * 0.28;
    light += gdeMain * pow(1.0 - facing, 3.0) * 0.25;
    //a thin silver line laid into the stone along the edges
    vec2 inlay = gdeFrame(0.05, 0.006);
    die.light = light * (1.0 - inlay.x * 0.9) + gdeAccent * exp(-gdeEdge / 0.014) * 0.3;
    die.glow = gdeMain * (wisps * 0.12 + threads * 0.05 + veil * 0.01);
    die.color = mix(mix(gdeMain, gdeAccent, 0.4) * 0.05, vec3(0.8, 0.88, 0.9), inlay.x);
    die.metal = inlay.x;
    die.bump = gdeBevel(0.032) - gdeOutwards() * inlay.x * inlay.y * 0.8;
    die.rough = 0.06 + 0.12 * inlay.x;
}`
    },
    untyped: {
        ...LIQUID, main: '#e9e2dc', accent: '#c9a35a', label: '#2a2420', outline: '#fffaf2', edge: '#c9a35a', fallback: 'pristine', quiet: 0.0, still: true, rim: GOLD,
        //mother of pearl set in engraved gold: no element, only quality
        shader: /* glsl */`
void gdeElement(inout Gde die) {
    vec3 q = gdeP + gdeR * 0.05;
    vec4 a = gdeTex(q * 0.26 + 0.4);
    vec4 b = gdeTex(q * 0.34 + (a.rgr - 0.5) * 0.9), grit = gdeTex(gdeP * 7.0);
    float layers = (b.r + dot(q, vec3(0.2, 0.33, 0.1)) + (gdeTex(q * 1.4).g - 0.5) * 0.05) * 11.0;
    float wave = 0.5 + 0.5 * sin(layers * 6.28318);
    //the edge of each layer of the shell is a thin line
    float hair = layers * 5.0, blur = clamp(fwidth(hair), 0.0, 1.0);
    float thin = mix(0.5 + 0.5 * cos(hair * 6.28318), 0.5, smoothstep(0.25, 0.8, blur));
    float facing = clamp(-dot(gdeV, gdeN), 0.0, 1.0);
    vec3 film = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + facing * 1.3 + b.g * 2.6 + wave * 0.2 + thin * 0.05));
    vec3 pearl = gdeMain * mix(vec3(0.6), 0.5 + 0.72 * film, 0.72) * (0.72 + 0.2 * wave + 0.12 * thin);
    //silk: parts of the shell flash together
    float silk = pow(clamp(0.5 + 0.5 * sin(b.r * 17.0 + dot(gdeV, gdeA) * 7.0 + dot(gdeV, gdeB) * 5.0), 0.0, 1.0), 4.0);
    die.color = pearl * 0.8;
    die.light = film * gdeMain * (0.03 + 0.2 * pow(1.0 - facing, 2.0) + 0.16 * silk) * environmentLight;
    die.bump = (b.rgr - 0.5) * 0.12;
    die.rough = 0.16 + 0.1 * a.g;

    //the setting: a bevel, a band with a braid engraved into it, a bead of wire, and a hairline in the pearl
    float wide = min(0.1, gdeInner * 0.2);
    float gold = 1.0 - smoothstep(wide - gdePixel, wide + gdePixel, gdeEdge);
    float line = gdeLine(gdeEdge - wide - 0.02, 0.005);
    if (gold > 0.0) {
        vec3 out1 = gdeOutwards(), along = cross(gdeN, out1);
        float s = dot(gdeP, along), middle = (gdeEdge - wide * 0.55) / (wide * 0.27);
        float turn = s / wide * 2.6, detail = clamp(wide * 0.18 / gdePixel - 0.4, 0.0, 1.0);
        float one = abs(middle - sin(turn) * 0.8), two = abs(middle + sin(turn) * 0.8);
        float strand = min(one, two), braid = 1.0 - smoothstep(0.24, 0.42, strand);
        float field = 1.0 - smoothstep(1.2, 1.3, abs(middle));
        vec3 relief = gdeBevel(wide * 0.2) * 1.2 + (grit.rgr - 0.5) * 0.16;
        float dir = one < two ? sign(middle - sin(turn) * 0.8) : sign(middle + sin(turn) * 0.8);
        relief += out1 * dir * smoothstep(0.02, 0.35, strand) * braid * detail * 0.9;
        relief += out1 * clamp((wide - gdeEdge) / (wide * 0.09) - 1.0, -1.0, 1.0) * step(gdeEdge, wide) * step(wide * 0.82, gdeEdge) * -1.1;
        vec3 metal = gdeAccent * (0.95 + 0.25 * grit.g);
        //dark in the depth of the engraving
        metal *= 1.0 - 0.75 * field * (1.0 - braid) * detail;
        metal *= 1.0 - 0.6 * exp(-abs(gdeEdge - wide * 0.8) / (wide * 0.04));
        die.color = mix(die.color, metal, gold);
        die.light = mix(die.light, metal * gdeRoom(normalize(gdeN - relief), 0.5) * 0.15, gold);
        die.bump = mix(die.bump, relief, gold);
        die.metal = gold;
        die.rough = mix(die.rough, 0.2 + 0.14 * grit.r, gold);
    }
    //the pearl lies a little deeper than the gold
    die.color *= 1.0 - 0.55 * (1.0 - gold) * exp(-max(gdeEdge - wide, 0.0) / 0.014);
    die.color = mix(die.color, gdeAccent, line);
    die.metal = max(die.metal, line);
}`
    }
};
