const cache = new Map<string, [string, string]>();

/**
 * Extracts a rich gradient pair from an album cover image for the immersive Now Playing backdrop.
 * Falls back gracefully when CORS prevents canvas pixel reads.
 */
export async function extractCoverColors(url: string | null | undefined): Promise<[string, string]> {
  if (!url) return ['#2B2D3A', '#171820'];
  const hit = cache.get(url);
  if (hit) return hit;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(['#2C2E3B', '#16171E']), 2500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const c = document.createElement('canvas');
        c.width = 24;
        c.height = 24;
        const ctx = c.getContext('2d');
        if (!ctx) {
          resolve(['#2C2E3B', '#16171E']);
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const data = ctx.getImageData(0, 0, 24, 24).data;
        let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
        let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
        for (let y = 0; y < 24; y++) {
          for (let x = 0; x < 24; x++) {
            const idx = (y * 24 + x) * 4;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2];
            if (y < 12) {
              r1 += r; g1 += g; b1 += b; n1++;
            } else {
              r2 += r; g2 += g; b2 += b; n2++;
            }
          }
        }
        // Darken moderately so white lyrics always remain crisp and legible.
        const darken = (v: number) => Math.max(18, Math.min(130, Math.round(v * 0.52)));
        const c1 = `rgb(${darken(r1 / n1)}, ${darken(g1 / n1)}, ${darken(b1 / n1)})`;
        const c2 = `rgb(${darken((r2 / n2) * 0.72)}, ${darken((g2 / n2) * 0.72)}, ${darken((b2 / n2) * 0.72)})`;
        const pair: [string, string] = [c1, c2];
        cache.set(url, pair);
        resolve(pair);
      } catch {
        resolve(['#2C2E3B', '#16171E']);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(['#2C2E3B', '#16171E']);
    };
    img.src = url;
  });
}
