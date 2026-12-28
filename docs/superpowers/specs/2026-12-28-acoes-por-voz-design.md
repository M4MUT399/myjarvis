# Ações pela conversa · desenho curto

Estado: aguardando aprovação do Edson. Nada foi construído.

## Intenção
O que for combinado falando com o Jarvis deve acontecer no MyJarvis. Hoje a voz conversa, navega e prepara uma missão que depende de clique.

**Escolha do Edson:** painel + agentes. Nada altera código.

## O que passa a funcionar
| Fala | Ação | Confirmação |
|---|---|---|
| "Precisamos testar o login" / "anota isso" | Cria missão no projeto aberto | Sim |
| "Decidimos lançar só no iOS" | Registra decisão | Sim |
| "Já terminei o teste do login" | Conclui a missão correspondente | Sim |
| "Atualize o GitHub" | Atualiza os dados locais | Não, só leitura |
| "Peça ao Codex para revisar o PR 146" | Prepara e envia a análise | Sim |
| "O Codex já terminou?" / "o que ele respondeu?" | Lê a fila e resume a resposta | Não, só leitura |

## Regras
- O Jarvis repete a ação, o projeto e o texto. Só executa após um "sim".
- O "sim" vale uma vez, por 60 segundos, para aquela proposta. Precisa ser a fala inteira. Trocar de projeto, fechar a janela ou mudar de assunto cancela.
- "Não, troque por..." gera uma nova proposta. Dúvida nunca vira execução.
- Depois da proposta, o microfone abre uma vez para ouvir a resposta. Os botões Confirmar e Cancelar ficam na tela.
- "Feito" só é dito depois que o banco ou a fila confirmar.
- Toda ação executada fica registrada em um histórico no painel.

## Envio aos agentes
- A pergunta falada nomeia o destino: "Enviar ao Codex, da OpenAI? Vai a missão com trechos do GitHub do Revline."
- O texto completo aparece na tela antes do "sim", como na prévia atual.
- Missões e decisões salvas não vão junto, a menos que o Edson peça.
- Codex e Claude Code continuam sem ferramentas, sem acesso a arquivos e com o limite atual de 12 execuções na fila.
- Isto muda uma regra anterior do projeto, que proibia envio externo por voz.

## Fora do escopo
Alterar código, abrir ou juntar PR, banco de dados, publicação, pagamentos, mensagens a terceiros, comandos de Terminal, apagar registros e escuta permanente.

## Abordagens
1. **Só frases fixas.** Previsível, mas exige decorar comandos. Não atende a "o que vamos conversando".
2. **O Qwen aciona tudo sozinho.** Natural, mas um erro de reconhecimento viraria ação.
3. **O Qwen propõe, o servidor confere, o Edson confirma (escolhida).** Frases claras são reconhecidas por regra. O resto passa pelo Qwen3 8B, que só pode devolver uma ação da lista. O servidor valida e guarda a proposta. O modelo nunca executa.

## Construção
- `actions.mjs` (novo): lista fechada de ações, validação, proposta de uso único e histórico em SQLite.
- `server.mjs`: rota para propor, confirmar e cancelar. Reaproveita missões, notas e sincronização existentes.
- `talk.js` e `voice-utils.js`: estado de confirmação, "sim" e "não", aviso de término.
- Se o agente terminar com a janela de voz aberta e o microfone parado, o Jarvis avisa falando. Caso contrário, o aviso fica no painel.

## Pronto quando
- Conversa comum não gera proposta indevida e pedidos reais geram a ação certa, medidos com o Qwen real em frases variadas.
- Nenhum teste executa ação sem confirmação, com "sim" repetido, vencido ou de outro projeto.
- O fluxo passa no navegador com voz simulada e banco isolado. Os envios de teste usam agentes simulados, sem gastar cota.
