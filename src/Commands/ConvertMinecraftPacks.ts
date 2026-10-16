import fs from "fs";
import path from "path";
import SkipLog from "../Helpers/SkipLog.ts";
import BuildBlocksDefFromBehaviorPack from "../Steps/BuildBlocksDefFromBehaviorPack.ts";
import BuildBlocksDefFromResourcePack from "../Steps/BuildBlocksDefFromResourcePack.ts";
import BuildEntitiesDefFromResourcePack from "../Steps/BuildEntitiesDefFromResourcePack.ts";
import { type BlockDefinitions, type BlockEntry, type EntityDefinitions } from "../Types.ts";
import Utils from "../Utils.ts";
import Command from "./Command.ts";

export default class ConvertMinecraftPacks extends Command {
    private readonly rpDir: string;
    private readonly bpDir: string | null;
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
        this.rpDir = path.resolve(this.positional[0]);
        this.bpDir = hasBehaviorPack ? path.resolve(this.positional[1]) : null;
        this.outputDir = path.resolve(this.positional[hasBehaviorPack ? 2 : 1]);
        this.copyAllAssets = this.flags.has("--all-assets");
    }

    public async run(): Promise<void> {
        this.requirePath(this.rpDir, "Resource pack path");
        if (this.bpDir) this.requirePath(this.bpDir, "Behavior pack path");

        fs.mkdirSync(this.outputDir, { recursive: true });

        const skippedBlocks = new SkipLog();
        const skippedEntities = new SkipLog();
        const blocks = this.bpDir
            ? BuildBlocksDefFromBehaviorPack.buildBlocksFromBehaviorPack(this.bpDir, this.rpDir)
            : BuildBlocksDefFromResourcePack.buildBlocksFromResourcePack(this.rpDir, skippedBlocks);
        const entities = BuildEntitiesDefFromResourcePack.buildEntitiesFromResourcePack(this.rpDir, skippedEntities);

        this.writeDefinitions(blocks, entities);
        this.writeReport(skippedBlocks, skippedEntities);
        this.copyPackFiles(blocks, entities);

        console.log(`Done at ${Utils.now()}.`);
    }

    private writeDefinitions(blocks: BlockDefinitions, entities: EntityDefinitions): void {
        const defsDir = path.join(this.outputDir, "definitions");
        fs.mkdirSync(defsDir, { recursive: true });

        // Units are written with a single `texture` where every face matches
        Utils.normalizeUnitTextures(blocks);

        fs.writeFileSync(path.join(defsDir, "blocks.json"), JSON.stringify(blocks, null, 2));
        fs.writeFileSync(path.join(defsDir, "entities.json"), JSON.stringify(entities, null, 2));
    }

    private writeReport(skippedBlocks: SkipLog, skippedEntities: SkipLog): void {
        if (skippedBlocks.isEmpty && skippedEntities.isEmpty) return;

        const lines = [
            "# Extraction Report",
            "",
            `Generated: ${new Date().toISOString()}`,
            "",
            skippedBlocks.toMarkdown("Skipped Blocks"),
            skippedEntities.toMarkdown("Skipped Entities"),
        ];

        fs.writeFileSync(path.join(this.outputDir, "report.md"), lines.join("\n"));
    }

    private copyPackFiles(blocks: BlockDefinitions, entities: EntityDefinitions): void {
        if (this.copyAllAssets) {
            this.copyAllFiles("textures", /\.(png|tga)$/i);
            this.copyAllFiles("models", /\.json$/i);
            return;
        }

        const textureReferences = this.collectTextureReferences(blocks, entities);
        this.copyReferencedTextures(textureReferences);

        const geometryReferences = this.collectGeometryReferences(blocks, entities);
        this.copyReferencedGeometries(geometryReferences);
    }

    private collectTextureReferences(blocks: BlockDefinitions, entities: EntityDefinitions): Set<string> {
        const textures = new Set<string>();

        const addEntry = (entry: BlockEntry) => {
            if (entry.type === "model") return textures.add(entry.texture);
            const texture = Utils.unitTexture(entry);

            const faces = typeof texture === "string" ? [texture] : Object.values(texture ?? {});
            for (const faceTexture of faces) textures.add(faceTexture);
        };

        for (const block of Object.values(blocks)) {
            addEntry(block);
            for (const variant of block.variants ?? []) addEntry(variant.entry);
        }

        for (const entity of Object.values(entities)) {
            textures.add(entity.texture);
            for (const variant of entity.variants ?? []) textures.add(variant.entry.texture);
        }

        return textures;
    }

    private collectGeometryReferences(blocks: BlockDefinitions, entities: EntityDefinitions): Set<string> {
        const geometries = new Set<string>();

        for (const block of Object.values(blocks)) {
            if (block.type === "model") geometries.add(block.geometry);

            for (const variant of block.variants ?? []) {
                if (variant.entry.type === "model") geometries.add(variant.entry.geometry);
            }
        }
        for (const entity of Object.values(entities)) {
            geometries.add(entity.geometry);

            for (const variant of entity.variants ?? []) geometries.add(variant.entry.geometry);
        }

        return geometries;
    }

    private copyReferencedTextures(textureReferences: Set<string>): void {
        for (const textureRef of textureReferences) {
            // Try each extension, as texture paths drop the extension
            for (const ext of ["png", "tga", "json"]) {
                const fileName = `${textureRef}.${ext}`;

                const srcPath = path.join(this.rpDir, "textures", fileName);
                const destPath = path.join(this.outputDir, "textures", fileName);
                if (this.copyFile(srcPath, destPath)) break;
            }
        }
    }

    private copyReferencedGeometries(geometryReferences: Set<string>): void {
        const modelsDir = path.join(this.rpDir, "models");
        if (!fs.existsSync(modelsDir) || geometryReferences.size === 0) return;

        for (const srcPath of Utils.walkFiles(modelsDir, (name) => name.endsWith(".json"))) {
            try {
                if (!this.isGeometryReferenced(srcPath, geometryReferences)) continue;

                const destPath = path.join(this.outputDir, "models", path.relative(modelsDir, srcPath));
                this.copyFile(srcPath, destPath);
            } catch {
                // Not a readable geometry file; skip it
            }
        }
    }

    private isGeometryReferenced(filePath: string, geometryReferences: Set<string>): boolean {
        const geoFile = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        const fileGeometries = new Set<string>();

        // Old format: top-level "geometry.<id>" or "geometry.<id>:<parent>" keys
        for (const key of Object.keys(geoFile)) {
            if (key.startsWith("geometry.")) fileGeometries.add(key.split(":")[0]);
        }

        // New format: "minecraft:geometry.<id>" references in the "minecraft:geometry" array
        const geometryList = geoFile["minecraft:geometry"];
        if (Array.isArray(geometryList)) {
            for (const geo of geometryList) {
                const identifier = geo.description?.identifier;
                if (identifier) fileGeometries.add(identifier.replace(/^minecraft:/, ""));
            }
        }

        return [...geometryReferences].some((ref) => fileGeometries.has(ref));
    }

    private copyAllFiles(subdir: string, pattern: RegExp): void {
        const srcRoot = path.join(this.rpDir, subdir);
        if (!fs.existsSync(srcRoot)) return;

        for (const srcPath of Utils.walkFiles(srcRoot, (name) => pattern.test(name))) {
            const destPath = path.join(this.outputDir, subdir, path.relative(srcRoot, srcPath));
            this.copyFile(srcPath, destPath);
        }
    }

    private copyFile(src: string, dest: string): boolean {
        if (!fs.existsSync(src)) return false;
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
        return true;
    }
}

await new ConvertMinecraftPacks().run();
