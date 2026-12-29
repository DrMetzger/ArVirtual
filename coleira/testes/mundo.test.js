const test = require("node:test");
const assert = require("node:assert/strict");
const Mundo = require("../painel/mundo.js");

function rodar(cenario, segundos, depois) {
  const w = Mundo.criar(cenario, "Pipoca");
  for (let i = 0; i < segundos * 2; i++) { w.passo(0.5); depois?.(w); }
  return w;
}
const codigos = (w) => w.avisos.map((a) => a.codigo).reverse();

test("fuga: aviso em até 60 s depois de sair, rota até o cachorro, e volta para casa", (t) => {
  let menor = Infinity;
  const w = rodar("fuga", 1800, (w) => {
    if (w.regra.estado().estado === "fuga") w.buscar();
    if (w.rota) menor = Math.min(menor, w.rota.metros);
  });
  const fuga = w.avisos.find((a) => a.codigo === "fuga");
  t.diagnostic("aviso " + (fuga.t / 1000 - w.saiu) + " s depois de sair");
  assert.ok(fuga.t / 1000 - w.saiu <= 60);
  assert.ok(w.encontrado);
  assert.deepEqual(codigos(w), ["fuga", "voltou"]);
});
test("a rota acompanha o cachorro: termina na última posição recebida", () => {
  let vistas = 0;
  rodar("fuga", 400, (w) => {
    if (!w.rota) return;
    vistas++;
    const [a, b] = [w.rota.pontos.at(-1), w.ultima().p];
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 0.5);
  });
  assert.ok(vistas > 300);
});
test("quintal e passeio: nenhum alarme em 20 minutos", () => {
  assert.deepEqual(codigos(rodar("quintal", 1200)), []);
  assert.deepEqual(codigos(rodar("passeio", 1200)), []);
});
test("sem GPS: avisa em até 60 s pela base", (t) => {
  const w = rodar("semgps", 300);
  assert.equal(codigos(w)[0], "sumico");
  assert.ok(w.avisos.at(-1).t / 1000 - w.saiu <= 60);
  t.diagnostic("aviso " + (w.avisos.at(-1).t / 1000 - w.saiu) + " s depois de sair");
});
test("sem energia: avisa a queda da base e depois a fuga pelo GPS", (t) => {
  const w = rodar("energia", 300);
  assert.deepEqual(codigos(w).slice(0, 2), ["base-caiu", "fuga"]);
  t.diagnostic("aviso " + (w.avisos.find((a) => a.codigo === "fuga").t / 1000 - w.saiu) + " s depois de sair");
});
