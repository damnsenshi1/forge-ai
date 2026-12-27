/** Bildirimler: cevap hazır olunca sunucu Firebase üzerinden haber verir. */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { api } from "@/src/api";
import { t } from "@/src/i18n";
import { storage } from "@/src/utils/storage";

const OFF = "forge_push_off";
const supported = Platform.OS === "android";

let token: string | null = null;
let openProject: string | null = null;

/** Ekranda açık olan sohbet; onun bildirimi gösterilmez. */
export const setOpenProject = (id: string | null) => {
  openProject = id;
};

if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const show = !openProject || projectOf(n) !== openProject;
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

function projectOf(n: Notifications.Notification): string | null {
  const data = (n.request.content.data ?? {}) as Record<string, unknown>;
  const remote = (n.request.trigger as any)?.remoteMessage?.data ?? {};
  const id = data.project_id ?? remote.project_id;
  return typeof id === "string" && id ? id : null;
}

/** İzni sorar. Android 13 ve sonrası, kanal önceden kurulmazsa izin penceresini göstermez. */
async function permit(ask: boolean): Promise<boolean> {
  await Notifications.setNotificationChannelAsync("cevap", {
    name: t("push.channel"), importance: Notifications.AndroidImportance.HIGH, lightColor: "#FF6B2C",
  });
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && ask && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
  return p.granted;
}

async function register(): Promise<void> {
  const next = String((await Notifications.getDevicePushTokenAsync()).data);
  await api.addPush(next);
  token = next;
}

export const push = {
  supported,

  /** İzin varsa sessizce kaydeder; `ask` ise gerekirse izin de ister. Üretimi hiç engellemez. */
  async sync(ask: boolean): Promise<void> {
    if (!supported || (await storage.getItem(OFF, false))) return;
    try {
      if (await permit(ask)) await register();
    } catch (e) {
      console.warn("bildirim kaydı olmadı", e);
    }
  },

  async isOn(): Promise<boolean> {
    if (!supported || (await storage.getItem(OFF, false))) return false;
    return (await Notifications.getPermissionsAsync()).granted;
  },

  /** Ayarlardaki düğme. Olmazsa nedenini söyleyen bir hata verir. */
  async turnOn(): Promise<void> {
    if (!(await permit(true))) throw new Error(t("push.denied"));
    try {
      await register();
    } catch (e) {
      console.warn(e);
      throw new Error(t("push.failed"));
    }
    await storage.setItem(OFF, false);
  },

  async turnOff(): Promise<void> {
    await storage.setItem(OFF, true);
    await push.forget();
  },

  /** Çıkışta bu telefon hesaptan ayrılır. */
  async forget(): Promise<void> {
    if (!supported) return;
    try {
      token ??= String((await Notifications.getDevicePushTokenAsync()).data);
      await api.removePush(token);
    } catch {}
    token = null;
  },
};

/** Bildirime dokununca ilgili sohbeti açar; uygulama kapalıyken dokunulmuşsa da çalışır. */
export function listenTaps(open: (projectId: string) => void): () => void {
  if (!supported) return () => {};
  let last = "";
  const handle = (r: Notifications.NotificationResponse | null) => {
    if (!r) return;
    const id = projectOf(r.notification);
    const key = `${r.notification.request.identifier}-${id}`;
    if (!id || key === last) return;
    last = key;
    Notifications.clearLastNotificationResponse();
    open(id);
  };
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  handle(Notifications.getLastNotificationResponse());
  return () => sub.remove();
}
