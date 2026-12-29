const test = require("node:test");
const assert = require("node:assert/strict");
const Alerta = require("../painel/alerta.js");

const casa = { lat: -20.81, lon: -49.38 };
const a = (metros) => ({ lat: casa.lat + metros / 111195, lon: casa.lon }); // ponto a N metros ao norte
const novo = (op) => {
  const m = Alerta.criar({ casa, nome: "Pipoca", ...op });
  const avisos = [], ordens = [];
  const manda = (tipo, seg, dados) => {
    const r = m.receber({ tipo, t: seg * 1000, ...dados });
    for (const x of r) (x.tipo === "aviso" ? avisos : ordens).push(x);
    return r;
  };
  return {
    m, avisos, ordens, manda,
    base: (s, viu) => manda("base", s, { viu }),
    pos: (s, metros, precisao = 6) => manda("posicao", s, { ...a(metros), precisao }),
    codigos: () => avisos.map((x) => x.codigo),
    em: () => m.estado().estado,
  };
};

test("fuga: confirma com duas posições fora e avisa em até 60 s", () => {
  const x = novo();
  x.base(0, true);
  for (let s = 5; s <= 40; s += 5) x.base(s, false);
  assert.equal(x.em(), "verificando");
  x.pos(41, 60);
  assert.deepEqual(x.codigos(), []);
  x.pos(51, 75);
  assert.deepEqual(x.codigos(), ["fuga"]);
  assert.ok(x.avisos[0].t <= 60e3);
  assert.equal(x.m.estado().intervalo, 10);
});

test("sem GPS, avisa no prazo de 50 s mesmo assim, uma vez só", () => {
  const x = novo();
  x.base(0, true);
  for (let s = 5; s <= 300; s += 5) x.base(s, false);
  assert.deepEqual(x.codigos(), ["sumico"]);
  assert.equal(x.avisos[0].t, 50e3);
});

test("quintal: longe da base e dentro da área não gera aviso", () => {
  const x = novo();
  x.base(0, true);
  for (let s = 5; s <= 600; s += 5) {
    x.base(s, false);
    if (s >= 40 && s % 30 === 10) x.pos(s, 22);
  }
  assert.equal(x.em(), "quintal");
  assert.deepEqual(x.codigos(), []);
});

test("um pulo isolado do GPS não vira fuga", () => {
  const x = novo();
  x.base(0, true);
  x.base(25, false);
  x.pos(30, 90);
  x.pos(40, 10);
  x.pos(50, 90);
  x.pos(60, 12);
  assert.deepEqual(x.codigos(), []);
});

test("posição imprecisa ou com a base ouvindo o pingente é ignorada", () => {
  const x = novo();
  x.base(0, true);
  x.pos(2, 400);
  x.pos(4, 400);
  assert.equal(x.em(), "casa");
  x.base(25, false);
  x.pos(30, 400, 300);
  x.pos(40, 400, 300);
  assert.deepEqual(x.codigos(), []);
});

test("passeio com o dono não avisa; esquecido, volta a vigiar", () => {
  const x = novo();
  x.base(0, true);
  x.manda("passeio", 1, { ativo: true });
  for (let s = 10; s <= 3600; s += 10) { x.base(s, false); x.pos(s, 500); }
  assert.deepEqual(x.codigos(), []);
  for (let s = 3610; s <= 3 * 3600 + 60; s += 10) { x.base(s, false); x.pos(s, 500); }
  assert.deepEqual(x.codigos(), ["passeio-longo", "fuga"]);
});

test("queda da base: avisa a queda, não inventa fuga, e o GPS ainda pega a fuga real", () => {
  const x = novo();
  x.base(0, true);
  for (let s = 5; s <= 200; s += 5) x.manda("tick", s);
  assert.deepEqual(x.codigos(), ["base-caiu"]);
  x.pos(210, 80);
  x.pos(220, 90);
  assert.deepEqual(x.codigos(), ["base-caiu", "fuga"]);
});

test("base que volta não dispara aviso com prazo vencido", () => {
  const x = novo();
  x.base(0, true);
  for (let s = 5; s <= 200; s += 5) x.manda("tick", s);
  x.base(205, false);
  assert.deepEqual(x.codigos(), ["base-caiu", "base-voltou"]);
});

test("volta para casa exige duas leituras seguidas e desliga o GPS", () => {
  const x = novo();
  x.base(0, true);
  x.base(25, false);
  x.pos(30, 80);
  x.pos(40, 90);
  x.base(100, true);
  x.base(105, false);
  x.base(110, true);
  assert.equal(x.em(), "fuga");
  x.base(115, true);
  assert.equal(x.em(), "casa");
  assert.deepEqual(x.codigos(), ["fuga", "voltou"]);
  assert.deepEqual(x.ordens.at(-1), { tipo: "coleira", gps: false, intervalo: 0 });
});

test("na fuga os envios espaçam com o tempo e com a bateria", () => {
  const x = novo();
  x.base(0, true);
  x.base(25, false);
  x.pos(30, 80);
  x.pos(40, 90);
  const em = (s) => { x.pos(s, 200); return x.m.estado().intervalo; };
  assert.equal(em(60), 10);
  assert.equal(em(40 * 60), 60);
  assert.equal(em(3 * 3600), 300);
  x.manda("bateria", 3 * 3600 + 1, { nivel: 4 });
  assert.equal(x.m.estado().intervalo, 900);
});

test("sem sinal durante a fuga avisa uma vez, e posição atrasada não conta", () => {
  const x = novo();
  x.base(0, true);
  x.base(25, false);
  x.pos(30, 80);
  x.pos(40, 90);
  for (let s = 45; s <= 400; s += 5) x.base(s, false);
  assert.deepEqual(x.codigos(), ["fuga", "sem-sinal"]);
  x.pos(35, 5);
  assert.equal(Math.round(Alerta.distancia(casa, x.m.estado().posicao)), 90);
});

test("bateria baixa avisa uma vez; pingente descarregado não é tratado como fuga", () => {
  const x = novo();
  x.base(0, true);
  x.manda("bateria", 1, { nivel: 19 });
  x.manda("bateria", 2, { nivel: 4 });
  for (let s = 5; s <= 120; s += 5) x.base(s, false);
  assert.deepEqual(x.codigos(), ["bateria", "sem-bateria"]);
});

test("recusa evento sem hora ou desconhecido", () => {
  const m = Alerta.criar({ casa });
  assert.throws(() => m.receber({ tipo: "tick" }));
  assert.throws(() => m.receber({ tipo: "constructor", t: 1 }));
  assert.throws(() => Alerta.criar({}));
});
