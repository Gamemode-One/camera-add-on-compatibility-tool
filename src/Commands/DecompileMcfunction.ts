import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import GeometryDecompiler from "../SilverPack/GeometryDecompiler.ts";
import PixelCodec from "../SilverPack/PixelCodec.ts";
import type { GeoEntry, ImageEntry, TextureEntry } from "../SilverPack/Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

/** Every `register <kind> "<id>" "<escaped JSON>"` line, grouped by kind */
type Registered = Map<string, Map<string, unknown>>;

export default class DecompileMcfunction extends Command {
    /** Kinds written together as one silverpack definitions file, keyed by id, rather than a file per entry */
    private static readonly DefinitionsFiles: Record<string, string> = {
        blocks: Data.SilverpackBlocksFile,
        entities: Data.SilverpackEntitiesFile,
    };

    private readonly input: string;
    private readonly outputDir: string | undefined;

    public constructor() {
        super({
            usage: [
                "Usage: npm run decompile-mcfunction <mcfunction> [outputDir]",
                "  mcfunction: Path to a .mcfunction written by compile-to-mcfunction, or pasted register line(s)",
                "  outputDir:  Defaults to <mcfunction name>.decompiled/ next to the input (./decompiled/ for pasted lines)",
                "",
                "  Writes textures/ as .png (or .tga for a TGA texture) and images/ as .png, geometries to models/ as .geo.json, blocks and entities to definitions/, and other kinds as .json",
            ],
            minPositional: 1,
        });
        this.input = this.positional[0];
        this.outputDir = this.positional[1] ? path.resolve(this.positional[1]) : undefined;
    }

    protected async run(): Promise<void> {
        const inline = /^\s*\/?\S+\s+\S+\s+"/.test(this.input) && !fs.existsSync(this.input);
        let text = this.input;
        let outputDir = this.outputDir ?? path.resolve("decompiled");
        if (!inline) {
            const inputPath = path.resolve(this.input);
            this.requirePath(inputPath, "Mcfunction file", "file");
            console.log(`Reading ${Utils.displayPath(inputPath)}`);
            text = fs.readFileSync(inputPath, "utf8");
            outputDir = this.outputDir ?? `${inputPath.replace(/\.mcfunction$/, "")}.decompiled`;
        }

        const registered = this.parse(text);
        if (registered.size === 0) this.fail(`Error: No ${Data.RegisterCommand} lines found`);

        for (const [kind, entries] of registered) {
            const definitionsFile = DecompileMcfunction.DefinitionsFiles[kind];
            if (definitionsFile) {
                const filePath = path.join(outputDir, Data.SilverpackDefinitionsDir, definitionsFile);
                this.writeFile(filePath, JSON.stringify(Object.fromEntries(entries), null, 2));
                console.log(`Wrote ${entries.size.toLocaleString()} ${kind} to ${Utils.displayPath(filePath)}`);
                continue;
            }

            const dir = path.join(outputDir, this.folderFor(kind));
            let written = 0;
            for (const [id, entry] of entries) {
                try {
                    const [ext, contents] = this.decompile(kind, id, entry);
                    // Texture keys are already paths from the silverpack root (e.g. "textures/blocks/stone")
                    const filePath = this.insideOutputDir(outputDir, kind === "textures" ? outputDir : dir, `${id}${ext}`);
                    this.writeFile(filePath, contents);
                    written++;
                } catch (err) {
                    console.warn(`  Warning: could not decompile ${kind} "${id}": ${(err as Error).message}`);
                }
            }
            console.log(`Wrote ${written.toLocaleString()} of ${entries.size.toLocaleString()} ${kind} to ${Utils.displayPath(dir)}`);
        }
    }

    /** `name` inside `dir` as a full path; throws when the ids and kinds read from the input would put it outside `outputDir` */
    private insideOutputDir(outputDir: string, dir: string, name: string): string {
        const filePath = path.resolve(dir, name);
        const relative = path.relative(outputDir, filePath);
        if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) {
            throw new Error(`"${name}" is outside the output directory`);
        }
        return filePath;
    }

    /** The silverpack folder a kind's files go in, so the output can be compiled again */
    private folderFor(kind: string): string {
        if (kind === "geometries") return Data.SilverpackModelsDir;
        if (kind === "textures") return Data.SilverpackTexturesDir;
        if (kind === "images") return Data.SilverpackImagesDir;
        return kind;
    }

    /** The file extension and contents to write for one registered entry */
    private decompile(kind: string, id: string, entry: unknown): [string, string | Uint8Array] {
        switch (kind) {
            case "textures":
                return this.decompileTexture(entry as TextureEntry);
            case "images":
                return [Data.PngExtension, PixelCodec.encodePng(PixelCodec.decodeImage(entry as ImageEntry))];
            case "geometries":
                return [".geo.json", JSON.stringify(GeometryDecompiler.toGeoFile({ [id]: entry as GeoEntry }, false), null, 2)];
            default:
                return [".json", JSON.stringify(entry, null, 2)];
        }
    }

    /**
     * A texture as a file that compiles back to it. A TGA stays a TGA, because its alpha is a tint mask rather than
     * transparency, and a texture shrunk by `uvScale` is resized back up, since a PNG can't hold the scale.
     */
    private decompileTexture(entry: TextureEntry): [string, Uint8Array] {
        const image = PixelCodec.bakeUvScale(PixelCodec.decodeTexture(entry), entry.uvScale);
        return entry.format === "tga" ? [Data.TgaExtension, PixelCodec.encodeTga(image)] : [Data.PngExtension, PixelCodec.encodePng(image)];
    }

    private parse(text: string): Registered {
        const registered: Registered = new Map();
        const quoted = String.raw`"(?:[^"\\]|\\.)*"`;
        const pattern = new RegExp(String.raw`^\s*\/?\S+\s+(\S+)\s+(${quoted})\s+(${quoted})\s*$`);
        for (const [lineIndex, line] of text.split(/\r?\n/).entries()) {
            const match = pattern.exec(line);
            if (!match) continue;
            try {
                const kind = match[1];
                const id = JSON.parse(match[2]) as string;
                const entry: unknown = JSON.parse(JSON.parse(match[3]) as string);
                if (!registered.has(kind)) registered.set(kind, new Map());
                registered.get(kind)!.set(id, entry);
            } catch (err) {
                console.warn(`  Warning: could not parse line ${lineIndex + 1}: ${(err as Error).message}`);
            }
        }
        return registered;
    }
}

await new DecompileMcfunction().execute();
