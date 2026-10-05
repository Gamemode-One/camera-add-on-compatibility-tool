import fs from "fs";
import path from "path";
import { generateModels } from "../Steps/ConvertModels.ts";
import { generateTextures } from "../Steps/ConvertTextures.ts";
import { generateImages } from "../Steps/ConvertImages.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class ConvertToMcfunction {
    private silverPackPaths: string[];
    private outputFilePath: string;

    constructor(silverPackPaths: string[], outputPathArg: string) {
        this.silverPackPaths = silverPackPaths.map((p) => path.resolve(p));
        const outputPath = path.resolve(outputPathArg);
        const isMcfunctionPath = outputPathArg.endsWith(".mcfunction");
        this.outputFilePath = isMcfunctionPath ? outputPath : path.join(outputPath, "output.mcfunction");
    }

    private static generateMcfunction(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
        textures: Record<string, any>,
        geometries: Record<string, any>,
        images: Record<string, any>,
    ): string {
        const lines: string[] = ["# Generated blob register commands"];
        lines.push("");

        const escapeJson = (obj: any): string => {
            return JSON.stringify(JSON.stringify(obj));
        };

        if (Object.keys(geometries).length > 0) {
            lines.push("# Register geometries");
            for (const id of Object.keys(geometries).sort()) {
                const data = escapeJson(geometries[id]);
                lines.push(`gm1_ape:blob.register geometries "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(textures).length > 0) {
            lines.push("# Register textures");
            for (const id of Object.keys(textures).sort()) {
                const data = escapeJson(textures[id]);
                lines.push(`gm1_ape:blob.register textures "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(images).length > 0) {
            lines.push("# Register images");
            for (const id of Object.keys(images).sort()) {
                const data = escapeJson(images[id]);
                lines.push(`gm1_ape:blob.register images "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(blocks).length > 0) {
            lines.push("# Register blocks");
            for (const id of Object.keys(blocks).sort()) {
                const data = escapeJson(blocks[id]);
                lines.push(`gm1_ape:blob.register blocks "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(entities).length > 0) {
            lines.push("# Register entities");
            for (const id of Object.keys(entities).sort()) {
                const entityData = { ...entities[id] };
                delete (entityData as any).type;
                const data = escapeJson(entityData);
                lines.push(`gm1_ape:blob.register entities "${id}" ${data}`);
            }
            lines.push("");
        }

        return lines.join("\n");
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

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Phase 2: models
            console.log("\n[2/4] Building model data…");
            const modelsDirs = this.silverPackPaths
                .map((p: string) => path.join(p, "models"))
                .filter((p: string) => fs.existsSync(p));
            const allowedModels = Utils.collectAllowedModels(blocks, entities);
            const models = await Promise.resolve(generateModels(modelsDirs, allowedModels));

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const textures = await Promise.resolve(generateTextures(this.silverPackPaths));

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const images: Record<string, any> = {};
            for (const silverPackDir of this.silverPackPaths) {
                const imagesDir = path.join(silverPackDir, "images");
                const packImages = generateImages(imagesDir);
                Object.assign(images, packImages);
            }

            console.log(`  images: ${Object.keys(images).length}`);

            // Generate mcfunction
            const mcfunction = ConvertToMcfunction.generateMcfunction(blocks, entities, textures, models, images);
            fs.mkdirSync(path.dirname(this.outputFilePath), { recursive: true });
            fs.writeFileSync(this.outputFilePath, mcfunction);

            console.log(`\nGenerated: ${this.outputFilePath}`);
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
                "Usage: npm run convert-to-mcfunction <silverPackPath> [silverPackPath2] ... [silverPackPathN] <outputPath>",
            );
            console.error("  silverPackPath:  Path containing block.json, entity.json, models/, and textures/");
            console.error("  outputPath:      Output file (or directory for .mcfunction file)");
            console.error("\nLater paths override earlier paths for matching identifiers.");
            process.exit(1);
        }

        const outputPathArg = args[args.length - 1];
        const silverPackPaths = args.slice(0, -1);

        const instance = new ConvertToMcfunction(silverPackPaths, outputPathArg);
        await instance.run();
    }
}

ConvertToMcfunction.main();
