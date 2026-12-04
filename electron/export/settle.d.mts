// WHAT: types for the save-first request to the app window.
export interface SettleRequest { requestId: string; documentIds: string[] }
export function documentsToSettle(source: { kind: string; id: string }, query: (name: string, args: { meetingId?: string; pageId?: string }) => Promise<{ pageId?: string; meetingId?: string } | null>): Promise<string[]>;
export function createSettleBridge(deps: { send: (request: SettleRequest) => void; timeoutMs: number }): {
  request(documentIds: string[]): Promise<string | null>;
  answer(reply: { requestId: string; problem: string | null }): void;
};
