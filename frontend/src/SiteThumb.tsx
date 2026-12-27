/** Projenin sitesini küçük ve dokunulmaz bir pencerede gösterir. */
import { useMemo } from "react";
import { View } from "react-native";

import { SiteFrame } from "@/src/SiteFrame";
import { siteImages, type Asset } from "@/src/api";
import { buildPage, needsBuild, pagesOf, type SiteFile } from "@/src/preview";

export function canPreview(files: SiteFile[]): boolean {
  const page = pagesOf(files)[0];
  return !!page && !needsBuild(files, page);
}

export function SiteThumb({ files, images, height }: { files: SiteFile[]; images: Asset[]; height: number }) {
  const html = useMemo(() => buildPage(files, pagesOf(files)[0], false, siteImages(images)), [files, images]);
  return (
    <View style={{ height, overflow: "hidden", backgroundColor: "#fff", pointerEvents: "none" }} importantForAccessibility="no-hide-descendants" aria-hidden>
      <SiteFrame html={html} still />
    </View>
  );
}
