/** Forge tasarım değerleri: soğuk çelik yüzeyler, tek sıcak renk kor turuncusu. */
export const theme = {
  color: {
    surface: "#10141A",
    surface2: "#181D25",
    surface3: "#212833",
    surface4: "#2C3542",
    text: "#F2F4F7",
    textDim: "#A8B2C0",
    textFaint: "#7D8898",
    brand: "#FF6B2C",
    brandSoft: "#33211B",
    onBrand: "#1C0C04",
    success: "#4CC38A",
    error: "#FF7A7A",
    errorSoft: "#301C20",
    danger: "#D93D42",
    border: "#262E39",
    borderStrong: "#36404E",
    divider: "#222933",
  },
  /** Yalnız ana düğmede kullanılır. */
  ember: ["#FF5A1F", "#FFA32B"] as const,
  space: { xs: 4, sm: 8, md: 12, lg: 16, page: 20, xl: 24, xxl: 32 },
  radius: { sm: 8, md: 12, lg: 18, sheet: 24, pill: 999 },
  font: {
    title: "RedHatDisplay_700Bold",
    body: "RedHatText_400Regular",
    medium: "RedHatText_500Medium",
    strong: "RedHatText_600SemiBold",
    code: "RedHatMono_400Regular",
  },
};
