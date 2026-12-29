# Coleira GPS: alerta de fuga

Primeira etapa da coleira. A regra do alerta é a definitiva; o cachorro, a base e o pingente ainda são simulados.

| Pasta | O que é |
|---|---|
| `painel/alerta.js` | A regra: recebe eventos da base e do pingente e decide avisos e ordens. Sem dependências; roda no Node, no navegador e no APK. |
| `painel/rota.js` | Rota pelas ruas até a última posição, refeita a cada posição nova. |
| `painel/mundo.js` | Simulação do bairro, do cachorro e dos aparelhos. |
| `painel/index.html`, `tela.js` | Tela do dono. |
| `android/` | App Android (`br.com.arvirtual.coleira`): a mesma tela dentro do APK, com notificação de fuga (som de alarme, vibração, botão **Ver rota**). |
| `testes/` | `node --test testes/*.test.js` |

Para ver no navegador, abra `painel/index.html`.

## Como o alerta decide

1. A base ouve o pingente por Bluetooth a cada 5 s. Em casa, GPS e celular ficam desligados.
2. 10 s sem ouvir a base, o pingente liga o GPS sozinho.
3. Duas posições seguidas fora da área segura, já descontada a imprecisão do GPS: **fugiu**.
4. 50 s sem ouvir e sem GPS: avisa mesmo assim, dizendo que ainda não tem a posição.
5. Na fuga, posição a cada 10 s; depois de 30 min, 1 min; depois de 2 h, 5 min. Bateria baixa espaça mais.
6. Base sem energia ou internet: avisa a queda, e o pingente vigia sozinho pelo GPS.

Os tempos do pingente em `mundo.js` (18 s para a primeira posição, 20 m de alcance da base) são suposições a medir no protótipo.

## Gerar o APK

Com Java 17+, Gradle 8.14 e o SDK do Android (`ANDROID_HOME`):

```bash
cd android && gradle assembleDebug
```

O APK de teste sai em `android/app/build/outputs/apk/debug/`. Para distribuir a clientes falta uma chave de assinatura
própria e permanente, como já existe para o app de gestão.

## O que falta para a coleira real

- **Servidor:** receber os eventos (com autenticação por aparelho), guardar o histórico e rodar `alerta.js` por cachorro.
- **Push (Firebase):** sem ele, a notificação só sai com o app aberto. O push deve chamar `Avisos.mostrar()`.
- **Mapa e ruas reais:** trocar o bairro fictício por um serviço de mapas e rotas, usando a localização do celular do dono.
- **Firmware** da base (ESP32) e do pingente.
