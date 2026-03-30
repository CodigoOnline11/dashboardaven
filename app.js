const STORAGE_KEY = "aven-dashboard-state-v1";
const REMOTE_SYNC_DELAY = 450;
const SUPABASE_DEFAULTS = {
  table: "dashboard_state",
  rowId: "main",
  realtime: true
};
const AI_DEFAULTS = {
  provider: "ollama",
  baseUrl: "http://127.0.0.1:11434/v1",
  apiKey: "ollama",
  model: "llama3.2",
  enabled: true
};

const syncStatusMeta = {
  local: {
    label: "Modo local",
    className: "pill"
  },
  connecting: {
    label: "Conectando Supabase",
    className: "pill"
  },
  syncing: {
    label: "Sincronizando",
    className: "pill pill--primary"
  },
  synced: {
    label: "Supabase ativo",
    className: "pill pill--success"
  },
  error: {
    label: "Falha no Supabase",
    className: "pill pill--danger"
  },
  locked: {
    label: "Login necessario",
    className: "pill pill--warning"
  }
};

const remoteStore = {
  client: null,
  channel: null,
  authSubscription: null,
  ready: false,
  loading: false,
  debounceId: 0,
  pendingSnapshot: null,
  userId: ""
};

const statusMeta = {
  sent: {
    label: "Enviado",
    description: "Primeiro contato realizado e aguardando retorno.",
    tone: "primary"
  },
  silent: {
    label: "Sem resposta",
    description: "Leads que precisam de retomada ou nova abordagem.",
    tone: "warning"
  },
  qualified: {
    label: "Qualificado",
    description: "Oportunidades aderentes ao perfil ideal da agencia.",
    tone: "success"
  },
  negotiation: {
    label: "Em negociacao",
    description: "Conversas avancadas, proposta e revisao de escopo.",
    tone: "primary"
  },
  converted: {
    label: "Convertido",
    description: "Lead fechado e pronto para onboarding.",
    tone: "success"
  }
};

const financeStatusMeta = {
  confirmed: { label: "Confirmado", tone: "success" },
  scheduled: { label: "Agendado", tone: "primary" },
  pending: { label: "Pendente", tone: "warning" },
  urgent: { label: "Urgente", tone: "danger" }
};

const quoteStatusMeta = {
  draft: {
    label: "Rascunho",
    description: "Proposta em montagem ou aguardando revisao interna.",
    tone: "warning"
  },
  sent: {
    label: "Enviado",
    description: "Orcamento enviado ao cliente e aguardando retorno.",
    tone: "primary"
  },
  approved: {
    label: "Aprovado",
    description: "Escopo validado e pronto para onboarding ou faturamento.",
    tone: "success"
  },
  expired: {
    label: "Expirado",
    description: "Validade encerrada ou proposta perdida neste momento.",
    tone: "danger"
  }
};

const legacySampleIds = {
  leads: ["L-101", "L-102", "L-103", "L-104", "L-105", "L-106"],
  products: ["P-201", "P-202", "P-203", "P-204", "P-205", "P-206"],
  quotes: ["O-401", "O-402", "O-403"],
  transactions: ["F-301", "F-302", "F-303", "F-304", "F-305", "F-306"]
};

const seedData = {
  months: buildEmptyMonths(),
  tasks: [],
  modules: [],
  leads: [],
  products: [],
  quotes: [],
  transactions: []
};

const state = {
  leadQuery: "",
  leadFilter: "all",
  leadStrategy: {
    selectedId: "",
    loading: false,
    error: ""
  },
  productQuery: "",
  productFilter: "all",
  financeQuery: "",
  financeFilter: "all",
  quoteQuery: "",
  quoteFilter: "all",
  auth: {
    required: false,
    status: "local",
    message: "Modo local ativo.",
    userId: "",
    email: ""
  },
  sync: {
    status: "local",
    message: "Supabase nao configurado.",
    lastSyncedAt: ""
  },
  data: loadData()
};

document.addEventListener("DOMContentLoaded", () => {
  void init();
});

async function init() {
  initNav();
  initClock();
  initFooterYear();
  initAuthUI();
  bindDataFlow();
  await initSupabase();
  bindLeadPage();
  bindProductPage();
  bindProductModal();
  bindFinancePage();
  bindQuotePage();
  bindLeadModal();
  renderApp();
  persistData(state.data);
  scheduleRemoteSync(state.data);
}

function bindDataFlow() {
  window.addEventListener("storage", handleStorageSync);
}

function handleStorageSync(event) {
  if (event.key !== STORAGE_KEY) {
    return;
  }

  applyDataState(loadData(event.newValue), { persist: false, syncRemote: false });
}

function renderApp() {
  renderAuthUI();
  renderAuthControls();
  renderSyncStatus();
  renderOverview();
  renderLeads();
  renderProducts();
  renderFinance();
  renderQuotes();
}

function updateData(mutator) {
  const draft = cloneData(state.data);
  mutator(draft);
  applyDataState(draft);
}

function applyDataState(nextData, options = {}) {
  const settings = {
    persist: options.persist !== false,
    syncRemote: options.syncRemote !== false
  };

  state.data = normalizeData(nextData);

  if (settings.persist) {
    persistData(state.data);
  }

  if (settings.syncRemote) {
    scheduleRemoteSync(state.data);
  }

  renderApp();
}

function normalizeData(partialData) {
  const fresh = cloneSeed();
  const nextData = partialData && typeof partialData === "object" ? partialData : {};

  return pruneLegacySampleData({
    ...fresh,
    ...nextData,
    months: buildEmptyMonths(),
    tasks: Array.isArray(nextData.tasks) ? nextData.tasks : fresh.tasks,
    modules: Array.isArray(nextData.modules) ? nextData.modules : fresh.modules,
    leads: (Array.isArray(nextData.leads) ? nextData.leads : fresh.leads).map(normalizeLead),
    products: Array.isArray(nextData.products) ? nextData.products : fresh.products,
    quotes: Array.isArray(nextData.quotes) ? nextData.quotes : fresh.quotes,
    transactions: Array.isArray(nextData.transactions) ? nextData.transactions : fresh.transactions
  });
}

function pruneLegacySampleData(data) {
  const next = data && typeof data === "object" ? data : cloneSeed();

  return {
    ...next,
    months: buildEmptyMonths(),
    tasks: [],
    modules: [],
    leads: (Array.isArray(next.leads) ? next.leads : []).filter((lead) => !legacySampleIds.leads.includes(lead.id)),
    products: (Array.isArray(next.products) ? next.products : []).filter((product) => !legacySampleIds.products.includes(product.id)),
    quotes: (Array.isArray(next.quotes) ? next.quotes : []).filter((quote) => !legacySampleIds.quotes.includes(quote.id)),
    transactions: (Array.isArray(next.transactions) ? next.transactions : []).filter((item) => !legacySampleIds.transactions.includes(item.id))
  };
}

function buildEmptyMonths(referenceDate = new Date()) {
  const months = [];

  for (let offset = 5; offset >= 0; offset -= 1) {
    const cursor = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
    months.push({
      key: `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`,
      month: new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(cursor).replace(".", ""),
      revenue: 0,
      leads: 0,
      inflow: 0,
      outflow: 0
    });
  }

  return months;
}

function normalizeLead(rawLead) {
  const lead = rawLead && typeof rawLead === "object" ? rawLead : {};
  const aiPlan = normalizeLeadAiPlan(lead.aiPlan);

  return {
    id: String(lead.id || ""),
    name: String(lead.name || "").trim(),
    company: String(lead.company || "").trim(),
    email: String(lead.email || "").trim(),
    phone: String(lead.phone || "").trim(),
    source: String(lead.source || "").trim(),
    service: String(lead.service || "").trim(),
    status: String(lead.status || "sent").trim(),
    enteredAt: String(lead.enteredAt || "").trim(),
    pipeline: Math.max(0, Number(lead.pipeline || 0)),
    currentChannels: String(lead.currentChannels || "").trim(),
    currentActions: String(lead.currentActions || "").trim(),
    currentOffers: String(lead.currentOffers || "").trim(),
    mainGoal: String(lead.mainGoal || "").trim(),
    notes: String(lead.notes || "").trim(),
    aiPlan
  };
}

function normalizeLeadAiPlan(rawPlan) {
  if (!rawPlan || typeof rawPlan !== "object") {
    return null;
  }

  const rawActions = Array.isArray(rawPlan.actions)
    ? rawPlan.actions
    : rawPlan.actions && typeof rawPlan.actions === "object"
      ? [rawPlan.actions]
      : [];
  const actions = rawActions
    .map((action) => normalizeLeadAiAction(action))
    .filter((action) => action.title || action.channel || action.firstStep || action.objective || action.whyItFits);
  const quickWins = Array.isArray(rawPlan.quickWins)
    ? rawPlan.quickWins.map((item) => String(item || "").trim()).filter(Boolean)
    : typeof rawPlan.quickWins === "string" && rawPlan.quickWins.trim()
      ? [rawPlan.quickWins.trim()]
      : [];

  const normalized = {
    headline: String(rawPlan.headline || "").trim(),
    diagnosis: String(rawPlan.diagnosis || "").trim(),
    priority: String(rawPlan.priority || "").trim(),
    quickWins,
    actions,
    nextMove: String(rawPlan.nextMove || "").trim(),
    generatedAt: String(rawPlan.generatedAt || "").trim(),
    rawText: String(rawPlan.rawText || "").trim()
  };

  const recoverySource = normalized.rawText || normalized.diagnosis;
  const shouldRecover = Boolean(recoverySource)
    && (looksLikeJsonBlob(normalized.diagnosis) || (!normalized.actions.length && looksLikeJsonBlob(recoverySource)));
  if (!shouldRecover) {
    return normalized;
  }

  const recovered = parseLeadIdeasResponse(recoverySource);
  const recoveredActions = Array.isArray(recovered.actions)
    ? recovered.actions
        .map((action) => normalizeLeadAiAction(action))
        .filter((action) => action.title || action.channel || action.firstStep || action.objective || action.whyItFits)
    : [];
  const recoveredQuickWins = Array.isArray(recovered.quickWins)
    ? recovered.quickWins.map((item) => String(item || "").trim()).filter(Boolean)
    : [];

  return {
    headline: String(recovered.headline || normalized.headline || "").trim(),
    diagnosis: String(recovered.diagnosis || normalized.diagnosis || "").trim(),
    priority: String(recovered.priority || normalized.priority || "").trim(),
    quickWins: recoveredQuickWins,
    actions: recoveredActions,
    nextMove: String(recovered.nextMove || normalized.nextMove || "").trim(),
    generatedAt: normalized.generatedAt,
    rawText: normalized.rawText || normalized.diagnosis
  };
}

function normalizeLeadAiAction(rawAction) {
  const action = rawAction && typeof rawAction === "object" ? rawAction : {};

  return {
    title: String(action.title || "").trim(),
    channel: String(action.channel || "").trim(),
    objective: String(action.objective || "").trim(),
    whyItFits: String(action.whyItFits || action.why || "").trim(),
    firstStep: String(action.firstStep || "").trim(),
    offer: String(action.offer || "").trim(),
    kpi: String(action.kpi || "").trim()
  };
}

async function initSupabase() {
  const client = createSupabaseBrowserClient();
  if (!client) {
    setAuthState("local", {
      required: false,
      message: "Supabase Auth nao configurado. Dashboard liberado em modo local."
    });
    setSyncStatus("local", { message: "Preencha o arquivo supabase-config.js para ativar a nuvem." });
    return;
  }

  remoteStore.client = client;
  setAuthState("checking", {
    required: true,
    message: "Verificando sessao de acesso..."
  });
  setSyncStatus("locked", { message: "Aguardando login para sincronizar o dashboard." });

  if (!remoteStore.authSubscription) {
    const { data } = client.auth.onAuthStateChange((event, session) => {
      void handleAuthStateChange(event, session);
    });
    remoteStore.authSubscription = data.subscription;
  }

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      throw error;
    }

    if (data.session) {
      await handleAuthenticatedSession(data.session, { reason: "initial_session" });
      return;
    }

    handleSignedOutState("Faça login para acessar o dashboard.");
  } catch (error) {
    handleSignedOutState("Nao foi possivel validar sua sessao atual.");
    setSyncStatus("error", {
      message: `Erro ao iniciar o Supabase Auth: ${error.message || "erro desconhecido"}.`
    });
  }
}

function getSupabaseConfig() {
  const runtime = window.SUPABASE_CONFIG || {};

  return {
    url: String(runtime.url || runtime.supabaseUrl || "").trim(),
    anonKey: String(runtime.anonKey || runtime.key || "").trim(),
    table: String(runtime.table || SUPABASE_DEFAULTS.table).trim(),
    rowId: String(runtime.rowId || SUPABASE_DEFAULTS.rowId).trim(),
    realtime: runtime.realtime !== false
  };
}

function getAiConfig() {
  const runtime = window.AI_CONFIG || {};

  return {
    provider: String(runtime.provider || AI_DEFAULTS.provider).trim().toLowerCase(),
    baseUrl: String(runtime.baseUrl || runtime.url || AI_DEFAULTS.baseUrl).trim().replace(/\/+$/, ""),
    apiKey: String(runtime.apiKey || AI_DEFAULTS.apiKey).trim() || AI_DEFAULTS.apiKey,
    model: String(runtime.model || AI_DEFAULTS.model).trim() || AI_DEFAULTS.model,
    enabled: runtime.enabled !== false
  };
}

function createSupabaseBrowserClient() {
  const config = getSupabaseConfig();
  const createClient = window.supabase && typeof window.supabase.createClient === "function"
    ? window.supabase.createClient
    : null;

  if (!config.url || !config.anonKey || !createClient) {
    return null;
  }

  return createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
}

async function handleAuthStateChange(event, session) {
  if (session?.user) {
    await handleAuthenticatedSession(session, { reason: event.toLowerCase() });
    return;
  }

  if (event === "SIGNED_OUT" || event === "INITIAL_SESSION") {
    handleSignedOutState(event === "SIGNED_OUT" ? "Sessao encerrada." : "Faça login para acessar o dashboard.");
  }
}

