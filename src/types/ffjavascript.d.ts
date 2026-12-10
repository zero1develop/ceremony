declare module "ffjavascript" {
  export function buildBn128(singleThread?: boolean): Promise<unknown>;
  export function buildBls12381(singleThread?: boolean): Promise<unknown>;
}
