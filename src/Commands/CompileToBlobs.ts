import fs from "fs";
import path from "path";
import SilverPack from "../SilverPack.ts";
import { type BlockDefinitions, type EntityDefinitions } from "../Types.ts";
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

        const silverPack = await SilverPack.load(this.silverPackPaths);
        if (silverPack.isEmpty) this.fail("Error: No blocks or entities found in any silverpack path");

        this.writeBlockBlob(silverPack.blocks);
        this.writeEntityBlob(silverPack.entities);
        this.writeModelBlob(silverPack);
        this.writeTextureBlob(silverPack);
        await this.writeImageBlob(silverPack);

        console.log(`Done at ${Utils.now()}.`);
    }

    private writeBlockBlob(blocks: BlockDefinitions): void {
        const blob: Record<string, object> = {};
        for (const [id, entry] of Object.entries(blocks)) blob[id] = entry;
        this.writeBlob("Blocks.js", blob);
    }

    private writeEntityBlob(entities: EntityDefinitions): void {
        this.writeBlob("Entities.js", Utils.withoutType(entities));
    }

    private writeModelBlob(silverPack: SilverPack): void {
        this.writeBlob("Geometries.js", silverPack.convertModels());
    }

    private writeTextureBlob(silverPack: SilverPack): void {
        this.writeBlob("Textures.js", silverPack.convertTextures());
    }

    private async writeImageBlob(silverPack: SilverPack): Promise<void> {
        this.writeBlob("Images.js", await silverPack.convertImages());
    }

    private writeBlob(filename: string, data: unknown): void {
        fs.mkdirSync(this.outputDir, { recursive: true });
        fs.writeFileSync(path.join(this.outputDir, filename), `export default ${JSON.stringify(data)}\n`);
    }
}

await new CompileToBlobs().run();
