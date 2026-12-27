import { createElement, useEffect, useRef } from "react";

import { parseMessage, type FrameMessage } from "@/src/preview";

export function SiteFrame({
  html, onMessage, still,
}: { html: string; onMessage?: (m: FrameMessage) => void; still?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const m = parseMessage(e.data);
      if (m) onMessage?.(m);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [onMessage]);
  return createElement("iframe", {
    ref, srcDoc: html, sandbox: "allow-scripts allow-forms allow-modals", title: "Önizleme", "data-testid": "site-frame",
    style: { border: 0, width: "100%", height: "100%", background: "#fff", pointerEvents: still ? "none" : "auto" },
  });
}
