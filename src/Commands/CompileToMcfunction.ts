import fs from "fs";
import path from "path";
import { generateModels } from "../Steps/ConvertModels.ts";
import { generateTextures } from "../Steps/ConvertTextures.ts";
import { generateImages } from "../Steps/ConvertImages.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";

export default class CompileToMcfunction {
    private silverPackPath: string;
    private outputFilePath: string;

    constructor(silverPackPath: string, outputPathArg: string) {
        this.silverPackPath = path.resolve(silverPackPath);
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
        if (!fs.existsSync(this.silverPackPath)) {
            console.error(`Error: Silverpack path does not exist: ${this.silverPackPath}`);
            process.exit(1);
        }

        try {
            console.log("\n[1/4] Loading silverpack…");
            console.log(`  ${this.silverPackPath}`);

            const { blocks, entities } = await Utils.loadSilverPacks([this.silverPackPath]);

            if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
                console.error("Error: No blocks or entities found in silverpack");
                process.exit(1);
            }

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Phase 2: models
            console.log("\n[2/4] Building model data…");
            const modelsDir = path.join(this.silverPackPath, "models");
            const modelsDirs = fs.existsSync(modelsDir) ? [modelsDir] : [];
            const allowedModels = Utils.collectAllowedModels(blocks, entities);
            const models = await Promise.resolve(generateModels(modelsDirs, allowedModels));

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const rawTextureKeys = Utils.collectTextureKeys(blocks, entities);
            const textureKeys = rawTextureKeys.map((key) => key.replace(/^textures\//, ""));
            const texturesDir = path.join(this.silverPackPath, "textures");
            const texturesDirs = fs.existsSync(texturesDir) ? [texturesDir] : [];
            const textures = await Promise.resolve(generateTextures(texturesDirs, textureKeys));

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const imagesDir = path.join(this.silverPackPath, "images");
            const images = generateImages(imagesDir);

            console.log(`  images: ${Object.keys(images).length}`);

            // Generate mcfunction
            const mcfunction = CompileToMcfunction.generateMcfunction(blocks, entities, textures, models, images);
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
                "Usage: npm run compile-to-mcfunction <silverpackPath> <outputPath>",
            );
            console.error("  silverpackPath:  Path to silverpack directory");
            console.error("  outputPath:      Output file (or directory for .mcfunction file)");
            process.exit(1);
        }

        const silverPackPath = args[0];
        const outputPath = args[1];

        const instance = new CompileToMcfunction(silverPackPath, outputPath);
        await instance.run();
    }
}

CompileToMcfunction.main();
