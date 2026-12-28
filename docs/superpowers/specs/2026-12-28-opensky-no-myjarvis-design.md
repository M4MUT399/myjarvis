# Opensky dentro do MyJarvis · desenho curto

Estado: caminho aprovado pelo Edson em 28/12/2026 ("Motor no MyJarvis").

## Intenção
Falar com o Jarvis e ver o Mac obedecer: abrir, rolar, digitar o que foi ditado, olhar a tela e clicar.

## Caminhos considerados
| Caminho | Troca |
|---|---|
| **Motor do Opensky comandado pelo MyJarvis (escolhido)** | Usa o app original. Textos e teclas escolhidos pela IA ficam de fora |
| Só abrir apps, pastas e sites | Não vê a tela nem clica |
| Versão própria do Opensky | Faz tudo, mas exige manter uma cópia e perde a atualização automática |

## Como funciona
- `mac.mjs`, no servidor: entende o pedido por regras fixas, guarda uma única proposta e fala com o motor.
- `mac-engine.cjs`: roda dentro do Opensky instalado, sem janela, e usa as permissões dele. Conversa com o servidor por um socket em pasta privada, sem porta de rede. Encerra sozinho após dois minutos parado.
- Abrir app, pasta ou site não usa o motor nem exige permissão.
- Para clicar, primeiro procura o nome exato do botão pela Acessibilidade. Só se não achar, o modelo local Qwen3-VL aponta um lugar na tela.
- O app alvo vem para a frente antes da proposta. Sem app no pedido, vale o último aberto ou usado pelo Jarvis nos últimos dez minutos.

| Fala | Confirmação |
|---|---|
| "Abra a Calculadora", "abra a pasta Downloads", "abra o site github.com" | Não |
| "Role para baixo no Safari" | Não |
| "O que está na tela do Safari?" | Não, só leitura |
| "Digite comprar pneus no Notas" | Sim |
| "Clique em Exportar no Numbers" | Sim, com imagem do lugar quando disponível |

## Limites
- Um clique por pedido. A IA nunca escolhe texto, tecla ou sequência de passos.
- Nomes ligados a pagar, comprar, enviar, publicar, excluir, aceitar ou autorizar são recusados. A lista reduz o risco, mas não reconhece todo botão perigoso. A confirmação continua sendo a proteção principal.
- Terminal, Ajustes do Sistema, senhas e apps de agentes não recebem cliques nem texto.
- Campo de senha ativo bloqueia a digitação.
- A confirmação vale uma vez, por 60 segundos. Se a janela ou o alvo mudar, nada é clicado.
- Mexer no mouse ou no teclado durante a ação interrompe o motor.
- O texto ditado e as imagens da tela não vão para o histórico.
- Com o MyJarvis encoberto, o microfone abre só para ouvir a resposta de uma proposta do Mac.
