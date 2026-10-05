import { type Vec3 } from "../SilverPack/Types.ts";

/** Component-wise arithmetic on `Vec3` tuples; every result is a new tuple */
export default class VecMath {
    public static add(a: Vec3, b: Vec3): Vec3 {
        return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    }

    public static sub(a: Vec3, b: Vec3): Vec3 {
        return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    }

    public static scale(v: Vec3, s: number): Vec3 {
        return [v[0] * s, v[1] * s, v[2] * s];
    }

    public static map(v: Vec3, fn: (n: number) => number): Vec3 {
        return [fn(v[0]), fn(v[1]), fn(v[2])];
    }

    public static isZero(v: Vec3): boolean {
        return v[0] === 0 && v[1] === 0 && v[2] === 0;
    }
}
