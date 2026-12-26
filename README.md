# MyJarvis · 0.4

Painel pessoal para Revline, Goxl, My Harborly e 2MT em português e inglês. Node 24, SQLite integrado, GitHub CLI e Ollama. Sem instalação de pacotes npm.

## Atualizar a partir da 0.3

Se quiser uma cópia legível das missões, clique em **Baixar resumo**. Pare o servidor manual com Control+C e rode no Terminal do Mac Mini.

```sh
cd ~/myjarvis
export PATH="$(brew --prefix node@24)/bin:$PATH"
git pull --ff-only && node server.mjs
```

Abra http://127.0.0.1:4310 no mesmo navegador e perfil da v0.3. Recarregue com Command+Shift+R. Use uma aba de cada vez ao editar. As missões e decisões são importadas para SQLite na primeira abertura. Se a importação falhar, mantenha os dados do navegador e recarregue. Após a migração, a cópia antiga fica em localStorage sob missions-v03-backup. O resumo em texto inclui missões e decisões, sem histórico do chat.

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

O índice de nomes vem da árvore recursiva da branch padrão. Apenas alguns arquivos de até 150 KB fornecem trechos e marcadores, por exemplo README, manifests, entrada do app, login, autenticação, documentação, migration, teste e workflow. Até oito issues e oito PRs abertos por repositório são amostrados. A comparação usa até 30 caminhos por PR com adições e exclusões por arquivo. Sobreposição não comprova conflito. O painel não lê diffs completos. O contexto do GitHub tem até 5.800 caracteres de fontes classificadas por pergunta e projeto.

A busca textual funciona por padrão. Para experimentar busca semântica no Mac, execute `ollama pull nomic-embed-text` e marque **Busca semântica opcional**. O primeiro uso gera vetores só para as amostras do projeto. Eles ficam em RAM. Em caso de indisponibilidade, o chat usa texto e sinaliza a alternativa nas fontes. Para poupar memória, deixe a opção desmarcada.

## Dados e segurança

Uso pessoal apenas em 127.0.0.1, sem autenticação de usuário no painel. Não exponha a porta à rede. As consultas ao GitHub usam a conta local. Os textos vão ao Ollama em 127.0.0.1:11434. A filtragem é parcial. Não insira segredos e trate o banco, o navegador e os backups como dados privados. Use FileVault. O SQLite não tem criptografia própria.

O banco fica em ~/.myjarvis/chat.sqlite. O servidor copia o banco existente antes da inicialização se ainda não houver backup do dia UTC e tenta novamente a cada 24 h. Retém até sete arquivos backup-AAAA-MM-DD.sqlite na mesma pasta. Guarde também uma cópia externa protegida. Para restaurar, pare o servidor, preserve o banco atual e copie o backup desejado como chat.sqlite. Limpar conversa apaga as mensagens daquele projeto do banco ativo, mas não das cópias anteriores.

## Início automático opcional no login do macOS

Depois de testar manualmente, pare o servidor com Control+C e rode `node login.mjs install` dentro da pasta do projeto. O LaunchAgent do usuário inicia o painel no login e usa o Node e PATH atuais. O Ollama continua sob gestão do Homebrew. Se mudar o caminho do Node ou da pasta, reinstale o agente. O painel não fica acessível com o Mac desligado ou em repouso.

- Depois de atualizar com `git pull --ff-only`, use `node login.mjs restart`.
- Para desativar e voltar ao modo manual, use `node login.mjs remove`.
- Consulte ~/.myjarvis/startup.log em caso de falha. Não execute o modo manual e o automático juntos.

## Testes

`node test.mjs` usa dados locais temporários e não requer acesso aos seus repositórios.
