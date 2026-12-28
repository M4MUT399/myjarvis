# MyJarvis 1.5.0 · Registro para retomada (Codex e Claude Code)

28/12/2026. Branch local `fix/voz-repeticao`, criada a partir de 2ca68a8 (1.4.0). O serviço local em http://127.0.0.1:4310 já carrega esta versão.

## Causa confirmada

Seis turnos seguidos no histórico tinham perguntas diferentes e a mesma resposta, igual ao texto de uma missão salva. A 1.4 enviava notas e GitHub dentro da mensagem do usuário, e o Qwen 1.7B copiava a nota. As cópias no histórico reforçavam o erro. Com o Ollama real e esse histórico, 3 de 5 perguntas devolveram a frase. Sem as notas, nenhuma.

Defeito separado: PCM zerado faz o Whisper Base gerar "Eu não sei" em loop. Não foi a causa dos seis turnos.

## Mudanças

- `conversation.mjs`: pergunta sozinha na mensagem do usuário; notas e GitHub no system, só para perguntas de projeto e continuações, inclusive encadeadas; respostas copiadas não voltam ao modelo; eco detectado antes do áudio, com uma nova tentativa que mantém as evidências; contas pedidas com a operação completa; 8B na voz, 1.7B de reserva.
- `voice.mjs`, `voice-utils.js`: silêncio recusado antes do Whisper; transcrição em loop descartada; pausa maior depois de "Jarvis"; leitura começa em vírgula quando a primeira frase é longa.
- `speech.py`: Whisper Small se instalado, Base de reserva.
- `knowledge.mjs`: data de abertura dos PRs. Antes, a data da sincronização era dita como data de abertura.
- `server.mjs`, `talk.js`, `index.html`: ligação do fluxo, modelo e tempo no painel, erro claro.
- Versão 1.5.0 em `abrir-central.mjs`, `homologacao.html`, `server.mjs`, `index.html`, `README.md`. Regressões em `voice.test.mjs` e `test.mjs`.

## Testes

- `node --test --test-isolation=none *.test.mjs test.mjs`: 80 de 80. `bash -n Instalar-Voz.command`: ok.
- Navegador, 22 de 22 verificações: Chrome sem janela, página real, Whisper, Qwen e Kokoro reais, servidor isolado e cópia do banco com o histórico ruim. Cobriu conta, capital, continuação, pergunta livre, PRs, PR mais antigo, "Jarvis" com pausa, ruído, Cancelar, Minha vez, modo contínuo, parar conversa, troca de projeto e missão com confirmação.
- Simulado: o microfone. As falas foram vozes sintéticas do Kokoro injetadas na página.
- Não testado: voz humana, microfone físico, eco de caixa de som e inglês.

## Limites conhecidos

- Listar os PRs do Revline levou cerca de 12 s até o áudio, e a resposta citou 11 dos 13. Perguntas curtas: cerca de 1,5 a 4 s.
- Uma continuação solta logo após falar de PRs ("E da França?") é entendida como sobre o projeto.
- "Sim" isolado e nomes como My Harborly podem ser mal transcritos.
- O Qwen 8B ainda pode errar fatos.

## Pendências

- Nenhuma da 1.5. Edson testou a voz com o microfone real em 28/12/2026 e aprovou. A continuação está em `RETOMADA-1.6.md`.
