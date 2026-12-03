import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { FiActivity, FiAlertTriangle, FiClock, FiRefreshCw, FiShield } from "react-icons/fi";
import Header from "../Components/Header";
import { useAuth } from "../Context/AuthContext";
import { apiFetch } from "../Services/apiFetch";
import { API_BASE_URL } from "../Services/request";
import "../Styles/Admin.css";
import "../Styles/SecurityMonitoring.css";

const typeLabels = {
  password_login_success: "Senha — autenticação concluída",
  password_login_failure: "Senha — falha de autenticação",
  google_login_success: "Google — autenticação concluída",
  google_login_failure: "Google — falha de autenticação",
  session_verification_failure: "Verificação de sessão recusada",
  authorization_denied: "Acesso negado",
  rate_limit_block: "Bloqueio por limite de tentativas",
  http_probe: "Sondagem HTTP suspeita",
  route_not_found: "Rota inexistente requisitada",
  unexpected_http_method: "Método HTTP inesperado",
  origin_rejected: "Origem HTTP não autorizada",
};

const signatureLabels = {
  environment_file: "Arquivo de ambiente",
  git_metadata: "Metadados de repositório",
  cms_endpoint: "Rota comum de CMS",
  database_admin_tool: "Ferramenta de administração de banco",
  server_diagnostic: "Endpoint de diagnóstico",
  path_traversal: "Padrão de path traversal",
  unmatched_route: "Rota não encontrada",
};

const severityLabels = { info: "Informativo", warning: "Atenção", high: "Elevado" };
const sourceLabels = {
  password: "Senha",
  google: "Google",
  session: "Sessão",
  authorization: "Autorização",
  rate_limit: "Limite de tentativas",
  http: "Requisição HTTP",
};

const formatDate = (date) => new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "medium",
  timeStyle: "short",
}).format(new Date(date));

function SecurityMonitoring() {
  const { user, loading: authLoading } = useAuth();
  const [windowKey, setWindowKey] = useState("24h");
  const [type, setType] = useState("");
  const [data, setData] = useState({
    summary: {
      total: 0,
      failures: 0,
      denied: 0,
      rateLimited: 0,
      httpProbes: 0,
      unexpectedMethods: 0,
      rejectedOrigins: 0,
      highSeverity: 0,
    },
    events: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ window: windowKey });
      if (type) params.set("type", type);
      const response = await apiFetch(`${API_BASE_URL}/admin/security/events?${params}`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.message || "Não foi possível carregar os eventos.");
      }
      setData(result);
      setLastUpdated(new Date());
    } catch (requestError) {
      setError(requestError.message || "Falha ao carregar o monitoramento.");
    } finally {
      setLoading(false);
    }
  }, [windowKey, type]);

  useEffect(() => {
    loadEvents();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") loadEvents();
    }, 60_000);
    return () => window.clearInterval(interval);
  }, [loadEvents]);

  if (!user?.isAdmin) return authLoading ? null : <Navigate to="/home" replace />;

  const summary = data.summary;
  return (
    <div className="admin-page security-page">
      <Header />
      <main className="admin-content">
        <section className="admin-heading">
          <div>
            <span className="admin-eyebrow"><FiShield aria-hidden="true" /> SEGURANÇA DO SISTEMA</span>
            <h1>Monitoramento de segurança</h1>
            <p>Eventos HTTP, tentativas de acesso e controles de autenticação observados pela aplicação.</p>
          </div>
          <button
            type="button"
            className="admin-refresh security-refresh"
            onClick={loadEvents}
            disabled={loading}
            aria-label="Atualizar eventos de segurança"
          >
            <FiRefreshCw aria-hidden="true" className={loading ? "is-spinning" : ""} />
            Atualizar
          </button>
        </section>

        <aside className="security-notice" role="note">
          <FiAlertTriangle aria-hidden="true" />
          <p>Estes registros são indicadores para análise, não prova de comprometimento. Um evento isolado pode ter explicações legítimas.</p>
        </aside>

        <section className="security-summary" aria-label="Resumo de eventos">
          <article className="security-summary-card"><span>Total observado</span><strong>{summary.total}</strong></article>
          <article className="security-summary-card"><span>Falhas de autenticação</span><strong>{summary.failures}</strong></article>
          <article className="security-summary-card"><span>Acessos negados</span><strong>{summary.denied}</strong></article>
          <article className="security-summary-card"><span>Limites acionados</span><strong>{summary.rateLimited}</strong></article>
          <article className="security-summary-card"><span>Sondagens HTTP</span><strong>{summary.httpProbes}</strong></article>
          <article className="security-summary-card"><span>Origens rejeitadas</span><strong>{summary.rejectedOrigins}</strong></article>
          <article className="security-summary-card"><span>Métodos inesperados</span><strong>{summary.unexpectedMethods}</strong></article>
          <article className="security-summary-card is-high"><span>Severidade elevada</span><strong>{summary.highSeverity}</strong></article>
        </section>

        <section className="security-events-panel" aria-labelledby="security-events-title">
          <div className="security-panel-heading">
            <div>
              <h2 id="security-events-title">Eventos recentes</h2>
              <p>
                Atualiza a cada minuto. Até 100 eventos; retenção máxima de 30 dias.
                {lastUpdated && ` Atualizado às ${new Intl.DateTimeFormat("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                }).format(lastUpdated)}.`}
              </p>
            </div>
            <div className="security-filters">
              <label>
                <span>Período</span>
                <select value={windowKey} onChange={(event) => setWindowKey(event.target.value)}>
                  <option value="24h">Últimas 24 horas</option>
                  <option value="7d">Últimos 7 dias</option>
                  <option value="30d">Últimos 30 dias</option>
                </select>
              </label>
              <label>
                <span>Tipo de evento</span>
                <select value={type} onChange={(event) => setType(event.target.value)}>
                  <option value="">Todos os tipos</option>
                  {Object.entries(typeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
          </div>

          {error && <div className="admin-feedback is-error" role="alert">{error}</div>}
          {loading ? (
            <div className="security-empty" role="status">Carregando eventos…</div>
          ) : data.events.length === 0 ? (
            <div className="security-empty">Nenhum evento encontrado para estes filtros.</div>
          ) : (
            <div className="security-event-list">
              {data.events.map((event) => (
                <article className="security-event" key={event.id}>
                  <span className={`security-severity severity-${event.severity}`}>
                    {severityLabels[event.severity] || event.severity}
                  </span>
                  <div className="security-event-copy">
                    <strong>{typeLabels[event.eventType] || "Evento de segurança"}</strong>
                    <span>
                      {[
                        sourceLabels[event.source] || "Sistema",
                        event.requestMethod,
                        signatureLabels[event.pathSignature],
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <div className="security-event-meta">
                    {(event.localPort || event.remotePort) && (
                      <span>
                        Portas observadas: entrada {event.localPort || "—"} · origem {event.remotePort || "—"}
                      </span>
                    )}
                    <time dateTime={event.createdAt}><FiClock aria-hidden="true" />{formatDate(event.createdAt)}</time>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <p className="security-privacy">
          A aplicação só observa requisições que chegam ao Express. Varreduras TCP bloqueadas pelo provedor/firewall exigem os logs de rede da hospedagem. A porta de origem costuma ser efêmera e não identifica o serviço de destino.
        </p>
        <p className="security-privacy">
          <FiActivity aria-hidden="true" />
          Endereços IP não são exibidos nem armazenados em claro; a correlação, quando disponível, usa um hash com chave.
        </p>
      </main>
    </div>
  );
}

export default SecurityMonitoring;