async function handleAuthenticatedSession(session, options = {}) {
  const userId = session.user.id;
  const email = session.user.email || "usuario@sistema";
  const sameUser = (remoteStore.ready || remoteStore.loading) && remoteStore.userId === userId;

  setAuthState("signed_in", {
    required: true,
    userId,
    email,
    message: "Acesso liberado."
  });

  if (sameUser) {
    return;
  }

  remoteStore.userId = userId;
  remoteStore.loading = true;
  setSyncStatus("connecting", { message: "Conectando ao Supabase..." });

  const config = getSupabaseConfig();

  try {
    const { data, error } = await remoteStore.client
      .from(config.table)
      .select("payload, updated_at")
      .eq("id", config.rowId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (data?.payload) {
      applyDataState(data.payload, { persist: true, syncRemote: false });
      setSyncStatus("synced", {
        message: "Base carregada do Supabase.",
        lastSyncedAt: data.updated_at || new Date().toISOString()
      });
    } else {
      setSyncStatus("syncing", { message: "Criando estado inicial no Supabase..." });
      await flushRemoteSync(state.data, true);
    }

    remoteStore.ready = true;
    remoteStore.loading = false;

    if (config.realtime) {
      resetRealtimeChannel();
      subscribeToSupabase();
    }
  } catch (error) {
    remoteStore.ready = false;
    remoteStore.loading = false;
    setSyncStatus("error", {
      message: `Nao foi possivel carregar a base do Supabase: ${error.message || "erro desconhecido"}.`
    });

    if (options.reason === "signing_in") {
      setAuthState("signed_in", {
        required: true,
        userId,
        email,
        message: "Login concluido, mas houve falha ao carregar a base remota."
      });
    }
  }
}

function handleSignedOutState(message) {
  teardownRemoteSync();
  setAuthState("signed_out", {
    required: true,
    userId: "",
    email: "",
    message
  });
  setSyncStatus("locked", { message: "Faça login para sincronizar o dashboard com o Supabase." });
}

function teardownRemoteSync() {
  if (remoteStore.debounceId) {
    window.clearTimeout(remoteStore.debounceId);
    remoteStore.debounceId = 0;
  }

  remoteStore.pendingSnapshot = null;
  remoteStore.ready = false;
  remoteStore.loading = false;
  remoteStore.userId = "";
  resetRealtimeChannel();
}

function resetRealtimeChannel() {
  if (!remoteStore.client || !remoteStore.channel) {
    remoteStore.channel = null;
    return;
  }

  remoteStore.client.removeChannel(remoteStore.channel);
  remoteStore.channel = null;
}

function subscribeToSupabase() {
  if (!remoteStore.client || remoteStore.channel) {
    return;
  }

  const config = getSupabaseConfig();
  remoteStore.channel = remoteStore.client
    .channel(`dashboard-state-${config.rowId}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: config.table,
      filter: `id=eq.${config.rowId}`
    }, (payload) => {
      const remotePayload = payload.new && payload.new.payload;
      if (!remotePayload) {
        return;
      }

      applyDataState(remotePayload, { persist: true, syncRemote: false });
      setSyncStatus("synced", {
        message: "Alteracao recebida em tempo real do Supabase.",
        lastSyncedAt: payload.new.updated_at || new Date().toISOString()
      });
    })
    .subscribe((status) => {
      if (status === "SUBSCRIBED") {
        setSyncStatus("synced", {
          message: "Supabase conectado com realtime ativo.",
          lastSyncedAt: state.sync.lastSyncedAt
        });
        return;
      }

      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        setSyncStatus("error", {
          message: `Realtime do Supabase retornou o status ${status}.`
        });
      }
    });
}

function scheduleRemoteSync(snapshot) {
  if (!remoteStore.client || !remoteStore.ready || state.auth.status !== "signed_in") {
    return;
  }

  remoteStore.pendingSnapshot = cloneData(snapshot);

  if (remoteStore.debounceId) {
    window.clearTimeout(remoteStore.debounceId);
  }

  setSyncStatus("syncing", { message: "Enviando alteracoes para o Supabase..." });
  remoteStore.debounceId = window.setTimeout(() => {
    const nextSnapshot = remoteStore.pendingSnapshot;
    remoteStore.pendingSnapshot = null;
    remoteStore.debounceId = 0;
    void flushRemoteSync(nextSnapshot);
  }, REMOTE_SYNC_DELAY);
}

async function flushRemoteSync(snapshot = state.data, force = false) {
  if (!remoteStore.client || (!remoteStore.ready && !force) || (!force && state.auth.status !== "signed_in")) {
    return false;
  }

  const config = getSupabaseConfig();
  const payload = normalizeData(snapshot);
  const { data, error } = await remoteStore.client
    .from(config.table)
    .upsert({
      id: config.rowId,
      payload,
      updated_at: new Date().toISOString()
    })
    .select("updated_at")
    .single();

  if (error) {
    setSyncStatus("error", {
      message: `Falha ao salvar no Supabase: ${error.message || "erro desconhecido"}.`
    });
    return false;
  }

  setSyncStatus("synced", {
    message: "Dados sincronizados com o Supabase.",
    lastSyncedAt: (data && data.updated_at) || new Date().toISOString()
  });
  return true;
}

function setSyncStatus(status, details = {}) {
  state.sync = {
    status,
    message: details.message || state.sync.message,
    lastSyncedAt: details.lastSyncedAt || (status === "synced" ? state.sync.lastSyncedAt : "")
  };

  renderSyncStatus();
}

function setAuthState(status, details = {}) {
  state.auth = {
    required: details.required ?? state.auth.required,
    status,
    message: details.message || state.auth.message,
    userId: details.userId ?? state.auth.userId,
    email: details.email ?? state.auth.email
  };

  renderAuthUI();
  renderAuthControls();
}

function initAuthUI() {
  if (document.getElementById("auth-gate")) {
    return;
  }

  document.body.insertAdjacentHTML("beforeend", `
    <div class="auth-gate" id="auth-gate" hidden>
      <div class="auth-gate__backdrop"></div>
      <section class="auth-card" aria-labelledby="auth-title">
        <div class="auth-card__brand">
          <div class="brand__mark">AV</div>
          <div>
            <p class="eyebrow">Acesso interno</p>
            <h2 id="auth-title">Entrar no dashboard</h2>
          </div>
        </div>

        <p class="auth-card__copy">Use seu e-mail e senha do Supabase Auth para liberar o acesso ao painel operacional.</p>

        <form class="auth-form" id="auth-form">
          <label class="field">
            <span>E-mail</span>
            <input name="email" type="email" autocomplete="email" required>
          </label>

          <label class="field">
            <span>Senha</span>
            <input name="password" type="password" autocomplete="current-password" required>
          </label>

          <p class="auth-message" id="auth-message"></p>

          <div class="form-actions auth-form__actions">
            <button class="button button--primary" type="submit" id="auth-submit-button">Entrar</button>
          </div>
        </form>

        <p class="auth-card__foot">Se ainda nao existir um usuario, crie em Supabase Authentication > Users.</p>
      </section>
    </div>
  `);

  const authForm = document.getElementById("auth-form");
  if (authForm) {
    authForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void handleAuthFormSubmit();
    });
  }

  document.addEventListener("click", (event) => {
    const signOutButton = event.target.closest("[data-auth-signout]");
    if (signOutButton) {
      void handleAuthSignOut();
    }
  });
}

function renderAuthUI() {
  const gate = document.getElementById("auth-gate");
  const messageNode = document.getElementById("auth-message");
  const submitButton = document.getElementById("auth-submit-button");
  if (!gate || !messageNode || !submitButton) {
    return;
  }

  const shouldLock = state.auth.required && state.auth.status !== "signed_in" && state.auth.status !== "local";
  gate.hidden = !shouldLock;
  document.body.classList.toggle("auth-locked", shouldLock);

  messageNode.textContent = state.auth.message || "";
  messageNode.classList.toggle("auth-message--error", state.auth.status === "error" || state.auth.status === "signed_out");
  submitButton.disabled = state.auth.status === "checking" || state.auth.status === "signing_in";
  submitButton.textContent = state.auth.status === "signing_in" ? "Entrando..." : "Entrar";
}

function renderAuthControls() {
  const actions = document.querySelector(".topbar__actions");
  if (!actions) {
    return;
  }

  if (!actions.querySelector("[data-auth-user]")) {
    actions.insertAdjacentHTML("afterbegin", `
      <div class="pill" data-auth-user hidden></div>
      <button class="button button--ghost" type="button" data-auth-signout hidden>Sair</button>
    `);
  }

  const userPill = actions.querySelector("[data-auth-user]");
  const signOutButton = actions.querySelector("[data-auth-signout]");
  if (!userPill || !signOutButton) {
    return;
  }

  const signedIn = state.auth.status === "signed_in";
  userPill.hidden = !signedIn;
  signOutButton.hidden = !signedIn;

  if (signedIn) {
    userPill.textContent = state.auth.email;
    signOutButton.textContent = "Sair";
  }
}

async function handleAuthFormSubmit() {
  if (!remoteStore.client) {
    setAuthState("error", {
      required: false,
      message: "Supabase Auth nao configurado neste ambiente."
    });
    return;
  }

  const form = document.getElementById("auth-form");
  if (!form) {
    return;
  }

  const formData = new FormData(form);
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  if (!email || !password) {
    setAuthState("signed_out", {
      required: true,
      message: "Preencha e-mail e senha para entrar."
    });
    return;
  }

  setAuthState("signing_in", {
    required: true,
    message: "Validando acesso..."
  });

  const { error } = await remoteStore.client.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    setAuthState("error", {
      required: true,
      message: error.message || "Nao foi possivel entrar."
    });
    return;
  }

  form.reset();
}

async function handleAuthSignOut() {
  if (!remoteStore.client) {
    return;
  }

  const { error } = await remoteStore.client.auth.signOut({ scope: "local" });
  if (error) {
    setAuthState("signed_in", {
      required: true,
      userId: state.auth.userId,
      email: state.auth.email,
      message: "Sessao ainda ativa no navegador."
    });
    setSyncStatus("error", {
      message: error.message || "Nao foi possivel encerrar a sessao."
    });
  }
}

function renderSyncStatus() {
  const pill = document.getElementById("sync-pill");
  if (!pill) {
    return;
  }

  const meta = syncStatusMeta[state.sync.status] || syncStatusMeta.local;
  const syncedAt = state.sync.status === "synced" && state.sync.lastSyncedAt
    ? ` ${formatTime(state.sync.lastSyncedAt)}`
    : "";

  pill.className = meta.className;
  pill.textContent = `${meta.label}${syncedAt}`;
  pill.title = state.sync.message || meta.label;
}

function initNav() {
  const page = document.body.dataset.page;
  document.querySelectorAll("[data-nav]").forEach((link) => {
    link.classList.toggle("is-active", link.dataset.nav === page);
  });
}

function initClock() {
  updateClock();
  window.setInterval(updateClock, 60000);
}

function updateClock() {
  const clock = document.getElementById("clock-pill");
  if (!clock) {
    return;
  }

  const formatter = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "short"
  });

  clock.textContent = formatter.format(new Date());
}

function initFooterYear() {
  document.querySelectorAll("#footer-year").forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });
}

function bindLeadPage() {
  const leadSearch = document.getElementById("lead-search");
  const strategyForm = document.getElementById("lead-strategy-form");
  if (leadSearch) {
    leadSearch.addEventListener("input", (event) => {
      state.leadQuery = event.target.value.trim().toLowerCase();
      renderLeads();
    });
  }

  document.querySelectorAll("[data-lead-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.leadFilter = button.dataset.leadFilter;
      syncFilterState("[data-lead-filter]", state.leadFilter, "leadFilter");
      renderLeads();
    });
  });

  document.addEventListener("change", (event) => {
    const select = event.target.closest("[data-lead-status]");
    if (!select) {
      return;
    }

    updateLeadStatus(select.dataset.leadStatus, event.target.value);
  });

  document.addEventListener("click", (event) => {
    const focusButton = event.target.closest("[data-focus-lead]");
    if (focusButton) {
      focusLeadStrategyLead(focusButton.dataset.focusLead);
      return;
    }

    const ideasButton = event.target.closest("[data-generate-lead-ideas]");
    if (ideasButton) {
      void generateLeadIdeas();
      return;
    }

    const trigger = event.target.closest("[data-delete-lead]");
    if (!trigger) {
      return;
    }

    removeLead(trigger.dataset.deleteLead);
  });

  if (strategyForm) {
    strategyForm.addEventListener("submit", (event) => {
      event.preventDefault();
      saveLeadStrategyContext();
    });
  }
}

function bindProductPage() {
  const productSearch = document.getElementById("product-search");
  if (productSearch) {
    productSearch.addEventListener("input", (event) => {
      state.productQuery = event.target.value.trim().toLowerCase();
      renderProducts();
    });
  }

  document.querySelectorAll("[data-product-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.productFilter = button.dataset.productFilter;
      syncFilterState("[data-product-filter]", state.productFilter, "productFilter");
      renderProducts();
    });
  });

  document.addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-product-toggle]");
    if (!checkbox) {
      return;
    }

    updateProductStatus(checkbox.dataset.productToggle, checkbox.checked);
  });

  document.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-product]");
    if (editButton) {
      openProductModal(editButton.dataset.editProduct);
      return;
    }

    const deleteButton = event.target.closest("[data-delete-product]");
    if (deleteButton) {
      removeProduct(deleteButton.dataset.deleteProduct);
      return;
    }

    const createButton = event.target.closest("[data-open-product-modal]");
    if (createButton) {
      openProductModal();
    }
  });
}

function bindProductModal() {
  const modal = document.getElementById("product-modal");
  const form = document.getElementById("product-form");
  if (!modal || !form) {
    return;
  }

  document.querySelectorAll("[data-open-product-modal]").forEach((button) => {
    button.addEventListener("click", () => openProductModal());
  });

  document.querySelectorAll("[data-close-product-modal]").forEach((button) => {
    button.addEventListener("click", () => {
      closeProductModal();
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) {
      closeProductModal();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handleProductFormSubmit();
  });
}

function openProductModal(productId) {
  const modal = document.getElementById("product-modal");
  const title = document.getElementById("product-modal-title");
  const form = document.getElementById("product-form");

  if (!modal || !title || !form) {
    return;
  }

  if (productId) {
    const product = state.data.products.find((item) => item.id === productId);
    if (!product) {
      return;
    }

    title.textContent = "Editar produto";
    form.elements.id.value = product.id;
    form.elements.name.value = product.name;
    form.elements.category.value = product.category;
    form.elements.description.value = product.description;
    form.elements.components.value = product.components.join(", ");
    form.elements.price.value = product.price;
    form.elements.margin.value = Math.round(product.margin * 100);
    form.elements.active.checked = !!product.active;
  } else {
    title.textContent = "Novo produto";
    form.reset();
    form.elements.id.value = "";
    form.elements.active.checked = true;
  }

  modal.hidden = false;
}

function closeProductModal() {
  const modal = document.getElementById("product-modal");
  if (modal) {
    modal.hidden = true;
  }
}

function handleProductFormSubmit() {
  const form = document.getElementById("product-form");
  if (!form) {
    return;
  }

  const formData = new FormData(form);
  const id = String(formData.get("id") || "").trim();
  const name = String(formData.get("name") || "").trim();
  const category = String(formData.get("category") || "").trim();
  const description = String(formData.get("description") || "").trim();
  const components = String(formData.get("components") || "").split(",").map((component) => component.trim()).filter(Boolean);
  const price = Number(formData.get("price") || 0);
  const marginPercent = Number(formData.get("margin") || 0);
  const active = Boolean(formData.get("active"));

  if (!name || !category || !description || !components.length || price <= 0) {
    alert("Preencha todos os campos obrigatórios e verifique os valores.");
    return;
  }

  const productData = {
    id: id || `P-${Date.now()}`,
    name,
    category,
    description,
    components,
    price,
    margin: Math.min(1, Math.max(0, marginPercent / 100)),
    active
  };

  if (id) {
    updateData((draft) => {
      draft.products = draft.products.map((product) => (product.id === id ? productData : product));
    });
  } else {
    updateData((draft) => {
      draft.products.unshift(productData);
    });
  }

  closeProductModal();
}

function removeProduct(id) {
  if (!confirm("Deseja realmente excluir este produto?")) {
    return;
  }

  updateData((draft) => {
    draft.products = draft.products.filter((product) => product.id !== id);
  });
}

function bindFinancePage() {
  if (document.body.dataset.page !== "finance") {
    return;
  }

  const financeSearch = document.getElementById("finance-search");
  const form = document.getElementById("finance-form");
  const modal = document.getElementById("finance-modal");
  if (financeSearch) {
    financeSearch.addEventListener("input", (event) => {
      state.financeQuery = event.target.value.trim().toLowerCase();
      renderFinance();
    });
  }

  document.querySelectorAll("[data-finance-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.financeFilter = button.dataset.financeFilter;
      syncFilterState("[data-finance-filter]", state.financeFilter, "financeFilter");
      renderFinance();
    });
  });

  document.addEventListener("click", (event) => {
    const openButton = event.target.closest("[data-open-finance-modal]");
    if (openButton) {
      openFinanceModal(openButton.dataset.editTransaction);
      return;
    }

    const closeButton = event.target.closest("[data-close-finance-modal]");
    if (closeButton) {
      closeFinanceModal();
      return;
    }

    const deleteButton = event.target.closest("[data-delete-transaction]");
    if (deleteButton) {
      removeTransaction(deleteButton.dataset.deleteTransaction);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal && !modal.hidden) {
      closeFinanceModal();
    }
  });

  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      handleFinanceFormSubmit();
    });
  }
}

function openFinanceModal(transactionId) {
  const modal = document.getElementById("finance-modal");
  const form = document.getElementById("finance-form");
  const titleNode = document.getElementById("finance-modal-title");
  if (!modal || !form) {
    return;
  }

  const transaction = transactionId ? state.data.transactions.find((item) => item.id === transactionId) : null;
  form.reset();

  if (transaction) {
    form.elements.id.value = transaction.id;
    form.elements.description.value = transaction.description;
    form.elements.category.value = transaction.category;
    form.elements.client.value = transaction.client;
    form.elements.dueDate.value = transaction.dueDate;
    form.elements.amount.value = String(transaction.amount);
    form.elements.type.value = transaction.type;
    form.elements.status.value = transaction.status;
    if (titleNode) {
      titleNode.textContent = "Editar lancamento";
    }
  } else {
    form.elements.id.value = "";
    form.elements.type.value = "in";
    form.elements.status.value = "scheduled";
    form.elements.dueDate.value = formatInputDate(new Date());
    if (titleNode) {
      titleNode.textContent = "Novo lancamento";
    }
  }

  modal.hidden = false;
  window.requestAnimationFrame(() => {
    form.elements.description.focus();
  });
}

function closeFinanceModal() {
  const modal = document.getElementById("finance-modal");
  if (modal) {
    modal.hidden = true;
  }
}

function handleFinanceFormSubmit() {
  const form = document.getElementById("finance-form");
  if (!form) {
    return;
  }

  const transaction = {
    id: String(form.elements.id.value || `F-${Date.now()}`),
    description: String(form.elements.description.value || "").trim(),
    category: String(form.elements.category.value || "").trim(),
    client: String(form.elements.client.value || "").trim(),
    dueDate: String(form.elements.dueDate.value || "").trim(),
    amount: Math.max(0, Number(form.elements.amount.value || 0)),
    type: String(form.elements.type.value || "in"),
    status: String(form.elements.status.value || "scheduled")
  };

  if (!transaction.description || !transaction.category || !transaction.dueDate || !transaction.amount) {
    alert("Preencha descricao, categoria, vencimento e valor para salvar o lancamento.");
    return;
  }

  const existing = state.data.transactions.find((item) => item.id === transaction.id);
  updateData((draft) => {
    if (existing) {
      draft.transactions = draft.transactions.map((item) => item.id === transaction.id ? transaction : item);
      return;
    }

    draft.transactions.unshift(transaction);
  });

  closeFinanceModal();
}

function removeTransaction(id) {
  if (!id || !confirm("Deseja realmente excluir este lancamento?")) {
    return;
  }

  updateData((draft) => {
    draft.transactions = draft.transactions.filter((item) => item.id !== id);
  });
}

function bindQuotePage() {
  if (document.body.dataset.page !== "quotes") {
    return;
  }

  const quoteSearch = document.getElementById("quote-search");
  const form = document.getElementById("quote-form");
  const modal = document.getElementById("quote-modal");
  if (!form) {
    return;
  }

  if (quoteSearch) {
    quoteSearch.addEventListener("input", (event) => {
      state.quoteQuery = event.target.value.trim().toLowerCase();
      renderQuotes();
    });
  }

  document.querySelectorAll("[data-quote-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      state.quoteFilter = button.dataset.quoteFilter;
      syncFilterState("[data-quote-filter]", state.quoteFilter, "quoteFilter");
      renderQuotes();
    });
  });

  document.addEventListener("click", handleQuotePageClick);
  document.addEventListener("change", handleQuotePageChange);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal && !modal.hidden) {
      closeQuoteModal();
    }
  });

  form.addEventListener("input", () => {
    renderQuotePreview();
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    handleQuoteFormSubmit();
  });

  resetQuoteForm(true);
}

function handleQuotePageClick(event) {
  const openButton = event.target.closest("[data-open-quote-modal]");
  if (openButton) {
    resetQuoteForm();
    openQuoteModal();
    return;
  }

  const closeButton = event.target.closest("[data-close-quote-modal]");
  if (closeButton) {
    closeQuoteModal();
    return;
  }

  const editButton = event.target.closest("[data-edit-quote]");
  if (editButton) {
    openQuoteForm(editButton.dataset.editQuote);
    return;
  }

  const deleteButton = event.target.closest("[data-delete-quote]");
  if (deleteButton) {
    removeQuote(deleteButton.dataset.deleteQuote);
    return;
  }

  const pdfButton = event.target.closest("[data-generate-quote-pdf]");
  if (pdfButton) {
    generateQuotePdfById(pdfButton.dataset.generateQuotePdf);
    return;
  }

  const addItemButton = event.target.closest("[data-add-quote-item]");
  if (addItemButton) {
    addQuoteItemRow();
    renderQuotePreview();
    return;
  }

  const removeItemButton = event.target.closest("[data-remove-quote-item]");
  if (removeItemButton) {
    removeQuoteItemRow(removeItemButton.closest(".quote-item"));
    renderQuotePreview();
    return;
  }

  const resetButton = event.target.closest("[data-reset-quote-form]");
  if (resetButton) {
    resetQuoteForm();
    return;
  }

  const formPdfButton = event.target.closest("[data-generate-quote-pdf-form]");
  if (formPdfButton) {
    generateQuotePdfFromForm();
    return;
  }

  const aiButton = event.target.closest("[data-generate-quote-ai]");
  if (aiButton) {
    void generateQuoteScopeWithAI();
    return;
  }
}

function handleQuotePageChange(event) {
  const productSelect = event.target.closest("[data-quote-item-product]");
  if (productSelect) {
    fillQuoteItemFromProduct(productSelect.closest(".quote-item"), productSelect.value);
  }

  renderQuotePreview();
}

function bindLeadModal() {
  const modal = document.getElementById("lead-modal");
  const form = document.getElementById("lead-form");
  if (!modal || !form) {
    return;
  }

  document.querySelectorAll("[data-open-lead-modal]").forEach((button) => {
    button.addEventListener("click", () => {
      modal.hidden = false;
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => {
      modal.hidden = true;
    });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) {
      modal.hidden = true;
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const formData = new FormData(form);
    const newLead = {
      id: "L-" + Date.now(),
      name: String(formData.get("name") || "").trim(),
      company: String(formData.get("company") || "").trim(),
      email: String(formData.get("email") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      source: String(formData.get("source") || "").trim(),
      service: String(formData.get("service") || "").trim(),
      status: String(formData.get("status") || "sent"),
      enteredAt: new Date().toISOString().slice(0, 10),
      pipeline: Number(formData.get("pipeline") || 0),
      currentChannels: "",
      currentActions: "",
      currentOffers: "",
      mainGoal: "",
      notes: "",
      aiPlan: null
    };

    state.leadStrategy.selectedId = newLead.id;
    updateData((draft) => {
      draft.leads.unshift(newLead);
    });
    form.reset();
    modal.hidden = true;
  });
}

function renderOverview() {
  const metricsNode = document.getElementById("overview-metrics");
  if (!metricsNode) {
    return;
  }

  const incoming = sumByType(state.data.transactions, "in");
  const outgoing = sumByType(state.data.transactions, "out");
  const qualifiedCount = state.data.leads.filter((lead) => ["qualified", "negotiation", "converted"].includes(lead.status)).length;
  const convertedCount = state.data.leads.filter((lead) => lead.status === "converted").length;
  const conversion = state.data.leads.length ? Math.round((convertedCount / state.data.leads.length) * 100) : 0;
  const activeProducts = state.data.products.filter((product) => product.active).length;

  metricsNode.innerHTML = [
    metricCard("Receita prevista", formatCurrency(incoming), "Entradas lancadas", "success"),
    metricCard("Despesas previstas", formatCurrency(outgoing), "Saidas operacionais", "warning"),
    metricCard("Leads aquecidos", String(qualifiedCount), "Qualificados ou em negociacao", "primary"),
    metricCard("Conversao", conversion + "%", activeProducts + " servicos ativos", "success")
  ].join("");

  const funnelNote = document.getElementById("overview-funnel-note");
  if (funnelNote) {
    funnelNote.textContent = state.data.leads.length ? `${state.data.leads.length} lead(s) na base` : "aguardando o primeiro lead";
  }

  const chartNode = document.getElementById("overview-chart");
  const funnelNode = document.getElementById("overview-funnel");
  const tasksNode = document.getElementById("overview-tasks");
  const modulesNode = document.getElementById("overview-modules");

  if (chartNode) {
    chartNode.innerHTML = renderRevenueChart();
  }

  if (funnelNode) {
    funnelNode.innerHTML = renderLeadFunnel();
  }

  if (tasksNode) {
    tasksNode.innerHTML = getOverviewChecklist().map(renderTaskCard).join("");
  }

  if (modulesNode) {
    modulesNode.innerHTML = getOverviewModules().map(renderModuleCard).join("");
  }
}

function renderLeads() {
  const metricsNode = document.getElementById("lead-metrics");
  const tableNode = document.getElementById("lead-table-body");
  const boardNode = document.getElementById("lead-board");
  const strategyCard = document.getElementById("lead-strategy-card");
  if (!metricsNode || !tableNode || !boardNode) {
    return;
  }

  const filtered = getFilteredLeads();
  const counts = countLeadsByStatus();
  const filteredPipeline = filtered.reduce((sum, lead) => sum + lead.pipeline, 0);
  const selectedLead = ensureLeadStrategySelection(filtered);

  metricsNode.innerHTML = [
    metricCard("Total de leads", String(state.data.leads.length), filtered.length + " em exibicao", "primary"),
    metricCard("Qualificados", String(counts.qualified || 0), "Prontos para proposta", "success"),
    metricCard("Em negociacao", String(counts.negotiation || 0), "Fechamentos em andamento", "primary"),
    metricCard("Pipeline filtrado", formatCurrency(filteredPipeline), "Valor potencial das oportunidades", "success")
  ].join("");

  const note = document.getElementById("lead-count-note");
  if (note) {
    note.textContent = filtered.length + " lead(s) exibido(s)";
  }

  if (!filtered.length) {
    tableNode.innerHTML = `<tr><td colspan="7"><p class="empty-state">Nenhum lead encontrado com os filtros atuais.</p></td></tr>`;
  } else {
    tableNode.innerHTML = filtered.map(renderLeadRow).join("");
  }

  boardNode.innerHTML = Object.keys(statusMeta).map((status) => renderLeadBoardCard(status, counts[status] || 0)).join("");

  if (strategyCard) {
    renderLeadStrategyPanel(selectedLead);
  }
}

function renderProducts() {
  const metricsNode = document.getElementById("product-metrics");
  const productNode = document.getElementById("product-grid");
  if (!metricsNode || !productNode) {
    return;
  }

  const filtered = getFilteredProducts();
  const active = state.data.products.filter((product) => product.active);
  const inactive = state.data.products.filter((product) => !product.active).length;
  const avgTicket = active.length ? Math.round(active.reduce((sum, product) => sum + product.price, 0) / active.length) : 0;
  const bestMargin = state.data.products.slice().sort((a, b) => b.margin - a.margin)[0];

  metricsNode.innerHTML = [
    metricCard("Servicos ativos", String(active.length), inactive + " inativos no catalogo", "success"),
    metricCard("Ticket medio", formatCurrency(avgTicket), "Base dos servicos ativos", "primary"),
    metricCard("Maior margem", bestMargin ? Math.round(bestMargin.margin * 100) + "%" : "0%", bestMargin ? bestMargin.name : "Sem dados", "success"),
    metricCard("Resultados filtrados", String(filtered.length), "Servicos visiveis no momento", "primary")
  ].join("");

  if (!filtered.length) {
    productNode.innerHTML = `<article class="card"><p class="empty-state">Nenhum servico corresponde aos filtros atuais.</p></article>`;
    return;
  }

  productNode.innerHTML = filtered.map(renderProductCard).join("");
}

function renderFinance() {
  const metricsNode = document.getElementById("finance-metrics");
  const tableNode = document.getElementById("finance-table-body");
  const chartNode = document.getElementById("finance-chart");
  const radarNode = document.getElementById("finance-radar");
  if (!metricsNode || !tableNode || !chartNode || !radarNode) {
    return;
  }

  const incoming = sumByType(state.data.transactions, "in");
  const outgoing = sumByType(state.data.transactions, "out");
  const balance = incoming - outgoing;
  const urgent = state.data.transactions.filter((item) => item.status === "urgent").length;
  const filtered = getFilteredTransactions();

  metricsNode.innerHTML = [
    metricCard("Entradas previstas", formatCurrency(incoming), "Receitas lancadas", "success"),
    metricCard("Saidas previstas", formatCurrency(outgoing), "Compromissos assumidos", "warning"),
    metricCard("Saldo projetado", formatCurrency(balance), balance >= 0 ? "Resultado positivo" : "Atencao ao caixa", balance >= 0 ? "success" : "warning"),
    metricCard("Alertas", String(urgent), urgent ? "Lancamentos urgentes" : "Nenhum risco imediato", urgent ? "warning" : "success")
  ].join("");

  chartNode.innerHTML = renderFinanceChart();

  const radarItems = state.data.transactions
    .slice()
    .sort((a, b) => parseDateValue(a.dueDate) - parseDateValue(b.dueDate))
    .slice(0, 4);
  radarNode.innerHTML = radarItems.length
    ? radarItems.map(renderFinanceRadarCard).join("")
    : `<p class="empty-state">Nenhum vencimento por aqui ainda. Cadastre o primeiro lancamento financeiro.</p>`;

  const note = document.getElementById("finance-count-note");
  if (note) {
    note.textContent = filtered.length + " lancamento(s) exibido(s)";
  }

  if (!filtered.length) {
    tableNode.innerHTML = `<tr><td colspan="7"><p class="empty-state">Nenhum lancamento encontrado com os filtros atuais.</p></td></tr>`;
  } else {
    tableNode.innerHTML = filtered.map(renderFinanceRow).join("");
  }
}

function renderQuotes() {
  const metricsNode = document.getElementById("quote-metrics");
  const tableNode = document.getElementById("quote-table-body");
  const boardNode = document.getElementById("quote-board");
  if (!metricsNode || !tableNode || !boardNode) {
    return;
  }

  const filtered = getFilteredQuotes();
  const counts = countQuotesByStatus();
  const totalQuotes = state.data.quotes.length;
  const approvedQuotes = counts.approved || 0;
  const approvalRate = totalQuotes ? Math.round((approvedQuotes / totalQuotes) * 100) : 0;
  const openValue = state.data.quotes
    .filter((quote) => ["draft", "sent"].includes(quote.status))
    .reduce((sum, quote) => sum + calculateQuoteTotals(quote).total, 0);
  const expiringSoon = state.data.quotes.filter((quote) => isQuoteExpiringSoon(quote)).length;

  metricsNode.innerHTML = [
    metricCard("Propostas criadas", String(totalQuotes), filtered.length + " em exibicao", "primary"),
    metricCard("Valor em aberto", formatCurrency(openValue), "Rascunhos e propostas enviadas", "success"),
    metricCard("Taxa de aprovacao", approvalRate + "%", approvedQuotes + " proposta(s) aprovada(s)", "success"),
    metricCard("Vencendo em 7 dias", String(expiringSoon), expiringSoon ? "Acompanhar validade dos envios" : "Nenhuma proposta critica", expiringSoon ? "warning" : "success")
  ].join("");

  const note = document.getElementById("quote-count-note");
  if (note) {
    note.textContent = filtered.length + " orcamento(s) exibido(s)";
  }

  if (!filtered.length) {
    tableNode.innerHTML = `<tr><td colspan="6"><p class="empty-state">Nenhum orcamento encontrado com os filtros atuais.</p></td></tr>`;
  } else {
    tableNode.innerHTML = filtered.map(renderQuoteRow).join("");
  }

  boardNode.innerHTML = Object.keys(quoteStatusMeta)
    .map((status) => renderQuoteBoardCard(status, counts[status] || 0))
    .join("");

  renderQuotePreview();
}

function renderRevenueChart() {
  const timeline = getDashboardTimeline();
  const hasMovement = timeline.some((item) => item.revenue > 0 || item.leads > 0);

  if (!hasMovement) {
    return `<p class="empty-state">Sem movimentacao ainda. Cadastre leads e lancamentos para acompanhar a evolucao mensal.</p>`;
  }

  const maxRevenue = Math.max(1, ...timeline.map((item) => item.revenue));
  const maxLeads = Math.max(1, ...timeline.map((item) => item.leads));

  return `
    <div class="chart">
      <div class="chart__legend">
        <span><span class="legend-dot" style="background: var(--primary);"></span>Receita</span>
        <span><span class="legend-dot" style="background: rgba(61, 78, 215, 0.22);"></span>Leads</span>
      </div>
      <div class="chart__bars">
        ${timeline.map((item) => {
          const revenueHeight = Math.max(18, Math.round((item.revenue / maxRevenue) * 210));
          const leadHeight = Math.max(18, Math.round((item.leads / maxLeads) * 170));
          return `
            <div class="chart__group">
              <div class="chart__track">
                <div class="chart__bar chart__bar--primary" style="height:${revenueHeight}px;"></div>
                <div class="chart__bar chart__bar--secondary" style="height:${leadHeight}px;"></div>
              </div>
              <span class="chart__label">${escapeHtml(item.month)}</span>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderFinanceChart() {
  const timeline = getDashboardTimeline();
  const hasMovement = timeline.some((item) => item.inflow > 0 || item.outflow > 0);

  if (!hasMovement) {
    return `<p class="empty-state">Sem lancamentos ainda. Adicione entradas e saidas para enxergar a projecao do caixa.</p>`;
  }

  const balances = timeline.map((item) => item.inflow - item.outflow);
  const maxValue = Math.max(1, ...balances.map((value) => Math.abs(value)));

  return `
    <div class="chart">
      <div class="chart__legend">
        <span><span class="legend-dot" style="background: var(--success);"></span>Saldo positivo</span>
        <span><span class="legend-dot" style="background: var(--danger);"></span>Saldo negativo</span>
      </div>
      <div class="chart__bars">
        ${timeline.map((item) => {
          const balance = item.inflow - item.outflow;
          const height = Math.max(18, Math.round((Math.abs(balance) / maxValue) * 210));
          const barClass = balance >= 0 ? "chart__bar--positive" : "chart__bar--negative";
          return `
            <div class="chart__group">
              <div class="chart__track">
                <div class="chart__bar ${barClass}" style="height:${height}px;"></div>
              </div>
              <span class="chart__label">${escapeHtml(item.month)}</span>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderLeadFunnel() {
  if (!state.data.leads.length) {
    return `<p class="empty-state">Cadastre seu primeiro lead para acompanhar a distribuicao do funil.</p>`;
  }

  const counts = countLeadsByStatus();
  const total = state.data.leads.length || 1;

  return `
    <div class="progress-list">
      ${Object.keys(statusMeta).map((status) => {
        const count = counts[status] || 0;
        const percentage = Math.round((count / total) * 100);
        return `
          <article class="progress-item">
            <div class="progress-item__row">
              <strong>${escapeHtml(statusMeta[status].label)}</strong>
              <span class="section-note">${count} (${percentage}%)</span>
            </div>
            <div class="progress-item__bar">
              <div class="progress-item__fill" style="width:${percentage}%;"></div>
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function renderTaskCard(item) {
  return `
    <article class="task-card">
      <div class="task-card__row">
        <h4>${escapeHtml(item.title)}</h4>
        <span class="badge ${toneClass(item.tone)}">${escapeHtml(item.badge)}</span>
      </div>
      <p>${escapeHtml(item.detail)}</p>
    </article>
  `;
}

function renderModuleCard(item) {
  return `
    <article class="module-card">
      <div class="module-card__row">
        <h4>${escapeHtml(item.title)}</h4>
        <span class="badge badge--primary">${escapeHtml(item.value)}</span>
      </div>
      <p>${escapeHtml(item.description)}</p>
    </article>
  `;
}

function renderLeadRow(lead) {
  const isSelected = lead.id === state.leadStrategy.selectedId;
  return `
    <tr class="${isSelected ? "is-selected" : ""}">
      <td>
        <div class="lead-main">
          <strong>${escapeHtml(lead.name)}</strong>
          <span>${escapeHtml(lead.company)} | ${escapeHtml(lead.email)}${lead.phone ? " | " + escapeHtml(formatPhoneDisplay(lead.phone)) : ""}</span>
        </div>
      </td>
      <td>${escapeHtml(lead.source)}</td>
      <td>${escapeHtml(lead.service)}</td>
      <td>${formatDate(lead.enteredAt)}</td>
      <td>${formatCurrency(lead.pipeline)}</td>
      <td><span class="table-badge ${toneClass(statusMeta[lead.status].tone)}">${escapeHtml(statusMeta[lead.status].label)}</span></td>
      <td>
        <div class="row-actions">
          <select data-lead-status="${escapeHtml(lead.id)}" aria-label="Alterar status do lead ${escapeHtml(lead.name)}">
            ${Object.keys(statusMeta).map((status) => `
              <option value="${escapeHtml(status)}" ${lead.status === status ? "selected" : ""}>${escapeHtml(statusMeta[status].label)}</option>
            `).join("")}
          </select>
          <button type="button" data-focus-lead="${escapeHtml(lead.id)}">${isSelected ? "Em analise" : "Plano IA"}</button>
          <button type="button" data-delete-lead="${escapeHtml(lead.id)}">Excluir</button>
        </div>
      </td>
    </tr>
  `;
}

function renderLeadBoardCard(status, count) {
  return `
    <article class="stack-card">
      <div class="stack-card__row">
        <h4>${escapeHtml(statusMeta[status].label)}</h4>
        <span class="badge ${toneClass(statusMeta[status].tone)}">${count}</span>
      </div>
      <p>${escapeHtml(statusMeta[status].description)}</p>
    </article>
  `;
}

function getDashboardTimeline() {
  const timeline = buildEmptyMonths();
  const slots = new Map(timeline.map((item) => [item.key, item]));

  state.data.transactions.forEach((item) => {
    const key = getMonthKey(item.dueDate);
    const slot = slots.get(key);
    if (!slot) {
      return;
    }

    const amount = Math.max(0, Number(item.amount || 0));
    if (item.type === "in") {
      slot.inflow += amount;
      slot.revenue += amount;
      return;
    }

    slot.outflow += amount;
  });

  state.data.leads.forEach((lead) => {
    const key = getMonthKey(lead.enteredAt);
    const slot = slots.get(key);
    if (slot) {
      slot.leads += 1;
    }
  });

  return timeline;
}

function getMonthKey(value) {
  const date = parseDateValue(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function ensureLeadStrategySelection(filtered = getFilteredLeads()) {
  const visibleLeads = Array.isArray(filtered) ? filtered : [];
  if (!visibleLeads.length) {
    if (!state.data.leads.some((lead) => lead.id === state.leadStrategy.selectedId)) {
      state.leadStrategy.selectedId = "";
    }
    return null;
  }

  const selectedLead = visibleLeads.find((lead) => lead.id === state.leadStrategy.selectedId);
  if (selectedLead) {
    return selectedLead;
  }

  state.leadStrategy.selectedId = visibleLeads[0].id;
  return visibleLeads[0];
}

function renderLeadStrategyPanel(selectedLead) {
  const summaryNode = document.getElementById("lead-strategy-summary");
  const outputNode = document.getElementById("lead-ai-output");
  const statusNode = document.getElementById("lead-ai-status");
  const form = document.getElementById("lead-strategy-form");
  if (!summaryNode || !outputNode || !statusNode || !form) {
    return;
  }

  const textareas = Array.from(form.querySelectorAll("textarea"));
  const submitButton = form.querySelector("[type='submit']");
  const ideasButton = form.querySelector("[data-generate-lead-ideas]");

  if (!selectedLead) {
    form.reset();
    textareas.forEach((field) => {
      field.disabled = true;
    });
    if (submitButton) {
      submitButton.disabled = true;
    }
    if (ideasButton) {
      ideasButton.disabled = true;
      ideasButton.textContent = "Gerar plano com IA";
    }

    statusNode.textContent = state.data.leads.length
      ? "ajuste os filtros para escolher um lead"
      : "cadastre um lead para comecar";
    summaryNode.innerHTML = `
      <div class="lead-empty-panel">
        <strong>Nenhum lead em foco</strong>
        <p>Selecione uma oportunidade da lista para mapear o contexto atual e pedir ideias de marketing ao Ollama.</p>
      </div>
    `;
    outputNode.innerHTML = `
      <div class="lead-empty-panel lead-empty-panel--soft">
        <p>Quando um lead estiver selecionado, a IA vai sugerir diagnostico, quick wins e planos de acao que voce pode trabalhar.</p>
      </div>
    `;
    return;
  }

  textareas.forEach((field) => {
    field.disabled = false;
  });

  form.elements.currentChannels.value = selectedLead.currentChannels || "";
  form.elements.currentActions.value = selectedLead.currentActions || "";
  form.elements.currentOffers.value = selectedLead.currentOffers || "";
  form.elements.mainGoal.value = selectedLead.mainGoal || "";
  form.elements.notes.value = selectedLead.notes || "";

  if (submitButton) {
    submitButton.disabled = state.leadStrategy.loading;
  }
  if (ideasButton) {
    ideasButton.disabled = state.leadStrategy.loading;
    ideasButton.textContent = state.leadStrategy.loading ? "Gerando plano..." : "Gerar plano com IA";
  }

  const contextFilled = countLeadStrategyContext(selectedLead);
  const meta = statusMeta[selectedLead.status] || statusMeta.sent;
  const generatedAt = selectedLead.aiPlan?.generatedAt
    ? `${formatDate(selectedLead.aiPlan.generatedAt)} as ${formatTime(selectedLead.aiPlan.generatedAt)}`
    : "";

  statusNode.textContent = state.leadStrategy.loading
    ? "analisando contexto no Ollama"
    : state.leadStrategy.error
      ? "falha ao gerar ideias"
      : generatedAt
        ? `plano atualizado em ${generatedAt}`
        : contextFilled
          ? "contexto salvo, pronto para gerar"
          : "preencha o contexto para a IA entender melhor";

  summaryNode.innerHTML = `
    <div class="lead-strategy-summary__hero">
      <div>
        <strong>${escapeHtml(selectedLead.company || selectedLead.name)}</strong>
        <p>${escapeHtml(selectedLead.name)}${selectedLead.service ? ` | ${escapeHtml(selectedLead.service)}` : ""}</p>
      </div>
      <span class="table-badge ${toneClass(meta.tone)}">${escapeHtml(meta.label)}</span>
    </div>
    <div class="lead-strategy-summary__meta">
      ${renderLeadStrategyChip("Origem", selectedLead.source || "Nao informada")}
      ${renderLeadStrategyChip("Pipeline", formatCurrency(selectedLead.pipeline))}
      ${renderLeadStrategyChip("Contato", selectedLead.phone ? formatPhoneDisplay(selectedLead.phone) : selectedLead.email || "Sem contato")}
      ${renderLeadStrategyChip("Contexto preenchido", `${contextFilled}/5 blocos`)}
    </div>
  `;

  outputNode.innerHTML = renderLeadAiOutput(selectedLead);
}

function renderLeadStrategyChip(label, value) {
  return `<span class="lead-strategy-chip"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</span>`;
}

function renderLeadAiOutput(lead) {
  if (state.leadStrategy.loading) {
    return `
      <article class="lead-ai-plan lead-ai-plan--loading">
        <p class="eyebrow">Processando</p>
        <h4>Ollama esta montando um plano de acao para ${escapeHtml(lead.company || lead.name)}.</h4>
        <p>Considere origem, servico de interesse, objetivos e tudo o que voce preencheu no contexto atual do lead.</p>
      </article>
    `;
  }

  if (state.leadStrategy.error) {
    return `
      <article class="lead-ai-plan">
        <div class="lead-ai-alert">
          <strong>Falha ao gerar ideias</strong>
          <p>${escapeHtml(state.leadStrategy.error)}</p>
        </div>
        ${lead.aiPlan ? renderLeadAiPlan(lead.aiPlan) : ""}
      </article>
    `;
  }

  if (!lead.aiPlan) {
    return `
      <div class="lead-empty-panel lead-empty-panel--soft">
        <strong>Sem plano gerado ainda</strong>
        <p>Preencha o que esse lead ja faz hoje e clique em <em>Gerar plano com IA</em> para receber sugestoes de marketing acionaveis.</p>
      </div>
    `;
  }

  return renderLeadAiPlan(lead.aiPlan);
}

function renderLeadAiPlan(plan) {
  const quickWins = Array.isArray(plan.quickWins) ? plan.quickWins.filter(Boolean) : [];
  const actions = Array.isArray(plan.actions) ? plan.actions.filter(Boolean) : [];
  const diagnosis = looksLikeJsonBlob(plan.diagnosis) ? "A IA retornou um diagnostico em formato tecnico. Gere novamente para receber a versao limpa." : plan.diagnosis;

  return `
    <article class="lead-ai-plan">
      <div class="lead-ai-plan__hero">
        <div>
          <p class="eyebrow">Plano sugerido</p>
          <h4>${escapeHtml(plan.headline || "Plano inicial de marketing")}</h4>
        </div>
        ${plan.priority ? `<span class="lead-strategy-chip"><strong>Prioridade:</strong> ${escapeHtml(plan.priority)}</span>` : ""}
      </div>

      ${diagnosis ? `
        <section class="lead-ai-plan__block">
          <p class="eyebrow">Diagnostico</p>
          ${renderParagraphGroup(diagnosis)}
        </section>
      ` : ""}

      ${quickWins.length ? `
        <section class="lead-ai-plan__block">
          <p class="eyebrow">Quick wins</p>
          <div class="lead-ai-quickwins">
            ${quickWins.map((item) => `<article class="lead-ai-quickwin">${escapeHtml(item)}</article>`).join("")}
          </div>
        </section>
      ` : ""}

      ${actions.length ? `
        <section class="lead-ai-plan__block">
          <p class="eyebrow">Planos de acao</p>
          <div class="lead-ai-actions">
            ${actions.map((action, index) => renderLeadAiAction(action, index)).join("")}
          </div>
        </section>
      ` : ""}

      ${plan.nextMove ? `
        <section class="lead-ai-plan__block lead-ai-plan__block--accent">
          <p class="eyebrow">Proximo movimento recomendado</p>
          ${renderParagraphGroup(plan.nextMove)}
        </section>
      ` : ""}
    </article>
  `;
}

function renderLeadAiAction(action, index) {
  const details = [
    action.objective ? `<p><strong>Objetivo:</strong> ${escapeHtml(action.objective)}</p>` : "",
    action.whyItFits ? `<p><strong>Por que faz sentido:</strong> ${escapeHtml(action.whyItFits)}</p>` : "",
    action.offer ? `<p><strong>Oferta/gancho:</strong> ${escapeHtml(action.offer)}</p>` : "",
    action.firstStep ? `<p><strong>Primeiro passo:</strong> ${escapeHtml(action.firstStep)}</p>` : "",
    action.kpi ? `<p><strong>KPI:</strong> ${escapeHtml(action.kpi)}</p>` : ""
  ].filter(Boolean).join("");

  return `
    <article class="lead-ai-action">
      <div class="lead-ai-action__top">
        <div>
          <span class="lead-ai-action__index">Acao ${index + 1}</span>
          <h5>${escapeHtml(action.title || "Acao sugerida")}</h5>
        </div>
        ${action.channel ? `<span class="lead-strategy-chip">${escapeHtml(action.channel)}</span>` : ""}
      </div>
      <div class="lead-ai-action__body">
        ${details}
      </div>
    </article>
  `;
}

function renderParagraphGroup(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p>${escapeHtml(block).replaceAll("\n", "<br>")}</p>`)
    .join("");
}

function countLeadStrategyContext(lead) {
  return [
    lead.currentChannels,
    lead.currentActions,
    lead.currentOffers,
    lead.mainGoal,
    lead.notes
  ].filter((value) => String(value || "").trim()).length;
}

function renderProductCard(product) {
  return `
    <article class="product-card">
      <div class="product-card__row">
        <div>
          <p class="eyebrow">${escapeHtml(product.category)}</p>
          <h4>${escapeHtml(product.name)}</h4>
        </div>
        <span class="badge ${product.active ? "badge--success" : "badge--warning"}">${product.active ? "Ativo" : "Inativo"}</span>
      </div>
      <p>${escapeHtml(product.description)}</p>
      <div class="product-card__meta">
        ${product.components.map((component) => `<span class="tag">${escapeHtml(component)}</span>`).join("")}
      </div>
      <div class="product-card__footer">
        <div>
          <strong>${formatCurrency(product.price)}</strong>
          <p>Margem estimada de ${Math.round(product.margin * 100)}%</p>
        </div>
        <label class="switch">
          <input type="checkbox" ${product.active ? "checked" : ""} data-product-toggle="${escapeHtml(product.id)}">
          <span>${product.active ? "Disponivel" : "Pausado"}</span>
        </label>
      </div>
      <div class="product-card__actions">
        <button class="button button--ghost" type="button" data-edit-product="${escapeHtml(product.id)}">Editar</button>
        <button class="button button--danger" type="button" data-delete-product="${escapeHtml(product.id)}">Excluir</button>
      </div>
    </article>
  `;
}

function renderFinanceRadarCard(item) {
  const meta = financeStatusMeta[item.status];
  return `
    <article class="stack-card">
      <div class="stack-card__row">
        <h4>${escapeHtml(item.description)}</h4>
        <span class="badge ${toneClass(meta.tone)}">${escapeHtml(meta.label)}</span>
      </div>
      <p>${formatDate(item.dueDate)} | ${escapeHtml(item.client)} | ${formatCurrency(item.amount)}</p>
    </article>
  `;
}

function renderFinanceRow(item) {
  const meta = financeStatusMeta[item.status];
  return `
    <tr>
      <td>
        <div class="finance-main">
          <strong>${escapeHtml(item.description)}</strong>
          <span>${escapeHtml(item.client)}</span>
        </div>
      </td>
      <td>${escapeHtml(item.category)}</td>
      <td>${formatDate(item.dueDate)}</td>
      <td><span class="table-badge ${item.type === "in" ? "table-badge--success" : "table-badge--danger"}">${item.type === "in" ? "Entrada" : "Saida"}</span></td>
      <td><span class="table-badge ${toneClass(meta.tone)}">${escapeHtml(meta.label)}</span></td>
      <td>${formatCurrency(item.amount)}</td>
      <td>
        <div class="row-actions row-actions--wrap">
          <button type="button" data-open-finance-modal data-edit-transaction="${escapeHtml(item.id)}">Editar</button>
          <button type="button" data-delete-transaction="${escapeHtml(item.id)}">Excluir</button>
        </div>
      </td>
    </tr>
  `;
}

function renderQuoteRow(quote) {
  const meta = getQuoteStatusMeta(quote.status);
  const totals = calculateQuoteTotals(quote);

  return `
    <tr>
      <td>
        <div class="lead-main">
          <strong>${escapeHtml(quote.client)}</strong>
          <span>${escapeHtml(quote.company)}${quote.contact ? " | " + escapeHtml(quote.contact) : ""}</span>
        </div>
      </td>
      <td>${escapeHtml(quote.title)}</td>
      <td>${formatDate(quote.validUntil)}</td>
      <td><span class="table-badge ${toneClass(meta.tone)}">${escapeHtml(meta.label)}</span></td>
      <td>${formatCurrency(totals.total)}</td>
      <td>
        <div class="row-actions row-actions--wrap">
          <button type="button" data-edit-quote="${escapeHtml(quote.id)}">Editar</button>
          <button type="button" data-generate-quote-pdf="${escapeHtml(quote.id)}">PDF</button>
          <button type="button" data-delete-quote="${escapeHtml(quote.id)}">Excluir</button>
        </div>
      </td>
    </tr>
  `;
}

function renderQuoteBoardCard(status, count) {
  const meta = getQuoteStatusMeta(status);
  return `
    <article class="stack-card">
      <div class="stack-card__row">
        <h4>${escapeHtml(meta.label)}</h4>
        <span class="badge ${toneClass(meta.tone)}">${count}</span>
      </div>
      <p>${escapeHtml(meta.description)}</p>
    </article>
  `;
}

function metricCard(label, value, meta, tone) {
  return `
    <article class="metric-card">
      <p class="metric-card__label">${escapeHtml(label)}</p>
      <div class="metric-card__value">${escapeHtml(value)}</div>
      <span class="metric-card__meta ${metricToneClass(tone)}">${escapeHtml(meta)}</span>
    </article>
  `;
}

function getFilteredLeads() {
  return state.data.leads.filter((lead) => {
    const haystack = [
      lead.name,
      lead.company,
      lead.email,
      lead.phone,
      lead.source,
      lead.service,
      lead.currentChannels,
      lead.currentActions,
      lead.currentOffers,
      lead.mainGoal,
      lead.notes
    ].join(" ").toLowerCase();
    const matchesQuery = !state.leadQuery || haystack.includes(state.leadQuery);
    const matchesFilter = state.leadFilter === "all" || lead.status === state.leadFilter;
    return matchesQuery && matchesFilter;
  });
}

function getLeadById(id) {
  return state.data.leads.find((lead) => lead.id === id) || null;
}

function focusLeadStrategyLead(id) {
  if (!id || !getLeadById(id)) {
    return;
  }

  state.leadStrategy.selectedId = id;
  state.leadStrategy.error = "";
  renderLeads();
}

function readLeadStrategyFormValues() {
  const form = document.getElementById("lead-strategy-form");
  if (!form) {
    return {
      currentChannels: "",
      currentActions: "",
      currentOffers: "",
      mainGoal: "",
      notes: ""
    };
  }

  return {
    currentChannels: String(form.elements.currentChannels.value || "").trim(),
    currentActions: String(form.elements.currentActions.value || "").trim(),
    currentOffers: String(form.elements.currentOffers.value || "").trim(),
    mainGoal: String(form.elements.mainGoal.value || "").trim(),
    notes: String(form.elements.notes.value || "").trim()
  };
}

function saveLeadStrategyContext() {
  const selectedId = state.leadStrategy.selectedId;
  if (!selectedId) {
    return;
  }

  const context = readLeadStrategyFormValues();
  state.leadStrategy.error = "";
  updateData((draft) => {
    draft.leads = draft.leads.map((lead) => lead.id === selectedId ? { ...lead, ...context } : lead);
  });
}

function getFilteredProducts() {
  return state.data.products.filter((product) => {
    const haystack = [product.name, product.category, product.description, product.components.join(" ")].join(" ").toLowerCase();
    const matchesQuery = !state.productQuery || haystack.includes(state.productQuery);
    const matchesFilter = state.productFilter === "all"
      || (state.productFilter === "active" && product.active)
      || (state.productFilter === "inactive" && !product.active);
    return matchesQuery && matchesFilter;
  });
}

function getFilteredTransactions() {
  return state.data.transactions.filter((item) => {
    const haystack = [item.description, item.category, item.client].join(" ").toLowerCase();
    const matchesQuery = !state.financeQuery || haystack.includes(state.financeQuery);
    const matchesFilter = state.financeFilter === "all" || item.type === state.financeFilter;
    return matchesQuery && matchesFilter;
  });
}

function getFilteredQuotes() {
  return state.data.quotes.filter((quote) => {
    const haystack = [
      quote.client,
      quote.company,
      quote.contact,
      quote.title,
      quote.scope,
      (quote.items || []).map((item) => `${item.name} ${item.description}`).join(" ")
    ].join(" ").toLowerCase();

    const matchesQuery = !state.quoteQuery || haystack.includes(state.quoteQuery);
    const matchesFilter = state.quoteFilter === "all" || quote.status === state.quoteFilter;
    return matchesQuery && matchesFilter;
  });
}

function countLeadsByStatus() {
  return state.data.leads.reduce((accumulator, lead) => {
    accumulator[lead.status] = (accumulator[lead.status] || 0) + 1;
    return accumulator;
  }, {});
}

function countQuotesByStatus() {
  return state.data.quotes.reduce((accumulator, quote) => {
    accumulator[quote.status] = (accumulator[quote.status] || 0) + 1;
    return accumulator;
  }, {});
}

function updateLeadStatus(id, nextStatus) {
  updateData((draft) => {
    draft.leads = draft.leads.map((lead) => {
      if (lead.id !== id) {
        return lead;
      }
      return { ...lead, status: nextStatus };
    });
  });
}

function removeLead(id) {
  if (state.leadStrategy.selectedId === id) {
    state.leadStrategy.selectedId = "";
    state.leadStrategy.loading = false;
    state.leadStrategy.error = "";
  }

  updateData((draft) => {
    draft.leads = draft.leads.filter((lead) => lead.id !== id);
  });
}

function updateProductStatus(id, active) {
  updateData((draft) => {
    draft.products = draft.products.map((product) => {
      if (product.id !== id) {
        return product;
      }
      return { ...product, active };
    });
  });
}

function handleQuoteFormSubmit() {
  const quote = buildQuoteFromForm();
  if (!quote) {
    return;
  }

  const validationMessage = validateQuote(quote);
  if (validationMessage) {
    alert(validationMessage);
    return;
  }

  const existing = state.data.quotes.find((item) => item.id === quote.id);
  const persistedQuote = {
    ...quote,
    createdAt: existing ? existing.createdAt : formatInputDate(new Date())
  };

  updateData((draft) => {
    if (existing) {
      draft.quotes = draft.quotes.map((item) => (item.id === quote.id ? persistedQuote : item));
      return;
    }

    draft.quotes.unshift(persistedQuote);
  });

  resetQuoteForm();
  closeQuoteModal();
}

function buildQuoteFromForm() {
  const form = document.getElementById("quote-form");
  if (!form) {
    return null;
  }

  const formData = new FormData(form);
  const quoteId = String(formData.get("id") || "").trim() || `O-${Date.now()}`;
  form.elements.id.value = quoteId;

  return {
    id: quoteId,
    client: String(formData.get("client") || "").trim(),
    company: String(formData.get("company") || "").trim(),
    contact: String(formData.get("contact") || "").trim(),
    title: String(formData.get("title") || "").trim(),
    scope: String(formData.get("scope") || "").trim(),
    validUntil: String(formData.get("validUntil") || "").trim(),
    status: String(formData.get("status") || "draft"),
    discount: Math.max(0, Number(formData.get("discount") || 0)),
    paymentTerms: String(formData.get("paymentTerms") || "").trim(),
    items: collectQuoteItemsFromForm()
  };
}


function collectQuoteItemsFromForm() {
  return Array.from(document.querySelectorAll("#quote-items .quote-item"))
    .map((row, index) => ({
      id: row.dataset.itemId || `OI-${Date.now()}-${index}`,
      productId: String(row.querySelector("[data-quote-item-product]")?.value || "").trim(),
      name: String(row.querySelector("[data-quote-item-name]")?.value || "").trim(),
      description: String(row.querySelector("[data-quote-item-description]")?.value || "").trim(),
      quantity: Math.max(1, Number(row.querySelector("[data-quote-item-quantity]")?.value || 1)),
      unitPrice: Math.max(0, Number(row.querySelector("[data-quote-item-unit-price]")?.value || 0))
    }))
    .filter((item) => item.name || item.description || item.unitPrice);
}

function validateQuote(quote) {
  if (!quote.client || !quote.company || !quote.title || !quote.validUntil) {
    return "Preencha cliente, empresa, titulo e validade do orcamento.";
  }

  if (!quote.items.length) {
    return "Adicione pelo menos um item ao orcamento.";
  }

  const invalidItem = quote.items.find((item) => !item.name || item.quantity <= 0 || item.unitPrice <= 0);
  if (invalidItem) {
    return "Revise os itens do orcamento. Cada linha precisa de nome, quantidade e valor unitario.";
  }

  return "";
}

function addQuoteItemRow(item = {}) {
  const itemsNode = document.getElementById("quote-items");
  if (!itemsNode) {
    return;
  }

  itemsNode.insertAdjacentHTML("beforeend", renderQuoteItemRow(item));
}

function removeQuoteItemRow(itemNode) {
  const itemsNode = document.getElementById("quote-items");
  if (!itemsNode || !itemNode) {
    return;
  }

  const rows = itemsNode.querySelectorAll(".quote-item");
  if (rows.length <= 1) {
    itemsNode.innerHTML = renderQuoteItemRow();
    return;
  }

  itemNode.remove();
}

function renderQuoteItemRow(item = {}) {
  const quantity = Math.max(1, Number(item.quantity || 1));
  const unitPrice = Math.max(0, Number(item.unitPrice || 0));
  const total = quantity * unitPrice;

  return `
    <article class="quote-item" data-item-id="${escapeHtml(item.id || "")}">
      <div class="quote-item__grid">
        <label class="field">
          <span>Servico base</span>
          <select data-quote-item-product>
            ${renderQuoteProductOptions(item.productId || "")}
          </select>
        </label>

        <label class="field">
          <span>Nome do item</span>
          <input type="text" data-quote-item-name value="${escapeHtml(item.name || "")}" placeholder="Ex.: Gestao mensal de trafego">
        </label>

        <label class="field field--full">
          <span>Descricao do item</span>
          <input type="text" data-quote-item-description value="${escapeHtml(item.description || "")}" placeholder="Escopo resumido da entrega">
        </label>

        <label class="field">
          <span>Quantidade</span>
          <input type="number" min="1" step="1" data-quote-item-quantity value="${quantity}">
        </label>

        <label class="field">
          <span>Valor unitario (R$)</span>
          <input type="number" min="0" step="100" data-quote-item-unit-price value="${unitPrice}">
        </label>

        <div class="quote-item__side">
          <span class="quote-item__line-total">${formatCurrency(total)}</span>
          <button class="button button--danger" type="button" data-remove-quote-item>Remover</button>
        </div>
      </div>
    </article>
  `;
}

function renderQuoteProductOptions(selectedId) {
  const options = getQuoteSelectableProducts(selectedId);
  return [
    `<option value="" ${selectedId ? "" : "selected"}>Item personalizado</option>`,
    ...options.map((product) => `
      <option value="${escapeHtml(product.id)}" ${product.id === selectedId ? "selected" : ""}>${escapeHtml(product.name)} | ${formatCurrency(product.price)}</option>
    `)
  ].join("");
}

function getQuoteSelectableProducts(selectedId) {
  const seen = new Set();
  return state.data.products
    .filter((product) => product.active || product.id === selectedId)
    .filter((product) => {
      if (seen.has(product.id)) {
        return false;
      }
      seen.add(product.id);
      return true;
    });
}

function fillQuoteItemFromProduct(itemNode, productId) {
  if (!itemNode || !productId) {
    return;
  }

  const product = state.data.products.find((entry) => entry.id === productId);
  if (!product) {
    return;
  }

  const nameInput = itemNode.querySelector("[data-quote-item-name]");
  const descriptionInput = itemNode.querySelector("[data-quote-item-description]");
  const priceInput = itemNode.querySelector("[data-quote-item-unit-price]");
  const quantityInput = itemNode.querySelector("[data-quote-item-quantity]");

  if (nameInput) {
    nameInput.value = product.name;
  }
  if (descriptionInput) {
    descriptionInput.value = product.description;
  }
  if (priceInput) {
    priceInput.value = String(product.price);
  }
  if (quantityInput && !quantityInput.value) {
    quantityInput.value = "1";
  }
}

function resetQuoteForm(skipRender) {
  const form = document.getElementById("quote-form");
  const itemsNode = document.getElementById("quote-items");
  const note = document.getElementById("quote-form-note");
  if (!form || !itemsNode) {
    return;
  }

  form.reset();
  form.elements.id.value = `O-${Date.now()}`;
  form.elements.status.value = "draft";
  form.elements.discount.value = "0";
  form.elements.validUntil.value = formatInputDate(addDays(new Date(), 7));
  form.elements.paymentTerms.value = "50% na entrada e 50% na entrega";
  itemsNode.innerHTML = renderQuoteItemRow();

  if (note) {
    note.textContent = "novo documento";
  }

  if (!skipRender) {
    renderQuotePreview();
  }
}

function openQuoteModal() {
  const modal = document.getElementById("quote-modal");
  const firstField = document.querySelector("#quote-form input[name='client']");
  if (!modal) {
    return;
  }

  modal.hidden = false;
  if (firstField) {
    window.requestAnimationFrame(() => {
      firstField.focus();
    });
  }
}

function closeQuoteModal() {
  const modal = document.getElementById("quote-modal");
  if (modal) {
    modal.hidden = true;
  }
}

function openQuoteForm(id) {
  const quote = state.data.quotes.find((item) => item.id === id);
  const form = document.getElementById("quote-form");
  const itemsNode = document.getElementById("quote-items");
  const note = document.getElementById("quote-form-note");
  if (!quote || !form || !itemsNode) {
    return;
  }

  form.elements.id.value = quote.id;
  form.elements.client.value = quote.client;
  form.elements.company.value = quote.company;
  form.elements.contact.value = quote.contact || "";
  form.elements.title.value = quote.title;
  form.elements.scope.value = quote.scope || "";
  form.elements.validUntil.value = quote.validUntil;
  form.elements.status.value = quote.status;
  form.elements.discount.value = String(quote.discount || 0);
  form.elements.paymentTerms.value = quote.paymentTerms || "";
  itemsNode.innerHTML = (quote.items && quote.items.length ? quote.items : [{}]).map((item) => renderQuoteItemRow(item)).join("");

  if (note) {
    note.textContent = `editando ${quote.id}`;
  }

  renderQuotePreview();
  openQuoteModal();
}

function removeQuote(id) {
  if (!confirm("Deseja realmente excluir este orcamento?")) {
    return;
  }

  updateData((draft) => {
    draft.quotes = draft.quotes.filter((quote) => quote.id !== id);
  });

  const form = document.getElementById("quote-form");
  if (form && form.elements.id.value === id) {
    resetQuoteForm();
  }
}

function renderQuotePreview() {
  const previewNode = document.getElementById("quote-preview");
  const totalNode = document.getElementById("quote-preview-total");
  const totalsNode = document.getElementById("quote-totals");
  if (!previewNode || !totalNode || !totalsNode) {
    return;
  }

  updateQuoteItemLineTotals();

  const quote = buildQuoteFromForm();
  if (!quote) {
    previewNode.innerHTML = "";
    totalNode.textContent = "";
    totalsNode.innerHTML = "";
    return;
  }

  const totals = calculateQuoteTotals(quote);
  const meta = getQuoteStatusMeta(quote.status);

  totalNode.textContent = totals.total ? formatCurrency(totals.total) : "sem total";
  totalsNode.innerHTML = `
    <div class="quote-totals__line">
      <span>Subtotal</span>
      <strong>${formatCurrency(totals.subtotal)}</strong>
    </div>
    <div class="quote-totals__line">
      <span>Desconto</span>
      <strong>${formatCurrency(totals.discount)}</strong>
    </div>
    <div class="quote-totals__line quote-totals__line--total">
      <span>Total final</span>
      <strong>${formatCurrency(totals.total)}</strong>
    </div>
    <p>${escapeHtml(quote.paymentTerms || "Defina as condicoes de pagamento para incluir no PDF.")}</p>
  `;

  previewNode.innerHTML = `
    <div class="quote-preview__head">
      <p class="eyebrow">Aven Marketing</p>
      <h4>${escapeHtml(quote.title || "Novo orcamento")}</h4>
      <p>${escapeHtml(quote.client || "Cliente ainda nao informado")}${quote.company ? " | " + escapeHtml(quote.company) : ""}</p>
    </div>

    <div class="quote-preview__meta">
      <span>Validade: ${quote.validUntil ? formatDate(quote.validUntil) : "--"}</span>
      <span class="badge ${toneClass(meta.tone)}">${escapeHtml(meta.label)}</span>
    </div>

    <p class="quote-preview__scope">${escapeHtml(quote.scope || "Adicione um resumo de escopo para aparecer no PDF.")}</p>

    <div class="quote-preview__items">
      ${quote.items.length ? quote.items.map((item) => renderQuotePreviewItem(item)).join("") : `<p class="empty-state">Adicione itens para visualizar o resumo do orcamento.</p>`}
    </div>

    <div class="quote-preview__footer">
      <div class="quote-preview__line">
        <span>Subtotal</span>
        <strong>${formatCurrency(totals.subtotal)}</strong>
      </div>
      <div class="quote-preview__line">
        <span>Desconto</span>
        <strong>${formatCurrency(totals.discount)}</strong>
      </div>
      <div class="quote-preview__line quote-preview__line--total">
        <span>Total</span>
        <strong>${formatCurrency(totals.total)}</strong>
      </div>
    </div>
  `;
}

async function generateLeadIdeas() {
  const lead = getLeadById(state.leadStrategy.selectedId);
  if (!lead) {
    return;
  }

  const context = readLeadStrategyFormValues();
  const leadSnapshot = normalizeLead({ ...lead, ...context });

  if (!leadSnapshot.currentChannels && !leadSnapshot.currentActions && !leadSnapshot.currentOffers && !leadSnapshot.mainGoal && !leadSnapshot.notes) {
    alert("Preencha ao menos um bloco de contexto do lead para a IA entender o cenario atual.");
    return;
  }

  state.leadStrategy.error = "";
  updateData((draft) => {
    draft.leads = draft.leads.map((item) => item.id === leadSnapshot.id ? { ...item, ...context } : item);
  });

  state.leadStrategy.loading = true;
  renderLeads();

  try {
    const plan = await requestLeadIdeasSuggestion(leadSnapshot);
    state.leadStrategy.loading = false;
    state.leadStrategy.error = "";

    updateData((draft) => {
      draft.leads = draft.leads.map((item) => {
        if (item.id !== leadSnapshot.id) {
          return item;
        }

        return {
          ...item,
          ...context,
          aiPlan: plan
        };
      });
    });
  } catch (error) {
    state.leadStrategy.loading = false;
    state.leadStrategy.error = error.message || "Nao foi possivel gerar as ideias para este lead.";
    renderLeads();
  }
}

async function requestLeadIdeasSuggestion(lead) {
  const config = getAiConfig();
  if (!config.enabled) {
    throw new Error("A IA local esta desativada no arquivo ai-config.js.");
  }

  if (config.provider !== "ollama") {
    throw new Error(`Provedor de IA nao suportado: ${config.provider || "desconhecido"}.`);
  }

  const text = await requestOllamaStructuredJson({
    config,
    featureLabel: "ideias de marketing",
    schema: getLeadIdeasSchema(),
    messages: [
      {
        role: "system",
        content: "Voce e um estrategista senior de marketing e vendas consultivas para uma agencia brasileira. Sua tarefa e analisar o lead e devolver somente um JSON valido seguindo exatamente o schema solicitado."
      },
      {
        role: "user",
        content: buildLeadIdeasPrompt(lead)
      }
    ]
  });
  const parsed = parseLeadIdeasResponse(text);

  return normalizeLeadAiPlan({
    ...parsed,
    generatedAt: new Date().toISOString(),
    rawText: text
  });
}

function buildLeadIdeasPrompt(lead) {
  const schema = JSON.stringify(getLeadIdeasSchema());

  return [
    "Analise o lead abaixo e sugira ideias de marketing que a agencia pode trabalhar com ele.",
    "Responda em pt-BR usando somente JSON valido e preenchendo todos os campos.",
    "Nao escreva markdown, comentarios, introducoes nem texto fora do JSON.",
    "O campo diagnosis deve ser um texto limpo e humano, nunca um JSON serializado.",
    "O campo actions precisa ser um array com 3 a 5 acoes praticas.",
    `Schema JSON esperado: ${schema}`,
    "Regras:",
    "- Considere o que o lead ja faz hoje para evitar sugestoes repetidas.",
    "- Traga entre 3 e 5 planos de acao realistas, comerciais e acionaveis.",
    "- Pense como agencia: aquisicao, conteudo, CRM, conversao, automacao, remarketing, oferta e funil.",
    "- Em quickWins, liste ate 3 ganhos rapidos.",
    "- Em nextMove, recomende o proximo passo comercial mais inteligente.",
    `Lead: ${lead.name || "Nao informado"}`,
    `Empresa: ${lead.company || "Nao informada"}`,
    `Origem: ${lead.source || "Nao informada"}`,
    `Servico de interesse: ${lead.service || "Nao informado"}`,
    `Status atual: ${(statusMeta[lead.status] || statusMeta.sent).label}`,
    `Pipeline potencial: ${formatCurrency(lead.pipeline || 0)}`,
    `Canais que ja usa: ${lead.currentChannels || "Nao informado"}`,
    `O que ja trabalha hoje: ${lead.currentActions || "Nao informado"}`,
    `Ofertas ou servicos atuais: ${lead.currentOffers || "Nao informado"}`,
    `Objetivo principal: ${lead.mainGoal || "Nao informado"}`,
    `Observacoes extras: ${lead.notes || "Nao informado"}`
  ].join("\n");
}

function getLeadIdeasSchema() {
  return {
    type: "object",
    properties: {
      headline: { type: "string" },
      diagnosis: { type: "string" },
      priority: { type: "string" },
      quickWins: {
        type: "array",
        items: { type: "string" },
        minItems: 0,
        maxItems: 3
      },
      actions: {
        type: "array",
        minItems: 3,
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            channel: { type: "string" },
            objective: { type: "string" },
            whyItFits: { type: "string" },
            firstStep: { type: "string" },
            offer: { type: "string" },
            kpi: { type: "string" }
          },
          required: ["title", "channel", "objective", "whyItFits", "firstStep", "offer", "kpi"]
        }
      },
      nextMove: { type: "string" }
    },
    required: ["headline", "diagnosis", "priority", "quickWins", "actions", "nextMove"]
  };
}

function parseLeadIdeasResponse(text) {
  const structured = tryParseEmbeddedJson(text);
  if (structured && typeof structured === "object") {
    return structured;
  }

  const extracted = extractLeadIdeasFromText(text);
  if (extracted) {
    return extracted;
  }

  return {
    headline: "Leitura inicial do lead",
    diagnosis: "A IA respondeu em um formato instavel. Gere novamente para receber um plano estruturado.",
    priority: "Validar contexto comercial",
    quickWins: [],
    actions: [],
    nextMove: "Revisar a resposta da IA e transformar os pontos acima em uma proposta comercial objetiva."
  };
}

function tryParseEmbeddedJson(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    return null;
  }

  const candidates = [raw];
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    candidates.unshift(fenced[1].trim());
  }

  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidates.push(raw.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    const parsed = tryParseJsonCandidate(candidate);
    if (parsed) {
      return parsed;
    }
  }

  return null;
}

function tryParseJsonCandidate(candidate) {
  const normalized = normalizeJsonLikeText(candidate);
  const attempts = [normalized, repairJsonLikeText(normalized)];

  for (const attempt of attempts) {
    if (!attempt) {
      continue;
    }

    try {
      return JSON.parse(attempt);
    } catch (error) {
      continue;
    }
  }

  return null;
}

function normalizeJsonLikeText(text) {
  return String(text || "")
    .trim()
    .replace(/^\uFEFF/, "")
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'");
}

function repairJsonLikeText(text) {
  return normalizeJsonLikeText(text)
    .replace(/,\s*([}\]])/g, "$1")
    .replace(/([}\]"])\s*(?="[^"]+"\s*:)/g, "$1,")
    .replace(/,\s*,/g, ",")
    .replace(/:\s*"([^"\\]*(?:\\.[^"\\]*)*)"\s*(?="[^"]+"\s*:)/g, ": \"$1\", ")
    .replace(/([}\]])\s*,\s*(?=[}\]])/g, "$1");
}

function extractLeadIdeasFromText(text) {
  const raw = normalizeJsonLikeText(text);
  const candidate = repairJsonLikeText(raw);
  const source = candidate || raw;
  if (!source) {
    return null;
  }

  const headline = extractJsonStringProperty(source, "headline");
  const diagnosis = extractJsonStringProperty(source, "diagnosis");
  const priority = extractJsonStringProperty(source, "priority");
  const nextMove = extractJsonStringProperty(source, "nextMove");
  const quickWins = extractJsonStringArray(source, "quickWins");
  const actions = extractLeadActionsFromText(source);

  if (!headline && !diagnosis && !priority && !quickWins.length && !actions.length && !nextMove) {
    return null;
  }

  return {
    headline: headline || "Plano inicial de marketing",
    diagnosis: diagnosis || "A IA trouxe uma resposta parcial. Revise as acoes sugeridas abaixo.",
    priority: priority || "Validar contexto comercial",
    quickWins,
    actions,
    nextMove: nextMove || "Revisar os pontos acima e transformar as sugestoes em uma proposta comercial objetiva."
  };
}

function extractJsonStringProperty(text, property) {
  const pattern = new RegExp(`"${property}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`, "i");
  const match = String(text || "").match(pattern);
  if (!match?.[1]) {
    return "";
  }

  return decodeJsonString(match[1]);
}

function extractJsonStringArray(text, property) {
  const block = extractNamedJsonArrayBlock(text, property);
  if (!block) {
    return [];
  }

  return Array.from(block.matchAll(/"((?:\\.|[^"\\])*)"/g))
    .map((entry) => decodeJsonString(entry[1]))
    .filter(Boolean);
}

