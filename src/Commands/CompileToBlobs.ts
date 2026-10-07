import fs from "fs";
import path from "path";
import { generateModels } from "../Steps/ConvertModels.ts";
import { generateTextures } from "../Steps/ConvertTextures.ts";
import { generateImages } from "../Steps/ConvertImages.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class CompileToBlobs {
    private silverPackPaths: string[];
    private outputDir: string;

    constructor(silverPackPaths: string[], outputPath: string) {
        this.silverPackPaths = silverPackPaths.map((p) => path.resolve(p));
        this.outputDir = path.resolve(outputPath);
    }

    private static writeBlob(outputDir: string, filename: string, data: unknown): void {
        fs.mkdirSync(outputDir, { recursive: true });
        const filePath = path.join(outputDir, filename);
        fs.writeFileSync(filePath, `export default ${JSON.stringify(data)}\n`);
    }

    private static createBlobs(blocks: Record<string, BlockEntry>, entities: Record<string, EntityEntry>) {
        const blocksBlob: Record<string, object> = {};
        const entitiesBlob: Record<string, object> = {};

        for (const [id, entry] of Object.entries(blocks)) {
            blocksBlob[id] = entry;
        }
        for (const [id, { type, ...rest }] of Object.entries(entities)) {
            entitiesBlob[id] = rest;
        }

        return { blocksBlob, entitiesBlob };
    }

    async run(): Promise<void> {
        // Validate paths
        for (const silverPackDir of this.silverPackPaths) {
            if (!fs.existsSync(silverPackDir)) {
                console.error(`Error: Silverpack path does not exist: ${silverPackDir}`);
                process.exit(1);
            }
        }

        try {
            console.log("\n[1/4] Loading silverpacks…");

            const { blocks, entities } = await Utils.loadSilverPacks(this.silverPackPaths);

            if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
                console.error("Error: No blocks or entities found in any silverpack path");
                process.exit(1);
            }

            const { blocksBlob, entitiesBlob } = CompileToBlobs.createBlobs(blocks, entities);
            CompileToBlobs.writeBlob(this.outputDir, "Blocks.js", blocksBlob);
            CompileToBlobs.writeBlob(this.outputDir, "Entities.js", entitiesBlob);

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Phase 2: models
            console.log("\n[2/4] Building model data…");
            const modelsDirs = this.silverPackPaths.map((p) => path.join(p, "models")).filter((p) => fs.existsSync(p));
            const allowedModels = Utils.collectAllowedModels(blocks, entities);
            const models = await Promise.resolve(generateModels(modelsDirs, allowedModels));
            CompileToBlobs.writeBlob(this.outputDir, "Geometries.js", models);

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const rawTextureKeys = Utils.collectTextureKeys(blocks, entities);
            const textureKeys = rawTextureKeys.map((key) => key.replace(/^textures\//, ""));
            const texturesDirs = this.silverPackPaths
                .map((p) => path.join(p, "textures"))
                .filter((p) => fs.existsSync(p));
            const textures = await Promise.resolve(generateTextures(texturesDirs, textureKeys));
            CompileToBlobs.writeBlob(this.outputDir, "Textures.js", textures);

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const images: Record<string, any> = {};
            for (const silverPackDir of this.silverPackPaths) {
                const imagesDir = path.join(silverPackDir, "images");
                const packImages = generateImages(imagesDir);
                Object.assign(images, packImages);
            }
            CompileToBlobs.writeBlob(this.outputDir, "Images.js", images);

            console.log(`  images: ${Object.keys(images).length}`);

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
            console.error(
                "Usage: npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>",
            );
            console.error("  silverpackPath:  Path to silverpack directory");
            console.error("  outputPath:      Output directory for blob files");
            console.error("\nLater paths override earlier paths for matching identifiers.");
            process.exit(1);
        }

        const outputPath = args[args.length - 1];
        const silverPackPaths = args.slice(0, -1);

        const instance = new CompileToBlobs(silverPackPaths, outputPath);
        await instance.run();
    }
}

CompileToBlobs.main();
