import { DiceMaterial } from '../DiceMaterial.js';

//a crust of crystal points in the color of the die. In druzy-orm.webp, R is the shade of the crystals, G the roughness and B the metal
export class Druzy {

    static create() {
        const druzy = new DiceMaterial("druzy", "DICESONICE.MaterialDruzy")
            .setBase("physical", { metalness: 1, roughness: 1 }, {
                roughnessMap: "modules/dice-so-nice/textures/materials/druzy-orm.webp",
                metalnessMap: "modules/dice-so-nice/textures/materials/druzy-orm.webp",
                normalMap: "modules/dice-so-nice/textures/materials/druzy-normal.webp"
            })
            .setFallback("glass")
            .setWeight(2);
        druzy.registerBeforeShaderCompileCallback(shader => {
            shader.fragmentShader = shader.fragmentShader
                .replace("#include <map_fragment>", /* glsl */`#include <map_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        float dsnDruzyNumbers = smoothstep( -0.05, 0.05, diceLabelOutline() );
                        diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.15 + 1.25 * texture2D( roughnessMap, vRoughnessMapUv ).r ), diffuseColor.rgb, dsnDruzyNumbers );
                    #endif`)
                .replace("#include <roughnessmap_fragment>", /* glsl */`#include <roughnessmap_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        roughnessFactor = mix( roughnessFactor, 0.3, dsnDruzyNumbers );
                    #endif`)
                .replace("#include <emissivemap_fragment>", /* glsl */`#include <emissivemap_fragment>
                    #ifdef USE_ROUGHNESSMAP
                        normal = normalize( mix( normal, nonPerturbedNormal, dsnDruzyNumbers ) );
                    #endif`);
        });
        return druzy;
    }
}
