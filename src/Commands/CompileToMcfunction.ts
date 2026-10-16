import fs from "fs";
import path from "path";
import ConvertImages from "../Steps/ConvertImages.ts";
import ConvertModels from "../Steps/ConvertModels.ts";
import ConvertTextures from "../Steps/ConvertTextures.ts";
import { type BlockEntry, type EntityEntry } from "../Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class CompileToMcfunction extends Command {
    private readonly silverPackPath: string;
    private readonly outputFilePath: string;

    public constructor(silverPackPath: string, outputPathArg: string) {
        super();
        this.silverPackPath = path.resolve(silverPackPath);
        const outputPath = path.resolve(outputPathArg);
        const isMcfunctionPath = outputPathArg.endsWith(".mcfunction");
        this.outputFilePath = isMcfunctionPath ? outputPath : path.join(outputPath, "output.mcfunction");
    }

    private static generateMcfunction(
        blocks: Record<string, BlockEntry>,
        entities: Record<string, EntityEntry>,
        textures: Record<string, unknown>,
        geometries: Record<string, unknown>,
        images: Record<string, unknown>
    ): string {
        const lines: string[] = ["# Generated blob register commands"];
        lines.push("");

        const escapeJson = (obj: unknown): string => {
            return JSON.stringify(JSON.stringify(obj));
        };

        if (Object.keys(geometries).length > 0) {
            lines.push("# Register geometries");
            for (const id of Object.keys(geometries).sort()) {
                const data = escapeJson(geometries[id]);
                lines.push(`gm1_ape:silverpack.register geometries "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(textures).length > 0) {
            lines.push("# Register textures");
            for (const id of Object.keys(textures).sort()) {
                const data = escapeJson(textures[id]);
                lines.push(`gm1_ape:silverpack.register textures "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(images).length > 0) {
            lines.push("# Register images");
            for (const id of Object.keys(images).sort()) {
                const data = escapeJson(images[id]);
                lines.push(`gm1_ape:silverpack.register images "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(blocks).length > 0) {
            lines.push("# Register blocks");
            for (const id of Object.keys(blocks).sort()) {
                const data = escapeJson(blocks[id]);
                lines.push(`gm1_ape:silverpack.register blocks "${id}" ${data}`);
            }
            lines.push("");
        }

        if (Object.keys(entities).length > 0) {
            lines.push("# Register entities");
            for (const id of Object.keys(entities).sort()) {
                const data = escapeJson(Object.fromEntries(Object.entries(entities[id]).filter(([key]) => key !== "type")));
                lines.push(`gm1_ape:silverpack.register entities "${id}" ${data}`);
            }
            lines.push("");
        }

        return lines.join("\n");
    }

    public async run(): Promise<void> {
        Command.requirePath(this.silverPackPath, "Silverpack path");

        await CompileToMcfunction.guard(async () => {
            console.log("\n[1/4] Loading silverpack…");
            console.log(`  ${this.silverPackPath}`);

            const { blocks, entities } = await Utils.loadSilverPacks([this.silverPackPath]);

            if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
                CompileToMcfunction.fail("Error: No blocks or entities found in silverpack");
            }

            console.log(`  blocks: ${Object.keys(blocks).length}`);
            console.log(`  entities: ${Object.keys(entities).length}`);

            // Phase 2: models
            console.log("\n[2/4] Building model data…");
            const modelsDir = path.join(this.silverPackPath, "models");
            const modelsDirs = fs.existsSync(modelsDir) ? [modelsDir] : [];
            const allowedModels = Utils.collectAllowedModels(blocks, entities);
            const models = await Promise.resolve(ConvertModels.generateModels(modelsDirs, allowedModels));

            console.log(`  geometries: ${Object.keys(models).length}`);

            // Phase 3: textures
            console.log("\n[3/4] Generating texture data…");
            const textureKeys = Utils.collectTextureKeys(blocks, entities);
            const textures = await Promise.resolve(ConvertTextures.generateTextures([this.silverPackPath], textureKeys));

            console.log(`  textures: ${Object.keys(textures).length}`);

            // Phase 4: images
            console.log("\n[4/4] Generating image data…");
            const imagesDir = path.join(this.silverPackPath, "images");
            const images = ConvertImages.generateImages(imagesDir);

            console.log(`  images: ${Object.keys(images).length}`);

            // Generate mcfunction
            const mcfunction = CompileToMcfunction.generateMcfunction(blocks, entities, textures, models, images);
            fs.mkdirSync(path.dirname(this.outputFilePath), { recursive: true });
            fs.writeFileSync(this.outputFilePath, mcfunction);

            console.log(`\nGenerated: ${this.outputFilePath}`);
            console.log(`Done at ${Utils.now()}.`);
        });
    }

    public static async main() {
        const [silverPackPath, outputPath] = Command.parseArgs(
            [
                "Usage: npm run compile-to-mcfunction <silverpackPath> <outputPath>",
                "  silverpackPath:  Path to silverpack directory",
                "  outputPath:      Output file (or directory for .mcfunction file)",
            ],
            2
        ).positional;

        const instance = new CompileToMcfunction(silverPackPath, outputPath);
        await instance.run();
    }
}

CompileToMcfunction.main();
