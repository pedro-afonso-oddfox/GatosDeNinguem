import { useMemo, useState, type MouseEvent } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatedLogo, Button, Checkbox, Container, Notice, TextField, runsInstalled } from "@gn/ui";
import { SideMenu } from "./components/SideMenu";
import { menu } from "./lib/menu";
import { ApiContext, httpApi, useFeatures, type Api } from "./lib/api";
import { useTeam, useUnreadAlerts } from "./lib/equipa";
import { enterTeam, requestTeamCode } from "./lib/equipaApi";
import { EquipaPage } from "./pages/EquipaPage";
import { WhatsAppPage } from "./pages/WhatsAppPage";
import { PartilhadoPage } from "./pages/PartilhadoPage";
import { StockPage } from "./pages/StockPage";
import { AvisosPage } from "./pages/AvisosPage";
import { CuidadoGatoPage } from "./pages/CuidadoGatoPage";
import { CuidadosPage } from "./pages/CuidadosPage";
import { EscalasPage } from "./pages/EscalasPage";
import { FotosPage } from "./pages/FotosPage";
import { GatosPage } from "./pages/GatosPage";
import { HojePage } from "./pages/HojePage";
import { LojaPage } from "./pages/LojaPage";
import { NoticiasPage } from "./pages/NoticiasPage";
import { NumerosPage } from "./pages/NumerosPage";
import { PatinhasPage } from "./pages/PatinhasPage";
import { PedidosPage } from "./pages/PedidosPage";
import { PromocaoPage } from "./pages/PromocaoPage";
import { SeoPage } from "./pages/SeoPage";
import { IdiomasPage } from "./pages/IdiomasPage";

const TOKEN_KEY = "gn-admin-token";
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

/** The code lives only while the tab is open, unless the person asked to stay signed in on this device. */
function readToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) ?? localStorage.getItem(TOKEN_KEY) ?? ""; } catch { return ""; }
}

function saveToken(token: string, remember: boolean) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    if (remember) localStorage.setItem(TOKEN_KEY, token);
  } catch { /* storage unavailable */ }
}

function forgetToken() {
  try { sessionStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
}

/**
 * Leaving ends the session on the server too, so a copy of the code left on this device is worth nothing.
 * `everywhere` also ends it on the person's other phones and computers.
 */
function endSession(token: string, everywhere = false) {
  void fetch(`${API_URL}/conta/${everywhere ? "eu/sair-de-todos" : "sair"}`, { method: "POST", headers: { authorization: `Bearer ${token}` }, keepalive: true }).catch(() => undefined);
}

/** "/admin" when the back office is served on the site's domain (VITE_BASE), otherwise the root. */
const ROUTER_BASE = import.meta.env.BASE_URL === "/" ? undefined : import.meta.env.BASE_URL.replace(/\/$/, "");

export function App() {
  const [token, setToken] = useState(readToken);
  const api = useMemo(() => (token ? httpApi(API_URL, token) : null), [token]);
  if (!api) return <Login onLogin={(t, remember) => { saveToken(t, remember); setToken(t); }} />;
  return (
    <BrowserRouter basename={ROUTER_BASE}>
      <Shell api={api} onLogout={(everywhere) => { endSession(token, everywhere); forgetToken(); setToken(""); }} />
    </BrowserRouter>
  );
}

/** Routes and layout; also usable in tests with a fake Api and a MemoryRouter. */
export function Shell({ api, onLogout, today }: { api: Api; onLogout?: (everywhere?: boolean) => void; today?: Date }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000 } } }));
  const location = useLocation();
  const navigate = useNavigate();

  // The shared UI library renders plain links; route internal ones without a page reload.
  function onClick(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href?.startsWith("/") || a.target || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    navigate(href);
  }

  return (
    <ApiContext.Provider value={api}>
      <QueryClientProvider client={client}>
        <div className="bo-shell" onClick={onClick}>
          <Menu currentPath={location.pathname} onLogout={onLogout} />
          <main id="conteudo" className="bo-main">
            <Container>
              <Routes>
                <Route path="/" element={<HojePage today={today} />} />
                <Route path="/cuidados" element={<CuidadosPage today={today} />} />
                <Route path="/cuidados/:catId" element={<CuidadoGatoPage today={today} />} />
                <Route path="/escalas" element={<EscalasPage today={today} />} />
                <Route path="/stock" element={<StockPage />} />
                <Route path="/whatsapp" element={<OnlyGestor><WhatsAppPage /></OnlyGestor>} />
                <Route path="/partilhado" element={<PartilhadoPage />} />
                <Route path="/gatos" element={<GatosPage />} />
                <Route path="/fotos" element={<OnlyGestor><FotosPage /></OnlyGestor>} />
                <Route path="/noticias" element={<NoticiasPage />} />
                <Route path="/promocao" element={<PromocaoPage />} />
                <Route path="/avisos" element={<OnlyGestor><AvisosPage /></OnlyGestor>} />
                <Route path="/pedidos" element={<OnlyGestor><PedidosPage /></OnlyGestor>} />
                <Route path="/loja" element={<LojaPage today={today} />} />
                <Route path="/patinhas" element={<OnlyGestor><PatinhasPage /></OnlyGestor>} />
                <Route path="/numeros" element={<OnlyGestor><NumerosPage /></OnlyGestor>} />
                <Route path="/seo" element={<OnlyGestor><SeoPage /></OnlyGestor>} />
                <Route path="/idiomas" element={<OnlyGestor><IdiomasPage /></OnlyGestor>} />
                <Route path="/equipa" element={<OnlyGestor><EquipaPage /></OnlyGestor>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Container>
          </main>
        </div>
      </QueryClientProvider>
    </ApiContext.Provider>
  );
}

