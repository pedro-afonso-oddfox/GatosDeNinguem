import { useMemo, useState, type MouseEvent } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AnimatedLogo, Button, Checkbox, Container, Notice, TextField, runsInstalled } from "@gn/ui";
import { SideMenu } from "./components/SideMenu";
import { menu } from "./lib/menu";
import { ApiContext, httpApi, useFeatures, type Api } from "./lib/api";
import { useUnreadAlerts } from "./lib/equipa";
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

export function App() {
  const [token, setToken] = useState(readToken);
  const api = useMemo(() => (token ? httpApi(API_URL, token) : null), [token]);
  if (!api) return <Login onLogin={(t, remember) => { saveToken(t, remember); setToken(t); }} />;
  return (
    <BrowserRouter>
      <Shell api={api} onLogout={() => { forgetToken(); setToken(""); }} />
    </BrowserRouter>
  );
}

/** Routes and layout; also usable in tests with a fake Api and a MemoryRouter. */
export function Shell({ api, onLogout, today }: { api: Api; onLogout?: () => void; today?: Date }) {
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
                <Route path="/gatos" element={<GatosPage />} />
                <Route path="/fotos" element={<FotosPage />} />
                <Route path="/noticias" element={<NoticiasPage />} />
                <Route path="/promocao" element={<PromocaoPage />} />
                <Route path="/avisos" element={<AvisosPage />} />
                <Route path="/pedidos" element={<PedidosPage />} />
                <Route path="/loja" element={<LojaPage today={today} />} />
                <Route path="/patinhas" element={<PatinhasPage />} />
                <Route path="/numeros" element={<NumerosPage />} />
                <Route path="/seo" element={<SeoPage />} />
                <Route path="/idiomas" element={<IdiomasPage />} />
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
function Menu({ currentPath, onLogout }: { currentPath: string; onLogout?: () => void }) {
  const { unread } = useUnreadAlerts();
  const { features } = useFeatures();
  const groups = menu
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.feature || features[i.feature]) }))
    .filter((g) => g.items.length > 0);
  const counts = { "/cuidados": { count: unread.length, label: unread.length === 1 ? "novidade por ver" : "novidades por ver" } };
  return <SideMenu groups={groups} currentPath={currentPath} counts={counts} onLogout={onLogout} />;
}

export function Login({ onLogin }: { onLogin: (token: string, remember: boolean) => void }) {
  const [token, setToken] = useState("");
  // In the installed app, closing it would otherwise sign the person out every time.
  const [remember, setRemember] = useState(runsInstalled);
  const [error, setError] = useState<string>();
  const [checking, setChecking] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    try {
      await httpApi(API_URL, token).adoptionInterests();
      onLogin(token, remember);
    } catch {
      setError("Código de acesso errado ou servidor indisponível.");
    } finally {
      setChecking(false);
    }
  }
  return (
    <main className="bo-login">
      <Container narrow>
        <form className="gn-stack gn-stack--m" onSubmit={submit}>
          <AnimatedLogo size={140} />
          <h1>Gestão Gatos de Ninguém</h1>
          <p className="gn-lead">Escreva o código de acesso da equipa.</p>
          <TextField id="token" label="Código de acesso" type="password" autoComplete="current-password" value={token} onChange={(e) => setToken(e.target.value)} />
          <Checkbox id="lembrar" label="Manter a sessão iniciada neste aparelho" hint="Só num telemóvel ou computador pessoal." checked={remember} onChange={setRemember} />
          {error ? <Notice tone="error" title="Não foi possível entrar">{error}</Notice> : null}
          <Button type="submit" disabled={!token || checking} block>{checking ? "A verificar…" : "Entrar"}</Button>
          <p className="small muted">Em breve: entrada com email para cada voluntário.</p>
        </form>
      </Container>
    </main>
  );
}
