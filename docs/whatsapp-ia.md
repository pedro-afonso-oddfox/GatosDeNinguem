# Ler o WhatsApp com IA

Em **Importar do WhatsApp** (gestão › WhatsApp, só gestores), as mensagens novas da conversa exportada podem ser lidas por IA (Claude, da Anthropic) em vez da pesquisa simples por palavras. A IA propõe cada registo no sítio certo e **nada é guardado sem um gestor confirmar**.

## O que a IA propõe

| Proposta | Onde fica quando se confirma |
|---|---|
| Comentário na ficha (saúde, comportamento, interessados) | Cuidados › ficha do gato (comentário) |
| Mudança de sítio | Localização do gato (avisa os voluntários) |
| Stock a acabar ou a chegar | Stock (contagem) |
| Consulta no veterinário | Cuidados › consultas (se já passou, fica como feita, com o que a mensagem diz) |
| Medicação com dose, horas e dias | Cuidados › medicação (entra na ronda) |
| Adoção (reservado, adotado, de volta para adoção) | Estado do gato + comentário |
| Turno (limpeza, transporte, evento) | Escalas |
| Gato novo | Abre a ficha nova em Gatos, já preenchida (estado «A recuperar»), com as fotos da mensagem |
| Pedido de ajuda | Abre o formulário de Redes sociais › Pedidos de ajuda, já preenchido; só sai depois de criado |

Continua a ignorar spam, correntes e conversa, e a não repetir mensagens já importadas (impressões digitais em `whatsapp:importado`).

## Ligar

1. Criar conta em https://platform.claude.com (Claude Console), em nome da associação.
2. **Billing**: comprar créditos (pré-pago) e, de preferência, pôr um limite mensal de gastos.
3. **API keys** › *Create key* (nome, por exemplo, `gatosdeninguem-render`). Copiar a chave (`sk-ant-…`): só aparece uma vez.
4. No Render, serviço **gatosdeninguem-api** › *Environment* › `ANTHROPIC_API_KEY` = a chave. Guardar (o serviço reinicia).
5. Em gestão › WhatsApp aparece «Leitura com IA».

Opcional: `ANTHROPIC_MODEL` para usar outro modelo (por omissão `claude-opus-5-5`).

Sem a chave, ou se a IA falhar numa parte, a página usa a pesquisa simples por palavras para essas mensagens.

## Custo

Cada importação envia só as mensagens novas, em partes de 120. Com o modelo por omissão conta com cerca de 10 cêntimos por cada 100 mensagens novas (valor aproximado; o Console mostra o gasto real). Uma importação por semana fica, em regra, abaixo de 1 € por mês.

## Dados pessoais (RGPD)

- Antes de sair da app, cada autor é trocado por «Pessoa 1, 2…» e os telefones e emails escritos nas mensagens são escondidos. As fotos não são enviadas.
- As mensagens passam pela API só para serem lidas: não ficam guardadas na base de dados.
- A Anthropic não usa dados da API para treinar modelos. Está listada como subcontratante na política de privacidade do site.
- **Antes da primeira importação, avisar o grupo.** A página tem um aviso pronto a copiar (em «Como exportar a conversa do grupo»). Quem pedir para ficar de fora: usar «Só mensagens de pessoas com acesso à gestão» ou ignorar as suas propostas.
- A associação deve aceitar os termos comerciais da Anthropic (incluem o acordo de tratamento de dados) ao criar a conta.

## Código

- `packages/domain/src/whatsapp.ts`: `chatReadRequests` (pseudónimos, contactos escondidos, partes) e `proposalsFromAi` (valida a resposta: gatos e artigos têm de existir).
- `apps/api/src/whatsapp/chat-reader.ts`: chamada ao Claude com saída estruturada (`messages.parse` + Zod), fallback do servidor se o modelo recusar.
- `apps/api/src/whatsapp/whatsapp.controller.ts`: `GET /whatsapp/ia`, `POST /whatsapp/ler` (gestores).
- `apps/backoffice/src/pages/WhatsAppPage.tsx`: leitura por partes, cartões para cada tipo de proposta.