function extractLeadActionsFromText(text) {
  const actionsBlock = extractNamedJsonArrayBlock(text, "actions");
  if (!actionsBlock) {
    return [];
  }

  const actionChunks = extractTopLevelObjectBlocks(actionsBlock);
  return actionChunks
    .map((chunk) => ({
      title: extractJsonStringProperty(chunk, "title"),
      channel: extractJsonStringProperty(chunk, "channel"),
      objective: extractJsonStringProperty(chunk, "objective"),
      whyItFits: extractJsonStringProperty(chunk, "whyItFits") || extractJsonStringProperty(chunk, "why"),
      firstStep: extractJsonStringProperty(chunk, "firstStep"),
      offer: extractJsonStringProperty(chunk, "offer"),
      kpi: extractJsonStringProperty(chunk, "kpi")
    }))
    .filter((action) => action.title || action.channel || action.objective || action.firstStep || action.whyItFits);
}

function decodeJsonString(value) {
  try {
    return JSON.parse(`"${String(value || "")}"`);
  } catch (error) {
    return String(value || "")
      .replace(/\\"/g, "\"")
      .replace(/\\n/g, "\n")
      .replace(/\\t/g, "\t")
      .trim();
  }
}

function looksLikeJsonBlob(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    return false;
  }

  return raw.startsWith("{") || raw.startsWith("[") || /"headline"\s*:|"actions"\s*:|"quickWins"\s*:/i.test(raw);
}

