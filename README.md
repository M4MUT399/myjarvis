# MyJarvis · 2.0.1

Painel pessoal para Revline, Goxl, My Harborly e 2MT em português e inglês. Node 24, SQLite integrado, GitHub CLI e Ollama. Sem instalação de pacotes npm.

## Assistente com ferramentas · 2.0

O Claude agora age por meio de ferramentas do próprio MyJarvis. Ele só pede. O servidor confere os argumentos, decide se precisa do seu sim, executa e registra. Tudo fica na **Central** (botão no topo do painel): tarefas, avisos, memória, permissões, integrações, voz e registro.

### O que ele faz

| Área | Exemplos | Pede o seu sim |
|---|---|---|
| Consultar | projetos, GitHub, arquivos, documentos, páginas, conversas antigas, Agenda, Gmail, Drive, Notion | Não |
| Neste Mac | abrir sites e apps, rolar, nova aba, lembretes, arquivo novo, projeto novo, tarefa em segundo plano, cópia de segurança | Não |
| Alterar | missões, decisões, arquivo existente, renomear ou arquivar projeto, rotinas, programar | Sim |
| Crítico | evento na Agenda, rascunho no Gmail, apagar memória | Sempre |

O Jarvis não envia mensagens, não compra, não paga, não publica, não faz deploy e não apaga arquivos. Não existe ferramenta para isso.

### Autonomia

- **1 · Assistido** pergunta antes de qualquer ação. **2 · Operacional**, o padrão, faz o que é reversível. **3 · Autônomo** só pergunta o que é crítico.
- Cada ferramenta pode ser sempre permitida ou bloqueada. Só o painel muda isso, nunca o modelo.
- Depois de ler página, arquivo, e-mail ou texto de repositório, qualquer mudança pede o seu sim, em todos os níveis. A exceção é criar um arquivo novo na pasta Jarvis. Assim, uma ordem escondida em um documento não age sozinha.
- Depois de ler dados seus, o mesmo pedido não pesquisa na internet nem abre páginas.
- **Parar tudo** corta o que está rodando e desliga as ferramentas até você religar.
- **Modo privado** não grava a conversa no histórico nem na memória. O texto ainda vai para a Anthropic.

### Voz

- **Falar por cima** interrompe a resposta. Com alto-falante alto, use fone ou baixe a sensibilidade. Se o Jarvis ouvir a própria voz, desliga a interrupção até recarregar a página.
- **Palavra “Jarvis”:** ligue em Central, Voz. Aceita “Jarvis”, “Ei, Jarvis”, “Olá, Jarvis”, “My Jarvis”, “Jarvis, acorde” e “Jarvis, preciso de você”. O microfone fica aberto e o indicador do navegador aparece. O que você diz sem o nome é reconhecido no Mac e descartado. O painel precisa estar aberto, e o navegador exige um clique na página depois de recarregar.
- **Imediatos:** “que horas são”, “pare de falar”, “aumente o volume”, “fale mais devagar”, “altere sua voz”, “desative o microfone”, “mostre suas configurações”, “parada de emergência”.
- Volume, silêncio, sensibilidade, microfone e saída de som ficam guardados no navegador.

### Tarefas, lembretes e programação

- As tarefas rodam uma por vez e sobrevivem a um reinício. Uma tarefa que já alterou algo nunca se repete sozinha. As outras tentam até três vezes.
- Lembretes e rotinas dependem do Mac ligado e acordado. Os atrasados avisam quando o Mac volta.
- O agente de programação trabalha em uma cópia (`git worktree`) em `~/.myjarvis/oficina`, em um branch `jarvis/…`. Sua pasta não é tocada, e nada é gravado em commit nem enviado. Os comandos rodam no sandbox do macOS, sem rede e sem ler sua pasta pessoal. Para remover uma cópia, use `git worktree remove` no projeto.
- Arquivos criados ficam em `~/Jarvis`. Ao alterar um deles, a versão anterior vai para `~/Jarvis/.versoes`.

### Permissão para ler pastas

Na primeira leitura de Documentos, Downloads ou Mesa, o macOS mostra uma janela pedindo acesso para o Node. Responda a ela e repita o pedido. Para mudar depois, use Ajustes, Privacidade e Segurança, Arquivos e Pastas.

### Integrações

Agenda, Gmail, Drive e Notion usam os conectores da sua conta do Claude. O MyJarvis não guarda chave de nenhum deles. Ligue ou desligue em claude.ai, Configurações, Conectores, e confira com **Testar** na Central.

### Configuração e custo

Nenhuma chave é necessária. O arquivo `.env.example` mostra as opções de porta e pastas. O uso conta no seu plano do Claude, sem cobrança separada. O valor em dólares na Central é o preço que os mesmos tokens teriam na API. O limite mensal pausa só as tarefas em segundo plano.

## Ações por voz · 1.6

A conversa agora pode registrar e enviar, sempre depois da sua confirmação. O Jarvis diz o que entendeu, mostra o texto na tela e abre o microfone uma vez para a resposta.

| Você diz | O que acontece |
|---|---|
| “Precisamos testar o pagamento antes do lançamento.” | Propõe criar a missão |
| “Decidimos lançar primeiro só no iPhone.” | Propõe registrar a decisão |
| “Já terminei o teste do login.” | Propõe concluir a missão correspondente |
| “Peça ao Codex para revisar o PR 27.” | Mostra o texto completo e propõe o envio |
| “O Codex já terminou?” e “O que o Codex respondeu?” | Informa o andamento ou resume a resposta |
| “Atualize o GitHub.” | Atualiza os repositórios, sem confirmação |

- Responda **“sim, pode”** ou **“não, cancela”**. O Whisper erra muito o “sim” e o “não” sozinhos. Os botões **Confirmar** e **Não fazer** valem o mesmo.
- Para corrigir, diga “não, troque por…” ou edite o texto na tela e clique em **Confirmar**. O texto de um envio a agente não é editável.
- A confirmação vale uma vez, por 60 segundos, para aquela proposta. Mudar de assunto ou de projeto e fechar a janela cancelam.
- Criar, registrar e concluir também aceitam grafias erradas comuns de “sim”, como “Sing”. O envio a agentes exige um “sim” bem entendido.
- **O envio ao Codex vai para a OpenAI e o envio ao Claude Code vai para a Anthropic.** Segue o texto mostrado na tela, com trechos do GitHub do projeto. Missões e decisões só vão junto se você pedir. Os agentes não recebem ferramentas e não alteram código.
- Quando o agente termina, o painel avisa. O aviso só é falado se a janela de voz estiver aberta e parada.
- O que foi feito por voz fica em **Ações feitas por voz**, na área de missões do projeto.
- Apagar, publicar, pagar, juntar PRs e mandar mensagens a outras pessoas são recusados.

