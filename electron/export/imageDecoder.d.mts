// WHAT: types for the picture checker.
export function createImageDecoder(deps: { BrowserWindow: unknown; session: unknown; timeoutMs?: number }): {
  canDecode(type: string, bytes: Buffer): Promise<boolean>;
  isDecoderWindow(window: object): boolean;
};
