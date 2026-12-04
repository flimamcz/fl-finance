import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate } from "react-router-dom";
import {
  FiActivity,
  FiAlertTriangle,
  FiCheckCircle,
  FiClock,
  FiRefreshCw,
  FiShield,
  FiXCircle,
} from "react-icons/fi";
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
  http_request: "Requisição HTTP",
  directory_scan_detected: "Enumeração de diretórios detectada",
  http_server_error: "Erro interno do servidor (5xx)",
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
  directory_enumeration: "Varredura de caminhos inexistentes",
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
    monitoringStatus: null,
    summary: {
      total: 0,
      failures: 0,
      requests: 0,
      denied: 0,
      rateLimited: 0,
      directoryScans: 0,
      serverErrors: 0,
      httpProbes: 0,
      unexpectedMethods: 0,
      rejectedOrigins: 0,
      highSeverity: 0,
    },
    events: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const activeRequest = useRef(null);

  const loadEvents = useCallback(async ({ background = false } = {}) => {
    if (background && activeRequest.current) return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 10_000);
    setRefreshing(true);
    setError("");
    try {
      const params = new URLSearchParams({ window: windowKey });
      if (type) params.set("type", type);
      const response = await apiFetch(`${API_BASE_URL}/admin/security/events?${params}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.error) {
        throw new Error(result.message || "Não foi possível carregar os eventos.");
      }
      setData(result);
      setLastUpdated(new Date());
    } catch (requestError) {
      if (requestError.name !== "AbortError" || timedOut) {
        setError(timedOut
          ? "O monitor não respondeu em 10 segundos."
          : requestError.message || "Falha ao carregar o monitoramento.");
      }
    } finally {
      window.clearTimeout(timeout);
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [windowKey, type]);

  useEffect(() => {
    loadEvents();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") loadEvents({ background: true });
    }, 30_000);
    return () => {
      window.clearInterval(interval);
      activeRequest.current?.abort();
    };
  }, [loadEvents]);

  if (!user?.isAdmin) return authLoading ? null : <Navigate to="/home" replace />;

  const summary = data.summary;
  const isOperational = data.monitoringStatus?.status === "operational" && !error;
  return (
    <div className="admin-page security-page">
      <Header />
      <main className="admin-content">
        <section className="admin-heading">
          <div>
            <span className="admin-eyebrow"><FiShield aria-hidden="true" /> SEGURANÇA DO SISTEMA</span>
            <h1>Monitoramento de segurança</h1>
            <p>Eventos HTTP, tentativas de acesso, enumeração de diretórios e controles de autenticação observados pela aplicação.</p>
            <div className={`security-status ${isOperational ? "is-operational" : "is-unavailable"}`} role="status">
              {isOperational ? <FiCheckCircle aria-hidden="true" /> : <FiXCircle aria-hidden="true" />}
              <span>
                {loading && !lastUpdated
                  ? "Conectando ao monitor…"
                  : isOperational
                    ? "API e banco operacionais"
                    : "Sem comunicação com o monitor"}
              </span>
              {lastUpdated && (
                <span className="security-status-time">
                  Última consulta bem-sucedida às {new Intl.DateTimeFormat("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  }).format(lastUpdated)}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="admin-refresh security-refresh"
            onClick={() => loadEvents()}
            disabled={refreshing}
            aria-label="Atualizar eventos de segurança"
          >
            <FiRefreshCw aria-hidden="true" className={refreshing ? "is-spinning" : ""} />
            Atualizar
          </button>
        </section>

        <aside className="security-notice" role="note">
          <FiAlertTriangle aria-hidden="true" />
          <p>12 caminhos inexistentes distintos da mesma origem em 60 segundos geram um alerta de varredura. IPs e detalhes das requisições ficam visíveis somente para administradores e são removidos após 30 dias. Queries e corpos das requisições não são registrados.</p>
        </aside>

        <section className="security-summary" aria-label="Resumo de eventos">
          <article className="security-summary-card"><span>Total observado</span><strong>{summary.total}</strong></article>
          <article className="security-summary-card"><span>Requisições HTTP</span><strong>{summary.requests}</strong></article>
          <article className="security-summary-card"><span>Falhas de autenticação</span><strong>{summary.failures}</strong></article>
          <article className="security-summary-card is-high"><span>Erros do servidor (5xx)</span><strong>{summary.serverErrors}</strong></article>
          <article className="security-summary-card"><span>Acessos negados</span><strong>{summary.denied}</strong></article>
          <article className="security-summary-card"><span>Limites acionados</span><strong>{summary.rateLimited}</strong></article>
          <article className="security-summary-card is-high"><span>Varreduras de diretórios</span><strong>{summary.directoryScans}</strong></article>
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
                Atualização automática a cada 30 segundos. Exibindo {data.events.length} de {summary.total} eventos; retenção máxima de 30 dias.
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
                        event.responseStatus ? `HTTP ${event.responseStatus}` : null,
                        signatureLabels[event.pathSignature],
                      ].filter(Boolean).join(" · ")}
                    </span>
                    {(event.clientIp || event.requestPath || event.userAgent) && (
                      <div className="security-request-details">
                        {event.clientIp && (
                          <span><strong>IP:</strong> <code>{event.clientIp}</code></span>
                        )}
                        {event.requestPath && (
                          <span><strong>Rota:</strong> <code>{event.requestPath}</code></span>
                        )}
                        {event.userAgent && (
                          <span className="security-user-agent" title={event.userAgent}>
                            <strong>Cliente:</strong> {event.userAgent}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="security-event-meta">
                    {(event.localPort || event.remotePort) && (
                      <span>
                        Porta do servidor {event.localPort || "—"} · origem observada {event.remotePort || "—"}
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
          IPs são os endereços resolvidos pelo proxy confiável do servidor; a atribuição correta depende da configuração de TRUST_PROXY no Render.
        </p>
      </main>
    </div>
  );
}

export default SecurityMonitoring;