## Correção da conversa por voz · 1.5

A 1.4 podia responder sempre a mesma frase. Causa medida com o Ollama real: a voz enviava notas e trechos do GitHub dentro da mensagem do usuário, e o Qwen copiava uma nota de tarefa em vez de responder. A cópia entrava no histórico e realimentava o erro nos turnos seguintes. Além disso, o Whisper inventava frases em loop a partir de silêncio, como “Eu não sei. Eu não sei…”.

- A pergunta falada vai sozinha como mensagem do usuário. Notas e GitHub só entram, como dados de referência, em perguntas sobre o projeto e nas continuações delas, como “e o mais antigo?”. Turnos anteriores só entram em continuações (“e da França?”) e em perguntas de projeto.
- Turnos antigos que copiam uma nota ou uma pergunta deixam de alimentar o modelo. Nada é apagado do banco.
- O começo de cada resposta é conferido antes de qualquer áudio. Se copiar o contexto, o servidor tenta uma vez sem contexto. Se repetir de novo, mostra o erro e não grava nada. Respostas em loop são cortadas.
- O servidor recusa áudio sem voz antes do Whisper e descarta transcrições em loop. Perguntas curtas, números e perguntas repetidas de propósito continuam valendo.
- A voz usa o Qwen3 8B, o mesmo do chat escrito, com o mesmo contexto de 8192 para evitar recarga do modelo. O 1.7B fica como reserva: é mais rápido, mas inventou fatos nos testes. Os dois erravam contas simples. Pedir a conta completa em algarismos resolveu no 8B (44/44 em onze perguntas repetidas quatro vezes). A primeira resposta com o 8B frio leva cerca de 9 s. Abrir a janela de voz já aquece o modelo.
- O reconhecimento usa o Whisper Small quando ele já está em ~/.myjarvis, e o Base como reserva. O Small acertou mais perguntas curtas por cerca de 0,1 s a mais. Nomes próprios ainda podem sair errados.
- Uma primeira frase longa começa a ser lida em uma vírgula, sem esperar o ponto final.
- O inventário de PRs traz a data de abertura e, na voz, cabem mais PRs. Atualize o GitHub uma vez no painel para preencher as datas. Antes disso, a data é informada como desconhecida.
- Dizer só “Jarvis” mantém a escuta aberta mais uma vez, em silêncio, para a pergunta. Uma fala curta espera 1,3 s de pausa em vez de 0,7 s. Ao fim de cada resposta, o painel mostra o modelo e o tempo.

### Ajustes da escuta · 2.0.1

- A janela de áudio do Whisper era curta demais. Em frases de cerca de 9 s, ele repetia ou inventava texto no fim, e “E da França?” virava “Ida França”. A janela agora tem folga, por cerca de 0,01 s a mais nas falas curtas.
- O microfone continua aberto enquanto o Mac confere se você disse só “Jarvis”. Antes, o começo da pergunta seguinte podia se perder. Ele fecha antes de pensar e de falar, exceto pela opção **Falar por cima**.
- “Para a conversa”, “parar conversas” e “abra o projeto Revlines”, formas em que o Whisper escreve os comandos, agora funcionam.

## Conversa local com Kokoro · 1.4

No Mac Mini, conecte um microfone, headset ou AirPods. Selecione a entrada em Ajustes do Sistema → Som → Entrada. Aguarde as missões e conversas terminarem, salve rascunhos e rode no Terminal

```sh
cd ~/myjarvis && git pull --ff-only && bash Instalar-Voz.command
```

O instalador usa Python 3.12 do Homebrew em um ambiente isolado e verifica os modelos de áudio por SHA-256. Requer internet para a instalação. O download dos três arquivos de áudio soma cerca de 502 MB. O Qwen3 1.7B ocupa mais cerca de 1,4 GB. Há também os pacotes de software. Abra o Ollama antes de começar. A instalação preserva o histórico, o modelo Small anterior e o serviço de início automático.

