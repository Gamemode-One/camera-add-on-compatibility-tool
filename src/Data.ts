import path from "path";
import { fileURLToPath } from "url";

export const BLOB_BUILDER_DIR = path.resolve(fileURLToPath(import.meta.url), "../../..");
export const PROJECT_ROOT = path.resolve(BLOB_BUILDER_DIR, "..");
export const VANILLA_RP_DIR = path.join(PROJECT_ROOT, "vanilla/resource_pack");
export const BP_BLOB_DIR = path.resolve(BLOB_BUILDER_DIR, "../BP/scripts/Blobs");
