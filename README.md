# MyJarvis · 0.6

Painel pessoal para Revline, Goxl, My Harborly e 2MT em português e inglês. Node 24, SQLite integrado, GitHub CLI e Ollama. Sem instalação de pacotes npm.

## Atualizar da v0.3, v0.4 ou v0.5

Se quiser uma cópia legível das missões, clique em **Baixar resumo**. Pare o servidor manual com Control+C e rode no Terminal do Mac Mini.

```sh
cd ~/myjarvis
export PATH="$(brew --prefix node@24)/bin:$PATH"
git pull --ff-only && node server.mjs
```

Abra http://127.0.0.1:4310 no mesmo navegador e perfil da v0.3. Recarregue com Command+Shift+R. Use uma aba de cada vez ao editar. As missões e decisões são importadas para SQLite na primeira abertura. Se a importação falhar, mantenha os dados do navegador e recarregue. Após a migração, a cópia antiga fica em localStorage sob missions-v03-backup. O resumo em texto inclui missões e decisões, sem histórico do chat.

Se instalou o início automático, não abra um segundo servidor. Use `cd ~/myjarvis && git pull --ff-only && node login.mjs restart`. Confirme a versão 0.6 no topo e atualize o GitHub para carregar as descrições dos PRs. Se uma CLI instalada depois do LaunchAgent não aparecer, execute `node login.mjs install` no Terminal com o PATH correto.

## Consenso executivo · 0.6

1. Clique em **Atualizar GitHub**. Abra uma missão na **Fila e histórico** com pelo menos duas respostas concluídas e nenhuma execução em andamento. Missões da v0.5 também funcionam. Respostas incompletas, canceladas ou com falha não entram no consenso.
2. Confira o agente selecionado (Codex por padrão). **Incluir índice atual do GitHub** adiciona dados do último índice local do projeto, identificados por referências G, separadas das referências numéricas do pedido original. Confira a data de coleta. A opção começa desmarcada.
3. Clique em **Gerar consenso**. Confira o destino, as respostas anteriores, o pedido original e os eventuais cortes indicados por **shortened**. A síntese gera uma nova execução e pode consumir cota. O texto pode incluir dados de outros provedores. Para processamento local, escolha Qwen. O limite local para a soma das respostas anteriores é de aproximadamente 6.900 caracteres, contra 65.000 para um agente externo.
4. Leia o resultado na nova missão. **Solicitar revisão** prepara uma segunda avaliação com outro agente, normalmente Claude Code. Se incluir o índice novamente, as novas referências começam com R. Revise o texto antes de autorizar. **Aprovar plano** registra uma decisão local reversível. Nenhum desses botões altera os projetos ou publica código.
5. **+ Missão** abre um rascunho editável de até 500 caracteres. Você pode selecionar um trecho da resposta ou usar uma recomendação com caixa de seleção. **Salvar missão** cria uma tarefa local no projeto. Para enviá-la, use **Revisar** e confira a prévia.
6. **Relatório executivo** reúne os quatro projetos, o último consenso de cada um com sua aprovação, tarefas pendentes e estatísticas acumuladas da fila. Os tempos médios consideram só execuções concluídas. Esta tela é local e não envia os quatro projetos a uma IA.

As respostas aceitam um subconjunto de Markdown com títulos, listas, tabelas, ênfase e código. HTML embutido é exibido como texto. **Copiar** usa o Markdown original. Para exportar, use **PDF** na resposta ou **Imprimir / PDF** no relatório e escolha **Salvar como PDF** na janela de impressão. Não compartilhe o arquivo sem conferir dados privados.

## Central de agentes · 0.6

