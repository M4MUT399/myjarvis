# MyJarvis · 0.1

Painel pessoal local de Revline, Goxl, My Harborly e 2MT. Português e inglês. Requer Node.js 22 ou 24. Sem pacotes npm.

## Primeiro uso no Mac Mini

Se já usa Homebrew, instale as ferramentas que faltam com `brew install node@24 gh`. Se necessário, use `export PATH="$(brew --prefix node@24)/bin:$PATH"` na sessão do Terminal.

```sh
gh auth login
gh repo clone M4MUT399/myjarvis
cd myjarvis
node server.mjs
```

Abra http://127.0.0.1:4310 no mesmo Mac. Encerre com Control+C. Para reiniciar, entre na pasta e execute novamente `node server.mjs`. Se já baixou o código, basta o Node para abrir o painel.

## Rotina

1. Selecione um projeto e registre uma missão pequena com critério de conclusão.
2. Use Atualizar GitHub para consultar via gh os repositórios definidos em server.mjs. Apenas GET de metadados, com data do último push em UTC e soma de issues e PRs abertos. A consulta depende de gh autenticado e acesso aos projetos. Confira com `gh auth status`. Nunca coloque tokens no código.
3. Registre decisões, marque missões concluídas e baixe o resumo em texto para planejar o próximo dia.

Dados ficam no armazenamento local deste navegador e perfil. Limpar dados do site apaga os registros. O resumo é uma exportação para leitura, sem restauração automática. Não registre segredos. Serviço restrito ao próprio Mac, sem login próprio. Não exponha a porta à internet. Sem execução de agentes, chamadas pagas ou alterações nos projetos.

Próximas etapas sugeridas: armazenamento SQLite com backup, integração de IA por projeto e revisão humana de propostas antes de qualquer escrita.
