import fs from "fs";
import path from "path";
import SilverPack from "../SilverPack.ts";
import { type RegisterSection } from "../Types.ts";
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

        const silverPack = await SilverPack.load([this.silverPackPath]);
        if (silverPack.isEmpty) this.fail("Error: No blocks or entities found in silverpack");

        const images = await silverPack.convertImages();

        const sections: RegisterSection[] = [
            ["geometries", silverPack.convertModels()],
            ["textures", silverPack.convertTextures()],
            ["images", images],
            ["blocks", silverPack.blocks],
            ["entities", Utils.withoutType(silverPack.entities)],
        ];

        fs.mkdirSync(path.dirname(this.outputFilePath), { recursive: true });
        fs.writeFileSync(this.outputFilePath, this.buildMcfunction(sections));

        console.log(`Done at ${Utils.now()}.`);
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
