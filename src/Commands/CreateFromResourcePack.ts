import fs from "fs";
import path from "path";
import { buildBlocks } from "../Steps/BuildBlocksDef.ts";
import { buildEntities } from "../Steps/BuildEntitiesDef.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class CreateFromResourcePack {
    private rpDir: string;
    private outputDir: string;

    constructor(rpPath: string, outputPath: string) {
        this.rpDir = path.resolve(rpPath);
        this.outputDir = path.resolve(outputPath);
    }

    private static collectTextureReferences(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
    ): Set<string> {
        const textures = new Set<string>();

        const addTexture = (texture: string | undefined) => {
            if (texture) {
                textures.add(texture);
            }
        };

        for (const block of Object.values(blocks)) {
            if (block.type === "unit") {
                const blockTextures = block.textures as any;
                if (typeof blockTextures === "string") {
                    addTexture(blockTextures);
                } else if (typeof blockTextures === "object") {
                    for (const texture of Object.values(blockTextures ?? {})) {
                        addTexture(texture as string);
                    }
                }
            } else if (block.type === "model") {
                addTexture(block.texture);
            }

            for (const variant of block.variants ?? []) {
                const entry = variant.entry as any;
                if (entry.type === "unit") {
                    if (typeof entry.textures === "string") {
                        addTexture(entry.textures);
                    } else if (typeof entry.textures === "object") {
                        for (const texture of Object.values(entry.textures ?? {})) {
                            addTexture(texture as string);
                        }
                    }
                } else if (entry.type === "model") {
                    addTexture(entry.texture);
                }
            }
        }

        for (const entity of Object.values(entities)) {
            addTexture(entity.texture);
            for (const variant of entity.variants ?? []) {
                addTexture(variant.entry.texture);
            }
        }

        return textures;
    }

    private static copyFile(src: string, dest: string): boolean {
        if (!fs.existsSync(src)) return false;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        return true;
    }

    async run(): Promise<void> {
        if (!fs.existsSync(this.rpDir)) {
            console.error(`Error: Resource pack path does not exist: ${this.rpDir}`);
            process.exit(1);
        }

        try {
            console.log(`\nGenerating silver pack for: ${this.rpDir}`);

            fs.mkdirSync(this.outputDir, { recursive: true });

            // Build blocks and entities
            const blocks = buildBlocks(this.rpDir);
            const entities = buildEntities(this.rpDir);

            // Write silverpack files
            const defsDir = path.join(this.outputDir, "definitions");
            const blockDefPath = path.join(defsDir, "blocks.json");
            const entityDefPath = path.join(defsDir, "entities.json");

            fs.mkdirSync(defsDir, { recursive: true });
            fs.writeFileSync(blockDefPath, JSON.stringify(blocks, null, 2));
            fs.writeFileSync(entityDefPath, JSON.stringify(entities, null, 2));

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Copy referenced textures
            console.log(`\nCopying textures…`);
            const textureReferences = CreateFromResourcePack.collectTextureReferences(blocks, entities);
            let texturesCopied = 0;

            for (const textureRef of textureReferences) {
                const pngSrc = path.join(this.rpDir, textureRef + ".png");
                const tgaSrc = path.join(this.rpDir, textureRef + ".tga");
                const jsonSrc = path.join(this.rpDir, textureRef + ".json");

                if (CreateFromResourcePack.copyFile(pngSrc, path.join(this.outputDir, textureRef + ".png"))) {
                    texturesCopied++;
                } else if (CreateFromResourcePack.copyFile(tgaSrc, path.join(this.outputDir, textureRef + ".tga"))) {
                    texturesCopied++;
                } else if (CreateFromResourcePack.copyFile(jsonSrc, path.join(this.outputDir, textureRef + ".json"))) {
                    texturesCopied++;
                }
            }
            console.log(`  textures: ${texturesCopied}/${textureReferences.size}`);

            // Copy geometries
            console.log(`\nCopying geometries…`);
            let geometriesCopied = 0;

            const modelsDir = path.join(this.rpDir, "models");
            if (fs.existsSync(modelsDir)) {
                const copyGeometriesRecursive = (srcDir: string, destDir: string) => {
                    for (const file of fs.readdirSync(srcDir)) {
                        const srcPath = path.join(srcDir, file);
                        const destPath = path.join(destDir, file);
                        const stat = fs.statSync(srcPath);

                        if (stat.isDirectory()) {
                            copyGeometriesRecursive(srcPath, destPath);
                        } else if (file.endsWith(".geo.json")) {
                            fs.mkdirSync(path.dirname(destPath), { recursive: true });
                            fs.copyFileSync(srcPath, destPath);
                            geometriesCopied++;
                        }
                    }
                };

                copyGeometriesRecursive(modelsDir, path.join(this.outputDir, "models"));
            }
            console.log(`  geometries: ${geometriesCopied}`);

            // Copy images
            console.log(`\nCopying images…`);
            let imagesCopied = 0;

            const imagesDir = path.join(this.rpDir, "images");
            if (fs.existsSync(imagesDir)) {
                const copyImagesRecursive = (srcDir: string, destDir: string) => {
                    for (const file of fs.readdirSync(srcDir)) {
                        const srcPath = path.join(srcDir, file);
                        const destPath = path.join(destDir, file);
                        const stat = fs.statSync(srcPath);

                        if (stat.isDirectory()) {
                            copyImagesRecursive(srcPath, destPath);
                        } else if (file.endsWith(".png")) {
                            fs.mkdirSync(path.dirname(destPath), { recursive: true });
                            fs.copyFileSync(srcPath, destPath);
                            imagesCopied++;
                        }
                    }
                };

                copyImagesRecursive(imagesDir, path.join(this.outputDir, "images"));
            }
            console.log(`  images: ${imagesCopied}`);

            console.log(`\nOutput: ${this.outputDir}`);
            console.log(`Done at ${Utils.now()}.`);
        } catch (err: any) {
            console.error(`\nError: ${err.message}`);
            process.exit(1);
        }
    }

    static async main() {
        const args = process.argv.slice(2);

        if (args.length < 2) {
            console.error("Usage: npm run create-from-resource-pack <resource-pack-path> <output-path>");
            console.error("  resource-pack-path: Path to the resource pack");
            console.error("  output-path:        Output directory for silver pack");
            process.exit(1);
        }

        const rpPath = args[0];
        const outputPath = args[1];

        const instance = new CreateFromResourcePack(rpPath, outputPath);
        await instance.run();
    }
}

CreateFromResourcePack.main();
