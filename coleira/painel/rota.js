/*
 * Rota pelas ruas até o cachorro, recalculada a cada posição nova.
 * Trabalha em metros num mapa de ruas { nos: [[x, y]], ruas: [[i, j]] }. No simulador o bairro é fictício;
 * com a coleira real, o mapa vem de um serviço de ruas (ver LEIAME).
 */
(function (raiz) {
  "use strict";
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /** Ponto da rua mais perto de p. */
  function naRua(mapa, p) {
    let melhor = null;
    for (const [i, j] of mapa.ruas) {
      const a = mapa.nos[i], b = mapa.nos[j];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      const q = [a[0] + k * dx, a[1] + k * dy];
      const d = dist(p, q);
      if (!melhor || d < melhor.d) melhor = { d, q, i, j };
    }
    return melhor;
  }

  /** Menor caminho pelas ruas. Devolve { pontos, metros } ou null se não houver ligação. */
  function calcular(mapa, de, para) {
    const A = naRua(mapa, de), B = naRua(mapa, para);
    if (!A || !B) return null;
    const nos = mapa.nos.concat([A.q, B.q]);
    const a = nos.length - 2, b = nos.length - 1;
    const viz = nos.map(() => []);
    const liga = (i, j) => { const d = dist(nos[i], nos[j]); viz[i].push([j, d]); viz[j].push([i, d]); };
    for (const [i, j] of mapa.ruas) liga(i, j);
    for (const [n, P] of [[a, A], [b, B]]) { liga(n, P.i); liga(n, P.j); }
    if ((A.i === B.i && A.j === B.j) || (A.i === B.j && A.j === B.i)) liga(a, b);

    const custo = nos.map(() => Infinity), antes = [], feito = [];
    custo[a] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < nos.length; i++) if (!feito[i] && custo[i] < Infinity && (u < 0 || custo[i] < custo[u])) u = i;
      if (u < 0) return null;
      if (u === b) break;
      feito[u] = true;
      for (const [v, d] of viz[u]) if (custo[u] + d < custo[v]) { custo[v] = custo[u] + d; antes[v] = u; }
    }
    const pontos = [];
    for (let n = b; n !== undefined; n = antes[n]) pontos.unshift(nos[n]);
    const limpos = [de, ...pontos, para].filter((p, i, l) => !i || dist(p, l[i - 1]) > 0.5);
    let metros = 0;
    for (let i = 1; i < limpos.length; i++) metros += dist(limpos[i], limpos[i - 1]);
    return { pontos: limpos, metros };
  }

  /** Próxima instrução: { metros, virar: "esquerda" | "direita" | null } */
  function proxima(pontos) {
    let m = 0;
    for (let i = 1; i < pontos.length; i++) {
      const a = pontos[i - 1], b = pontos[i], c = pontos[i + 1];
      m += dist(a, b);
      if (!c) break;
      const x = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const seno = x / (dist(a, b) * dist(b, c));
      if (Math.abs(seno) > 0.5) return { metros: m, virar: seno > 0 ? "esquerda" : "direita" };
    }
    return { metros: m, virar: null };
  }

  const Rota = { calcular, proxima, naRua };
  if (typeof module === "object" && module.exports) module.exports = Rota;
  else raiz.Rota = Rota;
})(typeof globalThis === "object" ? globalThis : this);
