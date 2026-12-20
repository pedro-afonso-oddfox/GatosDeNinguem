# Gatos a partir do Instagram

Cada publicação nova no Instagram da associação passa a aparecer na gestão, em **Gatos › Do Instagram**, como **rascunho** de gato:

- as fotografias da publicação (até 6; de um vídeo, a imagem de capa) já ficam guardadas no nosso servidor, porque as ligações do Instagram deixam de funcionar ao fim de uns dias;
- o formulário do gato vem preenchido com o que o texto parece dizer: nome ("sou a Mia", "Este é o Tobias", ou o nome sozinho na primeira linha), sexo, idade ("2 anos", "5 meses"), esterilizado, vacinado, chip, feitio, se se dá bem com gatos, cães ou crianças, um resumo (a primeira frase) e a história (o texto sem as hashtags);
- se já houver um gato com o mesmo nome em Gatos, o rascunho avisa.

**Nada vai para o site sozinho.** Alguém da equipa carrega em **Rever e criar gato**, confirma (sobretudo situação, idade, sexo e vacinas), acerta as fotografias e carrega em **Guardar gato**. Só aí o gato é criado, com os avisos e publicações de sempre.
**Não criar** põe a publicação de lado. Uma publicação que virou gato ou foi posta de lado nunca mais volta.

As publicações que não falam de adoção (eventos, agradecimentos, pedidos de ração) ficam à parte, em "Outras publicações", caso alguma seja mesmo um gato. **Pôr de lado todas estas** limpa a lista.

A API procura publicações novas sozinha de hora a hora (só quando `PUBLIC_API_URL` ou o endereço do Render está definido) e sempre que alguém carrega em **Procurar publicações novas**. Lê as últimas 50 publicações; na primeira vez, todas as 50 aparecem.
Gestores e voluntários veem esta parte (quem pode criar gatos).

## O que é preciso ligar

É a mesma ligação à Meta das publicações automáticas: ver [promocao-eventos.md](promocao-eventos.md), secção "Ligar o Facebook e a Instagram". Para esta parte bastam:

- `META_IG_USER_ID`: o id da conta profissional do Instagram ligada à Página;
- `META_PAGE_TOKEN`: o token da Página, com a permissão `instagram_basic` (e `pages_show_list`, `pages_read_engagement`).

Sem estes valores, a secção mostra "Ainda não está ligado à Instagram". Na demonstração sem base de dados (`pnpm demo`) aparecem duas publicações de exemplo.
