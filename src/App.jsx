import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';

const API = '/api/packages';
const emptyForm = { resident_name: '', unit: '', tracking_code: '', carrier: '', received_by: '', status: 'pending' };
const initialPackages = [
  { id: 'demo-1', resident_name: 'Mariana Costa', unit: 'Apt 304 · Torre A', tracking_code: 'BR492817365', carrier: 'Correios', received_by: 'Carlos Mendes', status: 'pending', received_at: new Date().toISOString(), photo_path: null },
  { id: 'demo-2', resident_name: 'Rafael Oliveira', unit: 'Apt 1202 · Torre B', tracking_code: 'AMZ-8942-1530', carrier: 'Amazon', received_by: 'Você', status: 'pending', received_at: new Date(Date.now() - 55 * 60 * 1000).toISOString(), photo_path: null },
  { id: 'demo-3', resident_name: 'Beatriz Almeida', unit: 'Casa 18', tracking_code: 'MLB-783941', carrier: 'Mercado Livre', received_by: 'Carlos Mendes', status: 'delivered', received_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(), delivered_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(), photo_path: null },
  { id: 'demo-4', resident_name: 'Lucas Ferreira', unit: 'Apt 805 · Torre A', tracking_code: 'JAD-104628', carrier: 'Jadlog', received_by: 'Você', status: 'pending', received_at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(), photo_path: null },
  { id: 'demo-5', resident_name: 'Ana Paula Santos', unit: 'Apt 201 · Torre C', tracking_code: 'SEDEX-5821', carrier: 'Correios', received_by: 'Carlos Mendes', status: 'delivered', received_at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(), delivered_at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(), photo_path: null },
];

const formatDate = (value, options = {}) => value ? new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', ...options }) : '—';
const OPERATIONAL_DAY_START_HOUR = 7;

function getOperationalDayKey(value = new Date()) {
  const date = new Date(value);
  if (date.getHours() < OPERATIONAL_DAY_START_HOUR) date.setDate(date.getDate() - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function isOperationalToday(value, now = new Date()) {
  return Boolean(value) && getOperationalDayKey(value) === getOperationalDayKey(now);
}

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
const AUTH_STORAGE_KEY = 'pu-auth';

function readStoredAuth() {
  const stored = localStorage.getItem(AUTH_STORAGE_KEY) || sessionStorage.getItem(AUTH_STORAGE_KEY);
  if (!stored) return null;
  try {
    const auth = JSON.parse(stored);
    return auth?.token && auth?.user ? auth : null;
  } catch {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    return null;
  }
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(objectUrl);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível processar a foto.'));
    };
    image.src = objectUrl;
  });
}

function Icon({ name, size = 20 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>,
    box: <><path d="m3 7 9-4 9 4-9 4-9-4Z" /><path d="m3 7 9 4 9-4M3 7v10l9 4 9-4V7M12 11v10" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.9l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8Z" transform="translate(-1 -1) scale(1.08)" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></>,
    moon: <path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" />,
    camera: <><path d="M14 4h-4L8 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4l-2-3Z" /><circle cx="12" cy="13" r="3" /></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5M12 15V3" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    more: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></>,
    image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="m21 15-5-5L5 21" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3M15 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="2.5" /></>,
    eyeOff: <><path d="m3 3 18 18M10.6 6.2A10.7 10.7 0 0 1 12 6c6.5 0 10 6 10 6a18 18 0 0 1-2.1 2.8M6.2 6.2C3.4 8.1 2 12 2 12s3.5 6 10 6a9.8 9.8 0 0 0 4-.8M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  };
  return <svg {...common}>{paths[name] || paths.box}</svg>;
}

function LoginScreen({ onLogin }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login: login.trim(), password }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível entrar.');
      onLogin({ token: result.token, user: result.user }, remember);
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand"><span className="brand-mark"><Icon name="box" size={23} /></span><span>Diario<span className="brand-light">Universe</span><small>CONDOMÍNIO • GESTÃO</small></span></div>
        <div className="login-hero">
          <span className="login-kicker">PORTARIA ORGANIZADA</span>
          <h1>Encomendas sob controle,<br /><strong>dia a dia mais leve.</strong></h1>
          <p>Registre entregas, acompanhe retiradas e mantenha a rotina da portaria em ordem.</p>
          <div className="login-feature-row"><span><Icon name="check" size={15} />Registro rápido</span><span><Icon name="check" size={15} />Dados seguros</span></div>
        </div>
        <div className="login-decoration login-decoration-one" /><div className="login-decoration login-decoration-two" />
      </section>
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <div className="login-mobile-brand"><span className="brand-mark"><Icon name="box" size={21} /></span><span>Diario<span className="brand-light">Universe</span></span></div>
          <span className="login-kicker">BEM-VINDO DE VOLTA</span>
          <h2>Acesse sua conta</h2>
          <p className="login-subtitle">Entre com seu login e senha para acessar o sistema.</p>
          <form onSubmit={submit} className="login-form">
            <label htmlFor="login">Login</label>
            <div className="login-input"><Icon name="user" size={18} /><input id="login" value={login} onChange={(event) => setLogin(event.target.value)} placeholder="Digite seu login" autoComplete="username" required autoFocus /></div>
            <label htmlFor="password">Senha</label>
            <div className="login-input"><Icon name="lock" size={18} /><input id="password" type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Digite sua senha" autoComplete="current-password" required /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}><Icon name={showPassword ? 'eyeOff' : 'eye'} size={18} /></button></div>
            <label className="remember-label"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>Manter conectado neste dispositivo</span></label>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="login-submit" type="submit" disabled={busy}>{busy ? 'Entrando…' : <>Entrar <Icon name="chevron" size={17} /></>}</button>
          </form>
          <p className="login-help">Acesso exclusivo para usuários autorizados da portaria.</p>
        </div>
      </section>
    </main>
  );
}

