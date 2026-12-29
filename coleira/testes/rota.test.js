const test = require("node:test");
const assert = require("node:assert/strict");
const Rota = require("../painel/rota.js");
// quadra de 100 x 100:  0-1 embaixo, 2-3 em cima
const mapa = { nos: [[0, 0], [100, 0], [0, 100], [100, 100]], ruas: [[0, 1], [1, 3], [0, 2]] };

test("contorna a quadra em vez de cortar por dentro", () => {
  const r = Rota.calcular(mapa, [20, 0], [100, 80]);
  assert.equal(Math.round(r.metros), 160);
  assert.deepEqual(Rota.proxima(r.pontos), { metros: 80, virar: "esquerda" });
});
test("mesma rua: vai direto", () => {
  const r = Rota.calcular(mapa, [20, 0], [70, 0]);
  assert.equal(Math.round(r.metros), 50);
  assert.equal(Rota.proxima(r.pontos).virar, null);
});
test("vira à direita", () => {
  assert.equal(Rota.proxima([[0, 0], [0, 50], [50, 50]]).virar, "direita");
});
test("sem ligação entre as ruas devolve null", () => {
  assert.equal(Rota.calcular({ nos: [[0, 0], [10, 0], [0, 50], [10, 50]], ruas: [[0, 1], [2, 3]] }, [1, 0], [1, 50]), null);
});
