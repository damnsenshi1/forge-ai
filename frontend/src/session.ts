/** Oturum: sunucu adresi + giriş anahtarı. Anahtar telefonun güvenli kasasında. */
import { useSyncExternalStore } from "react";

import { storage } from "@/src/utils/storage";

const TOKEN = "forge_token";
const SERVER = "forge_server";

type Session = { ready: boolean; token: string | null; server: string };

let state: Session = { ready: false, token: null, server: cleanServer(process.env.EXPO_PUBLIC_BACKEND_URL ?? "") };
const listeners = new Set<() => void>();

function set(next: Partial<Session>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function cleanServer(raw: string): string {
  let s = raw.trim().replace(/\/+$/, "").replace(/\/api$/, "");
  if (s && !/^https?:\/\//i.test(s)) s = `https://${s}`;
  return s;
}

export const session = {
  get: () => state,
  async restore() {
    const [token, server] = await Promise.all([
      storage.secureGet(TOKEN, null),
      storage.getItem(SERVER, null),
    ]);
    set({ ready: true, token: token || null, server: server || state.server });
  },
  async setServer(raw: string) {
    const server = cleanServer(raw);
    set({ server });
    await storage.setItem(SERVER, server);
  },
  async signIn(token: string) {
    await storage.secureSet(TOKEN, token);
    set({ token });
  },
  async clear() {
    await storage.secureRemove(TOKEN);
    set({ token: null });
  },
};

export function useSession(): Session {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    session.get,
    session.get,
  );
}
