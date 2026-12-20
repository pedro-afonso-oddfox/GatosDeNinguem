import { useQuery } from "@tanstack/react-query";
import { freeSpots, lisbonNow, stockLevel } from "@gn/domain";
import { Button, Grid, InstallApp, Notice, StatTile } from "@gn/ui";
import { useApi } from "../lib/api";
import { addDays, dayLabel, lisbonToUtc, timeLabel } from "../lib/dates";
import { useTeam, useUnreadAlerts } from "../lib/equipa";
import { PhoneAlerts } from "../lib/alertasTelemovel";
import { ShareAlertButton } from "../lib/partilhar";

/** First screen: what needs attention, in plain words. */
export function HojePage({ today = new Date() }: { today?: Date }) {
  const api = useApi();
  const todayStr = today.toISOString().slice(0, 10);
  const shifts = useQuery({ queryKey: ["shifts", "next7", todayStr], queryFn: () => api.shifts({ from: today.toISOString(), to: lisbonToUtc(addDays(todayStr, 7), "23:59") }) });
  // Requests and donations carry people's personal data: only gestores see them.
  const { isGestor, session } = useTeam();
  const interests = useQuery({ queryKey: ["interests"], queryFn: () => api.adoptionInterests(), enabled: isGestor });
  const sponsors = useQuery({ queryKey: ["sponsors"], queryFn: () => api.sponsorships(), enabled: isGestor });
  const fosters = useQuery({ queryKey: ["fosters"], queryFn: () => api.fosterPlacements(), enabled: isGestor });
  const fosterAsks = useQuery({ queryKey: ["foster-applications"], queryFn: () => api.fosterApplications(), enabled: isGestor });
  const shopOrders = useQuery({ queryKey: ["shop-orders"], queryFn: () => api.shopOrders(), enabled: isGestor });
  const now = lisbonNow(today);
  const stock = useQuery({ queryKey: ["stock"], queryFn: () => api.stockItems() });
  const stockLow = (stock.data ?? []).filter((i) => i.countedAt && stockLevel(i) !== "ok").length;
  const round = useQuery({ queryKey: ["round", now.date], queryFn: () => api.round(now.date) });
  const { unread } = useUnreadAlerts();
  const dosesLeft = (round.data?.items ?? []).filter((r) => !r.given && r.location?.area !== "fora");
  const dosesLate = dosesLeft.filter((r) => r.time <= now.time);

  const open = (shifts.data ?? []).filter((s) => freeSpots(s) > 0);
  const needFamily = (fosters.data ?? []).filter((f) => f.status === "procura-familia");

  return (
    <div className="gn-stack gn-stack--l">
      <h1>{session?.accountId ? `Olá, ${session.name.split(" ")[0]}!` : "Olá!"} Isto é o que precisa de atenção</h1>
      <PhoneAlerts />
      {unread.length > 0 ? (
        <Notice tone="warning" title={`${unread.length} ${unread.length === 1 ? "mudança nos cuidados" : "mudanças nos cuidados"} desde a sua última visita`}>
          <p>{unread[0]!.message}</p>
          {unread[0]!.important ? <ShareAlertButton alert={unread[0]!} /> : null}
          <p><a href="/cuidados?ver=novidades">Ver todas as novidades</a></p>
        </Notice>
      ) : null}
      <div className="stats">
        <StatTile value={round.data ? dosesLeft.length : "…"} label={dosesLate.length > 0 ? `doses de medicação por dar hoje (${dosesLate.length} já na hora)` : "doses de medicação por dar hoje"} />
        <StatTile value={open.reduce((n, s) => n + freeSpots(s), 0)} label="vagas por preencher nos próximos 7 dias" />
        <StatTile value={stock.data ? stockLow : "…"} label={stockLow === 1 ? "coisa a acabar no stock" : "coisas a acabar no stock"} />
        {isGestor ? (
          <>
            <StatTile value={interests.data?.length ?? "…"} label="pedidos para conhecer gatos" />
            <StatTile value={needFamily.length} label="gatos à espera de família temporária" />
            <StatTile value={fosterAsks.data?.filter((a) => a.status === "nova").length ?? "…"} label="pessoas que querem ser família temporária" />
            <StatTile value={shopOrders.data?.filter((o) => o.status === "novo" || o.status === "pago").length ?? "…"} label="pedidos da loja por tratar" />
            <StatTile value={sponsors.data?.filter((s) => s.pending && s.debit?.status !== "a-configurar").length ?? "…"} label="pedidos para apadrinhar gatos" />
            <StatTile value={sponsors.data?.filter((s) => s.needsUpdate).length ?? "…"} label="padrinhos à espera de notícias" />
          </>
        ) : null}
      </div>
      <div className="action-row">
        <Button href="/cuidados">Medicação de hoje</Button>
        <Button href="/cuidados?ver=gatil" variant="secondary">Onde estão os gatos</Button>
        <Button href="/stock" variant="secondary">Stock</Button>
      </div>
      <section className="gn-stack gn-stack--s">
        <h2>Vagas por preencher</h2>
        {open.length === 0 ? <p>Todos os turnos da próxima semana estão completos. 🎉</p> : (
          <ul className="gn-stack gn-stack--s">
            {open.map((s) => (
              <li key={s.id}><strong>{dayLabel(s.startsAt)}, {timeLabel(s.startsAt)}</strong>: {s.title} ({freeSpots(s)} {freeSpots(s) === 1 ? "vaga" : "vagas"})</li>
            ))}
          </ul>
        )}
        <div><Button href="/escalas" variant="secondary">Abrir escalas</Button></div>
      </section>
      {isGestor ? <section className="gn-stack gn-stack--s">
        <h2>Últimos pedidos de adoção</h2>
        <Grid>
          {(interests.data ?? []).slice(0, 4).map((i) => (
            <div key={i.id} className="shift">
              <p className="shift__title">{i.name}</p>
              <p>{i.phone} · {i.town}</p>
              <p className="small muted">Gato: {i.catSlug ?? "não indicado"} · ligar {i.bestTime === "qualquer" ? "a qualquer hora" : `de ${i.bestTime}`}</p>
            </div>
          ))}
        </Grid>
        <div><Button href="/pedidos" variant="secondary">Ver todos os pedidos</Button></div>
      </section> : null}
      <InstallApp appName="Gestão GN" icon={`${import.meta.env.BASE_URL}icon-192.png`} intro="Abra a gestão com um toque no ecrã principal, como qualquer app. Não precisa da Play Store nem da App Store, e continua a abrir também no navegador." />
    </div>
  );
}
