// WHAT: Preload bridge — a small, typed-ish surface the renderer can trust.
// WHY: contextIsolation stays on; only specific IPC channels are reachable.
const { contextBridge, ipcRenderer } = require("electron");

const invoke = (channel, args) => ipcRenderer.invoke(channel, args);

const api = {
  isElectron: true,
  platform: process.platform,
  docs: {
    quickLook: (url, name) => invoke("gs:docs:quickLook", { url, name }),
  },
  // Share (electron/export/): a page names a document and a format; it never names a file.
  exports: {
    save: ({ kind, id, format, title, knowledge, screens }) => invoke("gs:export:save", { kind, id, format, title, knowledge, screens }),
    reveal: ({ exportId }) => invoke("gs:export:reveal", { exportId }),
    share: ({ exportId }) => invoke("gs:export:share", { exportId }),
    // Before ARCHITECT exports, main asks the window to save what is on screen.
    onSettle: (cb) => {
      const listener = (_event, { requestId, documentIds }) => cb({ requestId, documentIds });
      ipcRenderer.on("gs:export:settle", listener);
      return () => ipcRenderer.removeListener("gs:export:settle", listener);
    },
    settled: ({ requestId, problem }) => invoke("gs:export:settled", { requestId, problem }),
  },
  agent: {
    status: () => invoke("gs:agent:status"),
    chat: (message, mode) => invoke("gs:agent:chat", { message, mode }),
    reset: () => invoke("gs:agent:reset"),
    onEvent: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("gs:agent:event", listener);
      return () => ipcRenderer.removeListener("gs:agent:event", listener);
    },
  },
  knowledge: {
    search: (query, limit) => invoke("gs:knowledge:search", { query, limit }),
    answer: (question) => invoke("gs:knowledge:answer", { question }),
    openExternal: (url) => invoke("gs:openExternal", { url }),
  },
  reader: {
    listFeeds: () => invoke("gs:reader:listFeeds"),
    recentItems: (limit, since, category) =>
      invoke("gs:reader:recentItems", { limit, since, category }),
    searchItems: (query, limit) => invoke("gs:reader:searchItems", { query, limit }),
    markProcessed: (itemIds, consumer) =>
      invoke("gs:reader:markProcessed", { itemIds, consumer }),
    addFeed: (url, category) => invoke("gs:reader:addFeed", { url, category }),
    removeFeed: (url) => invoke("gs:reader:removeFeed", { url }),
    pollFeeds: (categories) => invoke("gs:reader:pollFeeds", { categories }),
    openExternal: (url) => invoke("gs:openExternal", { url }),
  },
  meetings: {
    tools: () => invoke("gs:meeting:tools"),
    ollama: (url) => invoke("gs:meeting:ollama", { url }),
    askMic: () => invoke("gs:meeting:askMic"),
    ensureModel: () => invoke("gs:meeting:ensureModel"),
    process: (payload) => invoke("gs:meeting:process", payload),
    summarize: (payload) => invoke("gs:meeting:summarize", payload),
    onProgress: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("gs:meeting:progress", listener);
      return () => ipcRenderer.removeListener("gs:meeting:progress", listener);
    },
  },
  // Quit guard handshake (electron/main.mjs): report recording state, answer save requests.
  recorder: {
    setActive: (active) => invoke("gs:recorder:setActive", { active: active === true }),
    onSaveRequest: (cb) => {
      const listener = () => cb();
      ipcRenderer.on("gs:recorder:saveRequest", listener);
      return () => ipcRenderer.removeListener("gs:recorder:saveRequest", listener);
    },
    saveDone: (ok, error) => invoke("gs:recorder:saveDone", { ok: ok === true, error }),
  },
  // Day Recorder controls (plan PR 3d-1). Each is a saved settings change; capture follows.
  // The rest of the spec's namespace lands with its feature: notices in PR 4, images, drafts,
  // undo and the API key in PR 6.
  dayRecorder: {
    status: () => invoke("gs:dayRecorder:status"),
    setEnabled: (enabled) => invoke("gs:dayRecorder:setEnabled", { enabled }),
    pause: () => invoke("gs:dayRecorder:pause"),
    resume: () => invoke("gs:dayRecorder:resume"),
    // The call notice's answers (plan PR 4b): each names the call it answers.
    noticeGiven: (callId) => invoke("gs:dayRecorder:noticeGiven", { callId }),
    noticeDeclined: (callId) => invoke("gs:dayRecorder:noticeDeclined", { callId }),
    extendNotice: (callId) => invoke("gs:dayRecorder:extendNotice", { callId }),
    dismissCallWarning: () => invoke("gs:dayRecorder:dismissCallWarning"),
    callPrompt: () => invoke("gs:dayRecorder:callPrompt"),
    onEvent: (cb) => {
      const listener = (_event, data) => cb(data);
      ipcRenderer.on("gs:dayRecorder:event", listener);
      return () => ipcRenderer.removeListener("gs:dayRecorder:event", listener);
    },
  },
  // The Day Recorder assistant's API key (plan PR 6a, spec F4): write-only. A page can set or
  // clear it, or ask whether one is saved; nothing returns the key.
  assistant: {
    setApiKey: (key) => invoke("gs:assistant:setApiKey", { key }),
    clearApiKey: () => invoke("gs:assistant:clearApiKey"),
    hasApiKey: () => invoke("gs:assistant:hasApiKey"),
    // Spec R9: one screenshot's image goes to Claude only when James asks, by its id.
    requestImage: (screenshotId) => invoke("gs:assistant:requestImage", { screenshotId }),
    // Spec R13: the end-of-day summary of one local day, when James asks for it.
    summarize: (day, from, to) => invoke("gs:assistant:summarize", { day, from, to }),
  },
  // Linear drafts (plan PR 6b, spec R12): the key is write-only as the assistant's is, and a
  // draft is sent only by approving it, by id.
  linear: {
    setApiKey: (key) => invoke("gs:linear:setApiKey", { key }),
    clearApiKey: () => invoke("gs:linear:clearApiKey"),
    hasApiKey: () => invoke("gs:linear:hasApiKey"),
    approve: (draftId) => invoke("gs:linear:approve", { draftId }),
  },
  chrome: {
    setOverlay: (color, symbolColor) => invoke("gs:chrome:setOverlay", { color, symbolColor }),
  },
};

// WHY: the renderer's integrationsAvailable() (src/lib/integrations.ts) keys
// off this property's mere presence, so omitting it on non-mac hides every
// Calendar/Mail surface (Settings "macOS integrations" section, the Home Mail
// widget, the calendar sync loop, "Open in Calendar" buttons) with zero
// renderer changes. A future Windows Calendar/Mail provider ships by exposing
// this same six-method shape here.
if (process.platform === "darwin") {
  api.integrations = {
    isRunning: (name) => invoke("gs:isRunning", { name }),
    openApp: (name) => invoke("gs:openApp", { name }),
    listCalendars: () => invoke("gs:listCalendars"),
    fetchCalendarEvents: (start, end, names) =>
      invoke("gs:fetchCalendarEvents", { start, end, names }),
    fetchInbox: (limit) => invoke("gs:fetchInbox", { limit }),
    openMessage: (messageId) => invoke("gs:openMessage", { messageId }),
  };
}

contextBridge.exposeInMainWorld("geekspace", api);