function extractNamedJsonArrayBlock(text, property) {
  const source = String(text || "");
  const propertyPattern = new RegExp(`"${property}"\\s*:`, "i");
  const propertyMatch = propertyPattern.exec(source);
  if (!propertyMatch) {
    return "";
  }

  const startIndex = source.indexOf("[", propertyMatch.index);
  if (startIndex < 0) {
    return "";
  }

  return findBalancedJsonSegment(source, startIndex, "[", "]");
}

function extractTopLevelObjectBlocks(text) {
  const source = String(text || "");
  const blocks = [];
  let index = 0;

  while (index < source.length) {
    const startIndex = source.indexOf("{", index);
    if (startIndex < 0) {
      break;
    }

    const block = findBalancedJsonSegment(source, startIndex, "{", "}");
    if (!block) {
      break;
    }

    blocks.push(block);
    index = startIndex + block.length;
  }

  return blocks;
}

function findBalancedJsonSegment(source, startIndex, openChar, closeChar) {
  let depth = 0;
  let inString = false;
  let escaping = false;

  for (let index = startIndex; index < source.length; index += 1) {
    const char = source[index];

    if (escaping) {
      escaping = false;
      continue;
    }

    if (char === "\\") {
      escaping = true;
      continue;
    }

    if (char === "\"") {
      inString = !inString;
      continue;
    }

    if (inString) {
      continue;
    }

    if (char === openChar) {
      depth += 1;
    } else if (char === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startIndex + 1, index);
      }
    }
  }

  return "";
}

