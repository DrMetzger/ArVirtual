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
      if (a < 40 || (Math.max(r, g, b) - min < 28 && min > 150)) {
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
    const png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
      .trim({ background: "#ffffff", threshold: 10 })
      .extend({ top: 8, bottom: 8, left: 8, right: 8, background: "#ffffff" })
      .png()
      .toBuffer();
    cache.set(arquivo, png);
    return { dados: png, tipo: "image/png" };
  } catch {
    return { dados: original, tipo: arquivo.endsWith(".png") ? "image/png" : "image/jpeg" };
  }
}
