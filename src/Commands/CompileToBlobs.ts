import path from "path";
import SilverPack from "../SilverPack/SilverPack.ts";
import { type CompiledPack } from "../SilverPack/Types.ts";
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

    protected async run(): Promise<void> {
        for (const silverPackDir of this.silverPackPaths) this.requirePath(silverPackDir, "Silverpack");

        const silverPack = SilverPack.load(this.silverPackPaths);
        if (silverPack.isEmpty) this.fail("Error: No blocks or entities found in any silverpack path");

        this.writeBlobs(await silverPack.compile());
    }

    /** Writes one blob per kind, named after it, e.g. `Blocks.js` */
    private writeBlobs(compiled: CompiledPack): void {
        const kinds = Object.entries(compiled);
        for (const [kind, entries] of kinds) {
            const filename = `${kind[0].toUpperCase()}${kind.slice(1)}.js`;
            this.writeFile(path.join(this.outputDir, filename), `export default ${JSON.stringify(entries)}\n`);
        }

        console.log(`Wrote ${kinds.length} blobs to ${Utils.displayPath(this.outputDir)}`);
    }
}

await new CompileToBlobs().execute();
