import fs from "fs";
import path from "path";
import ConvertImages from "../Steps/ConvertImages.ts";
import ConvertModels from "../Steps/ConvertModels.ts";
import ConvertTextures from "../Steps/ConvertTextures.ts";
import { type BlockDefinitions, type EntityDefinitions, type ImageEntry } from "../Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class CompileToBlobs extends Command {
    private readonly silverPackPaths: string[];
    private readonly outputDir: string;

    public constructor() {
        super({
            usage: [
                "Usage: npm run compile-to-blobs <silverpackPath> [silverpackPath2] ... [silverpackPathN] <outputPath>",
                "  silverpackPath:  Path to silverpack directory",
                "  outputPath:      Output directory for blob files",
                "\nLater paths override earlier paths for matching identifiers.",
            ],
            minPositional: 2,
        });

        this.silverPackPaths = this.positional.slice(0, -1).map((p) => path.resolve(p));
        this.outputDir = path.resolve(this.positional[this.positional.length - 1]);
    }

    public async run(): Promise<void> {
        for (const silverPackDir of this.silverPackPaths) this.requirePath(silverPackDir, "Silverpack path");

        const { blocks, entities } = await Utils.loadSilverPacks(this.silverPackPaths);

        if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
            this.fail("Error: No blocks or entities found in any silverpack path");
        }

        this.writeBlockBlob(blocks);
        this.writeEntityBlob(entities);
        await this.writeModelBlob(blocks, entities);
        await this.writeTextureBlob(blocks, entities);
        this.writeImageBlob();

        console.log(`Done at ${Utils.now()}.`);
    }

    private writeBlockBlob(blocks: BlockDefinitions): void {
        const blob: Record<string, object> = {};
        for (const [id, entry] of Object.entries(blocks)) blob[id] = entry;
        this.writeBlob(this.outputDir, "Blocks.js", blob);
    }

    private writeEntityBlob(entities: EntityDefinitions): void {
        this.writeBlob(this.outputDir, "Entities.js", Utils.withoutType(entities));
    }

    private async writeModelBlob(blocks: BlockDefinitions, entities: EntityDefinitions): Promise<void> {
        const modelsDirs = this.silverPackPaths.map((p) => path.join(p, "models")).filter((p) => fs.existsSync(p));
        const allowedModels = Utils.collectAllowedModels(blocks, entities);
        const models = await Promise.resolve(ConvertModels.generateModels(modelsDirs, allowedModels));
        this.writeBlob(this.outputDir, "Geometries.js", models);
    }

    private async writeTextureBlob(blocks: BlockDefinitions, entities: EntityDefinitions): Promise<void> {
        const textureKeys = Utils.collectTextureKeys(blocks, entities);
        const textures = await Promise.resolve(ConvertTextures.generateTextures(this.silverPackPaths, textureKeys));
        this.writeBlob(this.outputDir, "Textures.js", textures);
    }

    private writeImageBlob(): void {
        const images: Record<string, ImageEntry> = {};
        for (const silverPackDir of this.silverPackPaths) {
            const imagesDir = path.join(silverPackDir, "images");
            const packImages = ConvertImages.generateImages(imagesDir);
            Object.assign(images, packImages);
        }
        this.writeBlob(this.outputDir, "Images.js", images);
    }

    private writeBlob(outputDir: string, filename: string, data: unknown): void {
        fs.mkdirSync(outputDir, { recursive: true });
        const filePath = path.join(outputDir, filename);
        fs.writeFileSync(filePath, `export default ${JSON.stringify(data)}\n`);
    }
}

await new CompileToBlobs().run();