1. Escolha um projeto. O padrão é apenas Qwen local, sem anexos. Para um teste curto, peça "Responda em português com a palavra pronto". Clique em **Revisar missão** e confira a prévia.
2. Marque **Incluir amostras do GitHub** para acrescentar trechos do índice do projeto. A central usa recuperação textual. Não inclui automaticamente chat nem notas. O botão **Revisar** em uma missão copia o texto dela para o rascunho. Confira os dados privados e as datas antes de enviar.
3. Para comparar, selecione dois ou três agentes. O servidor fixa os destinos, a prioridade e o texto na prévia por cinco minutos. Autorize explicitamente os provedores indicados na caixa de confirmação. Cada agente recebe a mesma solicitação, sem ver a resposta dos outros. A seleção volta ao Qwen ao mudar de projeto.
4. Abra **Fila e histórico** para ver as respostas, o texto autorizado, a duração e os tokens, quando informados. O resumo para download inclui as execuções aprovadas hoje no horário de Orlando, os estados atuais e as notas dos quatro projetos. Não inclui os prompts da fila nem as respostas. É um relatório sob demanda. Contagens de tokens dos provedores não equivalem a custos ou saldo de assinatura.

O servidor executa uma missão de agente por vez, com até 12 execuções pendentes ou ativas. Alta prioridade passa à frente das que ainda aguardam. Cancelar tenta interromper a solicitação local e não desfaz chamadas já enviadas. Reiniciar interrompe a fila sem reenvio automático. A aprovação autoriza análise de texto, sem edição, merge, execução de código do projeto ou publicação.

O servidor verifica a CLI e o login ao abrir o painel, a cada dois minutos enquanto visível e no botão **Verificar conexão**. Disponibilidade não comprova cota ou sucesso da próxima chamada. Use `codex login status` e `claude auth status` no Mac. As integrações esperam Codex com ChatGPT e Claude Code com Claude.ai. A ausência de uma CLI não impede o uso local. As CLIs precisam aceitar as opções de execução não interativa presentes em agents.mjs. Em caso de erro, confira as versões e os logins. Não envie URLs de autorização ou dados de conta.

A prévia mostra o texto enviado pelo MyJarvis à CLI. As CLIs têm instruções internas, metadados e políticas próprias. Os processos rodam em pasta temporária, com argumentos fixos e entrada padrão. Codex usa sandbox somente leitura com shell, apps e pesquisa web desativados. Claude usa modo de impressão, sem ferramentas e sem servidores MCP. Não há isolamento de conta de sistema. Mantenha as CLIs confiáveis e não exponha o painel na rede. Prompts aprovados e resultados ficam no SQLite e nos backups, separados do histórico do chat. Limpar conversa não apaga as missões. Conteúdo externo pode ser retido conforme o provedor.

## Primeiro uso em outro Mac

Com Homebrew instalado, execute apenas as etapas que faltarem.

```sh
brew install node@24 gh ollama
export PATH="$(brew --prefix node@24)/bin:$PATH"
gh auth login
gh repo clone M4MUT399/myjarvis
cd myjarvis
brew services start ollama
ollama pull qwen3:8b
node server.mjs
```

## Fluxo diário

1. Selecione **Atualizar GitHub**. Aguarde a consulta aos oito repositórios com as credenciais do gh. Confira o horário e avisos de dados parciais. Em caso de falha, confira `gh auth status`. É preciso acesso de leitura a código, issues e PRs.
2. Escolha o projeto. O quadro **Evidências** mostra contagens por padrão de nome, referências de autenticação encontradas nos trechos e arquivos alterados em vários PRs. Use **Explorar arquivos indexados** para filtrar caminhos. Os links de arquivos abrem o commit consultado. Em **Ver fontes**, examine amostras e a lista parcial de mudanças em cada PR.
3. Use **Analisar projeto · GitHub** para pedir três sugestões com referências. O servidor rejeita números fora das fontes enviadas. A pertinência de cada citação precisa de revisão humana. Perguntas livres usam texto livre e podem conter erros. Em cada resposta nova, abra a lista de fontes enviadas para conferir o contexto. A análise estruturada ignora conversas anteriores. O chat livre inclui até três interações abreviadas. Ambos usam até dez registros recentes (1.600 caracteres) do projeto.
4. Mantenha decisões e tarefas manuais separadas. Os dados de saúde do Mac são atualizados a cada minuto. A carga média de um minuto mede a fila de trabalho, não uma porcentagem. RAM livre difere de memória disponível.

## Cobertura e limites

