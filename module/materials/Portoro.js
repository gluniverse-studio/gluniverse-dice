import { DiceMaterial } from '../DiceMaterial.js';

//a polished marble in the die color, crossed by veins of metal
export class Portoro {

    static MAP = "modules/dice-so-nice/textures/materials/portoro-orm.webp";

    static DECLARATIONS = /* glsl */`
        uniform vec3 dsnPortoroVein;
        uniform float dsnPortoroVeinSize;`;

    static create() {
        const material = new DiceMaterial("portoro", "DICESONICE.MaterialPortoro")
            .setBase("physical", { metalness: 1, roughness: 1, clearcoat: 0.3, clearcoatRoughness: 0.1, specularIntensity: 0.35 }, {
                roughnessMap: Portoro.MAP,
                metalnessMap: Portoro.MAP
            })
            .setFallback("stone")
            .setWeight(1.5);
        material.addSettingColor({ id: "veinColor", name: "DICESONICE.MaterialPortoroVeinColor", defaultValue: "#ffe7ad", uniform: "dsnPortoroVein" });
        material.addSettingRange({ id: "veinSize", name: "DICESONICE.MaterialPortoroVeinSize", defaultValue: 2, min: 1, max: 4, step: 0.1, uniform: "dsnPortoroVeinSize" });
        material.registerBeforeShaderCompileCallback(shader => {
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <common>", `#include <common>${Portoro.DECLARATIONS}`)
                .replace("#include <map_fragment>", /* glsl */`#include <map_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        //R: a cloud in the stone and the tone of the metal, G: roughness, B: the veins
                        vec4 dsnPortoro = texture2D( roughnessMap, vRoughnessMapUv / dsnPortoroVeinSize );
                        float dsnPortoroNumbers = smoothstep( - 0.05, 0.05, diceLabelOutline() );
                        vec3 dsnPortoroStone = mix( diffuseColor.rgb, vec3( 0.16, 0.12, 0.07 ), dsnPortoro.r );
                        vec3 dsnPortoroMetal = mix( dsnPortoroVein * vec3( 0.78, 0.575, 0.357 ), dsnPortoroVein, dsnPortoro.r );
                        diffuseColor.rgb = mix( mix( dsnPortoroStone, dsnPortoroMetal, smoothstep( 0.0, 0.6, dsnPortoro.b ) ), diffuseColor.rgb, dsnPortoroNumbers );
                    #endif`)
                .replace("#include <roughnessmap_fragment>", /* glsl */`#include <roughnessmap_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        roughnessFactor = mix( dsnPortoro.g, 0.3, dsnPortoroNumbers );
                    #endif`)
                .replace("#include <metalnessmap_fragment>", /* glsl */`#include <metalnessmap_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        metalnessFactor = dsnPortoro.b;
                    #endif`);
        });
        return material;
    }
}
