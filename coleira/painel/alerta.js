/*
 * Regra do alerta de fuga. Só decide: não acessa rede, relógio nem tela.
 * A mesma regra roda no servidor (Node), no simulador e no app Android.
 *
 * Uso: const m = Alerta.criar({ casa: { lat, lon } });
 *      const acoes = m.receber({ tipo: "base", t, viu: true });
 * Todo evento leva `t` em ms, na hora em que o fato aconteceu. Chame "tick" a cada poucos segundos.
 *
 * Eventos:  base    { t, viu }                        a base da casa informa se ouve o pingente
 *           posicao { t, lat, lon, precisao }         o pingente manda a posição (precisao em metros)
 *           bateria { t, nivel }                      0 a 100
 *           passeio { t, ativo }                      o dono avisa que saiu com o cachorro
 *           tick    { t }                             passagem do tempo
 * Ações:    { tipo: "aviso", nivel, codigo, titulo, texto, t }   nivel: "urgente" | "atencao" | "info"
 *           { tipo: "coleira", gps, intervalo }                  intervalo em segundos
 */
(function (raiz) {
  "use strict";

  const PADRAO = {
    casa: null,
    raio: 30, // área segura, em metros
    foraDaBase: 20e3, // sem ouvir o pingente por esse tempo: começa a verificar
    limiteAviso: 50e3, // sem ouvir por esse tempo, avisa mesmo sem GPS (somado ao caminho até o portão, dá 1 min)
    baseMuda: 45e3, // base sem falar com o servidor: caiu a energia ou a internet
    confirmacoes: 2, // posições seguidas fora da área para confirmar a fuga
    precisaoMaxima: 50, // posição pior que isso não confirma nem descarta
    passeioMaximo: 3 * 3600e3, // passeio esquecido ligado volta a ser vigiado
  };

  function distancia(a, b) {
    const r = Math.PI / 180;
    const x = Math.sin(((b.lat - a.lat) * r) / 2);
    const y = Math.sin(((b.lon - a.lon) * r) / 2);
    const h = x * x + Math.cos(a.lat * r) * Math.cos(b.lat * r) * y * y;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function criar(opcoes) {
    const c = Object.assign({}, PADRAO, opcoes);
    if (!c.casa || !Number.isFinite(c.casa.lat) || !Number.isFinite(c.casa.lon)) throw new Error("Informe a casa (lat, lon)");
    const nome = c.nome || "Seu cachorro";

    // casa | verificando | quintal | passeio | fuga
    const s = {
      estado: "casa", desde: null, t: 0, baseFalou: null, baseOuviu: null, baseCaiu: false,
      posicao: null, fora: 0, volta: 0, avisouSumico: false, avisouSinal: false,
      bateria: null, avisouBateria: false, gps: false, intervalo: 0,
    };
    let acoes;

    const avisar = (nivel, codigo, titulo, texto) => acoes.push({ tipo: "aviso", nivel, codigo, titulo, texto, t: s.t });

    function coleira(gps, intervalo) {
      if (s.gps === gps && s.intervalo === intervalo) return;
      s.gps = gps;
      s.intervalo = intervalo;
      acoes.push({ tipo: "coleira", gps, intervalo });
    }

    function ir(estado) {
      if (s.estado === estado) return;
      s.estado = estado;
      s.desde = s.t;
      s.fora = 0;
      s.volta = 0;
      s.avisouSinal = false;
      if (estado === "casa") s.avisouSumico = false;
    }

    // Na fuga começa rápido e espaça, para a bateria durar até achar o cachorro.
    function ritmo() {
      if (s.estado === "casa") return coleira(false, 0);
      if (s.estado === "verificando") return coleira(true, 10);
      if (s.estado === "quintal") return coleira(true, s.fora ? 10 : 30);
      if (s.estado === "passeio") return coleira(true, 60);
      const tempo = s.t - s.desde;
      let i = tempo < 30 * 60e3 ? 10 : tempo < 2 * 3600e3 ? 60 : 300;
      if (s.bateria !== null && s.bateria <= 5) i = 900;
      else if (s.bateria !== null && s.bateria <= 20) i = Math.max(i, 300);
      coleira(true, i);
    }

    function base(e) {
      s.baseFalou = e.t;
      if (s.baseCaiu) {
        s.baseCaiu = false;
        // O silêncio foi da base, não do cachorro: o prazo recomeça agora.
        s.baseOuviu = Math.max(s.baseOuviu ?? 0, e.t);
        avisar("info", "base-voltou", "Base conectada de novo", "O aviso rápido de fuga voltou a funcionar.");
      }
      if (s.baseOuviu === null) s.baseOuviu = e.t;
      if (!e.viu) {
        s.volta = 0;
        return;
      }
      s.baseOuviu = e.t;
      if (s.estado === "casa" || s.estado === "passeio") return;
      // Depois de uma fuga, uma leitura solta não encerra o alerta: precisa ouvir duas vezes seguidas.
      s.volta++;
      if (s.estado === "fuga" && s.volta < 2) return;
      const avisado = s.estado === "fuga" || s.avisouSumico;
      ir("casa");
      if (avisado) avisar("info", "voltou", nome + " voltou para casa", "A base encontrou o pingente de novo.");
    }

    function posicao(e) {
      const p = { lat: e.lat, lon: e.lon, precisao: e.precisao, t: e.t };
      if (![p.lat, p.lon, p.precisao].every(Number.isFinite)) return;
      // Posição guardada sem sinal pode chegar atrasada: vale para o histórico, não para a decisão.
      if (s.posicao && p.t <= s.posicao.t) return;
      s.posicao = p;
      s.avisouSinal = false;
      if (s.estado === "passeio" || s.estado === "fuga") return;
      if (p.precisao > c.precisaoMaxima) return;
      // Com a base ouvindo o pingente agora, ele está em casa: o GPS é que errou.
      if (s.estado === "casa" && !s.baseCaiu && s.baseOuviu !== null && p.t - s.baseOuviu < c.foraDaBase) return;

      const d = distancia(c.casa, p);
      p.distancia = d;
      if (d - p.precisao > c.raio) {
        if (s.estado === "casa") ir("verificando");
        s.fora++;
        if (s.fora >= c.confirmacoes) {
          ir("fuga");
          avisar("urgente", "fuga", nome + " fugiu!", "Está a cerca de " + Math.round(d) + " m de casa. Toque para ver no mapa.");
        }
      } else if (d <= c.raio) {
        s.fora = 0;
        if (s.estado === "verificando" || s.estado === "casa") ir("quintal");
        if (s.avisouSumico) {
          s.avisouSumico = false;
          avisar("info", "na-area", nome + " está na área segura", "O GPS mostra o pingente perto de casa.");
        }
      } // no limite da área: espera a próxima posição
    }

    function bateria(e) {
      if (!Number.isFinite(e.nivel)) return;
      s.bateria = e.nivel;
      if (e.nivel <= 20 && !s.avisouBateria) {
        s.avisouBateria = true;
        avisar("atencao", "bateria", "Bateria do pingente em " + Math.round(e.nivel) + "%",
          s.estado === "fuga" ? "As posições vão ficar mais espaçadas para durar mais." : "Carregue hoje.");
      } else if (e.nivel >= 30) s.avisouBateria = false;
    }

    function passeio(e) {
      if (e.ativo) {
        s.avisouSumico = false;
        ir("passeio");
      } else if (s.estado === "passeio") {
        ir("verificando");
        s.baseOuviu = e.t; // terminou o passeio: dá o prazo normal para a base ouvir o pingente
      }
    }

    function tempo() {
      if (s.baseFalou !== null && !s.baseCaiu && s.t - s.baseFalou > c.baseMuda) {
        s.baseCaiu = true;
        avisar("atencao", "base-caiu", "Base sem conexão", "Pode ser queda de energia ou de internet. O pingente continua vigiando pelo GPS.");
      }
      if (s.estado === "passeio" && s.t - s.desde > c.passeioMaximo) {
        avisar("atencao", "passeio-longo", "Ainda está passeando?", "O passeio passou de 3 horas. Voltei a vigiar.");
        passeio({ t: s.t, ativo: false });
      }
      const sumido = s.baseOuviu === null ? 0 : s.t - s.baseOuviu;
      if (!s.baseCaiu) {
        if (s.estado === "casa" && sumido >= c.foraDaBase) ir("verificando");
        // Sem GPS para confirmar, avisa mesmo assim dentro do prazo, dizendo o que sabe e o que não sabe.
        if (s.estado === "verificando" && !s.avisouSumico && sumido >= c.limiteAviso) {
          s.avisouSumico = true;
          if (s.bateria !== null && s.bateria <= 5)
            avisar("atencao", "sem-bateria", "Pingente sem bateria?", "A base não ouve mais o pingente, e a carga estava no fim. Confira " + nome + ".");
          else
            avisar("urgente", "sumico", "Confira onde está " + nome, "Saiu do alcance da base e o GPS ainda não achou a posição.");
        }
      }
      const semPosicao = s.t - Math.max(s.desde ?? 0, s.posicao ? s.posicao.t : 0);
      if (s.estado === "fuga" && !s.avisouSinal && semPosicao > Math.max(120e3, s.intervalo * 3e3)) {
        s.avisouSinal = true;
        avisar("atencao", "sem-sinal", "Pingente sem sinal", "Procure perto da última posição. Aviso quando o sinal voltar.");
      }
    }

    const tratar = { base, posicao, bateria, passeio, tick() {} };

    return {
      receber(e) {
        if (!Object.hasOwn(tratar, e.tipo)) throw new Error("Evento desconhecido: " + e.tipo);
        if (!Number.isFinite(e.t)) throw new Error("Evento sem hora");
        acoes = [];
        s.t = Math.max(s.t, e.t);
        if (s.desde === null) s.desde = e.t;
        // Mensagem da base que chegou fora de ordem não muda nada.
        if (!(e.tipo === "base" && s.baseFalou !== null && e.t < s.baseFalou)) tratar[e.tipo](e);
        tempo();
        ritmo();
        return acoes;
      },
      estado: () => Object.assign({}, s),
    };
  }

  const Alerta = { criar, distancia, PADRAO };
  if (typeof module === "object" && module.exports) module.exports = Alerta;
  else raiz.Alerta = Alerta;
})(typeof globalThis === "object" ? globalThis : this);