- Para entender a fala, Whisper Small se instalado (desde a 1.5) ou [Whisper Base multilíngue](https://github.com/ggml-org/whisper.cpp/blob/master/models/README.md) via [pywhispercpp](https://github.com/absadiki/pywhispercpp). As falas curtas usam janelas de áudio menores, com folga desde a 2.0.1. Nomes próprios podem sair errados. Confira a transcrição.
- Para responder em português, [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) com três vozes pt-BR. Whisper e Kokoro usam um processo local iniciado sob demanda e liberado depois de dez minutos sem uso.
- **Rápida masculina** (voz padrão quando instalada) e **Rápida feminina**, da [Supertonic 3](https://huggingface.co/Supertone/supertonic-3), rodam no processador, sem disputar a placa gráfica com o Qwen. Uma frase fica pronta em cerca de 0,4 s e o processo usa cerca de 0,45 GB. O instalador ainda não baixa os arquivos; eles ficam em `~/.myjarvis/voice-lab`. Se falhar, a voz Kokoro assume.
- Diga **fale mais rápido** ou **fale mais devagar** para mudar o ritmo. A escolha fica guardada neste navegador. A Chatterbox não muda de ritmo.
- Diga **resumo dos meus projetos** para ouvir os PRs abertos e as missões pendentes de todos eles.
- Se o Qwen começar a resposta prometendo ou afirmando uma ação, ela é trocada por um aviso de que nada mudou. Ações reais passam por proposta e confirmação, exceto as do Mac marcadas com “Não” na tabela abaixo.
- **Natural masculina** e **Natural feminina**, da [Chatterbox em português do Brasil](https://huggingface.co/theoracleguy/Chatterbox-Multilingual-pt-br-MLX) (MIT), compactada para 8 bits. Aparecem no menu de vozes quando os arquivos existem em `~/.myjarvis/voice-lab`; o instalador ainda não os baixa. Imitam vozes sintéticas, não uma pessoa. No Mac mini M4 de 16 GB o primeiro som sai em cerca de 2 a 3,5 s em conversas curtas e 6 s em respostas longas, porque a voz e o Qwen dividem a placa gráfica. Usa entre 1 e 2,2 GB e sai da memória após três minutos parada. Se falhar, a voz Kokoro assume.
- Por voz, quais e quantos PRs estão abertos, o mais antigo e o mais recente saem direto do inventário salvo, sem o Qwen e sem omissões. Vale para perguntas simples em português sobre o projeto aberto. Se a leitura do GitHub estiver incompleta, a pergunta segue para o Qwen; se tiver mais de um dia, a resposta diz a data.
- Enquanto você fala, o Qwen já lê a parte fixa dos dados do projeto. Uma pergunta geral cancela essa leitura para não esperar por ela.
- Para perguntas por voz, o [Ollama](https://github.com/ollama/ollama/blob/main/docs/api.md) envia a resposta por partes. A leitura começa assim que uma frase fica pronta. Desde a 1.5 a voz usa o Qwen3 8B, com até três turnos recentes válidos e, só em perguntas de projeto, notas abreviadas e uma amostra menor do GitHub por palavras-chave. Use o chat escrito para análises técnicas, pesquisa semântica opcional e mais contexto. O 1.7B atende à voz se o 8B não estiver instalado.
- Se só a versão anterior estiver instalada, o painel ainda reconhece o Whisper Small via CLI e oferece vozes locais do sistema. Execute o instalador acima para ativar o modo novo.

### Conversar

1. Abra http://127.0.0.1:4310/ no Chrome atualizado. Clique em **Falar**, no Mammut Face do centro ou no microfone do chat. Autorize o microfone no navegador e em Ajustes do Sistema → Privacidade e Segurança → Microfone se necessário.
2. Quando aparecer **Ouvindo**, fale e faça uma pausa de cerca de 0,55 segundo (1 s depois de uma fala curta, como “Jarvis”) ou clique em **Enviar agora**. O limite é 40 segundos por fala, com encerramento após 12 segundos sem detectar voz. O texto da conversa não aparece durante a fala, só quando ela para.
3. O microfone reabre depois de cada resposta falada. Para desligar isso, desmarque **Continuar ouvindo depois de cada resposta**. O navegador guarda a sua escolha. O microfone para antes da transcrição e da resposta. Para encerrar use ×, Esc ou diga “Jarvis, parar conversa” enquanto estiver ouvindo. Trocar de aba também fecha a conversa. Clique em **Minha vez** para interromper a geração ou a leitura e falar de novo. A interrupção é por botão. Respostas já concluídas continuam no histórico.
4. Para comparar as vozes, cancele a escuta, escolha **Alex**, **Dora** ou **Santa** e clique em **Testar voz**. Alex é a opção inicial. A escolha fica neste navegador. Em inglês são usadas as vozes locais do sistema. **Ouvir resposta** lê a última resposta do chat.

### Exemplos

- “Jarvis, abra o Revline.” Seleciona o projeto se não houver um rascunho de chat, missão ou revisão que seria apagado.
- “Jarvis, abra o controle do Mac.” Encerra a conversa e abre o pedido de permissões do Controle do Jarvis. O botão **Controlar Mac** faz o mesmo.
- “Jarvis, quais são minhas pendências?” Informa o total e lê até três pendências do projeto aberto.
- “Jarvis, crie uma missão: testar o login.” Propõe a missão e registra depois do seu “sim, pode” ou do botão **Confirmar**.
- “Abra a central de homologação.” Abre a seção no painel sem rodar testes.
- “Quais são as três prioridades para hoje?” Envia a pergunta ao mesmo chat local do projeto. A resposta usa as notas e as amostras do GitHub disponíveis. Verifique informações importantes.

O áudio circula apenas no Mac, via loopback e memória. O MyJarvis não grava arquivos de áudio. Perguntas e respostas ficam no histórico SQLite e nos backups locais. Comandos de navegação não entram no chat. A fala não executa comandos de Terminal, alterações em bancos dos projetos, publicação ou envio de mensagens a outras pessoas. O envio a agentes externos só ocorre depois da confirmação. A escuta pela palavra “Jarvis” vem desligada.

## Conversa com o Claude

A conversa por voz e o chat escrito usam o Claude Opus 5.6 pelo login do Claude Code neste Mac. Não há chave de API nem cobrança separada, mas o uso conta nos limites do plano. Ele usa a busca na web e as ferramentas descritas em **Assistente com ferramentas**. Sem internet, sem login ou com o limite atingido, o Qwen local assume por um minuto e depois o Claude é tentado de novo.

- **O que vai para a Anthropic:** a frase, a memória, até 24 turnos recentes de todos os projetos e, em perguntas de projeto, as anotações e trechos do GitHub. Também vão os documentos, as páginas, os e-mails e os arquivos que você pedir para ele ler, e o texto da seção do painel quando a frase diz “esta página”. O áudio não sai do Mac.
- **Internet:** o Claude pesquisa quando você pede ou quando a resposta depende de algo recente, como notícia, preço ou resultado. A tela mostra “Buscando na internet…” e a resposta leva alguns segundos a mais. Ele também lê páginas públicas, mas não preenche formulários. Os termos pesquisados saem do Mac. A instrução proíbe pôr neles memória, anotações ou dados dos projetos, mas isso é uma instrução ao modelo, não um bloqueio técnico. Sem o Claude, perguntas que dependem da internet ou das suas contas recebem um aviso, não um palpite.
- **Memória:** o Jarvis guarda fatos duradouros que você contar, a partir só das suas frases, e os usa em todos os projetos. “Lembre que…” guarda na hora, “Esqueça que…” apaga, e “O que você lembra de mim?” lista. Frases com cara de senha, documento ou conta não entram na memória. Os fatos ficam no SQLite local e nas cópias diárias, por até sete cópias.
- **Limpar** apaga a conversa do projeto, não a memória.

## Controlar o Mac

O **Controle do Jarvis** é um app pequeno do próprio projeto (`mac-app/main.swift`), sem janela, instalado em `~/Applications`. Ele só executa um passo por vez, a pedido do MyJarvis, e fecha após dois minutos parado. Para instalar: `node mac-app/build.mjs` (requer o Xcode). O macOS prende as permissões a cada compilação: se o código do app mudar, é preciso ligá-las de novo.

Fechar aba e mudar o navegador de tela são pedidos ao próprio navegador (`browser.mjs`). Na primeira vez, o macOS pergunta se o `node` pode controlar o Safari ou o Chrome. A escolha fica em Ajustes, Privacidade e Segurança, Automação.

| Diga | O que acontece | Confirmação |
|---|---|---|
| “Abra a Calculadora.” “Abra a pasta Downloads.” “Abra o site github.com.” | Abre na hora, sem permissão extra. Sites abrem no Safari, a não ser que você diga outro navegador | Não |
| “Desça a página no Safari.” “Suba a página.” | Rola a janela | Não |
| “Abra uma nova aba no Safari.” | Abre a aba com Cmd+T, só em navegadores. Sem o nome, usa o navegador recente ou o Safari | Não |
| “Feche esta aba.” “Feche o site.” | Fecha a aba da frente no Safari, Chrome, Brave ou Edge. Nunca fecha o próprio painel | Não |
| “Mova o Chrome para a segunda tela.” | Leva a janela do navegador, com todas as abas, para a outra tela | Não |
| “O que está na tela do Numbers?” | O modelo local olha só essa janela e responde | Não |
| “Digite comprar pneus no Notas.” | Escreve no campo ativo do app, sem apertar Enter | Não |
| “Clique em Exportar no Numbers.” | Procura o botão pelo nome e, se não achar, pela imagem | Só quando achou pela imagem: “Sim, pode” ou **Confirmar** |

Sem o nome do app, vale o último aberto ou usado pelo Jarvis nos últimos dez minutos.

**Fala livre.** Quando a frase não segue os modelos da tabela, como “dá uma descida aí no Safari”, o Claude (ou o Qwen, sem internet) escolhe uma ação dessa mesma lista. Isso leva cerca de 2 segundos a mais. O nome do app, do botão, o endereço e o texto precisam ter sido ditos na frase, e os bloqueios continuam valendo. Com um site aberto no Safari, “entra em Contato” clica no link com esse nome. “Abra Paddock Series” também vale, se esse link estiver na página. No Chrome os links não são achados pelo nome. Se o pedido não estiver na lista, o Jarvis avisa e nada é feito.

**Permissões.** Rolar, digitar, clicar e olhar a tela exigem o Controle do Jarvis ligado em **Ajustes → Privacidade e Segurança → Acessibilidade**. Olhar a tela e achar botões pela imagem também exigem **Gravação de Tela**. O MyJarvis passa a usar essas permissões, então um defeito nele poderia clicar ou digitar no Mac. Para cortar o acesso, desligue o Controle do Jarvis nessas duas listas.

**Limites.** Cada pedido faz um único clique. A IA não escolhe textos nem teclas. Botões com nomes ligados a pagar, comprar, enviar, publicar, excluir, aceitar ou autorizar são recusados, mas a lista não reconhece todo botão perigoso, e o clique em botão achado pelo nome sai na hora, sem confirmação. Terminal, Ajustes do Sistema, senhas e apps de agentes não recebem cliques nem texto. Se a janela mudar ou você mexer no mouse, a ação para.

**Privacidade.** Só o pedido de olhar a tela (“o que está na tela?”) envia uma foto, apenas da janela em uso, para a Anthropic. Botões são achados no Mac, pelo nome ou por leitura de texto local. Depois de abrir ou usar um site, o Jarvis lê os nomes dos links visíveis para o Whisper reconhecê-los na sua fala. Esses nomes ficam na memória do Mac e não são gravados nem enviados. Imagens não são guardadas pelo MyJarvis, e o histórico não registra o texto digitado. Quando outro app cobre o painel, o microfone abre só para ouvir a sua confirmação.

O app recusa por conta própria clicar, digitar ou fotografar em terminais, Ajustes do Sistema, gerenciadores de senha e agentes de IA.

## Painel no Mac Mini

Salve o que estiver editando e aguarde o fim de missões, conversas e consultas em andamento. Para atualizar o painel do servidor já configurado, abra uma aba do Terminal no Mac e execute

```sh
cd ~/myjarvis && git pull --ff-only && PATH="$(brew --prefix node@24)/bin:$PATH" node abrir-central.mjs --painel
```

O atalho abre a visão geral em http://127.0.0.1:4310/ e mantém a Central de Homologação em http://127.0.0.1:4310/homologacao. Se houver um LaunchAgent desta instalação, ele é reutilizado. Um servidor manual iniciado pelo atalho continua dependendo do Terminal.

- Os agentes abrem a área de revisão do projeto selecionado. O símbolo central abre a conversa por voz. O ícone de balão abre o chat de texto. As linhas iluminadas ilustram a organização do painel. Nenhum agente recebe uma missão ao clicar nesses atalhos.
- Os cartões mostram os repositórios configurados, os PRs abertos do último índice consultado e as missões pendentes. Se faltar uma contagem de PRs, aparece um traço. Use **Atualizar GitHub** para renovar a consulta.
- O gráfico reúne as últimas 10, 20 ou 60 execuções concluídas ou parciais de todos os projetos. Cada ponto corresponde a uma execução, em ordem cronológica, sem escala de tempo proporcional. Passe o mouse ou use Tab para ler os detalhes. O total soma só os tokens informados pelos agentes. Lacunas indicam consumo desconhecido. As contagens podem variar entre provedores.
- O painel consulta a máquina a cada 30 segundos com a aba visível. CPU é a utilização média na amostra de meio segundo. Carga é a média do último minuto. Memória e disco indicam a fração não livre calculada pelo sistema operacional. A memória inclui cache, e a capacidade disponível em volumes APFS pode variar.
- Use o botão de pausa no canto da paisagem para interromper a animação. A escolha fica no navegador. A imagem e os gráficos são locais, sem CDN ou chamadas ao Pinterest.

## Concluir a configuração no Mac Mini

Salve suas edições e aguarde o fim das operações em andamento. Em uma nova aba do Terminal do Mac, execute

```sh
cd ~/myjarvis && git pull --ff-only && PATH="$(brew --prefix node@24)/bin:$PATH" node abrir-central.mjs --configurar
```

O modo de configuração roda os testes do painel e inicia a versão atual. Antes de reiniciar uma versão anterior, verifica a identidade do servidor, a fila dos agentes e o estado da homologação. Se uma dessas verificações falhar, ele preserva o processo e avisa no Terminal.

O configurador verifica o SQLite e a cópia do dia (UTC). Se não houver cópia de hoje, cria uma sem sobrescrever arquivos existentes. Se a verificação falhar, interrompe a configuração antes da sincronização. Verifica as sessões do Codex e do Claude Code e consulta os modelos instalados no Ollama. Se o Ollama estiver parado, tenta iniciá-lo em 127.0.0.1 para esta sessão. Mantenha o Terminal aberto se ele iniciou o painel ou o Ollama.

A sincronização atualiza os dados locais dos oito repositórios pelo GitHub CLI. O piloto do PR #147 só executa o ensaio em PostgreSQL descartável após conferir os commits e arquivos previstos. A configuração não instala pacotes, não altera itens de login e não envia missões aos agentes. Supabase e Vercel são opcionais. O relatório apenas conta os registros locais com token, sem testar as credenciais.

Confira no Terminal as linhas **PENDENTE** ou abra `~/.myjarvis` pelo Finder com Command+Shift+G. O relatório `configuracao-*.txt` contém apenas os resultados resumidos. Não compartilhe o arquivo services.json. Se algum token apareceu em uma captura de tela, revogue-o no provedor e substitua-o via `node connect.mjs`.

## Abrir a Central no Mac Mini

Use o botão **Central de Homologação** no topo do painel ou abra http://127.0.0.1:4310/homologacao no Mac. A página abre diretamente o piloto do Revline, mesmo se outro projeto estiver selecionado.

Se ainda estiver na versão anterior com a Central de Desenvolvimento, aguarde a conclusão das operações e salve as edições. Em uma nova aba do Terminal, execute

```sh
cd ~/myjarvis && git pull --ff-only && PATH="$(brew --prefix node@24)/bin:$PATH" node abrir-central.mjs
```

Nas próximas vezes, clique duas vezes em **Abrir-Central.command** na pasta myjarvis. O atalho confere a origem e atualiza a branch main. O iniciador reconhece o servidor desta pasta e verifica a fila de agentes e a homologação antes de reiniciar uma versão antiga. Se o servidor for manual, deixe a nova janela aberta. Abrir a página não executa a homologação.

## Atualização manual das versões 0.3 a 1.1

Se quiser uma cópia legível das missões, clique em **Baixar resumo**. Aguarde a fila terminar. Pare o servidor manual com Control+C e rode no Terminal do Mac Mini.

```sh
cd ~/myjarvis
export PATH="$(brew --prefix node@24)/bin:$PATH"
git pull --ff-only && node --test --test-isolation=none *.test.mjs test.mjs && node server.mjs
```

Abra http://127.0.0.1:4310 no mesmo navegador e perfil da v0.3. Recarregue com Command+Shift+R. Use uma aba de cada vez ao editar. As missões e decisões são importadas para SQLite na primeira abertura. Se a importação falhar, mantenha os dados do navegador e recarregue. Após a migração, a cópia antiga fica em localStorage sob missions-v03-backup. O resumo em texto inclui missões e decisões, sem histórico do chat.

Se instalou o início automático, não abra um segundo servidor. Use `cd ~/myjarvis && git pull --ff-only && node login.mjs restart`. Confirme a versão 2.0.1 na área de evidências e atualize o GitHub para carregar as descrições dos PRs. Se uma CLI instalada depois do LaunchAgent não aparecer, execute `node login.mjs install` no Terminal com o PATH correto.

## Central de Homologação · 1.1

O painel lista os PRs abertos do último índice de cada projeto. O piloto de homologação local cobre o [PR #147 do Revline](https://github.com/M4MUT399/revline/pull/147). A Central usa o GitHub CLI somente para leitura. Não faz merge, deploy ou alterações no Supabase e não solicita novas credenciais.

1. Escolha **Revline** e clique em **Conferir PR #147**. A consulta lê o PR, o commit da main, os dois arquivos e os checks. O piloto aceita apenas o commit `8dcd9d1b` sobre `0cf91899`, com o conteúdo já revisado. Uma alteração do PR ou da base exige nova revisão. A falta de checks no GitHub aparece separadamente.
2. Clique em **Executar homologação**. É necessário Node 24 e PostgreSQL local. Se precisar dos binários, use `brew install postgresql@17`. Não inicie um serviço. A primeira execução pode mostrar no Terminal um aviso do Node sobre a API experimental de leitura de TypeScript.
3. O teste cria um banco vazio e descartável, sem TCP. Confere a recusa da 192 sem pré-requisitos, reproduz o problema na 172, testa a 192, permissões e concorrência. A 192 também deve recusar uma segunda aplicação sobre o corpo alterado.
4. A Central lê cinco arquivos TypeScript identificados por conteúdo, confere seus resumos SHA-256 e executa os manipuladores de Maps e TTS no Node. O adaptador chama a função do PostgreSQL temporário com entradas sintéticas. Google, ElevenLabs, o cliente Supabase e o armazenamento são simulados. Verifica busca e recusa em Maps, síntese, cache e recusa em TTS. O ensaio cobre o caminho anônimo. Não reproduz o gateway, a autenticação ou o runtime Deno de produção.
5. A reversão local restaura somente a definição anterior da função. Verifica as permissões e os contadores, aplica novamente a 192 e repete o teste. A verificação final consulta de novo o GitHub antes de registrar sucesso. Em falha, o ensaio é interrompido. O processo tenta encerrar a instância e remover sua pasta temporária.
6. **Histórico local** guarda as 12 execuções mais recentes em SQLite e oferece um relatório JSON. Ao recarregar a página, confira o PR novamente para validar se o último resultado ainda pertence à mesma versão. O horário segue Orlando.

**Liberação** — Verifique a estrutura do banco de destino, a integração das funções no ambiente Deno de homologação e o plano de recuperação. Se a tabela e a função da 172 estiverem ausentes, a 192 será bloqueada. Não reaplique migrações para contornar a verificação. Uma homologação local bem-sucedida não autoriza merge nem implantação.

## Central de Desenvolvimento · 1.0

Em **Central de Diagnóstico e Correções**, escolha uma migração. O fluxo guiado encadeia Qwen, Codex e Claude. A prévia de cada etapa traz o resumo e a resposta concluída da etapa anterior, possivelmente abreviada. Cada destino externo pede autorização separada. A síntese local mostra o começo de cada parecer e os números das missões. Leia o histórico completo, inclusive divergências, antes de decidir. Uma resposta concluída significa que o agente respondeu. A decisão é sua.

### Piloto de código para Revline · 172

1. Abra a última auditoria. O piloto está vinculado ao commit `0cf91899` e ao arquivo original conferido da 172. Se a leitura tiver mais de 24 horas, atualize o GitHub e execute outra auditoria. Se a base mudou, a proposta requer revisão técnica para a nova base.
2. Clique em **Preparar proposta 192**. O Mac lê o arquivo pelo GitHub CLI e confere seu identificador. A proposta contém uma migração complementar e um teste. Abra **Conferir os dois arquivos e o texto do PR**. Nenhum arquivo da cópia local do Revline é editado.
3. O piloto pode aproveitar uma análise concluída do Qwen na mesma auditoria. Ele exige que o Codex prepare um plano com os dois arquivos propostos e que o Claude revise a mesma versão e a resposta do Codex. Use **Ver prévia** a cada etapa. Confira o código antes de enviá-lo a terceiros. Respostas e prompts aprovados permanecem no histórico. Pare se algum parecer indicar impedimento.
4. Para **Executar testes isolados**, o Mac precisa dos binários do PostgreSQL. Se necessário, instale com `brew install postgresql@17`. Não inicie um serviço. O teste procura versões 14 a 18 nas instalações usuais do Homebrew. A revisão funciona sem PostgreSQL.
5. Os testes criam um cluster local vazio em uma pasta privada temporária, com socket Unix e rede TCP desativada. A 172 original roda apenas nessa base descartável. O teste deve reproduzir o consumo parcial antes da alteração, passar depois dela, confirmar permissões de execução e obter três aceites e cinco recusas em oito solicitações concorrentes. Em caso de erro, não há autorização para publicar. O processo tenta encerrar o cluster ao finalizar. Se não confirmar o encerramento, preserva o diretório para inspeção.
6. Se concordar com a proposta, confira os pareceres, marque a autorização e confirme **Criar PR em rascunho**. A aprovação é local, de uso único, vinculada à proposta, auditoria, versão da decisão e sequência de respostas. Expira em 15 minutos após o teste. Ao reiniciar ou mudar de tela, repita os testes se necessário.
7. Somente essa ação confirmada usa escrita no GitHub com a sessão do `gh` para o repositório `M4MUT399/revline`. O destino é um branch específico e um PR em rascunho para main. O MyJarvis não faz merge ou deploy. Integrações externas do repositório podem reagir ao novo branch ou PR. Em caso de falha, confira o GitHub antes de tentar de novo. Um branch idêntico pode ser reutilizado. Conteúdo diferente bloqueia o fluxo.

O piloto monta uma alteração determinística a partir do arquivo fixado. Textos dos agentes, do navegador e das notas não são usados como comandos ou código executável. A correção desfaz a reserva do minuto quando a mesma operação é recusada pelo teto diário. Avalie em homologação a regra de negócio, a concorrência, a reversão, as funções de mapas e voz e eventuais chamadas separadas. O teste local não simula serviços pagos nem comprova o estado do Supabase.

**A 192 exige a estrutura e o corpo originais da 172.** Na ausência de qualquer um deles a migração deve parar. Planeje separadamente o provisionamento e a validação em homologação. Não reaplique a 172 em bancos existentes para contornar essa condição. O painel não oferece execução no banco conectado.

## Central de Diagnóstico e Correções · 0.9

Ao escolher uma auditoria, inclusive uma salva na versão 0.8, o painel agrupa os casos por número de migração. Os níveis sugerem a ordem de conferência. Uma mudança de assinatura ou uma função temporária removida no próprio arquivo pode explicar uma pendência.

| Nível | Quando aparece |
| --- | --- |
| P1 | A versão está só no GitHub e há corpo diferente ou assinatura sem confirmação. |
| P2 | A versão está registrada e há corpo diferente ou assinatura sem confirmação. |
| P3 | Há divergência de histórico ou cobertura incompleta sem os sinais acima. |

1. Escolha o projeto e confira a data e o commit da auditoria. Use **Atualizar GitHub** e **Executar auditoria** para uma nova leitura. Busque a versão, função ou nível na Central. No Revline, os temas de limites de uso e acesso PRO têm preferência dentro do mesmo nível quando reconhecidos pela assinatura.
2. Abra **Arquivos e funções no GitHub** e verifique as mudanças posteriores. Para organizar a análise, selecione Qwen e **Ver prévia**. A missão inclui o projeto, versão, commit, datas, contagens desta versão e instruções de revisão. A decisão local fica fora da prévia. Nenhum agente é chamado ao abrir o caso.
3. Para analisar código, clique em **Consultar fontes**, selecione um arquivo ou PR e delimite as linhas. Confira a referência e o intervalo antes do envio. A fonte vem do índice atual, que pode ser mais recente que a auditoria. O anexo é exclusivo do caso aberto. Desmarque a caixa para omiti-lo.
4. Escolha Codex para propor uma correção e Claude para revisar. Selecione explicitamente a resposta concluída que deseja incluir em cada etapa. Ela pode ser abreviada. Reanexe as fontes necessárias, pois uma resposta anterior não inclui automaticamente seus anexos. Cada etapa tem sua própria prévia e o envio externo exige autorização. Os resultados ficam reunidos no caso (20 execuções recentes) e na fila. Uma missão de prioridade P1 entra na fila com prioridade alta.
5. Em **Decisão local**, escolha o andamento, descreva o próximo passo e clique em **Salvar decisão** antes de mudar de projeto, idioma ou auditoria. **Revisada** exige justificativa. É possível reabrir o caso. Salvar uma decisão não executa SQL de migrações, reparos de histórico ou publicações.

As decisões são específicas da auditoria e acompanham as 12 leituras locais por conexão. Uma nova auditoria começa em aberto e mostra a última decisão disponível para a mesma versão. Quando uma leitura expira, suas decisões e vínculos saem da Central. A fila mantém as missões autorizadas e os backups têm retenção separada.

## Auditoria do banco · 0.8

1. Se já conectou o Supabase ao projeto, mantenha a configuração existente. O token precisa de **Database** e **Migrations**, ambos **Read only**, para esse projeto. Confira a validade antes da consulta. O MyJarvis não pede permissões de escrita. A conexão continua opcional.
2. Clique em **Atualizar GitHub** e confira os avisos de coleta. Escolha o projeto e clique em **Executar auditoria**. A consulta usa o último índice da branch padrão. O botão **Consultar serviços** continua disponível como leitura rápida separada.
3. Abra **Comparar migrações e funções** e filtre por versão ou função, por exemplo `191` ou `mask_route_points`. Os links abrem o arquivo no commit pesquisado. Confira no seletor de histórico qual auditoria está vendo.
4. Em **Políticas e permissões**, confira o total de tabelas com RLS, políticas, views e permissões diretas do esquema public. A partir da segunda leitura com métricas, a coluna de variação mostra diferenças em relação à última leitura disponível. A contagem dos grants cobre apenas permissões explícitas nas tabelas e views para anon, authenticated e service_role. Não inclui permissões herdadas ou via PUBLIC, nem comprova o acesso efetivo. Duas políticas diferentes podem ter o mesmo total.
5. Os quatro cartões e o relatório executivo mostram o estado das coletas locais. Confira datas e avisos. Uma consulta de mais de 24 horas ou com commit diferente pede atualização. Não há varredura periódica em segundo plano.

### Interpretar os resultados

- **Igual** significa que a assinatura reconhecida corresponde e o texto do corpo registrado no catálogo tem o mesmo SHA-256 do corpo no arquivo. Só o conteúdo entre os delimitadores é comparado. A comparação não cobre permissões, dono, search_path, gatilhos, dados, resultado da função ou comportamento no aplicativo.
- **Diferente** inclui mudanças em comentários e espaços. **Sem confirmação** inclui funções não localizadas, assinaturas ambíguas e metadados indisponíveis. **Anterior** identifica uma versão mais antiga da mesma assinatura nos arquivos lidos.
- Uma versão sem registro com um ou mais corpos iguais é evidência parcial de alterações presentes. Não demonstra execução da migração completa. Não reaplique arquivos nem repare o histórico automaticamente. Os dois lados da comparação podem refletir momentos diferentes.
- A análise considera os arquivos SQL numerados em supabase/migrations do repositório configurado, em ordem decrescente de versão. Não incorpora branches de PRs abertos. Lê até 300 arquivos elegíveis de até 256.000 bytes, com orçamento total de 12 MB. Usa os identificadores do índice e verifica o conteúdo recebido. Arquivos omitidos, limites e falhas parciais aparecem nos contadores.
- O leitor reconhece um subconjunto de CREATE FUNCTION e CREATE OR REPLACE FUNCTION com esquema public ou interno, tipos comuns e corpo delimitado por cifrões. Não simula a sequência SQL. Outros formatos, SQL dinâmico, ALTER, DROP, renomeações e comentários complexos exigem conferência. Uma versão posterior não reconhecida pode tornar a comparação desatualizada. A auditoria nunca executa SQL dos arquivos. O piloto 1.0 usa somente a versão conferida da 172 e os arquivos gerados em PostgreSQL local descartável.

### Histórico e compartilhamento

O servidor consulta metadados por SQL fixo no endpoint de leitura da Management API e lê o histórico de migrações. A tabela local de auditorias mantém até 12 resultados por combinação de projeto, repositório e referência de banco. Os resultados incluem horários, commit, caminhos, nomes de funções, assinaturas, estados e contagens. A tabela não guarda tokens, corpos de função, hashes de corpo nem linhas de usuários. Os backups e os textos de missões aprovadas têm retenção separada. Ao remover uma conexão, o histórico correspondente deixa de aparecer na interface e permanece no banco local.

O resumo é opcional. Na Central, selecione **Incluir resumo da auditoria** em uma nova missão para incluir apenas data, commit, contagens e números de versão. Indicadores D1 a D4 identificam o resumo na prévia. Verifique os destinos antes de autorizar. Os resumos incluídos podem reaparecer em consensos e revisões do texto aprovado. Mudar de projeto ou de resultado desmarca a opção. Consultar GitHub e anexar fontes de código são escolhas independentes.

## Conferir uma fonte

1. Clique em **Atualizar GitHub**. O índice anterior e as missões antigas são preservados até a nova coleta. Aguarde o fim da fila antes de reiniciar para evitar interrupções.
2. Em **Revline → Central de agentes → Consultar fontes**, procure `#144` para ler a descrição filtrada do PR integrado. Para conferir o SQL, volte à lista, busque `191_mascara` e selecione o arquivo. No commit `b0b19b23`, as linhas 314 a 321 mostram a configuração de `mask_route_points`. Confira a numeração na versão atual.
3. Escolha o intervalo e clique em **Anexar à missão**. Apenas uma fonte direta fica selecionada de cada vez. O botão também marca a inclusão das amostras. Use **Remover** para descartar o anexo ou desmarque a inclusão de amostras para retirar ambos. Atualizar o índice ou trocar de projeto descarta a seleção.
4. Escreva a missão, por exemplo “Compare a configuração da função no arquivo com os relatos dos PRs #133 e #144. Cite as linhas e diferencie o código da confirmação de implantação.” Clique em **Revisar missão**. Confira as linhas, os trechos adicionais e o destino. A consulta de fontes por si só não aciona agentes.
5. Em uma nova resposta, expanda **Conferir referências**. O painel cruza os identificadores citados com as fontes da prévia autorizada. A checagem não prova a afirmação nem valida cada linha mencionada. No PDF individual, o rodapé traz trechos identificadores das fontes citadas. Confira o conteúdo antes de compartilhar. Missões anteriores à versão 0.7 não têm esse registro.
6. Ao gerar consenso ou solicitar revisão, use a opção de incluir índice e anexo para aproveitar a seleção da Central. O anexo usa [F1] na missão, [G0] no consenso e [R0] na revisão. O consenso recebe alertas de citações sem correspondência ou registros antigos. Respostas e entradas longas podem ser abreviadas. Confira o marcador `shortened`.

A consulta lê textos de tipos compatíveis de até 256.000 bytes, com exclusões para arquivos sensíveis, binários e links simbólicos. A versão do arquivo é conferida pelo identificador do conteúdo da árvore consultada. O texto vem do GitHub por demanda. O filtro de segredos é parcial. Linhas ocultadas aparecem como […]. O intervalo anexado aceita 3.600 caracteres com Qwen ou 36.000 só com agentes externos, incluindo a numeração. Para intervalos maiores, reduza a seleção. A prévia de uma missão local reserva parte do orçamento do índice para o anexo e a memória.

## Memória e resumo diário

Em **Missões e decisões**, use **Arquitetura** para registrar tecnologias e decisões estruturais. Na Central, **Incluir memória do projeto** acrescenta até 12 registros em aberto, priorizando arquitetura e depois os mais recentes, com até 1.200 caracteres com Qwen ou 4.500 só com agentes externos. O envio é opcional. As informações incluídas permanecem no texto autorizado mesmo que a nota original seja apagada depois.

Clique em **Resumo diário** para ver os quatro projetos no horário de Orlando, atividades concluídas, falhas, três pendências recentes por projeto e diferenças em relação à coleta de um dia anterior. Atualize o GitHub nos dias de uso. O primeiro dia estabelece a referência. O resumo é gerado sob demanda, sem agendar mensagens, chamar modelos ou consultar provedores em segundo plano.

## Supabase e Vercel opcionais

No Mac, rode `cd ~/myjarvis && node connect.mjs` para configurar uma conexão por vez. Escolha o projeto e o serviço. O assistente também permite remover ou substituir conexões. Use somente credenciais com escopo mínimo. Cole o token apenas no campo oculto do Terminal. Nunca envie tokens pelo chat nem os salve no repositório.

- **Supabase** exige o repositório com as migrações, o Project Ref e um token da Management API com leitura de banco restrita ao projeto. Não use a senha do banco nem chaves de aplicativo. O painel consulta o histórico de migrações e envia uma consulta fixa ao endpoint de leitura para contar tabelas e views visíveis no esquema public. A comparação por número usa arquivos SQL em supabase/migrations da branch padrão. Uma divergência pede conferência manual. Histórico e nomes de arquivo não demonstram a definição efetiva de funções nem autorizam reaplicação.
- **Vercel** exige Project ID, Team ID para projetos de equipe e token de acesso com permissão para listar deployments. O painel consulta até cinco resultados. READY indica build pronto. A promoção e o tráfego em produção precisam de confirmação separada.

O assistente grava tokens em texto local em `~/.myjarvis/services.json`, modo 600, fora do SQLite. Proteja o Mac e as cópias dessa pasta. O servidor rejeita arquivos com proprietário diferente, links simbólicos ou acesso de grupo ou terceiros. A conexão do ChatGPT não transfere credenciais para o Mac. Em **Evidências → Supabase · Vercel → Consultar serviços**, veja o resultado da consulta manual. A consulta rápida e as credenciais ficam fora das solicitações dos agentes. O resumo da auditoria tem controle próprio na Central. A aplicação não possui operação de escrita nesses serviços.

## Consenso executivo · 0.7

1. Clique em **Atualizar GitHub**. Abra uma missão na **Fila e histórico** com pelo menos duas respostas concluídas e nenhuma execução em andamento. Missões da v0.5 também funcionam. Respostas incompletas, canceladas ou com falha não entram no consenso.
2. Confira o agente selecionado (Codex por padrão). **Incluir índice atual do GitHub** adiciona dados do último índice local do projeto, identificados por referências G, separadas das referências numéricas do pedido original. Confira a data de coleta. A opção começa desmarcada.
3. Clique em **Gerar consenso**. Confira o destino, as respostas anteriores, o pedido original e os eventuais cortes indicados por **shortened**. A síntese gera uma nova execução e pode consumir cota. O texto pode incluir dados de outros provedores. Para processamento local, escolha Qwen. O limite local para a soma das respostas anteriores é de aproximadamente 6.900 caracteres, contra 65.000 para um agente externo.
4. Leia o resultado na nova missão. **Solicitar revisão** prepara uma segunda avaliação com outro agente, normalmente Claude Code. Se incluir o índice novamente, as novas referências começam com R. Revise o texto antes de autorizar. **Aprovar plano** registra uma decisão local reversível. Nenhum desses botões altera os projetos ou publica código.
5. **+ Missão** abre um rascunho editável de até 500 caracteres. Você pode selecionar um trecho da resposta ou usar uma recomendação com caixa de seleção. **Salvar missão** cria uma tarefa local no projeto. Para enviá-la, use **Revisar** e confira a prévia.
6. **Relatório executivo** reúne os quatro projetos, o último consenso de cada um com sua aprovação, tarefas pendentes e estatísticas acumuladas da fila. Os tempos médios consideram só execuções concluídas. Esta tela é local e não envia os quatro projetos a uma IA.

As respostas aceitam um subconjunto de Markdown com títulos, listas, tabelas, ênfase e código. HTML embutido é exibido como texto. **Copiar** usa o Markdown original. Para exportar, use **PDF** na resposta ou **Imprimir / PDF** no relatório e escolha **Salvar como PDF** na janela de impressão. Não compartilhe o arquivo sem conferir dados privados.

## Central de agentes · 0.7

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

A indexação usa consultas GraphQL e REST de leitura. O índice persiste o último resultado bem-sucedido por repositório. Uma falha pode deixar dados antigos. Confira a data antes de decidir. Não há atualização em segundo plano. O filtro exclui caminhos ocultos, exceto workflows, e alguns diretórios gerados e nomes sensíveis. Árvores truncadas, arquivos fora do padrão e zeros não comprovam ausência de uma funcionalidade. O painel não executa testes, migrations, merges ou deploys.

O índice de nomes vem da árvore recursiva da branch padrão. Apenas alguns arquivos de até 150 KB fornecem trechos e marcadores, por exemplo README, manifests, entrada do app, login, autenticação, documentação, migration, teste e workflow. A consulta pagina todos os PRs abertos e amostra até oito issues por repositório. A prévia mostra quantos títulos de PRs couberam no contexto e destaca rascunhos. O índice inclui descrições filtradas e até 15 PRs integrados por repositório, ordenados pela última atualização. Os agentes recebem trechos selecionados. A descrição representa o relato do autor, sem confirmar implantação. A comparação pagina os arquivos de PRs abertos, até o limite de 3.000 arquivos da API. Falhas e mudanças de versão podem deixar dados parciais. Sobreposição não comprova conflito. O chat usa até 7.500 caracteres de fontes. Na central, o orçamento para o índice é de 9.200 caracteres com Qwen (6.800 quando há diff), 22.000 com Claude ou 26.000 com Codex sozinho. Ao comparar agentes vale o menor limite para que recebam o mesmo texto.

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

`node --test --test-isolation=none *.test.mjs test.mjs` usa dados temporários e respostas simuladas sem acessar seus repositórios ou consumir cota.
