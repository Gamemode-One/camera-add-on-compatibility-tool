import fs from "fs";
import path from "path";
import ConvertImages from "../Steps/ConvertImages.ts";
import ConvertModels from "../Steps/ConvertModels.ts";
import ConvertTextures from "../Steps/ConvertTextures.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class CompileToBlobs extends Command {
    private readonly silverPackPaths: string[];
    private readonly outputDir: string;

    public constructor(silverPackPaths: string[], outputPath: string) {
        super();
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
        for (const [id, entry] of Object.entries(entities)) {
            entitiesBlob[id] = Object.fromEntries(Object.entries(entry).filter(([key]) => key !== "type"));
        }

        return { blocksBlob, entitiesBlob };
    }

    public async run(): Promise<void> {
        for (const silverPackDir of this.silverPackPaths) {
            Command.requirePath(silverPackDir, "Silverpack path");
        }

        await CompileToBlobs.guard(async () => {
            console.log("\n[1/4] Loading silverpacks…");

            const { blocks, entities } = await Utils.loadSilverPacks(this.silverPackPaths);

            if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
                CompileToBlobs.fail("Error: No blocks or entities found in any silverpack path");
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
            const models = await Promise.resolve(ConvertModels.generateModels(modelsDirs, allowedModels));
            CompileToBlobs.writeBlob(this.outputDir, "Geometries.js", models);

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const textureKeys = Utils.collectTextureKeys(blocks, entities);
            const textures = await Promise.resolve(ConvertTextures.generateTextures(this.silverPackPaths, textureKeys));
            CompileToBlobs.writeBlob(this.outputDir, "Textures.js", textures);

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const images: Record<string, unknown> = {};
            for (const silverPackDir of this.silverPackPaths) {
                const imagesDir = path.join(silverPackDir, "images");
                const packImages = ConvertImages.generateImages(imagesDir);
                Object.assign(images, packImages);
            }
            CompileToBlobs.writeBlob(this.outputDir, "Images.js", images);

            console.log(`  images: ${Object.keys(images).length}`);

            console.log(`\nOutput: ${this.outputDir}`);
            console.log(`Done at ${Utils.now()}.`);
        });
    }

    public static async main() {
        // The output path is the last argument; everything before it is a silverpack
        const { positional } = Command.parseArgs(
            [
                "Usage: npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>",
                "  silverpackPath:  Path to silverpack directory",
                "  outputPath:      Output directory for blob files",
                "\nLater paths override earlier paths for matching identifiers.",
            ],
            2
        );

        const outputPath = positional[positional.length - 1];
        const silverPackPaths = positional.slice(0, -1);

        const instance = new CompileToBlobs(silverPackPaths, outputPath);
        await instance.run();
    }
}

CompileToBlobs.main();