async function requestOllamaStructuredJson({ messages, schema, config = getAiConfig(), featureLabel = "dados estruturados", temperature = 0.15 }) {
  const apiBase = getOllamaApiBase(config.baseUrl);
  const payload = {
    model: config.model,
    messages,
    stream: false,
    format: schema,
    options: {
      temperature
    }
  };

  let response;
  try {
    response = await fetch(`${apiBase}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    const transportHint = window.location.protocol === "file:"
      ? " Abra o dashboard por um endereco http://127.0.0.1 ou ajuste OLLAMA_ORIGINS no Ollama."
      : "";
    throw new Error(`Nao foi possivel acessar o Ollama local em ${apiBase}. Verifique se o app esta aberto e se o navegador tem permissao para esse endereco.${transportHint}`);
  }

  const data = await parseJsonResponse(response);
  if (!response.ok) {
    throw new Error(buildOllamaErrorMessage(data, config, featureLabel));
  }

  const text = extractOllamaChatContent(data);
  if (!text) {
    throw new Error(`O modelo ${config.model} nao retornou ${featureLabel} utilizaveis.`);
  }

  return text;
}

function getOllamaApiBase(baseUrl) {
  return String(baseUrl || AI_DEFAULTS.baseUrl).replace(/\/v1\/?$/i, "").replace(/\/+$/, "");
}

function extractOllamaChatContent(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  if (typeof data.message?.content === "string" && data.message.content.trim()) {
    return data.message.content.trim();
  }

  if (typeof data.response === "string" && data.response.trim()) {
    return data.response.trim();
  }

  return extractAiResponseText(data);
}

async function generateQuoteScopeWithAI() {
  const quote = buildQuoteFromForm();
  if (!quote) {
    return;
  }

  if (!quote.client || !quote.company || !quote.title || !quote.items.length) {
    alert("Preencha cliente, empresa, titulo e pelo menos um item para gerar o escopo com IA.");
    return;
  }

  try {
    const data = await requestQuoteScopeSuggestion(quote);
    const scopeText = String(data?.text || "").trim();
    if (!scopeText) {
      throw new Error("A IA nao retornou um escopo utilizavel.");
    }

    const form = document.getElementById("quote-form");
    if (form) {
      form.elements.scope.value = scopeText;
    }
    renderQuotePreview();
  } catch (error) {
    alert(error.message || "Nao foi possivel gerar o escopo com IA.");
  }
}

async function requestQuoteScopeSuggestion(quote) {
  const config = getAiConfig();
  if (!config.enabled) {
    throw new Error("A IA local esta desativada no arquivo ai-config.js.");
  }

  if (config.provider !== "ollama") {
    throw new Error(`Provedor de IA nao suportado: ${config.provider || "desconhecido"}.`);
  }

  return requestQuoteScopeWithOllama(quote, config);
}

async function requestQuoteScopeWithOllama(quote, config = getAiConfig()) {
  const text = await requestOllamaText(buildQuoteScopePrompt(quote), config, 0.5, "escopo");
  return {
    provider: "ollama",
    text
  };
}

async function requestOllamaText(input, config = getAiConfig(), temperature = 0.5, featureLabel = "texto") {
  const payload = {
    model: config.model,
    input,
    temperature,
    stream: false
  };

  let response;
  try {
    response = await fetch(`${config.baseUrl}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey || "ollama"}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    const transportHint = window.location.protocol === "file:"
      ? " Abra o dashboard por um endereco http://127.0.0.1 ou ajuste OLLAMA_ORIGINS no Ollama."
      : "";
    throw new Error(`Nao foi possivel acessar o Ollama local em ${config.baseUrl}. Verifique se o app esta aberto e se o navegador tem permissao para esse endereco.${transportHint}`);
  }

  const data = await parseJsonResponse(response);
  if (!response.ok) {
    throw new Error(buildOllamaErrorMessage(data, config, featureLabel));
  }

  const text = extractAiResponseText(data);
  if (!text) {
    throw new Error(`O modelo ${config.model} nao retornou ${featureLabel} utilizavel.`);
  }

  return text;
}

