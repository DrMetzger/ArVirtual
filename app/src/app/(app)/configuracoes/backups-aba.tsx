import { DatabaseBackup, Download, FolderArchive } from "lucide-react";
import { Alert, Badge, buttonClass, Card, CardHeader, EmptyState } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { listarBackups } from "@/lib/backups";
import { cn } from "@/lib/utils";
import { fazerBackupAgora } from "./actions";

const tamanho = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`;
const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(d);

/** Configurações › Backups: cópias automáticas diárias do banco e dos arquivos, com download. */
export async function BackupsAba({ admin }: { admin: boolean }) {
  const { ativo, lista, pedidoPendente } = await listarBackups();
  const ultimoBanco = lista.find((b) => b.tipo === "banco");
  const atrasado = ultimoBanco ? Date.now() - ultimoBanco.criado.getTime() > 36 * 3600_000 : true;
  return (
    <Card>
      <CardHeader
        title="Backups"
        description="Todo dia às 3h o ERP copia o banco de dados (14 dias guardados) e os arquivos enviados, como imagens, vídeos e XML das notas (7 dias guardados). Baixe uma cópia de vez em quando e guarde fora do servidor."
        action={
          admin && ativo ? (
            <form action={fazerBackupAgora}>
              <SubmitButton size="sm" pendingText="Pedindo…" disabled={pedidoPendente}>
                <DatabaseBackup /> {pedidoPendente ? "Backup em andamento…" : "Fazer backup agora"}
              </SubmitButton>
            </form>
          ) : null
        }
      />
      <div className="space-y-4 p-5">
        {!admin ? <Alert tone="gold">Só administradores podem baixar backups.</Alert> : null}
        {!ativo ? (
          <Alert tone="gold">O serviço de backup ainda está sendo ativado neste servidor. Em alguns minutos o primeiro backup aparece aqui.</Alert>
        ) : ultimoBanco && !atrasado ? (
          <Alert tone="green">Último backup do banco: {quando(ultimoBanco.criado)}.</Alert>
        ) : ultimoBanco ? (
          <Alert tone="gold">O último backup do banco é de {quando(ultimoBanco.criado)}. O próximo deve sair esta madrugada; se quiser, clique em Fazer backup agora.</Alert>
        ) : null}
        {pedidoPendente ? <Alert tone="blue">Backup pedido. Ele fica pronto em 1 ou 2 minutos; atualize a página para ver.</Alert> : null}
        {ativo && lista.length === 0 && !pedidoPendente ? (
          <EmptyState icon={<FolderArchive />} title="Nenhum backup ainda" description="O primeiro é feito logo que o serviço começa." />
        ) : null}
        {lista.length > 0 ? (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {lista.map((b) => (
              <li key={b.nome} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <Badge tone={b.tipo === "banco" ? "blue" : "neutral"}>{b.tipo === "banco" ? "Banco de dados" : "Arquivos"}</Badge>
                <span className="font-semibold">{quando(b.criado)}</span>
                <span className="text-muted">{tamanho(b.tamanho)}</span>
                {admin ? (
                  <a href={`/api/backups/${b.nome}`} className={cn(buttonClass("outline", "sm"), "ml-auto")} download>
                    <Download /> Baixar
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Card>
  );
}
