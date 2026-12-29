/*
 * Mundo simulado: bairro fictício, cachorro, dono, base e pingente. Gera os mesmos eventos que os aparelhos
 * reais vão mandar e obedece às ordens da regra do alerta. Metros a partir da casa: x para leste, y para norte.
 *
 * Tempos do pingente são SUPOSIÇÕES, a trocar pelos medidos no protótipo.
 */
(function (raiz) {
  "use strict";
  const node = typeof module === "object" && module.exports;
  const Alerta = node ? require("./alerta.js") : raiz.Alerta;
  const Rota = node ? require("./rota.js") : raiz.Rota;

  const CASA = { lat: -20.8113, lon: -49.3758 };
  const PINGENTE = { alcanceBase: 20, semBase: 10, primeiraPosicao: 18, erroGps: 5, semVisao: 140 };

  const mapa = { nos: [], ruas: [] };
  const N = 9, xs = [], ys = [];
  for (let i = 0; i < N; i++) { xs.push(-360 + 100 * i); ys.push(-340 + 80 * i); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const n = mapa.nos.push([xs[i], ys[j]]) - 1;
    if (i) mapa.ruas.push([n - 1, n]);
    if (j) mapa.ruas.push([n - N, n]);
  }
  const PORTAO = [0, -20];

  const CENARIOS = {
    fuga: { nome: "Fugiu pelo portão", texto: "O portão ficou aberto e o cachorro sai correndo." },
    quintal: { nome: "Brincando no quintal", texto: "Sai do alcance da base, mas fica na área segura. Não pode dar alarme falso." },
    passeio: { nome: "Passeio com o dono", texto: "O dono avisou que saiu para passear. Não pode dar alarme falso." },
    semgps: { nome: "Fuga sem GPS", texto: "Ele se esconde numa garagem fechada, onde o GPS não funciona." },
    energia: { nome: "Fuga sem energia", texto: "Acaba a luz, a base desliga e depois o cachorro foge." },
  };

  const lat = (y) => CASA.lat + y / 111195;
  const lon = (x) => CASA.lon + x / (111195 * Math.cos((CASA.lat * Math.PI) / 180));
  const metros = (p) => [(p.lon - CASA.lon) * 111195 * Math.cos((CASA.lat * Math.PI) / 180), (p.lat - CASA.lat) * 111195];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  function criar(cenario, nome) {
    let semente = 7;
    const sorte = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
    const regra = Alerta.criar({ casa: CASA, nome });
    const w = {
      cenario, t: 0, avisos: [], posicoes: [], rota: null, buscando: false, juntos: false, encontrado: false,
      cao: { p: [3, 2], alvos: [], vel: 0 }, dono: { p: [-4, 3] }, saiu: null, naGaragem: false,
      base: { ligada: true }, pingente: { gps: false, intervalo: 0, ouviu: 0, proxima: null, bateria: 82 },
    };
    const { cao, dono, pingente } = w;
    let novos = [], ultimaBase = -5, ultimaBateria = -60, no = null, vindoDe = null;

    function manda(e) {
      e.t = w.t * 1000;
      for (const a of regra.receber(e)) {
        if (a.tipo === "aviso") { w.avisos.unshift(a); novos.push(a); }
        else if (a.gps) { pingente.intervalo = a.intervalo; if (pingente.proxima !== null) pingente.proxima = Math.min(pingente.proxima, w.t + a.intervalo); }
        else pingente.intervalo = 0;
      }
    }

    /** Anda `m` metros pelos alvos; devolve true quando chega ao fim. */
    function andar(c, alvos, m) {
      while (m > 0 && alvos.length) {
        const d = dist(c.p, alvos[0]);
        if (d <= m) { c.p = alvos.shift().slice(); m -= d; }
        else { const k = m / d; c.p = [c.p[0] + (alvos[0][0] - c.p[0]) * k, c.p[1] + (alvos[0][1] - c.p[1]) * k]; m = 0; }
      }
      return !alvos.length;
    }

    function esquina() {
      const op = mapa.ruas.filter((r) => r.includes(no)).map((r) => (r[0] === no ? r[1] : r[0]))
        .filter((n) => n !== vindoDe && Math.abs(mapa.nos[n][0]) < 300 && Math.abs(mapa.nos[n][1]) < 280);
      vindoDe = no;
      no = op.length ? op[Math.floor(sorte() * op.length)] : vindoDe;
      return mapa.nos[no].slice();
    }

    function fugir() {
      w.saiu = w.t;
      cao.vel = 2.5;
      const no1 = (x, y) => mapa.nos.findIndex((n) => n[0] === x && n[1] === y);
      vindoDe = no1(40, -20);
      no = no1(40, 60);
      cao.alvos = [PORTAO.slice(), mapa.nos[vindoDe].slice(), mapa.nos[no].slice()];
      if (cenario === "semgps") cao.alvos = [PORTAO.slice(), [32, -20], [32, -34]];
    }

    function moverCao(dt) {
      if (w.juntos) return void (cao.p = [dono.p[0] + 1.5, dono.p[1] - 1]);
      if (cenario === "quintal") {
        if (!cao.alvos.length) { const a = sorte() * 6.28, r = 21 + sorte() * 5; cao.alvos = w.t > 5 ? [[Math.cos(a) * r, Math.abs(Math.sin(a)) * r]] : []; }
        return void andar(cao, cao.alvos, 1.1 * dt);
      }
      if (cenario === "passeio" || w.fim) return;
      if (w.saiu === null) {
        if (w.t >= (cenario === "energia" ? 75 : 4)) fugir();
        return;
      }
      const passou = w.t - w.saiu;
      const v = passou < 100 ? cao.vel : Math.floor(w.t / 20) % 3 ? 0.8 : 0; // cansa, fareja e para
      if (cenario === "semgps") { andar(cao, cao.alvos, v * dt); w.naGaragem = cao.p[1] < -26; return; }
      if (andar(cao, cao.alvos, v * dt)) cao.alvos = [esquina()];
    }

    let volta = null;
    function moverDono(dt) {
      if (cenario === "passeio" && !volta) {
        volta = [PORTAO, [40, -20], [40, 60], [140, 60], [140, -20], [40, -20], PORTAO, [1, 1]].map((p) => p.slice());
        w.juntos = true;
        manda({ tipo: "passeio", ativo: true });
      }
      if (w.juntos) {
        if (volta && andar(dono, volta, 1.4 * dt)) {
          w.juntos = false;
          cao.alvos = [];
          if (cenario === "passeio") { manda({ tipo: "passeio", ativo: false }); volta = [[1, 1]]; }
          else w.fim = true;
        }
        return;
      }
      if (!w.buscando || w.encontrado) return;
      if (dist(dono.p, cao.p) < 8) {
        w.encontrado = w.juntos = true;
        w.naGaragem = false;
        w.rota = null;
        volta = Rota.calcular(mapa, dono.p, [0, 0]).pontos.slice(1);
        return;
      }
      // De perto o dono enxerga o cachorro; de longe segue a rota até a última posição recebida.
      if (dist(dono.p, cao.p) < 25) return void andar(dono, [cao.p.slice()], 2 * dt);
      if (w.rota) andar(dono, w.rota.pontos.slice(1).map((p) => p.slice()), 2 * dt);
    }

    function aparelhos(dt) {
      const d = dist(cao.p, [0, 0]);
      if (cenario === "energia" && w.t >= 15 && !w.encontrado) w.base.ligada = false;
      if (w.encontrado) w.base.ligada = true;
      const ouve = w.base.ligada && d <= PINGENTE.alcanceBase;
      if (ouve) { pingente.ouviu = w.t; pingente.gps = false; pingente.proxima = null; }
      else if (!pingente.gps && w.t - pingente.ouviu >= PINGENTE.semBase) {
        pingente.gps = true; // o pingente liga o GPS sozinho, sem esperar ordem
        pingente.proxima = w.t + PINGENTE.primeiraPosicao;
      }
      pingente.bateria = Math.max(0, pingente.bateria - (pingente.gps ? 12 : 0.03) * (dt / 3600));
      if (w.base.ligada && w.t - ultimaBase >= 5) { ultimaBase = w.t; manda({ tipo: "base", viu: ouve }); }
      if (pingente.gps && w.t >= pingente.proxima) {
        const erro = w.naGaragem ? PINGENTE.semVisao : PINGENTE.erroGps;
        const p = [cao.p[0] + (sorte() - 0.5) * erro, cao.p[1] + (sorte() - 0.5) * erro];
        pingente.proxima = w.t + (pingente.intervalo || 30);
        w.posicoes.push({ p, precisao: erro + 1, t: w.t });
        manda({ tipo: "posicao", lat: lat(p[1]), lon: lon(p[0]), precisao: erro + 1 });
      }
      if (w.t - ultimaBateria >= 60) { ultimaBateria = w.t; manda({ tipo: "bateria", nivel: pingente.bateria }); }
      manda({ tipo: "tick" });
    }

    return Object.assign(w, {
      regra,
      buscar() { w.buscando = true; },
      ultima: () => w.posicoes.at(-1) || null,
      /** Avança o tempo e devolve os avisos novos. */
      passo(dt) {
        novos = [];
        w.t += dt;
        moverDono(dt);
        moverCao(dt);
        aparelhos(dt);
        const e = regra.estado(), u = w.posicoes.at(-1);
        w.rota = !w.encontrado && u && e.estado === "fuga" ? Rota.calcular(mapa, dono.p, u.p) : null;
        return novos;
      },
    });
  }

  const Mundo = { criar, mapa, CENARIOS, CASA, PINGENTE, lat, lon, metros, xs, ys };
  if (node) module.exports = Mundo;
  else raiz.Mundo = Mundo;
})(typeof globalThis === "object" ? globalThis : this);