function buildQuoteScopePrompt(quote) {
  const itemsText = quote.items
    .map((item, index) => `${index + 1}. ${item.name || "Item"}${item.description ? ` - ${item.description}` : ""}`)
    .join("\n");

  return [
    "Crie um escopo comercial curto, objetivo e profissional em pt-BR.",
    "Use tom consultivo, claro e pronto para entrar em uma proposta comercial.",
    "Entregue entre 2 e 4 paragrafos curtos, sem bullets e sem promessas exageradas.",
    `Cliente: ${quote.client || ""}`,
    `Empresa: ${quote.company || ""}`,
    `Projeto: ${quote.title || ""}`,
    `Itens:\n${itemsText}`
  ].join("\n");
}

function parseJsonResponse(response) {
  return response.json().catch(() => ({}));
}

function extractAiResponseText(data) {
  if (!data || typeof data !== "object") {
    return "";
  }

  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  if (!Array.isArray(data.output)) {
    return "";
  }

  const parts = [];
  data.output.forEach((entry) => {
    if (typeof entry?.text === "string" && entry.text.trim()) {
      parts.push(entry.text.trim());
    }

    if (!Array.isArray(entry?.content)) {
      return;
    }

    entry.content.forEach((content) => {
      if (typeof content?.text === "string" && content.text.trim()) {
        parts.push(content.text.trim());
      }
      if (typeof content?.output_text === "string" && content.output_text.trim()) {
        parts.push(content.output_text.trim());
      }
    });
  });

  return parts.join("\n").trim();
}

function buildOllamaErrorMessage(data, config, featureLabel = "texto") {
  const baseMessage = extractProviderErrorMessage(data);

  if (baseMessage && /model.+not found/i.test(baseMessage)) {
    return `O modelo ${config.model} nao foi encontrado no Ollama. Rode "ollama pull ${config.model}" e tente novamente.`;
  }

  if (baseMessage) {
    return `Falha ao gerar ${featureLabel} com Ollama: ${baseMessage}`;
  }

  return `Falha ao gerar ${featureLabel} com Ollama em ${config.baseUrl}.`;
}

function extractProviderErrorMessage(data) {
  if (!data) {
    return "";
  }

  if (typeof data.error === "string") {
    return data.error;
  }

  if (data.error && typeof data.error.message === "string") {
    return data.error.message;
  }

  if (typeof data.message === "string") {
    return data.message;
  }

  return "";
}


function renderQuotePreviewItem(item) {
  const total = Math.max(1, Number(item.quantity || 1)) * Math.max(0, Number(item.unitPrice || 0));
  return `
    <article class="quote-preview__item">
      <div class="quote-preview__item-row">
        <strong>${escapeHtml(item.name || "Item personalizado")}</strong>
        <span>${formatCurrency(total)}</span>
      </div>
      <p>${escapeHtml(item.description || "Sem descricao adicional.")}</p>
      <small>${Math.max(1, Number(item.quantity || 1))} x ${formatCurrency(Math.max(0, Number(item.unitPrice || 0)))}</small>
    </article>
  `;
}

