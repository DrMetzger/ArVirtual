"use client";

import { useEffect } from "react";

const LOGIN = "https://id.magalu.com/oauth/token";
const PENDENTE = "arv_magalu_pendente";

const guardar = (v: string | null) => {
  try {
    if (v) localStorage.setItem(PENDENTE, v);
    else localStorage.removeItem(PENDENTE);
  } catch {
    // sem armazenamento: segue sem a garantia extra
  }
};

/** Entrega ao ERP a resposta do Magalu guardada (só apaga quando o ERP recebeu). */
async function devolver() {
  let v: string | null = null;
  try {
    v = localStorage.getItem(PENDENTE);
  } catch {
    return;
  }
  if (!v) return;
  const r = await fetch("/api/marketplaces/magalu-renovar", { method: "POST", headers: { "Content-Type": "application/json" }, body: v }).catch(() => null);
  if (r && r.status < 500) guardar(null);
}

/**
 * Com o ERP aberto (administrador), renova o acesso ao Magalu pela internet deste aparelho quando estiver perto
 * de vencer: o login do Magalu recusa o servidor do ERP. Silencioso; o servidor decide se há algo a renovar.
 */
export function RenovadorMagalu() {
  useEffect(() => {
    let parado = false;
    const rodar = async () => {
      try {
        await devolver();
        const r = (await fetch("/api/marketplaces/magalu-renovar", { cache: "no-store" }).then((x) => (x.ok ? x.json() : { contas: [] }))) as {
          contas: { id: number; marca: string; corpo: string }[];
        };
        for (const c of r.contas ?? []) {
          let status = 0;
          let resposta = "";
          try {
            const m = await fetch(LOGIN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: c.corpo });
            status = m.status;
            resposta = await m.text();
          } catch {
            continue; // sem internet: fica para a próxima
          }
          // Guarda antes de devolver: se a página fechar agora, o acesso novo vai na próxima abertura.
          guardar(JSON.stringify({ id: c.id, marca: c.marca, status, resposta }));
          await devolver();
        }
      } catch {
        // tenta na próxima rodada
      }
    };
    void rodar();
    const t = setInterval(() => !parado && void rodar(), 10 * 60_000);
    return () => {
      parado = true;
      clearInterval(t);
    };
  }, []);
  return null;
}
