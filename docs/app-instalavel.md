# The apps on the phone (no app store)

Both apps are web apps that can be installed (PWA). They open from an icon on the home screen, full screen,
and keep working in the browser too, with the same data.

| App | Address | Who | Icon |
|---|---|---|---|
| **Gestão GN** | https://gatosdeninguem.pt/admin | the team (back office) | white cat on black |
| **Gatil GN** | https://gatosdeninguem.pt/conta/gatil | volunteers on a shift | black cat on white |

## Installing

- **Android (Chrome, Samsung Internet, Edge):** open the address; the "Instalar app" button on *Hoje* (Gestão) or at the end of *O meu turno* (Gatil) installs it. Otherwise: browser menu ⋮ → *Instalar app*.
- **iPhone / iPad:** open the address in Safari → *Partilhar* → *Adicionar ao ecrã principal*.

The back office asks "Manter a sessão iniciada neste aparelho": ticked by default inside the installed app,
so closing it does not sign the person out. Only on a personal device.

## Without network (gatil)

- Both apps open without network (`public/sw.js` keeps only the app's own files, never API answers).
- *Gatil GN* keeps the last shift seen on the phone (`apps/web/lib/sincronizar.ts`). Without network a
  volunteer can mark doses as given, ask for help ("Não consigo dar") and leave comments without photos. They
  wait on the phone and are sent, oldest first, as soon as the network returns; a dose keeps the time it was
  really given (the API trusts it up to 12 hours back). If someone else gave the same dose meanwhile, the
  server refuses the copy and the page says so.
- Until it syncs, other volunteers do not see what was marked offline; the page says this clearly.
- Signing out removes the saved shift and anything still waiting from the phone.

## Who sees what (Gestão GN)

Each person signs in with their email or mobile and a 6-digit code; there are no passwords. Gestores add people
in **Equipa › Pessoas com acesso** and choose the role:

- **Voluntário:** Hoje, Cuidados (medication, location, alerts), Escalas (shifts), Gatos, Notícias, Redes sociais, Loja (articles).
- **Gestor:** everything, including people's personal data (adoption requests, godparents, foster families, donations), settings and the team.

The API enforces this (`@Voluntarios()` on the routes volunteers may use, `apps/api/src/common/admin.guard.ts`) and
records every change under the signed-in person's name. `ADMIN_TOKEN` remains as an emergency key for gestores.
Codes by mobile need an SMS provider (not set up yet); until then they only reach people by email.

## Gatil alerts on the phones and in WhatsApp

- **Notifications:** on *Hoje*, each person taps **Receber alertas** once. From then on, an "Importante" or
  "Urgente" comment (e.g. a cat that looks ill) and every help request for a dose nobody can give arrive as a
  notification on every volunteer's phone, with the cat's photo, where it is and who reported it; tapping it opens
  the cat in Gestão GN. Uses the same `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` as "Avisem-me" (render.yaml). On an
  iPhone it only works in the installed app (iOS 16.4+).
- **WhatsApp:** under each important alert, **Partilhar no WhatsApp** opens the phone's share sheet with the
  photo and a ready message (cat, place, who reported, day and time, link). The person picks the read-only alerts
  group and the usual group. The text is also copied, because WhatsApp on some iPhones drops it when a photo goes along.
  WhatsApp does not let apps post to ordinary groups by themselves (its Groups API only works with groups it
  creates, of at most 8 people, for verified business accounts), so this one tap is deliberate.

## Stock do gatil

Gestão GN › **Stock** (everyone in the team). Each article has a quantity and a minimum; on each one, three big
buttons: **Gastei**, **Chegou** (donation or bought) and **Contar**. "Começar com a lista habitual" adds the usual
articles of a gatil, still uncounted: nothing is asked for until someone counts it.

When an article that may be asked to the public (not prescription medication) drops to its minimum, the news post
**"O que nos falta no gatil"** (`/noticias/o-que-falta-no-gatil`, help request "Falta de recursos") is created or
updated by itself, the "Falta de recursos" trigger posts it on the social networks every 4 days, and `/doar` shows
"O que nos falta agora". Once everything is above its minimum, the request is marked resolved. Only gestores remove articles.

## WhatsApp → gestão (Importar do WhatsApp)

WhatsApp lets no app read a group, so the team's group stays as it is and its messages are brought in two official ways:

- **Importar do WhatsApp** (gestores, menu Dia a dia): export the group (Android ⋮ › Mais › Exportar conversa, or iPhone: group name › Exportar conversa) and pick the `.txt`/`.zip`, or on Android share the export straight to *Gestão GN*. `packages/domain/src/whatsapp.ts` reads Android and iPhone exports, keeps only messages naming a cat in the gatil or a stock article (spam and small talk stay out), and proposes a comment (never "urgente" by itself), a move or a stock count. Each is saved or ignored by the gestor; photos in a `.zip` go with the comment.
- **Already imported:** each message has a fingerprint (day, minute, text; not the author, whose name depends on the phone). The API keeps the fingerprints dealt with and the last moment imported (`GET/POST /whatsapp/importacao`, Setting `whatsapp:importado`), shared by every gestor, so the same growing conversation can be exported again and only new messages come up. Message texts never reach the API, only the confirmed updates.
- **Partilhar › Gestão GN** (Android, installed app): the manifest's `share_target` sends a message, photos or a whole export to `/partilhado` (the service worker keeps them in the `gestao-partilha` cache). A message or photo becomes a comment with the cat and importance guessed; a whole export opens the import (gestores only). iPhone does not offer installed web apps in its share sheet.