function updateQuoteItemLineTotals() {
  document.querySelectorAll("#quote-items .quote-item").forEach((row) => {
    const quantity = Math.max(1, Number(row.querySelector("[data-quote-item-quantity]")?.value || 1));
    const unitPrice = Math.max(0, Number(row.querySelector("[data-quote-item-unit-price]")?.value || 0));
    const totalNode = row.querySelector(".quote-item__line-total");
    if (totalNode) {
      totalNode.textContent = formatCurrency(quantity * unitPrice);
    }
  });
}

function calculateQuoteTotals(quote) {
  const subtotal = (quote.items || []).reduce((sum, item) => {
    return sum + Math.max(1, Number(item.quantity || 1)) * Math.max(0, Number(item.unitPrice || 0));
  }, 0);
  const discount = Math.min(subtotal, Math.max(0, Number(quote.discount || 0)));
  return {
    subtotal,
    discount,
    total: Math.max(0, subtotal - discount)
  };
}

function isQuoteExpiringSoon(quote) {
  if (!quote.validUntil || ["approved", "expired"].includes(quote.status)) {
    return false;
  }

  const target = parseDateValue(quote.validUntil);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (Number.isNaN(target.getTime())) {
    return false;
  }

  const diffInDays = Math.round((target.getTime() - today.getTime()) / 86400000);
  return diffInDays >= 0 && diffInDays <= 7;
}

function generateQuotePdfFromForm() {
  const quote = buildQuoteFromForm();
  if (!quote) {
    return;
  }

  const validationMessage = validateQuote(quote);
  if (validationMessage) {
    alert(validationMessage);
    return;
  }

  downloadQuotePdf({
    ...quote,
    createdAt: formatInputDate(new Date())
  });
}

function generateQuotePdfById(id) {
  const quote = state.data.quotes.find((entry) => entry.id === id);
  if (!quote) {
    return;
  }

  downloadQuotePdf(quote);
}

function downloadQuotePdf(quote) {
  const blob = buildQuotePdfBlob(quote);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${slugify(`${quote.company}-${quote.title}`) || "orcamento"}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();

  window.setTimeout(() => {
    window.URL.revokeObjectURL(url);
  }, 1000);
}

