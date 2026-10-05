import fs from "fs";
import path from "path";
import Data from "../Data.ts";
import {
    type PackFile,
    type VanillaBehaviorBlockFile,
    type VanillaClientEntityFile,
    type VanillaResourceBlocksFile,
    type VanillaTerrainData,
    type VanillaTerrainEntry,
} from "./Types.ts";
import Utils from "../Utils.ts";
import GeometryFile from "../Geometry/GeometryFile.ts";

export default class VanillaPack {
    public readonly resourcePackDir: string;
    public readonly behaviorPackDir: string | null;
    private readonly terrainData: VanillaTerrainData;

    private constructor(rpDir: string, bpDir: string | null) {
        this.resourcePackDir = rpDir;
        this.behaviorPackDir = bpDir;

        this.terrainData = this.readTerrainTextureData();
    }

    public static load(rpDir: string, bpDir: string | null): VanillaPack {
        return new VanillaPack(rpDir, bpDir);
    }

    // #region Read

    /**
     * The resource pack's blocks.json. Its textures are names looked up in terrain_texture.json,
     * so a pack missing either file is an error.
     */
    public readResourcePackBlocks(): VanillaResourceBlocksFile {
        const blocksPath = this.requireResourcePackFile(Data.VanillaBlocksFile);
        this.requireResourcePackFile(Data.VanillaTerrainTextureFile);
        return Utils.readJsonc<VanillaResourceBlocksFile>(blocksPath);
    }

    /** The block files of the behavior pack; a file that cannot be parsed is warned about and left out */
    public readBehaviorPackBlocks(): VanillaBehaviorBlockFile[] {
        if (!this.behaviorPackDir) return [];
        const blocksDir = path.join(this.behaviorPackDir, Data.VanillaBlocksDir);
        return fs.existsSync(blocksDir) ? Utils.readJsonFilesInDir<VanillaBehaviorBlockFile>(blocksDir, "block") : [];
    }

    /** The client entity files of the resource pack; a file that cannot be parsed is warned about and left out */
    public readResourcePackEntities(): VanillaClientEntityFile[] {
        const entityDir = this.requireResourcePackFile(Data.VanillaEntityDir);
        return Utils.readJsonFilesInDir<VanillaClientEntityFile>(entityDir, "entity");
    }

    /** The `texture_data` of terrain_texture.json, or nothing when the pack has no such file */
    private readTerrainTextureData(): VanillaTerrainData {
        const terrainPath = this.resolveResourcePackPath(Data.VanillaTerrainTextureFile);

        if (!fs.existsSync(terrainPath)) return {};
        return Utils.readJsonc<{ texture_data?: VanillaTerrainData }>(terrainPath).texture_data ?? {};
    }

    /** The full path of a file or folder in the resource pack; throws when it doesn't exist */
    private requireResourcePackFile(relativePath: string): string {
        const fullPath = this.resolveResourcePackPath(relativePath);
        if (!fs.existsSync(fullPath)) throw new Error(`Not found: ${fullPath}`);
        return fullPath;
    }

    //#endregion

    /** A terrain texture's path without its extension, or undefined when the terrain file does not list it */
    public resolveTerrainTexturePath(name: string): string | undefined {
        const entry = this.terrainData[name];
        const texture = (entry ? this.getTerrainEntryPath(entry) : undefined)?.replace(Data.TextureExtensionPattern, "");
        return texture === "" ? undefined : texture;
    }

    public resolveResourcePackPath(...segments: string[]): string {
        return path.join(this.resourcePackDir, ...segments);
    }

    /** Files under a resource pack folder that pass `include`, with their paths relative to the pack */
    public listResourcePackFiles(subdir: string, include: (fileName: string) => boolean): PackFile[] {
        const root = this.resolveResourcePackPath(subdir);
        if (!fs.existsSync(root)) return [];
        return Utils.walkFiles(root, include).map((src) => ({ src, rel: path.relative(this.resourcePackDir, src) }));
    }

    /**
     * Model files that declare at least one of the given geometries, and which of the geometries they declare;
     * unreadable files are warned about and left out
     */
    public findModelFilesDeclaring(geometryRefs: Set<string>): { files: PackFile[]; declared: Set<string> } {
        const files: PackFile[] = [];
        const declared = new Set<string>();
        if (geometryRefs.size === 0) return { files, declared };

        for (const model of this.listResourcePackFiles(Data.SilverpackModelsDir, (name) => name.endsWith(Data.JsonExtension))) {
            const matches = [...GeometryFile.getIdentifiers(model.src)].filter((id) => geometryRefs.has(id));
            if (matches.length === 0) continue;
            files.push(model);
            for (const id of matches) declared.add(id);
        }
        return { files, declared };
    }

    /** The texture path a terrain_texture.json entry points at: its `textures`, or the first of a list */
    private getTerrainEntryPath(entry: VanillaTerrainEntry): string | undefined {
        const tex = Array.isArray(entry.textures) ? entry.textures[0] : entry.textures;
        if (typeof tex === "string") return tex;
        return typeof tex?.path === "string" ? tex.path : undefined;
    }
}