As consultas GraphQL e REST são de leitura. O índice persiste o último resultado bem-sucedido por repositório. Uma falha pode deixar dados antigos. Confira a data antes de decidir. Não há atualização em segundo plano. O filtro exclui caminhos ocultos, exceto workflows, e alguns diretórios gerados e nomes sensíveis. Árvores truncadas, arquivos fora do padrão e zeros não comprovam ausência de uma funcionalidade. O painel não executa testes, migrations, merges ou deploys.

O índice de nomes vem da árvore recursiva da branch padrão. Apenas alguns arquivos de até 150 KB fornecem trechos e marcadores, por exemplo README, manifests, entrada do app, login, autenticação, documentação, migration, teste e workflow. A consulta pagina todos os PRs abertos e amostra até oito issues por repositório. A prévia mostra quantos títulos de PRs couberam no contexto e destaca rascunhos. A descrição é parcial e representa o relato do autor, sem confirmar implantação. A comparação usa até 30 caminhos por PR com adições e exclusões por arquivo. Sobreposição não comprova conflito. O chat usa até 7.500 caracteres de fontes. Na central, o orçamento para o índice é de 9.200 caracteres com Qwen (6.800 quando há diff), 22.000 com Claude ou 26.000 com Codex sozinho. Ao comparar agentes vale o menor limite para que recebam o mesmo texto.

**Amostra de diff** fica disponível ao marcar **Incluir amostras do GitHub** numa nova missão. Selecione um PR na lista. O servidor lê alterações por demanda, confere se o PR está aberto e se o commit corresponde ao índice. Atualize o GitHub se a branch mudou. São trechos parciais, limitados a 2.400 caracteres com Qwen ou 10.000 só com agentes externos. O filtro exclui vários tipos de arquivo, linhas suspeitas, arquivos sem patch textual e contexto sem mudanças. Não é uma revisão integral. Confirme quais trechos entraram na prévia antes de enviar.

A busca textual funciona por padrão. Para experimentar busca semântica no Mac, execute `ollama pull nomic-embed-text` e marque **Busca semântica opcional**. O primeiro uso gera vetores só para as amostras do projeto. Eles ficam em RAM. Em caso de indisponibilidade, o chat usa texto e sinaliza a alternativa nas fontes. Para poupar memória, deixe a opção desmarcada.

## Dados e segurança

Uso pessoal apenas em 127.0.0.1, sem autenticação de usuário no painel. Não exponha a porta à rede. As consultas ao GitHub usam a conta local. Os textos vão ao Ollama em 127.0.0.1:11434. A filtragem é parcial. Não insira segredos e trate o banco, o navegador e os backups como dados privados. Use FileVault. O SQLite não tem criptografia própria.

O chat livre e o agente Qwen usam contexto de 8.192 tokens. A resposta tem limite de 3.072 tokens por chamada. Quando o Ollama informa corte por tamanho, há uma continuação automática no máximo, com sinalização se ainda faltar conteúdo. O plano estruturado de três itens não concatena JSON incompleto.

O banco fica em ~/.myjarvis/chat.sqlite. O servidor copia o banco existente antes da inicialização se ainda não houver backup do dia UTC e tenta novamente a cada 24 h. Retém até sete arquivos backup-AAAA-MM-DD.sqlite na mesma pasta. Guarde também uma cópia externa protegida. Para restaurar, pare o servidor, preserve o banco atual e copie o backup desejado como chat.sqlite. Limpar conversa apaga as mensagens daquele projeto do banco ativo, mas não das cópias anteriores.

## Início automático opcional no login do macOS

Depois de testar manualmente, pare o servidor com Control+C e rode `node login.mjs install` dentro da pasta do projeto. O LaunchAgent do usuário inicia o painel no login e usa o Node e PATH atuais. O Ollama continua sob gestão do Homebrew. Se mudar o caminho do Node ou da pasta, reinstale o agente. O painel não fica acessível com o Mac desligado ou em repouso.

- Depois de atualizar com `git pull --ff-only`, use `node login.mjs restart`.
- Para desativar e voltar ao modo manual, use `node login.mjs remove`.
- Consulte ~/.myjarvis/startup.log em caso de falha. Não execute o modo manual e o automático juntos.

## Testes

`node test.mjs && node agents.test.mjs && node consensus.test.mjs` usa dados temporários e respostas simuladas sem acessar seus repositórios ou consumir cota.
