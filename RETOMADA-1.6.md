# MyJarvis 1.6.0 · Registro para retomada (Codex e Claude Code)

28/12/2026. Branch `feat/voz-acoes`, criada a partir de 251c2b2 (1.5.0). Desenho aprovado em `docs/superpowers/specs/2026-12-28-acoes-por-voz-design.md`.

## Decisão do Edson

Aprovou o envio de análises ao Codex e ao Claude Code depois de um "sim" falado. Isso substitui, só para esse caso, a regra anterior de não enviar nada externo por voz. Código, bancos, publicação, PRs, pagamentos e mensagens a terceiros continuam fora.

## Mudanças

- `actions.mjs`: entende o pedido (regras primeiro, Qwen 8B depois), guarda uma proposta por vez, valida a confirmação, executa e registra na tabela `actions`.
- `server.mjs`: rota `POST /actions`, com a mesma trava de geração local do chat.
- `talk.js`, `index.html`: proposta, confirmação, botões, aviso de término e histórico.
- `conversation.mjs`: a resposta falada nunca afirma que executou algo.
- `desktop.mjs`: abre a janela do Opensky.
- `mac.mjs`: lê pedidos sobre o Mac por regras fixas, guarda a proposta e inicia o motor.
- `mac-engine.cjs`: roda dentro do Opensky instalado (`ELECTRON_RUN_AS_NODE`, via `/usr/bin/open`) e usa as permissões dele. Fala com o servidor por socket em pasta temporária privada e encerra após dois minutos parado.

## Testes

- `node --test --test-isolation=none *.test.mjs test.mjs`: 113 de 113 nesta etapa; o total atual está no fim do arquivo.
- Compreensão com o Qwen real: 74 de 76 frases. As duas perdidas viraram conversa comum, sem ação. Cerca de metade foi usada para ajustar as regras; as 22 últimas eram inéditas e acertaram todas.
- Navegador com página, Whisper, Qwen e Kokoro reais: 17 de 17 nas ações e 20 de 20 na regressão da conversa.
- Simulado: voz sintética, microfone virtual e agentes. Nenhuma cota foi gasta.
- Não testado: voz humana nas ações, envio real a Codex e Claude Code pela voz, e inglês.

## Limites conhecidos

- "Sim" e "não" isolados são mal transcritos. O Jarvis pede "sim, pode" e "não, cancela".
- Grafias erradas de "sim" (`blurredYes`) valem só para ações locais, nunca para envio.
- Fechar a página encerra o acompanhamento do aviso. O resultado continua na central de agentes.

## Opensky dentro do MyJarvis (28/12/2026)

O Edson escolheu "Motor no MyJarvis": o Jarvis comanda o motor, ele confirma cliques, e a IA não dita texto. Desenho em `docs/superpowers/specs/2026-12-28-opensky-no-myjarvis-design.md`.

- Motor real iniciado pelo MyJarvis: responde em 0,13 s e informa a falta de permissão sem agir.
- Modelo de tela real em uma janela sintética: 8 de 9 botões certos, 1 não encontrado, 2 ausentes reconhecidos como ausentes. Primeira resposta em 10 s, as outras em cerca de 0,5 s.
- Whisper real com voz sintética: 21 de 24 pedidos entendidos. "Role para cima" e "CapCut" falharam. "Suba a página" funciona.
- Navegador com motor simulado: 14 de 14, incluindo painel encoberto.
- Uso real com as duas permissões ligadas (28/12), por pedidos de texto ao serviço: clique na Calculadora, digitação no Editor de Texto, leitura da tela (3 a 7 s) e rolagem conferidos no resultado. Clique pela imagem: 6 de 6 numa foto de janela aberta na Pré-Visualização.
- Correção: a rolagem parava como se alguém tivesse mexido no mouse, porque o macOS informa a nova posição do ponteiro com atraso. O motor agora move, espera 80 ms e rola: 8 de 8, antes 4 de 8.
- O Mac tem duas telas, e o Opensky só trabalha na principal. O `mac-engine.cjs` escolhe a tela onde está o meio da janela.
- Não testado: controle do Mac com a voz do Edson no microfone e botões reais achados só pela imagem.

