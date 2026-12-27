/** Cevaplardaki basit biçimleri gösterir: başlık, madde, kalın, satır içi kod, kod bloğu. */
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { theme } from "@/src/theme";

function Inline({ text }: { text: string }) {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((p, i) => {
    if (/^\*\*.+\*\*$/.test(p)) return <Text key={i} style={s.bold}>{p.slice(2, -2)}</Text>;
    if (/^`.+`$/.test(p)) return <Text key={i} style={s.code}>{p.slice(1, -1)}</Text>;
    return p;
  });
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.trim().split(/(```[^\n]*\n[\s\S]*?(?:```|$))/g);
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((block, b) => {
        if (block.startsWith("```")) {
          return (
            <ScrollView key={b} horizontal style={s.pre} contentContainerStyle={{ padding: 14 }}>
              <Text selectable style={s.preText}>{block.replace(/^```[^\n]*\n/, "").replace(/\n?```$/, "")}</Text>
            </ScrollView>
          );
        }
        return block.split("\n").filter((l) => l.trim()).map((line, i) => {
          const key = `${b}-${i}`;
          const head = line.match(/^\s*#{1,6}\s+(.*)$/);
          if (head) return <Text key={key} selectable style={s.head}><Inline text={head[1].replace(/\*\*/g, "")} /></Text>;
          const item = line.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/);
          if (item) {
            return (
              <View key={key} style={[s.item, { paddingLeft: Math.min(item[1].length, 6) * 5 }]}>
                <Text style={s.dot}>{/\d/.test(item[2]) ? item[2].replace(")", ".") : "•"}</Text>
                <Text selectable style={[s.p, { flex: 1 }]}><Inline text={item[3]} /></Text>
              </View>
            );
          }
          if (/^\s*([-*_])\1{2,}\s*$/.test(line)) return null;
          return <Text key={key} selectable style={s.p}><Inline text={line} /></Text>;
        });
      })}
    </View>
  );
}

const s = StyleSheet.create({
  p: { color: theme.color.text, fontFamily: theme.font.body, fontSize: 16, lineHeight: 25 },
  bold: { fontFamily: theme.font.strong },
  code: { fontFamily: theme.font.code, fontSize: 14, color: "#FFB58F" },
  head: { color: theme.color.text, fontFamily: theme.font.title, fontSize: 18, lineHeight: 25, marginTop: 6 },
  item: { flexDirection: "row", gap: 8 },
  dot: { color: theme.color.textDim, fontFamily: theme.font.medium, fontSize: 16, lineHeight: 25, minWidth: 14 },
  pre: { backgroundColor: theme.color.surface2, borderRadius: theme.radius.md, flexGrow: 0 },
  preText: { color: theme.color.text, fontFamily: theme.font.code, fontSize: 13, lineHeight: 20 },
});
