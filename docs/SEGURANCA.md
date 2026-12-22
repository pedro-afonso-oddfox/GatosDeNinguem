# Segurança

O que protege o site, a gestão e a API, e o que ainda depende de configuração ou de decisões da associação.

## O que já está no código

**Entrar na conta**
- Sem palavras-passe: código de 6 dígitos por email/SMS, válido 15 minutos, no máximo 5 tentativas por código, 5 códigos por hora e 10 por dia por contacto (no máximo 50 palpites por dia). Só se guarda o resumo (hash) do código.
- A sessão é um token aleatório de 256 bits; a base de dados só guarda o seu hash. No site fica num cookie `httpOnly`, `Secure`, `SameSite=Lax`, que o JavaScript da página não consegue ler.
- Sessões de quem está na equipa duram 30 dias (as outras, 180). "Sair" na gestão termina a sessão também no servidor, e "Sair em todos os aparelhos" (site e gestão) termina-as todas, para um telemóvel perdido.
- Sessões terminadas e códigos com mais de um dia são apagados de hora a hora.

**Dados dos gatos e da equipa**: a medicação, as notas e os alertas do gatil só aparecem a quem um gestor adicionou em Equipa › Pessoas com acesso. Inscrever-se num turno no site, que qualquer pessoa pode fazer, já não chega; os alertas também só vão para a equipa.

**Fotos**: antes de guardar uma foto apagamos a localização GPS, o modelo do telemóvel e outros dados escondidos (EXIF, XMP, IPTC). As fotos guardadas antes de dezembro de 2026 são limpas uma vez, no mesmo endereço, um minuto depois do primeiro arranque da API com esta versão (o registo diz quantas).
- A palavra-passe da gestão (`ADMIN_TOKEN`) é comparada em tempo constante.

**Limites por visitante** (`apps/api/src/common/security.ts`)
| O quê | Limite |
|---|---|
| Pedir código de entrada | 10 por 15 min |
| Escrever o código | 20 por 15 min |
| Formulários públicos (contacto, adoção, apadrinhar, turnos, avisos…) | 20 por hora |
| Palavra-passe ou sessão erradas | após 20 em 15 min, esse endereço fica bloqueado até ao fim da janela, mesmo com a palavra-passe certa |

O site chama a API a partir do seu servidor, por isso envia o endereço do visitante em `x-gn-client-ip`, provado pelo segredo partilhado `INTERNAL_API_SECRET`. Sem o segredo, a API ignora esse cabeçalho. `CLIENT_IP_HEADER=true-client-ip` diz onde o Render põe o endereço real.

**Cabeçalhos de segurança**
- Site (`apps/web/lib/security-headers.ts`): Content-Security-Policy (só código e ligações do próprio site; fotos de qualquer https), HSTS de 2 anos com subdomínios, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (sem câmara, microfone, localização, pagamentos), `Cross-Origin-Opener-Policy`.
- Gestão (`render.yaml`): CSP ainda mais estrita (`script-src 'self'`, só fala com a API), mais os mesmos cabeçalhos. A gestão guarda a palavra-passe na sessão do navegador, por isso não pode correr código de mais lado nenhum.
- API: CSP `default-src 'none'`, `nosniff` (as fotos nunca são interpretadas como outra coisa), HSTS, `no-store` em todas as respostas pessoais ou da gestão.

**Pedidos falsos de outros sites (CSRF)**: as rotas `/api/*` do site recusam escritas que o navegador marque como vindas de outro site (`Sec-Fetch-Site`/`Origin`), além do cookie `SameSite=Lax`.

**Entradas**: todos os formulários são validados com zod no site e outra vez na API. Pedidos com mais de 256 KB são recusados (413), exceto o envio de fotos (até 6 MB, e só JPG/PNG/WebP verificados pelos primeiros bytes). As páginas servidas pela API escapam o HTML.

**CORS**: só os endereços em `CORS_ORIGINS` (a gestão) podem chamar a API a partir do navegador. Com base de dados e sem essa lista, ninguém pode (antes ficava aberto a todos).

**Pagamentos**: a notificação da Stripe é verificada por assinatura HMAC, com 5 minutos de validade. Os dados bancários nunca passam pelo site (página da Stripe).

**Registos**: com dados reais, o email/telemóvel nos registos aparece mascarado (`an***@gmail.com`).

**Dependências**: `pnpm audit --prod` deve ficar sem avisos, exceto os listados abaixo. Correções de pacotes indiretos estão em `pnpm-workspace.yaml` (`overrides`).

## Ainda em aberto

- **zod 3** tem um aviso (memória com coleções enormes). O limite de 256 KB por pedido torna-o inofensivo aqui; a passagem a zod 4 é um trabalho à parte.
- **vitest 3 / tinypool / deepmerge-ts**: só ferramentas de teste e da linha de comandos do Prisma, nunca correm no servidor nem com dados de visitantes. Atualizar com o vitest 4.
- **Registo de atividade**: as alterações feitas com sessão pessoal ficam com o nome de quem as fez, mas ainda não há uma página com o histórico de quem mudou o quê.
- **Saber se um contacto tem conta**: pedir um código diz se é preciso nome (conta nova). É o preço de um registo simples; pode esconder-se pedindo sempre o nome.
- **Uma palavra-passe partilhada na gestão**: o próximo passo é contas por gestor (com código por email, como no site) e registo de quem mudou o quê.

Problemas de segurança podem ser comunicados em `/.well-known/security.txt` (aponta para o formulário de contacto).

## Do lado da associação

1. `ADMIN_TOKEN` com 32+ caracteres aleatórios (por exemplo, de um gestor de palavras-passe), nunca enviada por chat ou email. Trocar se alguém sair da equipa.
2. Ativar a verificação em dois passos nas contas do Render, GitHub, Hostinger, Stripe, Resend, Meta e Google (gatosninguem@gmail.com).
3. Na Hostinger: depois de os emails estarem a funcionar, passar o DMARC de `p=none` para `p=quarantine`.
4. Na GitHub: proteger o ramo `main` (exigir que os testes passem antes de juntar).
5. RGPD: assinar os acordos de tratamento de dados (DPA) com Render, Resend, Stripe e Meta, e decidir prazos de conservação (ver o relatório de conformidade).
