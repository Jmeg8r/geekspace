// WHAT: says whether a picture can really be drawn, by drawing it in a locked hidden window.
// WHY: a file can look like a picture and hold nothing to draw. Electron's main-process check
// knows only PNG and JPEG, and drawing there could freeze the app; a sandboxed window cannot.
const TYPES = ["png", "jpeg", "gif", "webp"];
const TIMEOUT_MS = 10_000;

export function createImageDecoder({ BrowserWindow, session, timeoutMs = TIMEOUT_MS }) {
  const windows = new WeakSet();
  let locked;

  function lockedSession() {
    if (locked) return locked;
    const ses = session.fromPartition("gs-image"); // no "persist:", so it lives in memory
    ses.webRequest.onBeforeRequest((_details, callback) => callback({ cancel: true }));
    ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ses.setPermissionCheckHandler(() => false);
    locked = ses;
    return ses;
  }

  async function canDecode(type, bytes) {
    if (!TYPES.includes(type)) return false;
    let win;
    let timer;
    try {
      win = new BrowserWindow({
        show: false,
        webPreferences: { session: lockedSession(), sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      windows.add(win);
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      const stopped = new Promise((resolve) => {
        win.webContents.on("render-process-gone", () => resolve(false));
        timer = setTimeout(() => resolve(false), timeoutMs);
      });
      const drawn = (async () => {
        await win.loadURL("about:blank");
        // Base64 holds only letters, digits, "+", "/" and "=", so it cannot end the string.
        return win.webContents.executeJavaScript(
          `createImageBitmap(new Blob([Uint8Array.from(atob("${bytes.toString("base64")}"), (c) => c.charCodeAt(0))], { type: "image/${type}" })).then((b) => b.width > 0, () => false)`
        );
      })();
      return (await Promise.race([drawn, stopped])) === true;
    } catch (err) {
      // The caller keeps the picture's name and warns, so a failure here is an answer: no.
      console.warn(`export: a picture could not be checked (${err?.name ?? "Error"})`);
      return false;
    } finally {
      clearTimeout(timer);
      if (win && !win.isDestroyed()) win.destroy();
    }
  }

  return { canDecode, isDecoderWindow: (window) => windows.has(window) };
}