function InviteScreen({ token, onLogin }) {
  const [invite, setInvite] = useState(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`/api/auth/invite/${encodeURIComponent(token)}`)
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || 'Convite indisponível.');
        if (active) setInvite(result);
      })
      .catch((inviteError) => {
        if (active) setError(inviteError.message);
      });
    return () => { active = false; };
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    if (password !== confirmation) {
      setError('As senhas não conferem.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível ativar a conta.');
      onLogin({ token: result.token, user: result.user }, true);
    } catch (inviteError) {
      setError(inviteError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-brand"><span className="brand-mark"><Icon name="box" size={23} /></span><span>Diario<span className="brand-light">Universe</span></span></div>
        <div className="login-hero"><span className="login-kicker">CONVITE DE ACESSO</span><h1>Seu acesso está<br /><strong>pronto para começar.</strong></h1><p>Defina uma senha segura para ativar sua conta no Diario Universe.</p></div>
      </section>
      <section className="login-form-panel">
        <div className="login-form-wrap">
          <div className="login-mobile-brand"><span className="brand-mark"><Icon name="box" size={21} /></span><span>Diario<span className="brand-light">Universe</span></span></div>
          <span className="login-kicker">ATIVAR CONTA</span>
          <h2>{invite ? `Olá, ${invite.name}` : 'Validando convite'}</h2>
          <p className="login-subtitle">{invite ? `Crie sua senha para acessar como ${invite.role === 'admin' ? 'administrador' : 'porteiro'}.` : 'Aguarde enquanto verificamos seu convite.'}</p>
          {invite && <form onSubmit={submit} className="login-form">
            <label htmlFor="invite-password">Nova senha</label>
            <div className="login-input"><Icon name="lock" size={18} /><input id="invite-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Mínimo de 8 caracteres" autoComplete="new-password" minLength="8" required /></div>
            <label htmlFor="invite-confirmation">Confirmar senha</label>
            <div className="login-input"><Icon name="lock" size={18} /><input id="invite-confirmation" type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Digite a senha novamente" autoComplete="new-password" minLength="8" required /></div>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className="login-submit" type="submit" disabled={busy}>{busy ? 'Ativando…' : <>Ativar conta <Icon name="chevron" size={17} /></>}</button>
          </form>}
          {!invite && error && <div className="login-error" role="alert">{error}</div>}
        </div>
      </section>
    </main>
  );
}