function buildQuotePdfBlob(quote) {
  const pageWidth = 595;
  const pageHeight = 842;
  const totals = calculateQuoteTotals(quote);
  const palette = {
    brand: [59, 231, 64],
    brandDark: [8, 71, 16],
    ink: [26, 46, 30],
    inkSoft: [86, 104, 90],
    line: [200, 220, 204],
    soft: [244, 251, 244],
    white: [255, 255, 255]
  };
  const doc = createPdfDocument(pageWidth, pageHeight);
  const table = {
    x: 38,
    width: 519,
    columns: [246, 56, 104, 113],
    headerHeight: 40
  };
  const pageBottom = 782;

  let pageMode = "cover";
  let cursorTop = startPdfPage(doc);
  cursorTop = drawQuotePdfHeader(doc, quote, totals, palette);
  cursorTop = drawQuotePdfScopeCard(doc, quote, cursorTop, palette);
  cursorTop = drawQuotePdfSectionTitle(doc, "Detalhamento de servicos", cursorTop, palette);
  cursorTop = drawQuotePdfTableHeader(doc, table, cursorTop, palette);

  (quote.items || []).forEach((item, index) => {
    const rowHeight = getQuotePdfItemRowHeight(item, table.columns[0]);
    if (cursorTop + rowHeight > pageBottom - 136) {
      pageMode = "continued";
      cursorTop = startPdfPage(doc);
      cursorTop = drawQuotePdfHeader(doc, quote, totals, palette, { compact: true });
      cursorTop = drawQuotePdfSectionTitle(doc, "Detalhamento de servicos (cont.)", cursorTop, palette);
      cursorTop = drawQuotePdfTableHeader(doc, table, cursorTop, palette);
    }

    drawQuotePdfItemRow(doc, table, item, index, cursorTop, rowHeight, palette);
    cursorTop += rowHeight;
  });

  const totalRowHeight = 42;
  if (cursorTop + totalRowHeight > pageBottom - 128) {
    pageMode = "continued";
    cursorTop = startPdfPage(doc);
    cursorTop = drawQuotePdfHeader(doc, quote, totals, palette, { compact: true });
    cursorTop = drawQuotePdfSectionTitle(doc, "Resumo financeiro", cursorTop, palette);
  }

  drawQuotePdfTotalRow(doc, table, totals, cursorTop, totalRowHeight, palette);
  cursorTop += totalRowHeight + 26;

  const footerHeight = getQuotePdfFooterHeight(quote, totals, table.width);
  if (cursorTop + footerHeight > pageBottom) {
    pageMode = "continued";
    cursorTop = startPdfPage(doc);
    cursorTop = drawQuotePdfHeader(doc, quote, totals, palette, { compact: true });
  }

  drawQuotePdfFooter(doc, quote, totals, cursorTop, footerHeight, palette, pageMode);

  const pageStreams = finalizePdfDocument(doc);

  const objectBodies = [];
  objectBodies[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
  objectBodies[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;
  objectBodies[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>`;

  const kids = [];
  pageStreams.forEach((stream, index) => {
    const pageObjectNumber = 5 + index * 2;
    const contentObjectNumber = pageObjectNumber + 1;
    kids.push(`${pageObjectNumber} 0 R`);
    objectBodies[pageObjectNumber] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`;
    objectBodies[contentObjectNumber] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  objectBodies[2] = `<< /Type /Pages /Count ${pageStreams.length} /Kids [${kids.join(" ")}] >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  const maxObjectNumber = objectBodies.length - 1;

  for (let objectNumber = 1; objectNumber <= maxObjectNumber; objectNumber += 1) {
    offsets[objectNumber] = pdf.length;
    pdf += `${objectNumber} 0 obj\n${objectBodies[objectNumber]}\nendobj\n`;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${maxObjectNumber + 1}\n`;
  pdf += "0000000000 65535 f \n";

  for (let objectNumber = 1; objectNumber <= maxObjectNumber; objectNumber += 1) {
    pdf += `${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${maxObjectNumber + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

function createPdfDocument(pageWidth, pageHeight) {
  return {
    pageWidth,
    pageHeight,
    pageNumber: 0,
    pages: [],
    commands: []
  };
}

function startPdfPage(doc) {
  if (doc.pageNumber > 0) {
    doc.pages.push(doc.commands.join("\n"));
  }

  doc.pageNumber += 1;
  doc.commands = [];
  return 40;
}

function finalizePdfDocument(doc) {
  doc.pages.push(doc.commands.join("\n"));
  return doc.pages;
}

function drawQuotePdfHeader(doc, quote, totals, palette, options = {}) {
  const compact = options.compact === true;
  const title = quote.title || "Projeto comercial";

  if (compact) {
    drawPdfText(doc, "AVEN MARKETING", 38, 48, {
      size: 12,
      bold: true,
      color: palette.brandDark
    });
    drawPdfText(doc, truncatePdfText(title, 34), 38, 72, {
      size: 20,
      bold: true,
      color: palette.ink
    });
    drawPdfText(doc, `Documento ${quote.id || "ORCAMENTO"} | Pagina ${doc.pageNumber}`, 344, 48, {
      size: 9,
      color: palette.inkSoft
    });
    drawPdfText(doc, `${formatDate(quote.createdAt || formatInputDate(new Date()))}`, 451, 68, {
      size: 10,
      bold: true,
      color: palette.brandDark
    });
    drawPdfLine(doc, 38, 86, 557, 86, {
      color: palette.line,
      lineWidth: 1
    });
    return 108;
  }

  drawQuotePdfCornerPattern(doc, palette);
  drawQuotePdfBrandMark(doc, palette);

  drawPdfText(doc, "AVEN", 90, 45, {
    size: 18,
    bold: true,
    color: palette.brandDark
  });
  drawPdfText(doc, "MARKETING", 90, 68, {
    size: 18,
    bold: true,
    color: palette.brandDark
  });
  drawPdfText(doc, "PROPOSTA COMERCIAL", 90, 92, {
    size: 9,
    bold: true,
    color: palette.inkSoft
  });

  drawPdfText(doc, truncatePdfText(title, 34), 40, 154, {
    size: 28,
    bold: true,
    color: palette.brandDark
  });
  drawPdfLine(doc, 40, 170, 557, 170, {
    color: palette.line,
    lineWidth: 1
  });

  drawPdfText(doc, "Para:", 40, 208, {
    size: 11,
    bold: true,
    color: palette.inkSoft
  });
  drawPdfText(doc, quote.client || "Cliente nao informado", 40, 230, {
    size: 16,
    bold: true,
    color: palette.brandDark
  });
  drawPdfText(doc, quote.company || "Empresa nao informada", 40, 254, {
    size: 13,
    color: palette.ink
  });
  drawPdfText(doc, quote.contact ? `Contato: ${quote.contact}` : "Contato: nao informado", 40, 276, {
    size: 11,
    color: palette.inkSoft
  });

  let infoTop = 206;
  infoTop = drawQuotePdfLabeledValue(doc, "Numero:", quote.id || "ORCAMENTO", 332, infoTop, palette);
  infoTop = drawQuotePdfLabeledValue(doc, "Emissao:", formatDate(quote.createdAt || formatInputDate(new Date())), 332, infoTop, palette);
  infoTop = drawQuotePdfLabeledValue(doc, "Validade:", quote.validUntil ? formatDate(quote.validUntil) : "--", 332, infoTop, palette);
  drawQuotePdfLabeledValue(doc, "Status:", getQuoteStatusMeta(quote.status).label, 332, infoTop, palette);

  return 320;
}

function drawQuotePdfScopeCard(doc, quote, startTop, palette) {
  const width = 519;
  const textWidth = width - 34;
  const scopeLines = wrapPdfTextByWidth(quote.scope || "Defina um escopo resumido para destacar objetivo, entregas e contexto da proposta.", textWidth, 11, false, 5);
  const height = 52 + scopeLines.length * 15;

  drawPdfRoundedRect(doc, 38, startTop, width, height, 18, {
    fill: palette.soft,
    stroke: palette.line,
    lineWidth: 1
  });
  drawPdfText(doc, "Escopo resumido", 56, startTop + 18, {
    size: 11,
    bold: true,
    color: palette.brandDark
  });

  drawPdfTextLines(doc, scopeLines, 56, startTop + 40, {
    size: 11,
    lineHeight: 15,
    color: palette.ink
  });

  return startTop + height + 24;
}

function drawQuotePdfSectionTitle(doc, title, top, palette) {
  drawPdfText(doc, title, 38, top, {
    size: 18,
    bold: true,
    color: palette.brandDark
  });
  drawPdfLine(doc, 38, top + 28, 557, top + 28, {
    color: palette.line,
    lineWidth: 1
  });
  return top + 40;
}

function drawQuotePdfTableHeader(doc, table, top, palette) {
  drawPdfRect(doc, table.x, top, table.width, table.headerHeight, {
    fill: palette.brandDark,
    stroke: palette.brandDark,
    lineWidth: 1
  });

  const x1 = table.x + table.columns[0];
  const x2 = x1 + table.columns[1];
  const x3 = x2 + table.columns[2];
  drawPdfLine(doc, x1, top, x1, top + table.headerHeight, { color: palette.white, lineWidth: 0.8 });
  drawPdfLine(doc, x2, top, x2, top + table.headerHeight, { color: palette.white, lineWidth: 0.8 });
  drawPdfLine(doc, x3, top, x3, top + table.headerHeight, { color: palette.white, lineWidth: 0.8 });

  drawPdfText(doc, "Descricao", table.x + 12, top + 12, {
    size: 12,
    bold: true,
    color: palette.white
  });
  drawPdfTextAligned(doc, "Qtd", table.x + table.columns[0], top + 12, table.columns[1], {
    size: 12,
    bold: true,
    color: palette.white,
    align: "center"
  });
  drawPdfTextAligned(doc, "Valor Unit.", table.x + table.columns[0] + table.columns[1], top + 12, table.columns[2], {
    size: 12,
    bold: true,
    color: palette.white,
    align: "center"
  });
  drawPdfTextAligned(doc, "Total", table.x + table.columns[0] + table.columns[1] + table.columns[2], top + 12, table.columns[3], {
    size: 12,
    bold: true,
    color: palette.white,
    align: "center"
  });

  return top + table.headerHeight;
}

function getQuotePdfItemRowHeight(item, descriptionWidth) {
  const nameLines = wrapPdfTextByWidth(item.name || "Item personalizado", descriptionWidth - 24, 11, true, 2);
  const descriptionLines = item.description
    ? wrapPdfTextByWidth(item.description, descriptionWidth - 24, 9, false, 4)
    : [];

  return Math.max(40, 16 + nameLines.length * 14 + (descriptionLines.length ? 4 + descriptionLines.length * 11 : 0) + 10);
}

function drawQuotePdfItemRow(doc, table, item, index, top, height, palette) {
  const rowFill = index % 2 === 0 ? palette.white : [247, 250, 247];
  const qty = Math.max(1, Number(item.quantity || 1));
  const unitPrice = Math.max(0, Number(item.unitPrice || 0));
  const total = qty * unitPrice;
  const descriptionLines = wrapPdfTextByWidth(item.name || "Item personalizado", table.columns[0] - 24, 11, true, 2);
  const detailLines = item.description
    ? wrapPdfTextByWidth(item.description, table.columns[0] - 24, 9, false, 4)
    : [];
  const x1 = table.x + table.columns[0];
  const x2 = x1 + table.columns[1];
  const x3 = x2 + table.columns[2];

  drawPdfRect(doc, table.x, top, table.width, height, {
    fill: rowFill,
    stroke: palette.ink,
    lineWidth: 0.8
  });
  drawPdfLine(doc, x1, top, x1, top + height, { color: palette.ink, lineWidth: 0.8 });
  drawPdfLine(doc, x2, top, x2, top + height, { color: palette.ink, lineWidth: 0.8 });
  drawPdfLine(doc, x3, top, x3, top + height, { color: palette.ink, lineWidth: 0.8 });

  drawPdfTextLines(doc, descriptionLines, table.x + 12, top + 9, {
    size: 11,
    bold: true,
    lineHeight: 14,
    color: palette.ink
  });

  if (detailLines.length) {
    drawPdfTextLines(doc, detailLines, table.x + 12, top + 9 + descriptionLines.length * 14 + 4, {
      size: 9,
      lineHeight: 11,
      color: palette.inkSoft
    });
  }

  const numericTop = top + Math.max(11, Math.round((height - 16) / 2));
  drawPdfTextAligned(doc, String(qty), x1, numericTop, table.columns[1], {
    size: 11,
    color: palette.ink,
    align: "center"
  });
  drawPdfTextAligned(doc, formatCurrency(unitPrice), x2 + 10, numericTop, table.columns[2] - 20, {
    size: 11,
    color: palette.ink,
    align: "right"
  });
  drawPdfTextAligned(doc, formatCurrency(total), x3 + 10, numericTop, table.columns[3] - 20, {
    size: 11,
    color: palette.ink,
    align: "right"
  });
}

function drawQuotePdfTotalRow(doc, table, totals, top, height, palette) {
  const x3 = table.x + table.columns[0] + table.columns[1] + table.columns[2];

  drawPdfRect(doc, table.x, top, table.width, height, {
    fill: palette.brandDark,
    stroke: palette.brandDark,
    lineWidth: 1
  });
  drawPdfLine(doc, x3, top, x3, top + height, { color: palette.white, lineWidth: 0.8 });

  drawPdfText(doc, "Total estimado", table.x + 12, top + 13, {
    size: 13,
    bold: true,
    color: palette.white
  });
  drawPdfTextAligned(doc, formatCurrency(totals.total), x3 + 12, top + 13, table.columns[3] - 24, {
    size: 13,
    bold: true,
    color: palette.white,
    align: "right"
  });
}

function getQuotePdfFooterHeight(quote, totals, availableWidth) {
  const paymentLines = wrapPdfTextByWidth(quote.paymentTerms || "A combinar.", availableWidth / 2 - 24, 10, false, 5);
  const noteLines = [
    quote.contact ? `Contato: ${quote.contact}` : "Contato: nao informado",
    `Validade da proposta: ${quote.validUntil ? formatDate(quote.validUntil) : "--"}`,
    `Status atual: ${getQuoteStatusMeta(quote.status).label}`,
    "Documento gerado automaticamente pelo dashboard da Aven Marketing."
  ];

  return Math.max(118, 30 + Math.max(paymentLines.length * 13 + 28, noteLines.length * 13 + 18));
}

function drawQuotePdfFooter(doc, quote, totals, top, height, palette, pageMode) {
  const columnGap = 18;
  const leftWidth = 250;
  const rightWidth = 519 - leftWidth - columnGap;
  const paymentLines = wrapPdfTextByWidth(quote.paymentTerms || "A combinar.", leftWidth - 24, 10, false, 5);
  const noteLines = [
    quote.contact ? `Contato: ${quote.contact}` : "Contato: nao informado",
    `Validade da proposta: ${quote.validUntil ? formatDate(quote.validUntil) : "--"}`,
    `Status atual: ${getQuoteStatusMeta(quote.status).label}`,
    "Documento gerado automaticamente pelo dashboard da Aven Marketing."
  ];

  drawPdfLine(doc, 38, top, 557, top, {
    color: palette.line,
    lineWidth: 1
  });

  drawPdfRoundedRect(doc, 38, top + 18, leftWidth, height - 30, 18, {
    fill: palette.soft,
    stroke: palette.line,
    lineWidth: 1
  });
  drawPdfRoundedRect(doc, 38 + leftWidth + columnGap, top + 18, rightWidth, height - 30, 18, {
    fill: [250, 252, 250],
    stroke: palette.line,
    lineWidth: 1
  });

  drawPdfText(doc, "Forma de pagamento", 56, top + 36, {
    size: 13,
    bold: true,
    color: palette.brandDark
  });
  drawPdfTextLines(doc, paymentLines, 56, top + 58, {
    size: 10,
    lineHeight: 13,
    color: palette.ink
  });

  drawPdfText(doc, "Informacoes finais", 38 + leftWidth + columnGap + 18, top + 36, {
    size: 13,
    bold: true,
    color: palette.brandDark
  });
  drawPdfTextLines(doc, noteLines, 38 + leftWidth + columnGap + 18, top + 58, {
    size: 10,
    lineHeight: 13,
    color: palette.ink
  });

  drawPdfText(doc, pageMode === "cover" ? "Aven Marketing | Orcamento comercial" : "Aven Marketing | Continuacao da proposta", 38, top + height - 6, {
    size: 9,
    color: palette.inkSoft
  });
  drawPdfTextAligned(doc, `${quote.id || "ORCAMENTO"} | Pagina ${doc.pageNumber}`, 392, top + height - 6, 165, {
    size: 9,
    color: palette.inkSoft,
    align: "right"
  });
}

function drawQuotePdfCornerPattern(doc, palette) {
  const shades = [
    [234, 244, 235],
    [205, 236, 207],
    [162, 228, 165],
    [92, 210, 96]
  ];

  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 7; col += 1) {
      if (row + col < 3 || (row === 5 && col > 3)) {
        continue;
      }

      const size = row < 2 ? 8 : 10;
      const x = 467 + col * 12 + (row % 2 ? 4 : 0);
      const top = 18 + row * 12;
      drawPdfRect(doc, x, top, size, size, {
        fill: shades[(row + col) % shades.length]
      });
    }
  }
}

function drawQuotePdfBrandMark(doc, palette) {
  const points = [
    [52, 58],
    [40, 76],
    [64, 76],
    [52, 94],
    [78, 94]
  ];

  drawPdfLine(doc, 52, 58, 40, 76, { color: palette.brand, lineWidth: 1.5 });
  drawPdfLine(doc, 52, 58, 64, 76, { color: palette.brand, lineWidth: 1.5 });
  drawPdfLine(doc, 40, 76, 52, 94, { color: palette.brand, lineWidth: 1.5 });
  drawPdfLine(doc, 64, 76, 52, 94, { color: palette.brand, lineWidth: 1.5 });
  drawPdfLine(doc, 64, 76, 78, 94, { color: palette.brand, lineWidth: 1.5 });

  points.forEach(([x, top]) => {
    drawPdfCircle(doc, x, top, 4, {
      fill: palette.brand
    });
  });
}

function drawQuotePdfLabeledValue(doc, label, value, x, top, palette) {
  drawPdfText(doc, label, x, top, {
    size: 11,
    bold: true,
    color: palette.brandDark
  });

  const offset = estimatePdfTextWidth(label, 11, true) + 6;
  drawPdfText(doc, value, x + offset, top, {
    size: 11,
    color: palette.ink
  });

  return top + 20;
}

function drawPdfText(doc, text, x, top, options = {}) {
  const value = truncatePdfText(text);
  const size = options.size || 11;
  const color = pdfColor(options.color || [0, 0, 0]);
  const font = options.bold ? "F2" : "F1";
  const baseline = pdfNumber(doc.pageHeight - top - size);
  doc.commands.push(`BT /${font} ${pdfNumber(size)} Tf ${color} rg 1 0 0 1 ${pdfNumber(x)} ${baseline} Tm (${escapePdfText(value)}) Tj ET`);
}

function drawPdfTextAligned(doc, text, x, top, width, options = {}) {
  const line = truncatePdfText(text);
  const textWidth = estimatePdfTextWidth(line, options.size || 11, options.bold === true);
  let textX = x;

  if (options.align === "center") {
    textX = x + Math.max(0, (width - textWidth) / 2);
  } else if (options.align === "right") {
    textX = x + Math.max(0, width - textWidth);
  }

  drawPdfText(doc, line, textX, top, options);
}

function drawPdfTextLines(doc, lines, x, top, options = {}) {
  const content = Array.isArray(lines) ? lines : [lines];
  const lineHeight = options.lineHeight || (options.size || 11) + 4;

  content.forEach((line, index) => {
    drawPdfText(doc, line, x, top + index * lineHeight, options);
  });
}

function drawPdfRect(doc, x, top, width, height, options = {}) {
  const y = doc.pageHeight - top - height;
  const commands = [];

  if (options.lineWidth) {
    commands.push(`${pdfNumber(options.lineWidth)} w`);
  }
  if (options.fill) {
    commands.push(`${pdfColor(options.fill)} rg`);
  }
  if (options.stroke) {
    commands.push(`${pdfColor(options.stroke)} RG`);
  }

  const paint = options.fill && options.stroke ? "B" : options.fill ? "f" : "S";
  doc.commands.push(`q ${commands.join(" ")} ${pdfNumber(x)} ${pdfNumber(y)} ${pdfNumber(width)} ${pdfNumber(height)} re ${paint} Q`);
}

function drawPdfRoundedRect(doc, x, top, width, height, radius, options = {}) {
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  const y = doc.pageHeight - top - height;
  const right = x + width;
  const upper = y + height;
  const curve = safeRadius * 0.5522847498;
  const path = [
    `${pdfNumber(x + safeRadius)} ${pdfNumber(y)} m`,
    `${pdfNumber(right - safeRadius)} ${pdfNumber(y)} l`,
    `${pdfNumber(right - safeRadius + curve)} ${pdfNumber(y)} ${pdfNumber(right)} ${pdfNumber(y + safeRadius - curve)} ${pdfNumber(right)} ${pdfNumber(y + safeRadius)} c`,
    `${pdfNumber(right)} ${pdfNumber(upper - safeRadius)} l`,
    `${pdfNumber(right)} ${pdfNumber(upper - safeRadius + curve)} ${pdfNumber(right - safeRadius + curve)} ${pdfNumber(upper)} ${pdfNumber(right - safeRadius)} ${pdfNumber(upper)} c`,
    `${pdfNumber(x + safeRadius)} ${pdfNumber(upper)} l`,
    `${pdfNumber(x + safeRadius - curve)} ${pdfNumber(upper)} ${pdfNumber(x)} ${pdfNumber(upper - safeRadius + curve)} ${pdfNumber(x)} ${pdfNumber(upper - safeRadius)} c`,
    `${pdfNumber(x)} ${pdfNumber(y + safeRadius)} l`,
    `${pdfNumber(x)} ${pdfNumber(y + safeRadius - curve)} ${pdfNumber(x + safeRadius - curve)} ${pdfNumber(y)} ${pdfNumber(x + safeRadius)} ${pdfNumber(y)} c`,
    "h"
  ].join(" ");
  const commands = [];

  if (options.lineWidth) {
    commands.push(`${pdfNumber(options.lineWidth)} w`);
  }
  if (options.fill) {
    commands.push(`${pdfColor(options.fill)} rg`);
  }
  if (options.stroke) {
    commands.push(`${pdfColor(options.stroke)} RG`);
  }

  const paint = options.fill && options.stroke ? "B" : options.fill ? "f" : "S";
  doc.commands.push(`q ${commands.join(" ")} ${path} ${paint} Q`);
}

function drawPdfLine(doc, x1, top1, x2, top2, options = {}) {
  const y1 = doc.pageHeight - top1;
  const y2 = doc.pageHeight - top2;
  const width = options.lineWidth || 1;
  const color = pdfColor(options.color || [0, 0, 0]);
  doc.commands.push(`q ${pdfNumber(width)} w ${color} RG ${pdfNumber(x1)} ${pdfNumber(y1)} m ${pdfNumber(x2)} ${pdfNumber(y2)} l S Q`);
}

function drawPdfCircle(doc, centerX, top, radius, options = {}) {
  const centerY = doc.pageHeight - top;
  const curve = radius * 0.5522847498;
  const path = [
    `${pdfNumber(centerX)} ${pdfNumber(centerY + radius)} m`,
    `${pdfNumber(centerX + curve)} ${pdfNumber(centerY + radius)} ${pdfNumber(centerX + radius)} ${pdfNumber(centerY + curve)} ${pdfNumber(centerX + radius)} ${pdfNumber(centerY)} c`,
    `${pdfNumber(centerX + radius)} ${pdfNumber(centerY - curve)} ${pdfNumber(centerX + curve)} ${pdfNumber(centerY - radius)} ${pdfNumber(centerX)} ${pdfNumber(centerY - radius)} c`,
    `${pdfNumber(centerX - curve)} ${pdfNumber(centerY - radius)} ${pdfNumber(centerX - radius)} ${pdfNumber(centerY - curve)} ${pdfNumber(centerX - radius)} ${pdfNumber(centerY)} c`,
    `${pdfNumber(centerX - radius)} ${pdfNumber(centerY + curve)} ${pdfNumber(centerX - curve)} ${pdfNumber(centerY + radius)} ${pdfNumber(centerX)} ${pdfNumber(centerY + radius)} c`,
    "h"
  ].join(" ");
  const commands = [];

  if (options.lineWidth) {
    commands.push(`${pdfNumber(options.lineWidth)} w`);
  }
  if (options.fill) {
    commands.push(`${pdfColor(options.fill)} rg`);
  }
  if (options.stroke) {
    commands.push(`${pdfColor(options.stroke)} RG`);
  }

  const paint = options.fill && options.stroke ? "B" : options.fill ? "f" : "S";
  doc.commands.push(`q ${commands.join(" ")} ${path} ${paint} Q`);
}

function wrapPdfTextByWidth(value, maxWidth, fontSize, bold = false, maxLines = Infinity) {
  const words = sanitizePdfText(value).split(/\s+/).filter(Boolean);
  if (!words.length) {
    return [""];
  }

  const lines = [];
  let current = words.shift() || "";

  words.forEach((word) => {
    const candidate = `${current} ${word}`;
    if (estimatePdfTextWidth(candidate, fontSize, bold) > maxWidth) {
      lines.push(current);
      current = word;
      return;
    }

    current = candidate;
  });

  if (current) {
    lines.push(current);
  }

  if (lines.length <= maxLines) {
    return lines;
  }

  const trimmed = lines.slice(0, maxLines);
  trimmed[maxLines - 1] = truncatePdfText(trimmed[maxLines - 1], 34);
  return trimmed;
}

function estimatePdfTextWidth(value, fontSize, bold) {
  const content = sanitizePdfText(value);
  return content.length * fontSize * (bold ? 0.56 : 0.52);
}

function truncatePdfText(value, maxChars = 80) {
  const content = sanitizePdfText(value);
  if (content.length <= maxChars) {
    return content;
  }

  return `${content.slice(0, Math.max(0, maxChars - 3)).trim()}...`;
}

function sanitizePdfText(value) {
  return stripAccents(String(value || ""))
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapePdfText(value) {
  return sanitizePdfText(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function pdfColor(color) {
  return color
    .map((value) => pdfNumber(Math.max(0, Math.min(255, Number(value || 0))) / 255))
    .join(" ");
}

function pdfNumber(value) {
  const numeric = Number(value || 0);
  return Number.isInteger(numeric) ? String(numeric) : numeric.toFixed(3).replace(/\.?0+$/, "");
}

function syncFilterState(selector, selectedValue, dataKey) {
  document.querySelectorAll(selector).forEach((button) => {
    button.classList.toggle("is-active", button.dataset[dataKey] === selectedValue);
  });
}

function getOverviewModules() {
  const openQuotes = state.data.quotes.filter((quote) => ["draft", "sent"].includes(quote.status)).length;
  const balance = sumByType(state.data.transactions, "in") - sumByType(state.data.transactions, "out");

  return [
    {
      title: "Leads",
      value: state.data.leads.length ? `${state.data.leads.length} cadastrados` : "Base vazia",
      description: state.data.leads.length
        ? "Acompanhe oportunidades, status e proximos passos do comercial."
        : "Cadastre o primeiro lead para alimentar o funil e destravar a IA de planejamento."
    },
    {
      title: "Produtos",
      value: state.data.products.length ? `${state.data.products.length} servicos` : "Catalogo vazio",
      description: state.data.products.length
        ? "Seu catalogo esta pronto para compor propostas e precificacoes."
        : "Cadastre os servicos principais para montar orcamentos sem retrabalho."
    },
    {
      title: "Orcamentos",
      value: openQuotes ? `${openQuotes} em andamento` : "Nenhum aberto",
      description: state.data.quotes.length
        ? "Use o construtor para revisar, enviar PDF e acompanhar aprovacoes."
        : "Crie a primeira proposta assim que o catalogo e os leads estiverem prontos."
    },
    {
      title: "Financeiro",
      value: state.data.transactions.length
        ? balance >= 0 ? "Saldo projetado positivo" : "Atencao ao caixa"
        : "Sem lancamentos",
      description: state.data.transactions.length
        ? "Entradas e saidas ja alimentam a projecao mensal do dashboard."
        : "Registre entradas e despesas para liberar a leitura do fluxo de caixa."
    }
  ];
}

function getOverviewChecklist() {
  return [
    {
      title: state.data.leads.length ? "Leads organizados" : "Cadastre o primeiro lead",
      detail: state.data.leads.length
        ? `${state.data.leads.length} oportunidade(s) ja estao na base comercial.`
        : "Abra a aba Leads e registre o primeiro contato para iniciar o funil.",
      badge: state.data.leads.length ? "CRM" : "Passo 1",
      tone: state.data.leads.length ? "success" : "primary"
    },
    {
      title: state.data.products.length ? "Catalogo pronto" : "Estruture o catalogo",
      detail: state.data.products.length
        ? `${state.data.products.length} servico(s) disponiveis para compor propostas.`
        : "Cadastre os servicos que voce mais vende para agilizar os orcamentos.",
      badge: state.data.products.length ? "Oferta" : "Passo 2",
      tone: state.data.products.length ? "success" : "primary"
    },
    {
      title: state.data.quotes.length ? "Propostas em andamento" : "Monte o primeiro orcamento",
      detail: state.data.quotes.length
        ? `${state.data.quotes.length} proposta(s) registrada(s) no sistema.`
        : "Com lead e catalogo prontos, gere o primeiro PDF comercial na aba Orcamentos.",
      badge: state.data.quotes.length ? "PDF" : "Passo 3",
      tone: state.data.quotes.length ? "success" : "primary"
    },
    {
      title: state.data.transactions.length ? "Financeiro alimentado" : "Lance o financeiro",
      detail: state.data.transactions.length
        ? `${state.data.transactions.length} lancamento(s) ja entram nas projecoes do caixa.`
        : "Adicione entradas e saidas para acompanhar saldo, vencimentos e previsoes.",
      badge: state.data.transactions.length ? "Caixa" : "Passo 4",
      tone: state.data.transactions.length ? "success" : "primary"
    }
  ];
}

function getQuoteStatusMeta(status) {
  return quoteStatusMeta[status] || quoteStatusMeta.draft;
}

function toneClass(tone) {
  if (tone === "success") {
    return "badge--success";
  }
  if (tone === "warning") {
    return "badge--warning";
  }
  if (tone === "danger") {
    return "badge--danger";
  }
  return "badge--primary";
}

function metricToneClass(tone) {
  if (tone === "success") {
    return "metric-card__meta--success";
  }
  if (tone === "warning") {
    return "metric-card__meta--warning";
  }
  return "metric-card__meta--primary";
}

function sumByType(items, type) {
  return items.filter((item) => item.type === type).reduce((sum, item) => sum + item.amount, 0);
}

function formatCurrency(value) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(value);
}

function parseDateValue(value) {
  if (value instanceof Date) {
    return value;
  }

  const raw = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split("-").map(Number);
    return new Date(year, month - 1, day);
  }

  return new Date(raw);
}

function formatDate(value) {
  const date = parseDateValue(value);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(date);
}

function formatTime(value) {
  const date = parseDateValue(value);
  if (Number.isNaN(date.getTime())) {
    return "--";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short"
  }).format(date);
}

function formatInputDate(value) {
  const date = parseDateValue(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDays(value, amount) {
  const date = parseDateValue(value);
  date.setDate(date.getDate() + amount);
  return date;
}

function stripAccents(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function slugify(value) {
  return stripAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatPhoneDisplay(value) {
  const digits = String(value || "").replace(/\D+/g, "");
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return value;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function loadData(rawValue) {
  try {
    const raw = typeof rawValue === "string" ? rawValue : window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return cloneSeed();
    }

    const parsed = JSON.parse(raw);
    return normalizeData(parsed);
  } catch (error) {
    return cloneSeed();
  }
}

function persistData(data = state.data) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeData(data)));
}

function cloneData(data) {
  return JSON.parse(JSON.stringify(data));
}

function cloneSeed() {
  return cloneData(seedData);
}
