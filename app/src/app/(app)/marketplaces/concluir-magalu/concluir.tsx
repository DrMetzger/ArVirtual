"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LOGIN = "https://id.magalu.com/oauth/token";

/** Termina a conexão com o Magalu pelo navegador (o login do Magalu recusa o servidor do ERP). */
export function Concluir() {
  const router = useRouter();
  const [erro, setErro] = useState("");
  const feito = useRef(false);

  useEffect(() => {
    if (feito.current) return;
    feito.current = true;
    const voltar = (q: string) => router.replace(`/marketplaces?${q}`);
    (async () => {
      const pedido = (await fetch("/api/marketplaces/magalu-concluir", { cache: "no-store" }).then((r) => r.json())) as { marca?: string; corpo?: string; erro?: string };
      if (!pedido.corpo) return voltar(`erro=${encodeURIComponent(pedido.erro ?? "Não foi possível concluir a conexão. Clique em Conectar de novo.")}`);
      let status = 0;
      let resposta = "";
      try {
        const r = await fetch(LOGIN, { method: "POST", headers: { "Content-Type": "application/json" }, body: pedido.corpo });
        status = r.status;
        resposta = await r.text();
      } catch {
        return setErro("Sem conexão com o Magalu agora. Confira a internet e clique em Conectar de novo.");
      }
      const fim = (await fetch("/api/marketplaces/magalu-concluir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marca: pedido.marca, status, resposta }),
      }).then((r) => r.json())) as { ok?: boolean; nome?: string; erro?: string };
      if (fim.ok) voltar(`ok=${encodeURIComponent("Magalu conectado. Os pedidos e as notas pendentes voltam a sincronizar sozinhos.")}`);
      else voltar(`erro=${encodeURIComponent(fim.erro ?? "Não foi possível concluir a conexão. Clique em Conectar de novo.")}`);
    })().catch(() => setErro("Não foi possível concluir a conexão. Clique em Conectar de novo."));
  }, [router]);

  return (
    <div className="mx-auto grid max-w-md place-items-center gap-3 py-24 text-center">
      {erro ? (
        <>
          <p className="text-sm text-red">{erro}</p>
          <a href="/marketplaces" className="text-sm font-semibold text-gold hover:underline">
            Voltar para Marketplaces
          </a>
        </>
      ) : (
        <>
          <Loader2 className="size-8 animate-spin text-gold" />
          <p className="font-semibold">Conectando ao Magalu…</p>
          <p className="text-sm text-muted">Só um instante, não feche esta tela.</p>
        </>
      )}
    </div>
  );
}
