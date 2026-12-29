/* Tela do dono. No navegador mostra o aviso na página; no APK, também manda a notificação do Android (ArNativo). */
{
  const $ = (i) => document.getElementById(i);
  const svg = $("svg"), NOME = "Pipoca", nativo = globalThis.ArNativo;
  const relogio = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const dura = (s) => (s < 60 ? Math.round(s) + " s" : Math.round(s / 60) + " min");
  const metros = (m) => (m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km");
  const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ESTADOS = {
    casa: ["Em casa", "A base ouve o pingente. GPS e celular desligados para poupar bateria."],
    verificando: ["Verificando", "Saiu do alcance da base. O pingente está procurando a posição."],
    quintal: ["Na área segura", "Longe da base, mas perto de casa."],
    passeio: ["Passeando", "Com o dono. O alerta de fuga está em pausa."],
    fuga: [NOME + " fugiu", "Siga a rota. A posição se atualiza sozinha."],
  };
  let w, vel = calmo ? 0 : 5, cam = null, timer = 0;

  // y do mapa cresce para o norte; o do SVG, para baixo.
  const pts = (l) => l.map((p) => p[0].toFixed(1) + "," + (-p[1]).toFixed(1)).join(" ");
  const { xs, ys, CASA } = Mundo;
  const casas = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) for (let k = 0; k < 8; k++) {
    const x = xs[i] + 10 + (k % 4) * 21, y = ys[j] + (k < 4 ? 11 : 47), l = 13 + ((i * 7 + j * 5 + k * 3) % 5);
    if (Math.abs(x + 8) < 24 && y > -20 && y < 45) continue;
    casas.push(`<rect x="${x}" y="${-y - 21}" width="${l}" height="21" rx="1" fill="var(--house)"/><rect x="${x}" y="${-y - 21}" width="${l}" height="10.5" rx="1" fill="var(--roof)"/>`);
  }
  svg.innerHTML = `
    <g>${xs.slice(1).map((x, i) => ys.slice(1).map((y, j) => `<rect x="${xs[i]}" y="${-y}" width="${x - xs[i]}" height="${y - ys[j]}" fill="var(--block)"/>`).join("")).join("")}</g>
    ${casas.join("")}
    <g stroke="var(--road)" stroke-width="9" stroke-linecap="round">${Mundo.mapa.ruas.map(([a, b]) => { const p = Mundo.mapa.nos[a], q = Mundo.mapa.nos[b]; return `<path d="M${p[0]} ${-p[1]}L${q[0]} ${-q[1]}"/>`; }).join("")}</g>
    <path d="M0 0V20" stroke="var(--road)" stroke-width="3"/>
    <circle r="30" fill="#1a5f9e22" stroke="var(--blue)" stroke-width="1" stroke-dasharray="4 3"/>
    <g id="g-garagem"><rect x="26" y="26" width="13" height="16" fill="#5b6b7d"/></g>
    <path d="M-10 6V-4L0-12L10-4V6Z" fill="#0f3b66" stroke="#fff" stroke-width="1"/><path d="M-3 6V-1H3V6Z" fill="#ffd9a0"/>
    <g id="ondas" fill="none" stroke="var(--blue)"><circle r="20" stroke-width=".8" opacity=".6"/></g>
    <polyline id="trilha" fill="none" stroke="var(--red)" stroke-width="1.6" stroke-dasharray="1 4" stroke-linecap="round"/>
    <polyline id="linha" fill="none" stroke="#1a73c9" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle id="precisao" fill="#c4262d22" stroke="var(--red)" stroke-width=".7"/>
    <g id="dono"><circle r="9" fill="#1a73c9" stroke="#fff" stroke-width="2"/><circle cy="-2.4" r="2.6" fill="#fff"/><path d="M-4.6 5C-4.6 .4 4.6 .4 4.6 5Z" fill="#fff"/></g>
    <g id="cao"><path d="M-7.5 -1C-10 -4-10-6-9-7" stroke="#8a5a2b" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M-5 2V6M-2.5 2V6M3 2V6M5 2V6" stroke="#7a4d22" stroke-width="1.8" stroke-linecap="round"/><rect x="-8" y="-3" width="14.5" height="6.4" rx="3" fill="#a9713a"/><circle cx="8" cy="-4.4" r="3.7" fill="#a9713a"/><rect x="9" y="-4.8" width="5" height="3" rx="1.4" fill="#c08a52"/><circle cx="13.6" cy="-4.2" r=".9" fill="#222"/><path d="M5.4-7.4L4.4-2.6L7-4Z" fill="#7a4d22"/><circle cx="8.8" cy="-5.2" r=".6" fill="#222"/><path d="M5-2.2L7.8-.6" stroke="#c4262d" stroke-width="1.6"/></g>
    <g id="nomes"></g>`;
  const pe = (i, p, k) => $(i).setAttribute("transform", `translate(${p[0].toFixed(1)} ${(-p[1]).toFixed(1)}) scale(${k})`);
  const mostra = (i, v) => ($(i).style.display = v ? "" : "none");

  function mapa(agora) {
    const u = w.ultima(), est = w.regra.estado().estado;
    const foco = [[-34, -34], [34, 34], w.cao.p, w.dono.p];
    const x0 = Math.min(...foco.map((p) => p[0])), x1 = Math.max(...foco.map((p) => p[0]));
    const y0 = Math.min(...foco.map((p) => p[1])), y1 = Math.max(...foco.map((p) => p[1]));
    const W = svg.clientWidth || 700, H = svg.clientHeight || 500;
    const z = Math.min((W - 90) / (x1 - x0), (H - 210) / (y1 - y0), 5);
    const alvo = [(x0 + x1) / 2, (y0 + y1) / 2 + 50 / z, z] // sobra em cima, onde aparece o aviso;
    cam = !cam || agora ? alvo : cam.map((v, i) => v + (alvo[i] - v) * 0.08);
    const [cx, cy, k] = cam;
    svg.setAttribute("viewBox", `${cx - W / 2 / k} ${-cy - H / 2 / k} ${W / k} ${H / k}`);
    const e = 2.2 / k; // mesmo tamanho na tela em qualquer distância
    pe("cao", w.cao.p, e);
    pe("dono", w.dono.p, e);
    mostra("g-garagem", w.cenario === "semgps");
    mostra("ondas", w.base.ligada);
    const vigia = est === "fuga" || est === "verificando" || est === "quintal";
    mostra("precisao", u && vigia);
    if (u) { $("precisao").setAttribute("cx", u.p[0]); $("precisao").setAttribute("cy", -u.p[1]); $("precisao").setAttribute("r", Math.max(u.precisao, 6 / k)); }
    mostra("trilha", vigia);
    $("trilha").setAttribute("points", pts(w.posicoes.slice(-60).map((x) => x.p)));
    $("linha").setAttribute("points", w.rota ? pts(w.rota.pontos) : "");
    $("linha").setAttribute("stroke-width", 6 / k);
    $("trilha").setAttribute("stroke-width", 4 / k);
    $("trilha").setAttribute("stroke-dasharray", `${1 / k} ${9 / k}`);
    const nomes = [["Casa", [0, 0], -15 - 5 / k]];
    if (!w.juntos) nomes.push(["Você", w.dono.p, 14 * e + 11 / k]);
    nomes.push([NOME, w.cao.p, -12 * e]);
    if (Math.hypot(...w.cao.p) < 26) nomes.shift();
    $("nomes").innerHTML = nomes.map(([n, p, dy]) => `<text x="${p[0]}" y="${-p[1] + dy}" style="font-size:${13 / k}px;stroke-width:${4 / k}px">${n}</text>`).join("");
  }

  function painel() {
    const e = w.regra.estado(), u = w.ultima();
    let [t, d] = ESTADOS[e.estado];
    if (e.avisouSumico) [t, d] = ["Confira o " + NOME, "Fora do alcance da base e sem posição do GPS."];
    if (w.encontrado && e.estado === "fuga") [t, d] = ["Encontrado", "Voltando para casa com o dono."];
    if (e.estado === "casa" && e.baseCaiu) d = "Base sem conexão. O pingente vigia sozinho pelo GPS.";
    $("lado").className = e.estado === "fuga" && !w.encontrado || e.avisouSumico ? "urgente" : "";
    if ($("estado").textContent !== t) $("estado").textContent = t;
    if ($("detalhe").textContent !== d) $("detalhe").textContent = d;
    const a = w.saiu === null ? null : w.avisos.findLast((x) => x.codigo === "fuga" || x.codigo === "sumico");
    $("demora").textContent = a ? Math.round(a.t / 1000 - w.saiu) + " s" : "-";
    $("idade").textContent = u ? "há " + dura(w.t - u.t) : "-";
    $("gps").textContent = w.pingente.gps ? dura(w.pingente.intervalo || 30) : "desligado";
    $("rota").hidden = !w.rota;
    if (w.rota) {
      const p = Rota.proxima(w.rota.pontos);
      $("vira").textContent = p.virar ? `Siga ${metros(p.metros)} e vire à ${p.virar}` : `Siga em frente por ${metros(p.metros)}`;
      $("total").textContent = `${metros(w.rota.metros)} no total, cerca de ${Math.max(1, Math.round(w.rota.metros / 80))} min a pé`;
      $("buscar").disabled = w.buscando;
      $("buscar").textContent = w.buscando ? "Indo buscar" : "Ir buscar agora";
      $("maps").href = `https://www.google.com/maps/dir/?api=1&destination=${Mundo.lat(u.p[1]).toFixed(6)},${Mundo.lon(u.p[0]).toFixed(6)}&travelmode=walking`;
    }
  }

  function chegou(a) {
    $("vazio").hidden = true;
    const li = document.createElement("li"), h = document.createElement("time"), c = document.createElement("div"), b = document.createElement("b"), x = document.createElement("div");
    li.className = a.nivel;
    h.textContent = relogio(a.t / 1000);
    b.textContent = a.titulo;
    x.className = "s";
    x.textContent = a.texto;
    c.append(b, x);
    li.append(h, c);
    $("avisos").prepend(li);
    $("push").className = a.nivel;
    $("push").children[0].textContent = a.titulo;
    $("push").children[1].textContent = a.texto;
    $("push").hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => ($("push").hidden = true), 8000);
    const u = w.ultima();
    const destino = a.codigo === "fuga" && u ? [Mundo.lat(u.p[1]), Mundo.lon(u.p[0])] : [NaN, NaN];
    nativo?.avisar(a.nivel, a.titulo, a.texto, destino[0], destino[1]);
  }

  function andar(dt) { for (; dt > 0; dt -= 0.5) for (const a of w.passo(0.5)) chegou(a); }
  function comecar() {
    w = Mundo.criar($("cenario").value, NOME);
    $("texto").textContent = Mundo.CENARIOS[w.cenario].texto;
    $("avisos").textContent = "";
    $("vazio").hidden = false;
    $("push").hidden = true;
    cam = null;
    mapa(true);
    painel();
  }
  function velocidade(v) {
    vel = v;
    for (const b of $("vel").children) b.setAttribute("aria-pressed", String(+b.dataset.v === v));
  }

  $("cenario").innerHTML = Object.entries(Mundo.CENARIOS).map(([k, c]) => `<option value="${k}">${c.nome}</option>`).join("");
  $("cenario").onchange = comecar;
  $("de-novo").onclick = comecar;
  $("vel").onclick = (e) => e.target.dataset.v && velocidade(+e.target.dataset.v);
  $("push").onclick = () => { $("push").hidden = true; };
  $("buscar").onclick = () => { w.buscar(); if (!vel) velocidade(5); painel(); };
  $("maps").onclick = (e) => {
    if (!nativo) return;
    e.preventDefault();
    const u = w.ultima();
    if (u) nativo.rota(Mundo.lat(u.p[1]), Mundo.lon(u.p[0]));
  };

  let antes = 0, sobra = 0, ultimoPainel = 0;
  function quadro(agora) {
    const dt = Math.min(0.1, (agora - antes) / 1000);
    antes = agora;
    if (vel && !w.fim) {
      sobra += dt * vel;
      const n = Math.floor(sobra / 0.5) * 0.5;
      sobra -= n;
      andar(n);
      if (agora - ultimoPainel > 150) { ultimoPainel = agora; painel(); }
    }
    mapa(calmo);
    requestAnimationFrame(quadro);
  }
  velocidade(vel);
  comecar();
  new ResizeObserver(() => mapa(true)).observe(svg);
  requestAnimationFrame(quadro);
}
