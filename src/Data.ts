import path from "path";
import { fileURLToPath } from "url";

export default class Data {
    public static readonly blobBuilderDir = path.resolve(fileURLToPath(import.meta.url), "../../..");
}
