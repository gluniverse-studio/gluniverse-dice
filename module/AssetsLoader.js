export class AssetsLoader {
    static cache = {};

    //chromium decodes a picture element on the main thread at its first draw on a canvas, once for the cpu canvases and once for the gpu ones,
    //and again after some idle time. A file given to createImageBitmap is decoded in another thread, and the copy stays decoded
    static DECODE = navigator.userAgent.includes("Chrome/");
    static decoded = new Map();
    static decoding = new Map();
    static probe = null;
    //whether a canvas without willReadFrequently draws a picture element like its decoded copy (a gpu canvas)
    static gpu = null;

    constructor() {}

    //force-cache because foundry asks browsers to check every file with the server again, and the element just did
    //chromium draws a frame of a picture of more than 64 MB from a cut copy, and a copy of another size would have wrong frames
    static decode(image) {
        if (!this.DECODE || image.naturalWidth * image.naturalHeight > 16 * 1024 * 1024)
            return;
        if (!this.decoding.has(image)) {
            //a file the browser can't fetch again or decode this way (cors, network) is drawn from its element, as before
            const copying = fetch(image.src, { cache: "force-cache" }).then(response => response.blob()).then(file => createImageBitmap(file)).catch(() => null);
            this.decoding.set(image, Promise.all([copying, this.probe ??= this._probe()]).then(([copy]) => {
                if (this.gpu !== null && copy?.width == image.naturalWidth && copy.height == image.naturalHeight)
                    this.decoded.set(image, copy);
                else
                    copy?.close();
            }));
        }
        return this.decoding.get(image);
    }

    //a tiny picture drawn to a quarter of its size. On a cpu canvas the element is shrunk to a mip level first, its copy is not
    static async _probe() {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 8;
        const context = canvas.getContext("2d");
        for (let i = 0; i < 64; i += 3)
            context.fillRect(i % 8, i >> 3, 1, 1);
        const image = new Image();
        image.src = canvas.toDataURL();
        //a page that blocks data: urls (csp of a host or a proxy, an extension) keeps gpu at null, and every picture is drawn from its element
        const copy = await image.decode().then(() => fetch(image.src)).then(response => response.blob()).then(file => createImageBitmap(file)).catch(() => null);
        if (!copy)
            return;
        const [drawn, copied] = [image, copy].map(source => {
            const target = document.createElement("canvas").getContext("2d", { alpha: true });
            target.drawImage(source, 0, 0, 8, 8, 0, 0, 2, 2);
            return target.getImageData(0, 0, 2, 2).data.join();
        });
        this.gpu = drawn == copied;
    }

    async load(assets = []) {
        if (!Array.isArray(assets)) {
            assets = [assets]; // Ensure assets is always an array
        }

        const results = await Promise.all(assets.map(asset => this.loadAsset(asset)));

        // Return results with the URL as the key
        const combinedResults = {};
        results.forEach(result => {
            const key = Object.keys(result)[0];
            combinedResults[key] = result[key];
        });
        return combinedResults;
    }

    async loadAsset(asset) {
        if (AssetsLoader.cache[asset]) {
            // If a promise exists in the cache, await it and return the result
            return await AssetsLoader.cache[asset];
        }
    
        const assetPromise = (async () => {
            const isJson = asset.endsWith('.json');
            if (isJson) {
                // Load JSON and its associated images...
                const response = await fetch(asset);
                if (!response.ok) throw new Error(`Failed to load JSON asset: ${asset}`);
                const spritesheet = await response.json();
                const result = await this.loadSpriteSheet(asset, spritesheet);
                return { [asset]: result };
            } else {
                // Load a single image...
                const image = await this.loadImage(asset);
                const result = {source: image, frame: {x: 0, y: 0, w: image.width, h: image.height}};
                return { [asset]: result };
            }
        })();
    
        // Immediately store the promise in the cache
        AssetsLoader.cache[asset] = assetPromise;
        assetPromise.catch(() => delete AssetsLoader.cache[asset]);
    
        // Await the promise to load and cache the actual result, then return it
        const result = await assetPromise;
        // Replace the promise in the cache with the actual result for future requests
        AssetsLoader.cache[asset] = result;
        return result;
    }

    async loadSpriteSheet(url, spritesheet) {
        const dirPath = url.substring(0, url.lastIndexOf('/') + 1);
        const baseImageUrl = dirPath + spritesheet.meta.image;
        const image = await this.loadImage(baseImageUrl);
        const decoded = AssetsLoader.decode(image);
        
        const sprites = {};
        for (const [name, frameInfo] of Object.entries(spritesheet.frames)) {
            sprites[name] = {
                source: image,
                frame: frameInfo.frame
            };
        }
        
        if (spritesheet.meta.related_multi_packs) {
            await Promise.all(spritesheet.meta.related_multi_packs.map(pack => {
                return this.loadAdditionalPack(dirPath + pack, sprites);
            }));
        }
        await decoded;

        // Do not change how sprites are cached, just return the flat structure
        return sprites;
    }

    async loadAdditionalPack(url, sprites) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to load additional spritesheet: ${url}`);
        const additionalSpritesheet = await response.json();
        const additionalImage = await this.loadImage(url.substring(0, url.lastIndexOf('/') + 1) + additionalSpritesheet.meta.image);
        await AssetsLoader.decode(additionalImage);
        
        for (const [name, frameInfo] of Object.entries(additionalSpritesheet.frames)) {
            sprites[name] = {
                source: additionalImage,
                frame: frameInfo.frame
            };
        }
    }

    async loadImage(url) {
        if (AssetsLoader.cache[url]) {
            return AssetsLoader.cache[url]; // Return from cache if already loaded
        }
        
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "Anonymous"; // Handle CORS by setting the crossOrigin property
            img.onload = () => {
                AssetsLoader.cache[url] = img; // Cache the loaded image
                resolve(img);
            };
            img.onerror = () => {
                reject(new Error(`Failed to load image: ${url}`));
            };
            img.src = url;
        });
    }
}
