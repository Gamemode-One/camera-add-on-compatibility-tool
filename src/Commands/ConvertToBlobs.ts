import fs from "fs";
import path from "path";
import { generateModels } from "../Steps/ConvertModels.ts";
import { generateTextures } from "../Steps/ConvertTextures.ts";
import { generateImages } from "../Steps/ConvertImages.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class ConvertToBlobs {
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
                console.error(`Error: Silver pack path does not exist: ${silverPackDir}`);
                process.exit(1);
            }
        }

        try {
            console.log("\n[1/4] Loading silver pack…");

            const { blocks, entities } = await Utils.loadSilverPacks(this.silverPackPaths);

            if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
                console.error("Error: No blocks or entities found in any silver pack path");
                process.exit(1);
            }

            const { blocksBlob, entitiesBlob } = ConvertToBlobs.createBlobs(blocks, entities);
            ConvertToBlobs.writeBlob(this.outputDir, "Blocks.js", blocksBlob);
            ConvertToBlobs.writeBlob(this.outputDir, "Entities.js", entitiesBlob);

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Phase 2: models
            console.log("\n[2/4] Building model data…");
            const modelsDirs = this.silverPackPaths.map((p) => path.join(p, "models")).filter((p) => fs.existsSync(p));
            const allowedModels = Utils.collectAllowedModels(blocks, entities);
            const models = await Promise.resolve(generateModels(modelsDirs, allowedModels));
            ConvertToBlobs.writeBlob(this.outputDir, "Geometries.js", models);

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const textures = await Promise.resolve(generateTextures(this.silverPackPaths));
            ConvertToBlobs.writeBlob(this.outputDir, "Textures.js", textures);

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const images: Record<string, any> = {};
            for (const silverPackDir of this.silverPackPaths) {
                const imagesDir = path.join(silverPackDir, "images");
                const packImages = generateImages(imagesDir);
                Object.assign(images, packImages);
            }
            ConvertToBlobs.writeBlob(this.outputDir, "Images.js", images);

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
                "Usage: npm run convert-to-blobs <silverPackPath> [silverPackPath2] ... [silverPackPathN] <outputPath>",
            );
            console.error("  silverPackPath:  Path containing block.json, entity.json, models/, and textures/");
            console.error("  outputPath:      Output directory for blob files");
            console.error("\nLater paths override earlier paths for matching identifiers.");
            process.exit(1);
        }

        const outputPath = args[args.length - 1];
        const silverPackPaths = args.slice(0, -1);

        const instance = new ConvertToBlobs(silverPackPaths, outputPath);
        await instance.run();
    }
}

ConvertToBlobs.main();
