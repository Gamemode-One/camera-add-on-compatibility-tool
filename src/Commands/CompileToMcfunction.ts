import path from "path";
import Data from "../Data.ts";
import SilverPack from "../SilverPack/SilverPack.ts";
import { type CompiledPack } from "../SilverPack/Types.ts";
import Command from "./Command.ts";
import Utils from "../Utils.ts";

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
        this.outputFilePath = outputPathArg.endsWith(Data.McfunctionExtension)
            ? outputPath
            : path.join(outputPath, Data.DefaultMcfunctionFile);
    }

    protected async run(): Promise<void> {
        this.requirePath(this.silverPackPath, "Silverpack");

        const silverPack = SilverPack.load([this.silverPackPath]);
        if (silverPack.isEmpty) this.fail("Error: No blocks or entities found in silverpack");

        const { text, commandCount } = this.buildMcfunction(await silverPack.compile());
        this.writeFile(this.outputFilePath, text);
        console.log(`Wrote ${commandCount.toLocaleString()} register commands to ${Utils.displayPath(this.outputFilePath)}`);
    }

    /** A register command per compiled entry, grouped by kind in registration order */
    private buildMcfunction(compiled: CompiledPack): { text: string; commandCount: number } {
        const lines = ["# Generated blob register commands", ""];
        let commandCount = 0;
        for (const [kind, entries] of Object.entries(compiled) as [string, Record<string, unknown>][]) {
            const ids = Object.keys(entries).sort();
            if (ids.length === 0) continue;

            lines.push(`# Register ${kind}`);
            for (const id of ids) lines.push(`${Data.RegisterCommand} ${kind} ${JSON.stringify(id)} ${Utils.escapeJson(entries[id])}`);
            commandCount += ids.length;

            lines.push("");
        }
        return { text: lines.join("\n"), commandCount };
    }
}

await new CompileToMcfunction().execute();
