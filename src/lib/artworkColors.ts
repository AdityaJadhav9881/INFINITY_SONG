export interface DynamicArtworkTheme {
  primaryAccent: string;
  secondaryAccent: string;
  atmosphericBg: string;
}

const DEFAULT_ARTWORK_THEME: DynamicArtworkTheme = {
  primaryAccent: "#7C6CFF",
  secondaryAccent: "#22D3EE",
  atmosphericBg: "rgba(26, 26, 46, 0.92)",
};

const themeCache = new Map<string, DynamicArtworkTheme>();

export async function extractArtworkColors(artworkUrl: string): Promise<DynamicArtworkTheme> {
  if (!artworkUrl || typeof window === "undefined") return DEFAULT_ARTWORK_THEME;
  const cached = themeCache.get(artworkUrl);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(DEFAULT_ARTWORK_THEME), 3000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(DEFAULT_ARTWORK_THEME);
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;

        let bestSat = -1;
        let rBest = 124;
        let gBest = 108;
        let bBest = 255;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let cnt = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          const sat = max === 0 ? 0 : (max - min) / max;

          rSum += r;
          gSum += g;
          bSum += b;
          cnt += 1;

          // Prefer vivid, mid-bright colors suitable for dark glass UI
          if (lum >= 55 && lum <= 220 && sat > bestSat) {
            bestSat = sat;
            rBest = r;
            gBest = g;
            bBest = b;
          }
        }

        const avgR = Math.max(12, Math.round((rSum / Math.max(1, cnt)) * 0.35));
        const avgG = Math.max(12, Math.round((gSum / Math.max(1, cnt)) * 0.35));
        const avgB = Math.max(20, Math.round((bSum / Math.max(1, cnt)) * 0.42));

        const primaryAccent = bestSat > 0.18 ? `rgb(${rBest}, ${gBest}, ${bBest})` : "#7C6CFF";
        const secondaryAccent =
          bestSat > 0.18
            ? `rgb(${Math.min(255, bBest + 30)}, ${Math.min(255, gBest + 20)}, ${Math.min(255, rBest + 40)})`
            : "#22D3EE";

        const result: DynamicArtworkTheme = {
          primaryAccent,
          secondaryAccent,
          atmosphericBg: `rgba(${avgR}, ${avgG}, ${avgB}, 0.94)`,
        };
        themeCache.set(artworkUrl, result);
        resolve(result);
      } catch {
        resolve(DEFAULT_ARTWORK_THEME);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(DEFAULT_ARTWORK_THEME);
    };
    img.src = artworkUrl;
  });
}
