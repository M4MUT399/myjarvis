# MyJarvis 2.0.1 · Registro para retomada (Codex e Claude Code)

29/12/2026. Branch `feat/claude-conversa-e-mac`. A 2.0 e a 2.0.1 entraram juntas em um só commit, ainda não publicado.

## A repetição relatada

O pedido de retomada descrevia a 1.4.0. A causa já estava corrigida desde a 1.5.0 (veja `RETOMADA-1.5.md`): o Qwen copiava uma nota salva. No histórico real, os únicos turnos com perguntas diferentes e a mesma resposta longa são os seis da 1.4. A resposta curta que se repete em 29/12 é o aviso "Preciso do seu sim.", esperado antes de confirmações.

A 2.0 foi testada com um histórico sintético igual ao que causava o defeito. Não repetiu, nem com o Qwen local nem com o Claude.

## Defeitos encontrados e corrigidos

- `speech.py`: janela do Whisper (`audio_ctx`) curta demais. Em frases de cerca de 9 s, repetia ou inventava texto no fim. "E da França?" virava "Ida França". Agora `max(768, 1,5 x duração)`.
- `voice-utils.js`: a dica do Whisper ganhou uma pergunta de continuação. "Para a conversa", "parar conversas" e "Revlines" são reconhecidos como comandos.
- `talk.js`: depois de "Jarvis" sozinho, o microfone fechava durante a transcrição e o começo da pergunta se perdia ("Quanto é 9 menos 4" virou "99 - 4"). Agora fica aberto (`keep`) até o texto chegar.
- Versão 2.0.1 em `abrir-central.mjs`, `homologacao.html`, `server.mjs`, `index.html` e `README.md`. Três regressões em `voice.test.mjs`.

## Testes

- `node --test --test-isolation=none *.test.mjs test.mjs`: 206 de 206. `bash -n Instalar-Voz.command`: ok.
- Janela do Whisper, 36 amostras curtas: 28 acertos com 512, 32 com 768. Tempo médio de 124 para 135 ms. Em 15 falas de 5 a 30 s, a fórmula nova não perdeu nem repetiu trechos.
- Navegador sem janela, página real, servidor isolado, dados sintéticos, Whisper real:
  - Qwen local: conta, capital, duas continuações, pergunta livre, PRs, pergunta repetida de propósito, "Jarvis" com pausas de 0,3, 0,7 e 1,1 s e com pausa longa. 13 de 14; a falha é do verificador, que não aceitava a grafia "Tokio".
  - Claude: ruído, Cancelar, Minha vez, falar por cima, troca de projeto, missão recusada e parar conversa. 12 de 12. As perguntas da primeira lista passaram com o Claude antes da correção final e não foram repetidas depois dela.
- Primeiro som: 1,4 a 4,8 s com o Qwen; 2,2 a 3,2 s com o Claude.
- Simulado: microfone e voz (Kokoro).
- Não testado: voz humana, microfone físico, eco de caixa de som e inglês.

## Limites conhecidos

- Com o Claude pronto, a conversa vai para a Anthropic pelo plano do Edson. O Qwen só responde quando o Claude está fora de alcance.
- "E o Goxl?" ainda é ouvido como "Eu gosto" ou "Eu, Goxl".
- Se o histórico tem respostas repetidas antigas, o Claude pode comentar isso nas primeiras respostas.

## Como retomar

1. Edson testa com o microfone real: uma pergunta, uma continuação e "Jarvis", pausa, pergunta.
2. Publicar a branch e abrir o PR, com autorização dele.
