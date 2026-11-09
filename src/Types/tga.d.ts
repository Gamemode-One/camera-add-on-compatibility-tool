declare module "tga" {
    export default class TGA {
        public constructor(buffer: Buffer, options?: { dontFixAlpha?: boolean });
        /** A 32-bit TGA file's contents from RGBA bytes; `dontFlipY` writes the top row first */
        public static createTgaBuffer(width: number, height: number, pixels: Uint8Array, dontFlipY?: boolean): Buffer;
        public readonly width: number;
        public readonly height: number;
        public readonly pixels: Uint8Array;
    }
}
