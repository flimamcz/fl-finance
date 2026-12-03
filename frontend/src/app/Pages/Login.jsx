// Login.jsx - VERSÃO CORRIGIDA (SALVA NO LOCALSTORAGE AQUI)
import { useState, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { 
  FiMail, 
  FiLock, 
  FiEye, 
  FiEyeOff, 
  FiAlertCircle,
  FiShield,
  FiLoader,
  FiTrendingUp,
} from "react-icons/fi";
import { API_BASE_URL } from '../Services/request';
import { apiFetch } from "../Services/apiFetch";
import {
  getRememberMe,
  saveAuthSession,
} from "../Services/authStorage";
import "../Styles/Login.css";

const EMAIL_DOMAINS = ["gmail.com", "outlook.com", "hotmail.com", "icloud.com", "yahoo.com"];
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(getRememberMe);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMethod, setLoadingMethod] = useState("");
  const [error, setError] = useState("");
  const [passwordStrength, setPasswordStrength] = useState(0);
  const [particles, setParticles] = useState([]);
  const [googleButtonWidth, setGoogleButtonWidth] = useState(0);
  const googleButtonContainer = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    const container = googleButtonContainer.current;
    if (!container) return undefined;

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      if (width >= 200) setGoogleButtonWidth(width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Gerar partículas para background
  useEffect(() => {
    const newParticles = Array.from({ length: 15 }, (_, i) => ({
      id: i,
      x: Math.random() * 100,
      y: Math.random() * 100,
      size: Math.random() * 3 + 1,
      speed: Math.random() * 0.5 + 0.2
    }));
    setParticles(newParticles);
  }, []);

  // Calcular força da senha
  useEffect(() => {
    if (!password) {
      setPasswordStrength(0);
      return;
    }

    let strength = 0;
    if (password.length >= 8) strength++;
    if (/[A-Z]/.test(password)) strength++;
    if (/[0-9]/.test(password)) strength++;
    if (/[^A-Za-z0-9]/.test(password)) strength++;
    
    setPasswordStrength(strength);
  }, [password]);

  const getPasswordStrengthColor = () => {
    switch(passwordStrength) {
      case 1: return '#ef4444';
      case 2: return '#f59e0b';
      case 3: return '#3b82f6';
      case 4: return '#10b981';
      default: return '#e5e7eb';
    }
  };

  const getPasswordStrengthText = () => {
    switch(passwordStrength) {
      case 1: return 'Fraco';
      case 2: return 'Médio';
      case 3: return 'Bom';
      case 4: return 'Forte';
      default: return '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    
    if (!email.trim()) {
      setError("Informe seu usuário ou email");
      return;
    }

    setLoadingMethod("password");
    setLoading(true);

    try {
      const response = await apiFetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ identifier: email.trim(), password, rememberMe }),
      });

      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.message || `Erro ${response.status} ao entrar.`);
      }

      const sessionResponse = await apiFetch(`${API_BASE_URL}/auth/verify`, { cache: "no-store" });
      const session = await sessionResponse.json();
      if (!sessionResponse.ok || session.error) {
        throw new Error("Não foi possível confirmar a sessão com o servidor. Tente novamente.");
      }

      saveAuthSession(
        session.csrfToken || data.csrfToken,
        { ...data.user, ...session.user },
        rememberMe
      );
      window.location.replace('/home');
      
    } catch (err) {
      console.error("Login failed:", err.name);
      setError(err.message || "Erro ao fazer login");
      
    } finally {
      setLoading(false);
      setLoadingMethod("");
    }
  };

  const handleGoogleSuccess = async ({ credential }) => {
    if (!credential) {
      setError("O Google não retornou uma credencial válida.");
      return;
    }

    setError("");
    setLoadingMethod("google");
    setLoading(true);
    try {
      const response = await apiFetch(`${API_BASE_URL}/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential, rememberMe }),
      });
      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.message || `Erro ${response.status} ao entrar com Google.`);
      }

      saveAuthSession(data.csrfToken, data.user, rememberMe);
      window.location.replace("/home");
    } catch (loginError) {
      console.error("Google login failed:", loginError.name);
      setError(loginError.message || "Não foi possível entrar com o Google.");
    } finally {
      setLoading(false);
      setLoadingMethod("");
    }
  };

  return (
    <main className="login-container login-page">
      <div className="login-backdrop" aria-hidden="true">
        <span className="ambient-orb ambient-orb-one" />
        <span className="ambient-orb ambient-orb-two" />
        <span className="ambient-orb ambient-orb-three" />
        <span className="ambient-grid" />
      </div>
      <div className="particles-bg" aria-hidden="true">
        {particles.map(particle => (
          <div 
            key={particle.id}
            className="particle"
            style={{
              left: `${particle.x}%`,
              top: `${particle.y}%`,
              width: `${particle.size}px`,
              height: `${particle.size}px`,
              animationDuration: `${5 / particle.speed}s`
            }}
          />
        ))}
      </div>

      <div className="login-layout">
        <aside className="login-brand">
          <div className="brand-heading">
            <div className="brand-mark" aria-hidden="true"><FiTrendingUp /></div>
            <span className="brand-name">FinFlow</span>
          </div>

          <div className="brand-copy">
            <span className="brand-eyebrow">SEU DINHEIRO, EM EQUILÍBRIO</span>
            <h1>Mais clareza para suas <span>conquistas.</span></h1>
            <p>Organize sua vida financeira e acompanhe o que realmente importa, em um só lugar.</p>
          </div>

          <div className="brand-visual" aria-hidden="true">
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="visual-chart">
              <span /><span /><span /><span /><span /><span /><span />
            </div>
            <div className="visual-caption"><FiTrendingUp /><span>Seu próximo passo começa aqui</span></div>
          </div>

          <div className="brand-security"><FiShield /><span>Seus dados protegidos com segurança</span></div>
        </aside>

        <section className="login-card login-page-card" aria-labelledby="login-heading">
          <form onSubmit={handleSubmit} className="login-form">
          <div className="form-intro">
            <span className="form-kicker">BEM-VINDO DE VOLTA</span>
            <h2 id="login-heading" className="form-title"><span className="welcome-text">Acesse sua conta</span></h2>
            <p>Entre para continuar cuidando das suas finanças.</p>
          </div>
          
          {/* Mensagem de Erro */}
          {error && (
            <div className="error-notification" role="alert">
              <FiAlertCircle />
              <span>{error}</span>
            </div>
          )}

          {/* Campo Email */}
          <div className="input-group">
            <label htmlFor="login-identifier">
              <FiMail />
              <span>Usuário ou email</span>
            </label>
            <input
              id="login-identifier"
              type="text"
              placeholder="Seu usuário ou email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="username"
              list="email-domain-suggestions"
              aria-describedby="login-identifier-hint"
            />
            {email.includes("@") && (
              <datalist id="email-domain-suggestions">
                {EMAIL_DOMAINS
                  .filter((domain) => domain.startsWith(email.split("@")[1].toLowerCase()))
                  .map((domain) => (
                    <option key={domain} value={`${email.split("@")[0]}@${domain}`} />
                  ))}
              </datalist>
            )}
            <small id="login-identifier-hint" className="field-hint">
              Você pode entrar com seu usuário ou email.
            </small>
          </div>

          {/* Campo Senha */}
          <div className="input-group">
            <label htmlFor="password">
              <FiLock />
              <span>Senha</span>
            </label>
            <div className="password-input">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                placeholder="Sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="toggle-password"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {showPassword ? <FiEyeOff /> : <FiEye />}
              </button>
            </div>
            
            {/* Indicador de força da senha */}
            {password && (
              <div className="password-strength">
                <div className="strength-bar">
                  <div 
                    className="strength-fill"
                    style={{
                      width: `${passwordStrength * 25}%`,
                      backgroundColor: getPasswordStrengthColor()
                    }}
                  />
                </div>
                <span className="strength-text">
                  {getPasswordStrengthText()}
                </span>
              </div>
            )}
          </div>

          {/* Lembrar-me */}
          <div className="remember-me">
            <input
              type="checkbox"
              id="remember"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
            />
            <label htmlFor="remember">Lembrar-me</label>
          </div>

          {/* Botão de Login */}
          <button 
            type="submit" 
            className={`login-button ${loading ? 'loading' : ''}`}
            disabled={loading || !email || !password}
          >
            {loading ? (
              <>
                <FiLoader className="spinner" />
                <span>Entrando...</span>
              </>
            ) : (
              'Entrar'
            )}
          </button>

          {/* Links */}
          <div className="form-footer">
            <Link to="/forgot-password" className="forgot-password">
              Esqueceu a senha?
            </Link>
            <div className="register-link">
              <span>Novo por aqui?</span>
              <Link to="/register" className="register-cta">
                Criar conta gratuita
              </Link>
            </div>
          </div>

          {GOOGLE_CLIENT_ID && (
            <>
              <div className="divider">
                <span>ou</span>
              </div>
              <div className="social-login" ref={googleButtonContainer}>
                <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                  {googleButtonWidth >= 200 && (
                    <GoogleLogin
                      onSuccess={handleGoogleSuccess}
                      onError={() => setError("Não foi possível autenticar com o Google. Tente novamente.")}
                      text="continue_with"
                      theme="outline"
                      size="large"
                      shape="rectangular"
                      logo_alignment="left"
                      width={googleButtonWidth}
                    />
                  )}
                </GoogleOAuthProvider>
              </div>
            </>
          )}
          </form>
        </section>
      </div>

      {/* Toast de sucesso */}
      {loading && (
        <div className="loading-toast" role="status" aria-live="polite">
          <div className="toast-content">
            <span className="spinner" aria-hidden="true" />
            <span>
              {loadingMethod === "google" ? "Entrando com Google..." : "Verificando seus dados..."}
            </span>
          </div>
        </div>
      )}
    </main>
  );
}

export default Login;