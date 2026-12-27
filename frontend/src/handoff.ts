/** Bir ekranda yazılan isteği sohbet ekranına taşır (resimler adres satırına sığmaz). */
import type { Draft } from "@/src/Composer";

type Handoff = { projectId: string; draft: Draft; send: boolean };

let waiting: Handoff | null = null;

export const handoff = {
  put(h: Handoff) {
    waiting = h;
  },
  take(projectId: string): Handoff | null {
    if (waiting?.projectId !== projectId) return null;
    const h = waiting;
    waiting = null;
    return h;
  },
};
