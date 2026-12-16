import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

// Backups feitos pelo container "backup" (scripts/backup.sh) no volume compartilhado.
export const PASTA_BACKUPS = process.env.BACKUP_DIR ?? "";
export const NOME_VALIDO = /^(banco_[\d_-]+\.dump|arquivos_[\d_-]+\.tar\.gz)$/;

export type Backup = { nome: string; tipo: "banco" | "arquivos"; tamanho: number; criado: Date };

export async function listarBackups(): Promise<{ ativo: boolean; lista: Backup[]; pedidoPendente: boolean }> {
  if (!PASTA_BACKUPS) return { ativo: false, lista: [], pedidoPendente: false };
  try {
    const nomes = (await readdir(PASTA_BACKUPS)).filter((n) => NOME_VALIDO.test(n));
    const lista = await Promise.all(
      nomes.map(async (nome) => {
        const s = await stat(path.join(PASTA_BACKUPS, nome));
        return { nome, tipo: nome.startsWith("banco") ? "banco" : "arquivos", tamanho: s.size, criado: s.mtime } as Backup;
      }),
    );
    const pedidos = await readdir(path.join(PASTA_BACKUPS, "pedido")).catch(() => []);
    return { ativo: true, lista: lista.sort((a, b) => b.criado.getTime() - a.criado.getTime()), pedidoPendente: pedidos.length > 0 };
  } catch {
    return { ativo: false, lista: [], pedidoPendente: false };
  }
}

/** Pede um backup na hora: o container de backup confere a pasta a cada 30 segundos. */
export async function pedirBackup() {
  if (!PASTA_BACKUPS) throw new Error("O serviço de backup não está ativo neste servidor.");
  await writeFile(path.join(PASTA_BACKUPS, "pedido", `agora-${Date.now()}`), "");
}
