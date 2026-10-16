declare module "tga" {
    export default class TGA {
        public constructor(buffer: Buffer, options?: { dontFixAlpha?: boolean });
        public readonly width: number;
        public readonly height: number;
        public readonly pixels: Uint8Array;
    }
}
