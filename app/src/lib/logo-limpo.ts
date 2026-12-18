import "server-only";
import { readFile } from "node:fs/promises";
import { UPLOAD_DIR } from "./uploads";

// Logo da empresa com fundo branco liso: muitos logos chegam com o quadriculado cinza de "fundo transparente"
// gravado na imagem (print de editor) ou com transparência. Tons de cinza claros viram branco; as cores ficam.
const cache = new Map<string, Buffer>();

export async function logoLimpo(arquivo: string): Promise<{ dados: Buffer; tipo: string } | null> {
  if (!arquivo || !/^[\w.-]+$/.test(arquivo)) return null;
  const pronto = cache.get(arquivo);
  if (pronto) return { dados: pronto, tipo: "image/png" };
  const original = await readFile(`${UPLOAD_DIR}/${arquivo}`).catch(() => null);
  if (!original) return null;
  try {
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, a = data[i + 3]!;
      const min = Math.min(r, g, b);
      // Fundo: transparente, cinza claro (quadriculado) ou tom muito claro (véu/sombra em volta do desenho).
      if (a < 40 || (Math.max(r, g, b) - min < 28 && min > 150) || min > 205) {
        data[i] = data[i + 1] = data[i + 2] = data[i + 3] = 255;
      } else if (a < 255) {
        // Borda semitransparente: mistura com o branco.
        const k = a / 255;
        data[i] = Math.round(r * k + 255 * (1 - k));
        data[i + 1] = Math.round(g * k + 255 * (1 - k));
        data[i + 2] = Math.round(b * k + 255 * (1 - k));
        data[i + 3] = 255;
      }
    }
    // Caixa do desenho de verdade (cores fortes ou traços escuros), para centralizar sem as sobras da imagem.
    let x0 = info.width, y0 = info.height, x1 = -1, y1 = -1;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * 4;
        const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!;
        const max = Math.max(r, g, b);
        if (max - Math.min(r, g, b) > 60 || max < 170) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) throw new Error("logo sem desenho");
    const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
    // Quadrado com o desenho no centro e uma margem de 8%.
    const lado = Math.round(Math.max(lw, lh) * 1.16);
    const esq = Math.floor((lado - lw) / 2), topo = Math.floor((lado - lh) / 2);
    const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .extract({ left: x0, top: y0, width: lw, height: lh })
      .extend({ top: topo, bottom: lado - lh - topo, left: esq, right: lado - lw - esq, background: "#ffffff" })
      .png()
      .toBuffer();
    cache.set(arquivo, png);
    return { dados: png, tipo: "image/png" };
  } catch {
    return { dados: original, tipo: arquivo.endsWith(".png") ? "image/png" : "image/jpeg" };
  }
}
