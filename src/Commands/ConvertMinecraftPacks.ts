import fs from "fs";
import path from "path";
import BehaviorBlockBuilder from "../Vanilla/BehaviorBlockBuilder.ts";
import ResourceBlockBuilder from "../Vanilla/ResourceBlockBuilder.ts";
import EntityBuilder from "../Vanilla/EntityBuilder.ts";
import Definitions from "../SilverPack/Definitions.ts";
import type { SilverPackConfig } from "../SilverPack/Types.ts";
import Command from "./Command.ts";
import VanillaPack from "../Vanilla/VanillaPack.ts";
import Data from "../Data.ts";
import Utils from "../Utils.ts";

export default class ConvertMinecraftPacks extends Command {
    private readonly resourcePackDir: string;
    private readonly behaviorPackDir: string | null;
    private readonly outputDir: string;
    private readonly copyAllAssets: boolean;

    public constructor() {
        super({
            usage: [
                "Usage: npm run convert-minecraft-pack <resource-pack-path> [behavior-pack-path] <output-path> [--all-assets]",
                "  resource-pack-path:  Path to the resource pack",
                "  behavior-pack-path:  (Optional) Path to the behavior pack",
                "  output-path:         Output directory for silverpack",
                "  --all-assets:      Copy every texture and model in the pack, not just those referenced",
            ],
            minPositional: 2,
            flags: ["--all-assets"],
        });

        const hasBehaviorPack = this.positional.length > 2;
        this.resourcePackDir = path.resolve(this.positional[0]);
        this.behaviorPackDir = hasBehaviorPack ? path.resolve(this.positional[1]) : null;
        this.outputDir = path.resolve(this.positional[hasBehaviorPack ? 2 : 1]);
        this.copyAllAssets = this.flags.has("--all-assets");
    }

    protected async run(): Promise<void> {
        this.requirePath(this.resourcePackDir, "Resource pack");
        if (this.behaviorPackDir) this.requirePath(this.behaviorPackDir, "Behavior pack");

        console.log(`Resource pack: ${Utils.displayPath(this.resourcePackDir)}`);
        console.log(
            `Behavior pack: ${this.behaviorPackDir ? Utils.displayPath(this.behaviorPackDir) : "none — blocks come from blocks.json"}`
        );

        const pack = VanillaPack.load(this.resourcePackDir, this.behaviorPackDir);
        fs.mkdirSync(this.outputDir, { recursive: true });

        const blocks = pack.behaviorPackDir ? new BehaviorBlockBuilder(pack).build() : new ResourceBlockBuilder(pack).build();
        const entities = new EntityBuilder(pack).build();

        const definitions = new Definitions(blocks, entities);
        definitions.write(this.outputDir);
        const defsDir = path.join(this.outputDir, Data.SilverpackDefinitionsDir);
        console.log(`Wrote definitions to ${Utils.displayPath(defsDir)} (${Data.SilverpackBlocksFile}, ${Data.SilverpackEntitiesFile})`);

        this.writeConfig();
        this.copyPackFiles(pack, definitions);
    }

    /** Writes the config a converted pack starts with, unless the output already has one, whose settings are kept */
    private writeConfig(): void {
        const configPath = path.join(this.outputDir, Data.SilverpackConfigFile);
        if (fs.existsSync(configPath)) {
            console.log(`Kept existing ${Utils.displayPath(configPath)}`);
            return;
        }

        const config: SilverPackConfig = { optimizeUVs: true, reduceColors: true, downscale: [] };
        this.writeFile(configPath, `${JSON.stringify(config, null, 4)}\n`);
        console.log(`Wrote ${Utils.displayPath(configPath)}`);
    }

    private copyPackFiles(pack: VanillaPack, definitions: Definitions): void {
        if (this.copyAllAssets) {
            console.log("Copying all assets (--all-assets)");
            const textureCount = this.copyAllFiles(pack, Data.SilverpackTexturesDir, (name) => Data.TextureExtensionPattern.test(name));
            console.log(`  Textures: ${textureCount.toLocaleString()} files`);
            const modelCount = this.copyAllFiles(pack, Data.SilverpackModelsDir, (name) => name.toLowerCase().endsWith(Data.JsonExtension));
            console.log(`  Models: ${modelCount.toLocaleString()} files`);
            return;
        }

        console.log("Copying referenced assets");
        this.copyReferencedTextures(pack, definitions.referencedTextures());
        this.copyReferencedGeometries(pack, definitions.referencedGeometries());
    }

    private copyReferencedTextures(pack: VanillaPack, textureReferences: Set<string>): void {
        const missing: string[] = [];
        for (const textureRef of textureReferences) {
            // Try each extension, as texture paths drop the extension
            const copied = Data.ReferencedTextureExtensions.some((ext) => {
                const fileName = `${textureRef}.${ext}`;
                return this.copyFile(pack.resolveResourcePackPath(fileName), path.join(this.outputDir, fileName));
            });
            if (!copied) missing.push(textureRef);
        }

        const copiedCount = textureReferences.size - missing.length;
        console.log(`  Textures: ${copiedCount.toLocaleString()} of ${textureReferences.size.toLocaleString()} referenced`);
        for (const textureRef of missing) console.warn(`    Warning: texture "${textureRef}" not found in resource pack`);
    }

    private copyReferencedGeometries(pack: VanillaPack, geometryReferences: Set<string>): void {
        const { files, declared } = pack.findModelFilesDeclaring(geometryReferences);
        for (const { src, rel } of files) this.copyFile(src, path.join(this.outputDir, rel));

        console.log(
            `  Models: ${files.length.toLocaleString()} files declaring ${declared.size.toLocaleString()} of ${geometryReferences.size.toLocaleString()} referenced geometries`
        );
        for (const id of geometryReferences) {
            if (!declared.has(id)) console.warn(`    Warning: geometry "${id}" not declared in any model file`);
        }
    }

    /** Copies every file under a resource pack folder that passes `include`; returns how many were copied */
    private copyAllFiles(pack: VanillaPack, subdir: string, include: (fileName: string) => boolean): number {
        const files = pack.listResourcePackFiles(subdir, include);
        for (const { src, rel } of files) this.copyFile(src, path.join(this.outputDir, rel));
        return files.length;
    }

    private copyFile(src: string, dest: string): boolean {
        if (!fs.existsSync(src)) return false;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        return true;
    }
}

await new ConvertMinecraftPacks().execute();
