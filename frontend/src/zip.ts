import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Linking, Platform } from "react-native";

import { api } from "@/src/api";
import { t } from "@/src/i18n";
import { SERVER } from "@/src/session";

/** Telefonun tarayıcısı indirir; dosya İndirilenler'e düşer. */
export async function downloadZip(projectId: string) {
  const link = await api.zipLink(projectId);
  await Linking.openURL(SERVER + link.path);
}

export async function shareZip(projectId: string) {
  if (Platform.OS === "web") return downloadZip(projectId);
  if (!(await Sharing.isAvailableAsync())) throw new Error(t("zip.noShare"));
  const link = await api.zipLink(projectId);
  const file = await File.downloadFileAsync(SERVER + link.path, new File(Paths.cache, link.name), { idempotent: true });
  await Sharing.shareAsync(file.uri, { mimeType: "application/zip", dialogTitle: link.name });
}
