import fs from "fs";
import path from "path";
import ConvertImages from "../Steps/ConvertImages.ts";
import ConvertModels from "../Steps/ConvertModels.ts";
import ConvertTextures from "../Steps/ConvertTextures.ts";
import { type BlockDefinitions, type EntityDefinitions, type ImageEntry, type RegisterSection } from "../Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class CompileToMcfunction extends Command {
    private readonly silverPackPath: string;
    private readonly outputFilePath: string;

    public constructor() {
        super({
            usage: [
                "Usage: npm run compile-to-mcfunction <silverpackPath> <outputPath>",
                "  silverpackPath:  Path to silverpack directory",
                "  outputPath:      Output file (or directory for .mcfunction file)",
            ],
            minPositional: 2,
        });

        const [silverPackPath, outputPathArg] = this.positional;
        this.silverPackPath = path.resolve(silverPackPath);
        const outputPath = path.resolve(outputPathArg);
        this.outputFilePath = outputPathArg.endsWith(".mcfunction") ? outputPath : path.join(outputPath, "output.mcfunction");
    }

    public async run(): Promise<void> {
        this.requirePath(this.silverPackPath, "Silverpack path");

        const { blocks, entities } = await Utils.loadSilverPacks([this.silverPackPath]);
        if (Object.keys(blocks).length === 0 && Object.keys(entities).length === 0) {
            this.fail("Error: No blocks or entities found in silverpack");
        }

        const sections: RegisterSection[] = [
            ["geometries", this.buildGeometries(blocks, entities)],
            ["textures", this.buildTextures(blocks, entities)],
            ["images", this.buildImages()],
            ["blocks", blocks],
            ["entities", Utils.withoutType(entities)],
        ];

        fs.mkdirSync(path.dirname(this.outputFilePath), { recursive: true });
        fs.writeFileSync(this.outputFilePath, this.buildMcfunction(sections));

        console.log(`Done at ${Utils.now()}.`);
    }

    private buildGeometries(blocks: BlockDefinitions, entities: EntityDefinitions): Record<string, unknown> {
        const modelsDir = path.join(this.silverPackPath, "models");
        const modelsDirs = fs.existsSync(modelsDir) ? [modelsDir] : [];
        return ConvertModels.generateModels(modelsDirs, Utils.collectAllowedModels(blocks, entities));
    }

    private buildTextures(blocks: BlockDefinitions, entities: EntityDefinitions): Record<string, unknown> {
        return ConvertTextures.generateTextures([this.silverPackPath], Utils.collectTextureKeys(blocks, entities));
    }

    private buildImages(): Record<string, ImageEntry> {
        return ConvertImages.generateImages(path.join(this.silverPackPath, "images"));
    }

    private buildMcfunction(sections: RegisterSection[]): string {
        const lines = ["# Generated blob register commands", ""];
        for (const [kind, entries] of sections) {
            const ids = Object.keys(entries).sort();
            if (ids.length === 0) continue;

            lines.push(`# Register ${kind}`);
            for (const id of ids) lines.push(`gm1_ape:silverpack.register ${kind} "${id}" ${this.escapeJson(entries[id])}`);

            lines.push("");
        }
        return lines.join("\n");
    }

    private escapeJson(value: unknown): string {
        return JSON.stringify(JSON.stringify(value));
    }
}

await new CompileToMcfunction().run();
