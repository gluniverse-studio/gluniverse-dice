//three.js deletes a shader program when the last material using it is disposed, and links it again at the next roll.
//so the effects give their materials back here at the end of a play, and take them again at the next one
export class MaterialSpares {
    static spare = new Map();

    static take(template) {
        const used = this.spare.get(template)?.pop();
        if (!used) return this._shareTextures(template, template.clone());
        const uniforms = used.uniforms;
        used.copy(template);
        //the renderer keeps reading the uniforms object the shader was linked with, so we put the new uniforms in it
        if (uniforms) {
            for (const name in used.uniforms) uniforms[name] = used.uniforms[name];
            used.uniforms = uniforms;
        }
        return this._shareTextures(template, used);
    }

    //three.js clones the textures in the uniforms of a shader material, and a cloned texture is sent to the gpu again
    static _shareTextures(template, material) {
        for (const name in template.uniforms) {
            const value = template.uniforms[name].value;
            if (value?.isTexture) material.uniforms[name].value = value;
        }
        return material;
    }

    static giveBack(template, material) {
        if (!material) return;
        if (!this.spare.has(template)) this.spare.set(template, []);
        this.spare.get(template).push(material);
    }
}
