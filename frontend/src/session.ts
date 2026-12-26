/** Oturum: giriş anahtarı telefonun güvenli kasasında saklanır. */
import { useSyncExternalStore } from "react";

import { storage } from "@/src/utils/storage";

const TOKEN = "forge_token";

/** Sunucu adresi uygulamanın içindedir; kullanıcıya sorulmaz. */
export const SERVER = (process.env.EXPO_PUBLIC_BACKEND_URL || "https://forge-ai-j87y.onrender.com").replace(/\/+$/, "");

type Session = { ready: boolean; token: string | null };

let state: Session = { ready: false, token: null };
const listeners = new Set<() => void>();

function set(next: Partial<Session>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const session = {
  get: () => state,
  async restore() {
    const token = await storage.secureGet(TOKEN, null);
    set({ ready: true, token: token || null });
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