function PackageApp({ token, user, onLogout }) {
  const [packages, setPackages] = useState(initialPackages);
  const [isDemo, setIsDemo] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [theme, setTheme] = useState(() => localStorage.getItem('pu-theme') || 'light');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [period, setPeriod] = useState('daily');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [ocrMessage, setOcrMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [activeNav, setActiveNav] = useState('overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [pickupMenuId, setPickupMenuId] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [iosInstallHelp, setIosInstallHelp] = useState(false);
  const [usersData, setUsersData] = useState({ users: [], invites: [] });
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ name: '', login: '', role: 'porter' });
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteUrl, setInviteUrl] = useState('');
  const fileInput = useRef(null);

  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch('/api/auth/users', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401) {
        onLogout();
        throw new Error('Sessão expirada.');
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível carregar os usuários.');
      setUsersData(result);
    } catch (error) {
      setNotice(error.message);
    }
  }, [token, onLogout]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('pu-theme', theme);
  }, [theme]);

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  useEffect(() => {
    if (user.role === 'admin') loadUsers();
  }, [user.role, loadUsers]);

  useEffect(() => {
    let active = true;
    fetch(API, { headers: { Authorization: `Bearer ${token}` } }).then((response) => {
      if (response.status === 401) {
        onLogout();
        throw new Error('Sessão expirada.');
      }
      if (!response.ok) throw new Error('API indisponível');
      return response.json();
    }).then((data) => {
      if (!active) return;
      setPackages(data);
      setIsDemo(false);
    }).catch(() => {
      const saved = localStorage.getItem('pu-packages');
      if (active) {
        try {
          setPackages(saved ? JSON.parse(saved) : initialPackages);
        } catch (error) {
          console.error('Could not read locally saved packages:', error);
          setPackages(initialPackages);
          localStorage.removeItem('pu-packages');
        }
        setIsDemo(true);
      }
    });
    return () => { active = false; };
  }, [token, onLogout]);

  useEffect(() => {
    if (isDemo) localStorage.setItem('pu-packages', JSON.stringify(packages));
  }, [packages, isDemo]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const todayPackages = useMemo(() => packages.filter((item) => isOperationalToday(item.received_at, currentTime)), [packages, currentTime]);
  const scopePackages = useMemo(() => user.role === 'porter'
    ? packages.filter((item) => isOperationalToday(item.received_at, currentTime))
    : packages, [packages, user.role, currentTime]);
  const pendingCount = todayPackages.filter((item) => item.status === 'pending').length;
  const deliveredToday = todayPackages.filter((item) => item.status === 'delivered').length;
  const deliveredPercent = todayPackages.length ? Math.round((deliveredToday / todayPackages.length) * 100) : 0;
  const hour = currentTime.getHours();
  const greeting = hour >= 4 && hour < 13 ? 'Bom dia' : hour >= 13 && hour < 18 ? 'Boa tarde' : 'Boa noite';
  const matchesTableFilters = useCallback((item) => {
    const term = query.toLowerCase();
    const matchesQuery = [item.resident_name, item.unit, item.tracking_code, item.carrier].some((value) => (value || '').toLowerCase().includes(term));
    const matchesFilter = filter === 'all' || item.status === filter;
    return matchesQuery && matchesFilter;
  }, [query, filter]);
  const filteredPackages = useMemo(() => scopePackages.filter(matchesTableFilters), [scopePackages, matchesTableFilters]);
  const recentFilteredPackages = useMemo(() => todayPackages.filter(matchesTableFilters), [todayPackages, matchesTableFilters]);

  function openInvite() {
    setInviteForm({ name: '', login: '', role: 'porter' });
    setInviteUrl('');
    setInviteModalOpen(true);
  }

  async function submitInvite(event) {
    event.preventDefault();
    setInviteBusy(true);
    try {
      const response = await fetch('/api/auth/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(inviteForm),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Não foi possível criar o convite.');
      setInviteUrl(result.invite_url);
      await loadUsers();
      setNotice('Convite criado. Copie o link e envie ao usuário.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyInviteUrl() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice('Link do convite copiado.');
    } catch {
      setNotice('Não foi possível copiar automaticamente. Selecione o link.');
    }
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setPhoto(null);
    setPhotoPreview('');
    setOcrMessage('');
    setModalOpen(true);
  }

  function openEdit(item) {
    setEditing(item);
    setForm({ ...emptyForm, ...item });
    setPhoto(null);
    setPhotoPreview(item.photo_path ? (item.photo_path.startsWith('data:') ? item.photo_path : item.photo_path) : '');
    setOcrMessage('');
    setModalOpen(true);
  }

  async function handlePhoto(file) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setNotice('Selecione uma imagem JPG, PNG ou WEBP.');
      return;
    }
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
    setOcrMessage('Lendo texto da imagem…');
    try {
      const worker = await createWorker('por+eng');
      const { data } = await worker.recognize(file);
      await worker.terminate();
      const lines = data.text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const text = lines.join(' ');
      const tracking = text.match(/\b[A-Z0-9]{2,5}[- ]?\d{6,14}\b/i)?.[0] || '';
      const resident = lines.find((line) => /^(?:destinat[aá]rio|recebedor|morador|nome|para)\s*[:\-]\s*.+/i.test(line))
        ?.replace(/^(?:destinat[aá]rio|recebedor|morador|nome|para)\s*[:\-]\s*/i, '') || '';
      const unit = text.match(/\b(?:apt\.?|apto\.?|apartamento|unidade|bloco|casa)\s*[:\-]?\s*[A-Z0-9][A-Z0-9 ./-]{0,18}/i)?.[0]?.trim() || '';
      const carriers = ['Correios', 'Amazon', 'Mercado Livre', 'Jadlog', 'Loggi', 'DHL', 'FedEx', 'Total Express', 'Shopee'];
      const carrier = carriers.find((name) => text.toLowerCase().includes(name.toLowerCase())) || '';
      setForm((current) => ({
        ...current,
        tracking_code: current.tracking_code || tracking,
        resident_name: current.resident_name || resident,
        unit: current.unit || unit,
        carrier: current.carrier || carrier,
      }));
      setOcrMessage(text ? 'Texto reconhecido. Confira os dados sugeridos e complete o cadastro.' : 'Não foi possível reconhecer texto. Preencha os dados manualmente.');
    } catch (error) {
      console.error('OCR failed:', error);
      setOcrMessage('Não foi possível ler o texto desta foto. Você ainda pode preencher os dados manualmente.');
    }
  }

  async function persistPackage(item, method = 'POST') {
    if (isDemo) {
      if (method === 'DELETE') setPackages((current) => current.filter((entry) => entry.id !== item.id));
      else {
        const savedItem = photo ? { ...item, photo_path: await compressImage(photo) } : item;
        if (method === 'PATCH') setPackages((current) => current.map((entry) => entry.id === item.id ? { ...entry, ...savedItem } : entry));
        else setPackages((current) => [{ ...savedItem, id: `local-${Date.now()}`, received_at: new Date().toISOString() }, ...current]);
      }
      return;
    }
    const body = photo && method !== 'DELETE' ? new FormData() : JSON.stringify(item);
    if (body instanceof FormData) {
      Object.entries(item).forEach(([key, value]) => body.append(key, value ?? ''));
      body.append('photo', photo);
    }
    const response = await fetch(method === 'POST' ? API : `${API}/${item.id}`, {
      method,
      headers: body instanceof FormData ? { Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: method === 'DELETE' ? undefined : body,
    });
    if (response.status === 401) {
      onLogout();
      throw new Error('Sua sessão expirou. Entre novamente.');
    }
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw new Error(result.error || 'Não foi possível salvar as alterações.');
    }
    if (method === 'DELETE') setPackages((current) => current.filter((entry) => entry.id !== item.id));
    else {
      const saved = await response.json();
      setPackages((current) => method === 'POST' ? [saved, ...current] : current.map((entry) => entry.id === saved.id ? saved : entry));
    }
  }

  async function submitForm(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const values = { ...form, resident_name: form.resident_name.trim(), unit: form.unit.trim() };
      if (editing) await persistPackage({ ...values, id: editing.id }, 'PATCH');
      else await persistPackage(values);
      setModalOpen(false);
      setNotice(editing ? 'Encomenda atualizada com sucesso.' : 'Encomenda registrada com sucesso.');
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleDelivered(item, recipientType = null) {
    const isDelivering = item.status === 'pending';
    const updated = {
      ...item,
      status: isDelivering ? 'delivered' : 'pending',
      delivered_at: isDelivering ? new Date().toISOString() : null,
      delivered_to_type: isDelivering ? recipientType : null,
    };
    try {
      if (isDemo) setPackages((current) => current.map((entry) => entry.id === item.id ? updated : entry));
      else {
        const response = await fetch(`${API}/${item.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ status: updated.status, delivered_to_type: updated.delivered_to_type }),
        });
        if (response.status === 401) {
          onLogout();
          throw new Error('Sua sessão expirou. Entre novamente.');
        }
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || 'Não foi possível atualizar o status.');
        }
        const saved = await response.json();
        setPackages((current) => current.map((entry) => entry.id === item.id ? saved : entry));
      }
      setNotice(updated.status === 'delivered'
        ? `Encomenda entregue ao ${recipientType === 'visitor_employee' ? 'visitante/funcionário' : 'morador'}.`
        : 'Encomenda voltou para pendentes.');
      setPickupMenuId(null);
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function deletePackage(item) {
    if (!window.confirm(`Excluir a encomenda de ${item.resident_name}?`)) return;
    try {
      await persistPackage(item, 'DELETE');
      setNotice('Encomenda excluída.');
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function downloadReport() {
    try {
      const { jsPDF } = await import('jspdf');
      const now = new Date();
      const start = new Date(now);
      if (period === 'weekly') start.setDate(now.getDate() - 6);
      if (period === 'monthly') start.setDate(now.getDate() - 29);
      start.setHours(0, 0, 0, 0);
      const reportItems = packages.filter((item) => new Date(item.received_at) >= start && new Date(item.received_at) <= now);
      const periodLabel = period === 'daily' ? 'diário' : period === 'weekly' ? 'semanal' : 'mensal';
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;
      const columns = [
        { label: 'Morador', width: 45 },
        { label: 'Unidade', width: 28 },
        { label: 'Rastreio', width: 38 },
        { label: 'Transportadora', width: 33 },
        { label: 'Recebido por', width: 33 },
        { label: 'Status', width: 22 },
        { label: 'Recebido em', width: 37 },
        { label: 'Entregue em', width: 37 },
      ];
      const tableWidth = columns.reduce((sum, column) => sum + column.width, 0);
      const tableX = (pageWidth - tableWidth) / 2;

      doc.setProperties({
        title: `Relatório ${periodLabel} - Diario Universe`,
        subject: 'Resumo das encomendas da portaria',
        creator: 'Diario Universe',
      });

      const drawHeader = (y) => {
        doc.setFillColor(27, 54, 93);
        doc.rect(tableX, y, tableWidth, 10, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        let x = tableX;
        columns.forEach((column) => {
          doc.text(column.label, x + 2, y + 6.5);
          x += column.width;
        });
        return y + 10;
      };

      doc.setTextColor(27, 54, 93);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('Diario Universe', margin, 20);
      doc.setFontSize(13);
      doc.text(`Relatório ${periodLabel}`, margin, 29);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(75, 85, 99);
      doc.text(`Gerado em ${now.toLocaleString('pt-BR')}`, margin, 36);
      doc.text(`Período: ${start.toLocaleDateString('pt-BR')} a ${now.toLocaleDateString('pt-BR')}`, margin, 42);

      const deliveredCount = reportItems.filter((item) => item.status === 'delivered').length;
      const pendingCount = reportItems.length - deliveredCount;
      doc.setFillColor(240, 245, 251);
      doc.roundedRect(margin, 47, 75, 15, 2, 2, 'F');
      doc.roundedRect(margin + 81, 47, 75, 15, 2, 2, 'F');
      doc.roundedRect(margin + 162, 47, 75, 15, 2, 2, 'F');
      doc.setTextColor(27, 54, 93);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(String(reportItems.length), margin + 5, 57);
      doc.text(String(pendingCount), margin + 86, 57);
      doc.text(String(deliveredCount), margin + 167, 57);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text('Total de encomendas', margin + 5, 61);
      doc.text('Aguardando retirada', margin + 86, 61);
      doc.text('Entregues', margin + 167, 61);

      let y = drawHeader(68);
      const rows = reportItems.map((item) => [
        item.resident_name,
        item.unit,
        item.tracking_code || '—',
        item.carrier || '—',
        item.received_by || '—',
        item.status === 'delivered' ? 'Entregue' : 'Pendente',
        formatDate(item.received_at),
        formatDate(item.delivered_at),
      ]);

      if (!rows.length) {
        rows.push(['Nenhuma encomenda encontrada no período.', '', '', '', '', '', '', '']);
      }

      rows.forEach((row, rowIndex) => {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        const wrapped = row.map((value, columnIndex) => doc.splitTextToSize(String(value || ''), columns[columnIndex].width - 4));
        const rowHeight = Math.max(8, ...wrapped.map((lines) => lines.length * 3 + 3));
        if (y + rowHeight > pageHeight - 15) {
          doc.addPage();
          y = drawHeader(20);
        }

        doc.setFillColor(rowIndex % 2 === 0 ? 255 : 247, rowIndex % 2 === 0 ? 255 : 249, rowIndex % 2 === 0 ? 255 : 252);
        doc.rect(tableX, y, tableWidth, rowHeight, 'F');
        doc.setDrawColor(225, 231, 239);
        doc.rect(tableX, y, tableWidth, rowHeight);
        doc.setTextColor(55, 65, 81);
        let x = tableX;
        wrapped.forEach((lines, columnIndex) => {
          doc.text(lines, x + 2, y + 5);
          x += columns[columnIndex].width;
        });
        y += rowHeight;
      });

      const pageCount = doc.getNumberOfPages();
      for (let page = 1; page <= pageCount; page += 1) {
        doc.setPage(page);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(107, 114, 128);
        doc.text('Diario Universe', margin, pageHeight - 8);
        doc.text(`Página ${page} de ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
      }

      doc.save(`diario-universe-${period}-${now.toISOString().slice(0, 10)}.pdf`);
      setNotice(`Relatório ${periodLabel} em PDF baixado.`);
    } catch (error) {
      console.error('Could not generate PDF report:', error);
      setNotice('Não foi possível gerar o relatório em PDF.');
    }
  }

  async function installApp() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setNotice('Diario Universe instalado no seu dispositivo.');
      setInstallPrompt(null);
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos) setIosInstallHelp(true);
    else setNotice('Para instalar, abra o menu do navegador e escolha “Instalar app” ou “Adicionar à tela inicial”.');
  }

  function renderUsersPage() {
    return (
      <div className="panel users-panel">
        <div className="panel-heading">
          <div><div className="section-title-row"><h2>Usuários</h2><span className="total-pill">{usersData.users.length}</span></div><p>Convide porteiros e administradores para acessar o sistema.</p></div>
          <button className="primary-btn" onClick={openInvite}><Icon name="plus" size={17} /> Convidar usuário</button>
        </div>
        <div className="users-list">
          {usersData.users.map((account) => (
            <div className="user-row" key={account.id}>
              <div className="avatar avatar-user">{initials(account.name)}</div>
              <div><strong>{account.name}</strong><span>{account.login}</span></div>
              <span className={`role-pill ${account.role}`}>{account.role === 'admin' ? 'Administrador' : 'Porteiro'}</span>
            </div>
          ))}
          {usersData.invites.map((invite) => (
            <div className="user-row invite-row" key={invite.id}>
              <div className="avatar avatar-user">{initials(invite.name)}</div>
              <div><strong>{invite.name}</strong><span>{invite.login}</span></div>
              <span className="invite-pill">Convite pendente</span>
            </div>
          ))}
          {!usersData.users.length && !usersData.invites.length && <div className="empty-row">Nenhum usuário cadastrado.</div>}
        </div>
      </div>
    );
  }

  function renderPackagePanel(showAll) {
    const panelPackages = showAll ? filteredPackages : recentFilteredPackages;
    const visiblePackages = showAll ? panelPackages : panelPackages.slice(0, 6);
    return (
      <div className="panel packages-panel">
        <div className="panel-heading"><div><div className="section-title-row"><h2>{showAll ? 'Todas as encomendas' : 'Encomendas recentes'}</h2><span className="total-pill">{panelPackages.length}</span></div><p>Visualize e gerencie as entregas do condomínio.</p></div>{!showAll && <button className="subtle-link" onClick={() => setActiveNav('packages')}>Ver todas <Icon name="chevron" size={16} /></button>}</div>
        <div className="table-controls"><div className="search-field"><Icon name="search" size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por morador, unidade..." aria-label="Buscar encomendas" /><kbd>⌘ K</kbd></div><div className="filter-tabs"><button className={filter === 'all' ? 'selected' : ''} onClick={() => setFilter('all')}>Todas</button><button className={filter === 'pending' ? 'selected' : ''} onClick={() => setFilter('pending')}>Pendentes <i /></button><button className={filter === 'delivered' ? 'selected' : ''} onClick={() => setFilter('delivered')}>Entregues</button></div></div>
        <div className="package-table-wrap"><table className="package-table"><thead><tr><th>MORADOR</th><th>ENCOMENDA</th><th>RECEBIDA EM</th><th>STATUS</th><th aria-label="Ações" /></tr></thead><tbody>
          {visiblePackages.length === 0 ? <tr><td className="empty-row" colSpan="5">Nenhuma encomenda encontrada. <button onClick={openCreate}>Registrar agora</button></td></tr> : visiblePackages.map((item, index) => <tr key={item.id}>
            <td data-label="Morador"><div className="resident-cell"><div className={`avatar resident-avatar avatar-${index % 4}`}>{initials(item.resident_name)}</div><div><strong>{item.resident_name}</strong><span>{item.unit}</span></div></div></td>
            <td data-label="Encomenda"><div className="parcel-cell"><div className="parcel-icon"><Icon name="box" size={17} /></div><div><strong>{item.carrier || 'Encomenda'}</strong><span>{item.tracking_code || 'Sem código'}</span></div></div></td>
            <td data-label="Recebida em"><span className="received-time">{formatDate(item.received_at, { dateStyle: undefined, timeStyle: 'short' })}</span><span className="received-date">{isOperationalToday(item.received_at, currentTime) ? 'Hoje' : new Date(item.received_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span></td>
            <td data-label="Status"><div className="status-cell">
              {item.status === 'delivered'
                ? <div className="delivered-info">
                    <button className="status-badge delivered" onClick={() => toggleDelivered(item)} title="Clique para voltar a pendente"><span />Entregue</button>
                    <span className="delivered-time">
                      {item.delivered_at
                        ? `às ${new Date(item.delivered_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                        : 'horário indisponível'}
                    </span>
                  </div>
                : <span className="status-badge pending"><span />Pendente</span>}
              {item.status === 'pending' && <div className="pickup-menu-wrap">
                <button
                  className={`pickup-btn ${isOperationalToday(item.received_at, currentTime) ? 'current-day' : 'overdue'}`}
                  onClick={() => setPickupMenuId((current) => current === item.id ? null : item.id)}
                  title={isOperationalToday(item.received_at, currentTime) ? 'Encomenda do dia atual' : 'Encomenda de dia anterior'}
                ><Icon name="check" size={13} /> Registrar retirada</button>
                {pickupMenuId === item.id && <div className="pickup-menu">
                  <span>Quem retirou?</span>
                  <button onClick={() => toggleDelivered(item, 'resident')}><Icon name="user" size={14} /> Morador</button>
                  <button onClick={() => toggleDelivered(item, 'visitor_employee')}><Icon name="user" size={14} /> Visitante/Funcionário</button>
                </div>}
              </div>}
            </div></td>
            <td data-label="Ações"><div className="row-actions"><button className="icon-btn" onClick={() => openEdit(item)} aria-label="Editar"><Icon name="edit" size={16} /></button><button className="icon-btn" onClick={() => deletePackage(item)} aria-label="Excluir"><Icon name="trash" size={16} /></button></div></td>
          </tr>)}
        </tbody></table></div>
        <div className="table-footer"><span>Mostrando <strong>{visiblePackages.length}</strong> de <strong>{panelPackages.length}</strong> encomendas</span>{!showAll && <button onClick={() => setActiveNav('packages')}>Ver todas as encomendas <Icon name="chevron" size={15} /></button>}</div>
      </div>
    );
  }

  function renderReportCard() {
    return (
      <div className="report-card">
        <div className="report-card-top"><div className="report-card-icon"><Icon name="chart" size={18} /></div><span className="report-decoration">↗</span></div>
        <h3>Relatórios da portaria</h3>
        <p>Tenha o resumo das encomendas sempre à mão.</p>
        <div className="report-select-wrap"><select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Período do relatório"><option value="daily">Relatório diário</option><option value="weekly">Últimos 7 dias</option><option value="monthly">Últimos 30 dias</option></select><Icon name="chevron" size={15} /></div>
        <button className="report-download" onClick={downloadReport}><Icon name="download" size={16} /> Baixar relatório <span>PDF</span></button>
      </div>
    );
  }

  const nav = [
    { key: 'overview', label: 'Visão geral', icon: 'grid' },
    { key: 'packages', label: 'Encomendas', icon: 'box', count: pendingCount },
    { key: 'reports', label: 'Relatórios', icon: 'chart' },
    ...(user.role === 'admin' ? [{ key: 'users', label: 'Usuários', icon: 'user' }] : []),
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#" onClick={() => setActiveNav('overview')}>
          <span className="brand-mark"><Icon name="box" size={22} /></span>
          <span>Diario<span className="brand-light">Universe</span><small>CONDOMÍNIO • GESTÃO</small></span>
        </a>
        <div className="sidebar-label">MENU PRINCIPAL</div>
        <nav className="side-nav">
          {nav.map((item) => <button key={item.key} className={`nav-item ${activeNav === item.key ? 'active' : ''}`} onClick={() => { setActiveNav(item.key); setMobileNav(false); }}>
            <Icon name={item.icon} size={19} /><span>{item.label}</span>{item.count > 0 && <span className="nav-count">{item.count}</span>}
          </button>)}
        </nav>
        <div className="sidebar-label tools-label">PREFERÊNCIAS</div>
        <button className="nav-item" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}><Icon name="settings" size={19} /><span>Aparência</span><span className="theme-chip"><Icon name={theme === 'light' ? 'sun' : 'moon'} size={14} /></span></button>
        <div className="sidebar-bottom">
          <div className="help-card"><div className="help-icon"><Icon name="camera" size={17} /></div><strong>Mais agilidade no seu dia</strong><p>Registre uma entrega com uma foto e deixe o resto com a gente.</p><button onClick={openCreate}>Registrar encomenda <Icon name="chevron" size={15} /></button></div>
          <div className="profile"><div className="avatar avatar-user">{initials(user.name)}</div><div className="profile-info"><strong>{user.name}</strong><span>{user.role === 'admin' ? 'Administrador' : 'Porteiro'}</span></div><button className="icon-btn profile-more" onClick={onLogout} aria-label="Sair"><Icon name="logout" size={19} /></button></div>
        </div>
      </aside>
      {mobileNav && <button className="nav-scrim" onClick={() => setMobileNav(false)} aria-label="Fechar menu" />}

      <main className="main-content">
        <header className="topbar">
          <button className="icon-btn menu-toggle" onClick={() => setMobileNav(true)} aria-label="Abrir menu"><Icon name="menu" /></button>
          <div className="breadcrumb"><span>Workspace</span><Icon name="chevron" size={15} /><strong>{nav.find((item) => item.key === activeNav)?.label || 'Visão geral'}</strong></div>
          <div className="topbar-right">
            <div className="today-label"><span className="live-dot" /> Operação em andamento</div>
            <button className="install-btn" onClick={installApp}><Icon name="download" size={15} /> Baixar app</button>
            <button className="icon-btn theme-toggle" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label="Alternar tema"><Icon name={theme === 'light' ? 'moon' : 'sun'} size={19} /></button>
            <button className="icon-btn notification-btn" aria-label="Notificações"><Icon name="bell" size={19} /><i /></button>
            <div className="avatar avatar-user top-avatar">{initials(user.name)}</div>
          </div>
        </header>

        <div className="page-wrap">
          <section className="welcome-row">
            <div><div className="eyebrow"><span className="eyebrow-line" /> {currentTime.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase()}</div><h1>{greeting}, {user.name} <span className="wave">✦</span></h1><p>Acompanhe as encomendas e mantenha tudo em ordem.</p></div>
            <button className="primary-btn" onClick={openCreate}><Icon name="plus" size={18} /> Nova encomenda</button>
          </section>

          {isDemo && <div className="demo-banner"><span><strong>Modo demonstração</strong> · API/MySQL indisponível. Seus dados ficam salvos neste navegador.</span><button onClick={() => window.location.href = '/#configuracao'}>Configurar banco <Icon name="chevron" size={15} /></button></div>}

          <section className="stats-grid">
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Encomendas hoje</span><span className="stat-icon blue"><Icon name="box" size={18} /></span></div><div className="stat-value">{todayPackages.length}<span className="stat-unit"> pacotes</span></div><div className="stat-foot"><span className="trend neutral">Hoje</span><span>registradas na portaria</span></div><div className="stat-decoration deco-blue" /></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Aguardando retirada</span><span className="stat-icon amber"><Icon name="clock" size={18} /></span></div><div className="stat-value">{pendingCount}<span className="stat-unit"> pendentes</span></div><div className="stat-foot"><span className="trend warning">{pendingCount ? 'Atenção' : 'Tudo certo'}</span><span>{pendingCount ? 'aguardando morador' : 'sem pendências'}</span></div><div className="stat-decoration deco-amber" /></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Entregues hoje</span><span className="stat-icon green"><Icon name="check" size={18} /></span></div><div className="stat-value">{deliveredToday}<span className="stat-unit"> pacotes</span></div><div className="stat-foot"><span className="trend positive">{deliveredPercent}%</span><span>do total de hoje</span></div><div className="progress-track"><span style={{ width: `${deliveredPercent}%` }} /></div></article>
            <article className="stat-card stat-highlight"><div className="stat-top"><span className="stat-label">Organização do dia</span><span className="sparkle">✳</span></div><div className="highlight-copy">Portaria em<br /><strong>ritmo tranquilo.</strong></div><p>{pendingCount ? `${pendingCount} encomenda${pendingCount > 1 ? 's' : ''} esperando para ser retirada${pendingCount > 1 ? 's' : ''}.` : 'Nenhuma encomenda aguardando retirada.'}</p><div className="highlight-dots"><i /><i /><i /><i /><i /></div></article>
          </section>

          {activeNav === 'users' && user.role === 'admin' ? <section className="users-page">{renderUsersPage()}</section> : activeNav === 'packages' ? <section className="packages-page">{renderPackagePanel(true)}</section> : activeNav === 'reports' ? <section className="reports-page">
            <div className="panel">
              <div className="panel-heading"><div><div className="section-title-row"><h2>Relatórios</h2></div><p>Selecione o período e baixe o resumo das encomendas em PDF.</p></div></div>
              {renderReportCard()}
            </div>
          </section> : <section className="content-grid">
            {renderPackagePanel(false)}
            <aside className="right-column">
              <div className="panel activity-panel"><div className="panel-heading compact"><div><h2>Atividade recente</h2><p>Últimas atualizações</p></div><button className="icon-btn" aria-label="Mais opções"><Icon name="more" /></button></div><div className="activity-list">
                <div className="activity-item"><div className="activity-icon activity-blue"><Icon name="box" size={16} /></div><div><p>Nova encomenda para <strong>{todayPackages[0]?.resident_name || 'morador'}</strong></p><span>Registrada agora · Portaria</span></div></div>
                <div className="activity-item"><div className="activity-icon activity-green"><Icon name="check" size={16} /></div><div><p>Encomenda retirada por <strong>{todayPackages.find((item) => item.status === 'delivered')?.resident_name || 'morador'}</strong></p><span>Há algumas horas · {user.name}</span></div></div>
                <div className="activity-item"><div className="activity-icon activity-amber"><Icon name="clock" size={16} /></div><div><p>Pacote recebido dos <strong>Correios</strong></p><span>Hoje · 09:42 · Portaria</span></div></div>
              </div><button className="activity-link" onClick={() => setActiveNav('packages')}>Ver histórico completo <Icon name="chevron" size={15} /></button></div>
              {renderReportCard()}
            </aside>
          </section>}

          <section className="bottom-strip"><div className="strip-icon"><Icon name="camera" size={19} /></div><div><strong>Uma foto, menos trabalho.</strong><span>Fotografe a etiqueta e deixe a leitura dos dados com a gente.</span></div><button onClick={openCreate}>Experimentar agora <Icon name="chevron" size={15} /></button><div className="strip-orbit orbit-one" /><div className="strip-orbit orbit-two" /></section>
          <footer className="footer"><span>© {new Date().getFullYear()} Diario Universe</span><span>Feito para facilitar o dia a dia da portaria <span className="footer-heart">♥</span></span><button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? 'Tema claro' : 'Tema escuro'} <Icon name={theme === 'light' ? 'sun' : 'moon'} size={14} /></button></footer>
        </div>
      </main>

      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}><section className="package-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-heading"><div><span className="modal-kicker">{editing ? 'ATUALIZE OS DADOS' : 'NOVO REGISTRO'}</span><h2 id="modal-title">{editing ? 'Editar encomenda' : 'Registrar encomenda'}</h2><p>Preencha os dados ou fotografe a etiqueta para começar.</p></div><button className="icon-btn" onClick={() => setModalOpen(false)} aria-label="Fechar"><Icon name="close" /></button></div>
        <form onSubmit={submitForm}>
          <div className={`photo-drop ${photoPreview ? 'has-photo' : ''}`} onClick={() => fileInput.current?.click()} role="button" tabIndex="0" onKeyDown={(event) => { if (event.key === 'Enter') fileInput.current?.click(); }}>
            {photoPreview ? <img src={photoPreview} alt="Pré-visualização da etiqueta" /> : <><div className="drop-icon"><Icon name="camera" size={22} /></div><strong>Fotografe ou envie a etiqueta</strong><span>Toque para abrir a câmera ou escolher uma imagem</span><small>JPG, PNG ou WEBP · até 8 MB</small></>}
            {photoPreview && <span className="change-photo">Trocar foto</span>}
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={(event) => handlePhoto(event.target.files?.[0])} />
          </div>
          {ocrMessage && <div className="ocr-message"><Icon name="image" size={15} />{ocrMessage}</div>}
          <div className="form-grid"><label>Nome do morador <span>*</span><input required value={form.resident_name} onChange={(event) => setForm({ ...form, resident_name: event.target.value })} placeholder="Ex.: Mariana Costa" /></label><label>Unidade <span>*</span><input required value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} placeholder="Ex.: Apt 304 · Torre A" /></label><label>Código de rastreio<input value={form.tracking_code || ''} onChange={(event) => setForm({ ...form, tracking_code: event.target.value })} placeholder="Ex.: BR492817365" /></label><label>Transportadora<input value={form.carrier || ''} onChange={(event) => setForm({ ...form, carrier: event.target.value })} placeholder="Ex.: Correios" /></label><label>Porteiro que recebeu <small>(opcional)</small><input value={form.received_by || ''} onChange={(event) => setForm({ ...form, received_by: event.target.value })} placeholder="Nome do porteiro" /></label><label>Status<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="pending">Aguardando retirada</option><option value="delivered">Entregue ao morador</option></select></label></div>
          <div className="modal-actions"><button type="button" className="cancel-btn" onClick={() => setModalOpen(false)}>Cancelar</button><button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Salvando…' : <><Icon name={editing ? 'check' : 'plus'} size={17} />{editing ? 'Salvar alterações' : 'Registrar encomenda'}</>}</button></div>
        </form>
      </section></div>}
      {inviteModalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInviteModalOpen(false); }}><section className="package-modal invite-modal" role="dialog" aria-modal="true" aria-labelledby="invite-title">
        <div className="modal-heading"><div><span className="modal-kicker">ACESSO AO SISTEMA</span><h2 id="invite-title">Convidar usuário</h2><p>Copie o link e envie ao usuário para ele definir a própria senha.</p></div><button className="icon-btn" onClick={() => setInviteModalOpen(false)} aria-label="Fechar"><Icon name="close" /></button></div>
        <form onSubmit={submitInvite}>
          <div className="form-grid">
            <label>Nome <span>*</span><input required value={inviteForm.name} onChange={(event) => setInviteForm({ ...inviteForm, name: event.target.value })} placeholder="Nome completo" /></label>
            <label>E-mail <span>*</span><input required type="email" value={inviteForm.login} onChange={(event) => setInviteForm({ ...inviteForm, login: event.target.value })} placeholder="usuario@email.com" /></label>
            <label>Papel <span>*</span><select value={inviteForm.role} onChange={(event) => setInviteForm({ ...inviteForm, role: event.target.value })}><option value="porter">Porteiro</option><option value="admin">Administrador</option></select></label>
          </div>
          {inviteUrl && <div className="invite-link-card"><span>Link do convite</span><input readOnly value={inviteUrl} onFocus={(event) => event.target.select()} /><button type="button" onClick={copyInviteUrl}>Copiar link</button></div>}
          <div className="modal-actions"><button type="button" className="cancel-btn" onClick={() => setInviteModalOpen(false)}>Cancelar</button><button type="submit" className="primary-btn" disabled={inviteBusy}>{inviteBusy ? 'Criando…' : <><Icon name="plus" size={17} /> Criar convite</>}</button></div>
        </form>
      </section></div>}
      {iosInstallHelp && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIosInstallHelp(false); }}><section className="install-modal" role="dialog" aria-modal="true" aria-labelledby="install-title"><button className="icon-btn install-close" onClick={() => setIosInstallHelp(false)} aria-label="Fechar"><Icon name="close" /></button><div className="install-illustration"><Icon name="download" size={24} /></div><h2 id="install-title">Instale no seu iPhone</h2><p>No Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>. O Diario Universe ficará disponível como um app.</p><button className="primary-btn" onClick={() => setIosInstallHelp(false)}>Entendi</button></section></div>}
      {notice && <div className="toast"><span className="toast-mark"><Icon name="check" size={15} /></span>{notice}<button onClick={() => setNotice('')} aria-label="Fechar notificação"><Icon name="close" size={15} /></button></div>}
    </div>
  );
}

function App() {
  const [auth, setAuth] = useState(readStoredAuth);
  const [inviteToken, setInviteToken] = useState(() =>
    new URLSearchParams(window.location.hash.slice(1)).get('convite'),
  );

  const handleLogin = useCallback((nextAuth, remember) => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    (remember ? localStorage : sessionStorage).setItem(AUTH_STORAGE_KEY, JSON.stringify(nextAuth));
    setAuth(nextAuth);
    setInviteToken(null);
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setAuth(null);
  }, []);

  if (inviteToken) return <InviteScreen token={inviteToken} onLogin={handleLogin} />;
  if (!auth) return <LoginScreen onLogin={handleLogin} />;
  return <PackageApp token={auth.token} user={auth.user} onLogout={handleLogout} />;
}

export default App;