/** The side menu, without pages whose feature is off; Cuidados shows how many care changes this person has not seen yet. */
function Menu({ currentPath, onLogout }: { currentPath: string; onLogout?: (everywhere?: boolean) => void }) {
  const { unread } = useUnreadAlerts();
  const { features } = useFeatures();
  const { isGestor } = useTeam();
  const groups = menu
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.feature || features[i.feature]) && (isGestor || i.voluntarios)) }))
    .filter((g) => g.items.length > 0);
  const counts = { "/cuidados": { count: unread.length, label: unread.length === 1 ? "novidade por ver" : "novidades por ver" } };
  return <SideMenu groups={groups} currentPath={currentPath} counts={counts} onLogout={onLogout} />;
}

export /** Pages with personal data or settings: volunteers who open the address see why it is closed. */
function OnlyGestor({ children }: { children: React.ReactNode }) {
  const { isGestor, loaded } = useTeam();
  if (!loaded) return <p role="status">A abrir…</p>;
  if (isGestor) return <>{children}</>;
  return <Notice tone="info" title="Esta parte é só para os gestores"><p>Tem dados pessoais ou definições da associação. <a href="/">Voltar a Hoje</a></p></Notice>;
}

/**
 * Sign-in made for people who do not like passwords: their email or mobile, then the 6 numbers we send.
 * The shared emergency key stays behind a small link, for gestores.
 */
export function Login({ onLogin }: { onLogin: (token: string, remember: boolean) => void }) {
  const [step, setStep] = useState<"contacto" | "codigo" | "chave">("contacto");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [key, setKey] = useState("");
  const [sentTo, setSentTo] = useState<"email" | "telemovel">();
  // In the installed app, closing it would otherwise sign the person out every time.
  const [remember, setRemember] = useState(runsInstalled);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try { await work(); } catch (e) { setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Sem ligação ao servidor. Verifique a internet e tente outra vez."); }
    finally { setBusy(false); }
  }
  const askCode = (e: React.FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await requestTeamCode(API_URL, contact);
    setSentTo(r.sentTo);
    if (r.demoCode) setCode(r.demoCode);
    setStep("codigo");
  }); };
  const enter = (e: React.FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await enterTeam(API_URL, contact, code);
    onLogin(r.token, remember);
  }); };
  const useKey = (e: React.FormEvent) => { e.preventDefault(); void run(async () => {
    try { await httpApi(API_URL, key).teamMe(); } catch { throw new Error("Chave errada."); }
    onLogin(key, remember);
  }); };

  const stay = <Checkbox id="lembrar" label="Manter a sessão iniciada neste aparelho" hint="Só num telemóvel ou computador pessoal." checked={remember} onChange={setRemember} />;
  const problem = error ? <Notice tone="error" title="Não foi possível entrar">{error}</Notice> : null;
  return (
    <main className="bo-login">
      <Container narrow>
        <div className="gn-stack gn-stack--m">
          <AnimatedLogo size={120} />
          <h1>Gestão Gatos de Ninguém</h1>
          {step === "contacto" ? (
            <form className="gn-stack gn-stack--m" onSubmit={askCode}>
              <p className="gn-lead">Escreva o seu email ou o seu número de telemóvel. Enviamos-lhe um código para entrar.</p>
              <TextField id="contacto" label="Email ou telemóvel" autoComplete="username" value={contact} onChange={(e) => setContact(e.target.value)} />
              {problem}
              <Button type="submit" disabled={contact.trim().length < 6 || busy} block>{busy ? "A enviar…" : "Enviar código"}</Button>
              <p className="small muted"><button type="button" className="bo-link" onClick={() => { setError(undefined); setStep("chave"); }}>Sou gestor e tenho a chave de emergência</button></p>
            </form>
          ) : step === "codigo" ? (
            <form className="gn-stack gn-stack--m" onSubmit={enter}>
              <p className="gn-lead">Enviámos um código de 6 números {sentTo === "email" ? "para o seu email" : "por SMS para o seu telemóvel"}. Escreva-o aqui.</p>
              <TextField id="codigo" label="Código" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
              {stay}
              {problem}
              <Button type="submit" disabled={code.replace(/\s/g, "").length !== 6 || busy} block>{busy ? "A entrar…" : "Entrar"}</Button>
              <Button variant="secondary" block onClick={() => { setCode(""); setError(undefined); setStep("contacto"); }}>Não recebi o código</Button>
            </form>
          ) : (
            <form className="gn-stack gn-stack--m" onSubmit={useKey}>
              <p className="gn-lead">A chave de emergência é só para os gestores, por exemplo para dar acesso à primeira pessoa.</p>
              <TextField id="token" label="Chave de emergência" type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} />
              {stay}
              {problem}
              <Button type="submit" disabled={!key || busy} block>{busy ? "A verificar…" : "Entrar"}</Button>
              <Button variant="secondary" block onClick={() => { setError(undefined); setStep("contacto"); }}>Voltar</Button>
            </form>
          )}
        </div>
      </Container>
    </main>
  );
}