## Voz natural (28/12/2026)

O Edson ouviu as amostras e escolheu a Chatterbox. Supertonic 3 e Pocket TTS também estão em `~/.myjarvis/voice-lab`, com `comparar.html` e as amostras.

- `natural.py`: processo separado da Chatterbox compactada. `neural.mjs` e `server.mjs` iniciam só quando a voz está escolhida e recorrem ao Kokoro se ela falhar.
- Aceleração: 8 bits, metade dos passos de som e referência de 4,5 s. Frase curta de 5,7 s para 1,5 s. A versão pronta tem 0,96 GB (`voice-lab/chatterbox-rapida`, gerada por `voice-lab/compactar.py`).
- 4 bits não ficou mais rápido em média e errou mais palavras.
- Conversa completa no navegador isolado: 20 de 20 com a voz nova e 20 de 20 com a atual. Primeiro som em conversa comum: cerca de 2,2 a 4,1 s contra 1,4 a 2,9 s. Pergunta sobre PRs: 16 s contra 10 s.
- Com o Qwen escrevendo um texto longo, a frase curta levou 8 s e a memória livre caiu para 16%.
- O Edson escolheu a Natural masculina como padrão. A preferência salva passou para `jarvisVoice16-`, então a escolha antiga não vale mais. O instalador não baixa esta voz.

### Espera nas perguntas de projeto (28/12/2026)

Os números acima são de antes desta etapa. Causas medidas e correções:

- O Qwen levava 6,4 s só para ler os dados do projeto. `prepareChat` agora lê a parte fixa durante a escuta (`projectPrefix`), o que deixa 2,6 s. Pergunta geral cancela com `stopPreparing`.
- O Qwen omitiu um PR aberto na lista. `quick.mjs` responde quais, quantos, mais antigo e mais recente direto do inventário.
- O cache do MLX em `natural.py` crescia até 3,7 GB, o Mac usava o disco e o Whisper ia de 0,26 para 3,5 s. Limite de 128 MB, sem perda de velocidade.
- Até o primeiro som no navegador isolado: quais PRs, 16,2 para 3,2 s; o mais antigo, 14,1 para 2,9 s. As perguntas de projeto que dependem do Qwen seguem mais lentas, cerca de 5 a 8 s.

### Troca para a voz rápida (28/12/2026)

O Edson testou a Chatterbox no microfone: lenta e com fala arrastada. Ele prefere a voz do Claude Duet, que roda nos servidores da Anthropic, e escolheu seguir local com a Supertonic 3.

- `fast.py`: processo da Supertonic no processador, 5 etapas, ritmo 1,2. São cerca de 16 letras por segundo contra 11,6 da Chatterbox. Acima de 1,25 o Whisper passa a errar mais palavras. A preferência salva passou para `jarvisVoice17-`.
- Primeiro som no navegador isolado: conversa curta de 1,3 a 2,7 s; quais PRs, 1,3 s; resposta longa, 2,6 s. Pergunta de projeto pelo Qwen ainda chega a 8 s.
- O teste dele mostrou respostas falsas ("vou ajustar", "estou fazendo", "vou sair do projeto"). `pledges` em `conversation.mjs` barra a abertura da resposta. Uma promessa no meio de uma resposta longa ainda pode passar.
- Novos pedidos atendidos sem o Qwen: ritmo da fala, sair do projeto, resumo de todos os projetos e "você já está fazendo?".
- O aplicativo Opensky aberto segura cerca de 3 GB com modelos próprios. O Jarvis não precisa dele aberto.
- Testes: `node --test` 117, conversa completa em duas partes, ações 17 de 17 e controle do Mac 14 de 14.
- O Edson aprovou esta versão e autorizou o commit e o PR, sem juntar na main.
