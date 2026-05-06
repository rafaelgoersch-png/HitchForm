const STORAGE_KEY = "opsforms_passagem_servico_fiscal_v4";
const HEADER_KEY = "opsforms_passagem_servico_fiscal_header_v4";
const LEGACY_STORAGE_KEYS = ["opsforms_passagem_servico_fiscal_v3", "opsforms_passagem_servico_fiscal_v2", "opsforms_passagem_servico_fiscal_v1"];

const FISCAIS = ["Rafael Goersch", "Leandro Confessor"];

const simpleIds = [
  "sonda", "periodoInicio", "periodoFim", "fiscalSaindo", "fiscalEntrando",
  "incidentes", "auditorias", "condicoesUnidade", "barreiras", "escp", "programaPoco",
  "mobilizacaoTerceiros", "materiaisCriticos", "equipamentosTerceiros", "resumoOperacional",
  "cronograma", "eventosNpt", "nptAcumulado", "nptComentario"
];

const dynamicLists = {
  marcos: {
    containerId: "marcosList",
    minItems: 1,
    makeItem: () => ({ texto: "" })
  },
  riscos: {
    containerId: "riscosList",
    minItems: 3,
    makeItem: () => ({ risco: "", mitigacao: "" })
  },
  observacoes: {
    containerId: "observacoesList",
    minItems: 1,
    makeItem: () => ({ texto: "" })
  }
};

let state = {
  marcos: [dynamicLists.marcos.makeItem()],
  riscos: [dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem()],
  observacoes: [dynamicLists.observacoes.makeItem()]
};

const form = document.getElementById("handoverForm");
const previewText = document.getElementById("previewText");
const copyStatus = document.getElementById("copyStatus");
const draftStatus = document.getElementById("draftStatus");
const importDraftInput = document.getElementById("importDraftInput");
const fiscalSaindo = document.getElementById("fiscalSaindo");
const fiscalEntrando = document.getElementById("fiscalEntrando");

let syncingFiscal = false;
let renderingLists = false;

function el(id) {
  return document.getElementById(id);
}

function val(id) {
  return (el(id).value || "").trim();
}

function fallback(value, placeholder = "-") {
  return value && value.length ? value : placeholder;
}

function counterpart(name) {
  if (!name) return "";
  return FISCAIS.find(fiscal => fiscal !== name) || "";
}

function syncFiscal(sourceId) {
  if (syncingFiscal) return;
  syncingFiscal = true;

  const source = el(sourceId);
  const targetId = sourceId === "fiscalSaindo" ? "fiscalEntrando" : "fiscalSaindo";
  const target = el(targetId);

  target.value = counterpart(source.value);

  syncingFiscal = false;
}

function formatDate(raw) {
  if (!raw) return "-";
  const [year, month, day] = raw.split("-");
  if (!year || !month || !day) return raw;
  return `${day}/${month}/${year}`;
}

function getSimpleState() {
  return Object.fromEntries(simpleIds.map(id => [id, el(id).value]));
}

function getState() {
  return {
    ...getSimpleState(),
    marcos: state.marcos,
    riscos: state.riscos,
    observacoes: state.observacoes
  };
}

function setSimpleState(savedState) {
  simpleIds.forEach(id => {
    if (savedState && Object.prototype.hasOwnProperty.call(savedState, id)) {
      el(id).value = savedState[id];
    }
  });

  if (val("fiscalSaindo") && !val("fiscalEntrando")) syncFiscal("fiscalSaindo");
  if (val("fiscalEntrando") && !val("fiscalSaindo")) syncFiscal("fiscalEntrando");
}

function normalizedList(listName, savedItems) {
  const config = dynamicLists[listName];
  const items = Array.isArray(savedItems) ? savedItems : [];
  const clean = items.map(item => ({ ...config.makeItem(), ...item }));
  while (clean.length < config.minItems) clean.push(config.makeItem());
  return clean;
}

function setState(savedState) {
  setSimpleState(savedState);
  state.marcos = normalizedList("marcos", savedState?.marcos);
  state.riscos = normalizedList("riscos", savedState?.riscos);
  state.observacoes = normalizedList("observacoes", savedState?.observacoes);
  renderDynamicLists();
}

function getHeaderState() {
  const headerIds = simpleIds.filter(id => el(id).hasAttribute("data-header"));
  return Object.fromEntries(headerIds.map(id => [id, el(id).value]));
}

function nowLabel() {
  return new Date().toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function setDraftStatus(message, mode = "ok") {
  if (!draftStatus) return;
  draftStatus.textContent = message;
  draftStatus.classList.toggle("warning", mode === "warning");
  draftStatus.classList.toggle("error", mode === "error");
}

function saveState(options = {}) {
  const payload = {
    version: 5,
    savedAt: new Date().toISOString(),
    data: getState()
  };

  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  localStorage.setItem(HEADER_KEY, JSON.stringify(getHeaderState()));

  if (options.manual) {
    setDraftStatus(`Rascunho salvo manualmente em ${nowLabel()}.`);
  } else if (!options.silent) {
    setDraftStatus(`Rascunho salvo automaticamente em ${nowLabel()}.`);
  }
}

function extractSavedData(parsed) {
  if (parsed && parsed.data) return parsed.data;
  return parsed;
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY) || LEGACY_STORAGE_KEYS.map(key => localStorage.getItem(key)).find(Boolean);
  const header = localStorage.getItem(HEADER_KEY);

  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      setState(extractSavedData(parsed));
      const savedAt = parsed?.savedAt ? new Date(parsed.savedAt).toLocaleString("pt-BR") : nowLabel();
      setDraftStatus(`Rascunho carregado. Último salvamento: ${savedAt}.`);
      return;
    } catch (e) {
      renderDynamicLists();
      setDraftStatus("Não foi possível carregar o rascunho salvo. Iniciando formulário limpo.", "error");
      return;
    }
  }

  if (header) {
    try { setSimpleState(JSON.parse(header)); } catch (e) {}
    renderDynamicLists();
    setDraftStatus("Cabeçalho anterior carregado. Dados operacionais em branco.", "warning");
    return;
  }

  renderDynamicLists();
  setDraftStatus("Nenhum rascunho salvo encontrado. O preenchimento será salvo automaticamente.", "warning");
}

function line(label, value) {
  return `${label}: ${fallback(value)}`;
}

function bulletLines(items, formatter) {
  const lines = items
    .map(formatter)
    .map(text => text.trim())
    .filter(Boolean)
    .map(text => `• ${text}`);

  return lines.length ? lines.join("\n") : "• -";
}

function renderTextItem(listName, item, index, placeholder) {
  const canRemove = state[listName].length > dynamicLists[listName].minItems;
  return `
    <div class="item-row" data-list="${listName}" data-index="${index}">
      <span class="item-bullet">•</span>
      <textarea data-field="texto" placeholder="${placeholder}">${escapeHtml(item.texto || "")}</textarea>
      <button class="btn small item-remove" type="button" ${canRemove ? "" : "disabled"}>Remover</button>
    </div>
  `;
}

function renderRiskItem(item, index) {
  const canRemove = state.riscos.length > dynamicLists.riscos.minItems;
  return `
    <div class="risk-row" data-list="riscos" data-index="${index}">
      <label>Risco ${index + 1}
        <textarea data-field="risco" placeholder="Descrever">${escapeHtml(item.risco || "")}</textarea>
      </label>
      <label>Mitigação ${index + 1}
        <textarea data-field="mitigacao" placeholder="Ação de fiscalização">${escapeHtml(item.mitigacao || "")}</textarea>
      </label>
      <button class="btn small item-remove risk-remove" type="button" ${canRemove ? "" : "disabled"}>Remover</button>
    </div>
  `;
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderDynamicLists() {
  renderingLists = true;

  el("marcosList").innerHTML = state.marcos
    .map((item, index) => renderTextItem("marcos", item, index, "Ex: Início da fase de produção; descida de revestimento; perfilagem; cimentação..."))
    .join("");

  el("riscosList").innerHTML = state.riscos
    .map((item, index) => renderRiskItem(item, index))
    .join("");

  el("observacoesList").innerHTML = state.observacoes
    .map((item, index) => renderTextItem("observacoes", item, index, "Nota, pendência, comportamento observado ou intervenção necessária"))
    .join("");

  renderingLists = false;
}

function addListItem(listName) {
  state[listName].push(dynamicLists[listName].makeItem());
  renderDynamicLists();
  updatePreview();
}

function removeListItem(listName, index) {
  if (state[listName].length <= dynamicLists[listName].minItems) return;
  state[listName].splice(index, 1);
  renderDynamicLists();
  updatePreview();
}

function updateListItem(target) {
  const row = target.closest("[data-list]");
  if (!row) return;

  const listName = row.dataset.list;
  const index = Number(row.dataset.index);
  const field = target.dataset.field;

  if (!Number.isInteger(index) || !field || !state[listName]?.[index]) return;
  state[listName][index][field] = target.value;
}

function riskOutputLine(item) {
  const risk = (item.risco || "").trim();
  const mitigation = (item.mitigacao || "").trim();

  if (!risk && !mitigation) return "";
  return `Risco: ${fallback(risk)} | Mitigação: ${fallback(mitigation)}`;
}

function buildOutput() {
  const periodo = `${formatDate(val("periodoInicio"))} a ${formatDate(val("periodoFim"))}`;
  const npt = val("nptAcumulado")
    ? `${val("nptAcumulado")} h${val("nptComentario") ? " — " + val("nptComentario") : ""}`
    : fallback(val("nptComentario"));

  return [
    "*PASSAGEM DE SERVIÇO - FISCALIZAÇÃO DE SONDA*",
    "",
    `Sonda: ${fallback(val("sonda"))} | Período: ${periodo}`,
    `Handover: ${fallback(val("fiscalSaindo"))} > ${fallback(val("fiscalEntrando"))}`,
    "",
    "*1. SEGURANÇA E CONFORMIDADE (SMS)*",
    line("Incidentes/Anomalias", val("incidentes")),
    line("Auditorias de Campo", val("auditorias")),
    line("Condições da Unidade", val("condicoesUnidade")),
    "",
    "*2. INTEGRIDADE E WELL CONTROL*",
    line("Verificação de Barreiras", val("barreiras")),
    line("ESCP e Treinamentos", val("escp")),
    line("Programa de Poço", val("programaPoco")),
    "",
    "*3. LOGÍSTICA E SERVIÇOS DE TERCEIROS*",
    line("Mobilização de Terceiros", val("mobilizacaoTerceiros")),
    line("Materiais Críticos no Site", val("materiaisCriticos")),
    line("Equipamentos de Terceiros", val("equipamentosTerceiros")),
    "",
    "*4. PERFORMANCE E NPT (VISÃO FISCAL)*",
    line("Resumo Operacional", val("resumoOperacional")),
    line("Cronograma", val("cronograma")),
    line("Eventos de NPT", val("eventosNpt")),
    line("NPT acumulado", npt),
    "",
    "*5. PLANO DE TRABALHO E RISCOS*",
    "Principais Marcos (Próximos 14 dias):",
    bulletLines(state.marcos, item => item.texto || ""),
    "",
    "Top Riscos e Mitigações:",
    bulletLines(state.riscos, riskOutputLine),
    "",
    "*6. OBSERVAÇÕES E PENDÊNCIAS COM A CONTRATADA*",
    bulletLines(state.observacoes, item => item.texto || "")
  ].join("\n");
}

function updatePreview() {
  if (renderingLists) return;
  previewText.textContent = buildOutput();
  saveState();
}

function buildTeamsPlainText() {
  return buildOutput().replace(/^\*(.+)\*$/gm, "$1");
}

function buildTeamsHtml() {
  const lines = buildOutput().split("\n");
  const htmlLines = lines.map(rawLine => {
    const lineText = rawLine.replace(/^\*(.+)\*$/, "$1");
    const escaped = escapeHtml(lineText);

    if (!rawLine.trim()) return "<br>";
    if (/^\*.+\*$/.test(rawLine.trim())) {
      return `<div><strong>${escaped}</strong></div>`;
    }
    return `<div>${escaped}</div>`;
  });

  return `<!doctype html><html><body>${htmlLines.join("")}</body></html>`;
}

async function writePlainTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (error) {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.left = "-9999px";
    document.body.appendChild(temp);
    temp.focus();
    temp.select();
    document.execCommand("copy");
    document.body.removeChild(temp);
  }
}

async function copyText(openWhatsapp = false) {
  const text = buildOutput();

  await writePlainTextToClipboard(text);
  copyStatus.textContent = openWhatsapp ? "Texto copiado. WhatsApp aberto." : "Texto copiado.";

  clearTimeout(window.__copyStatusTimeout);
  window.__copyStatusTimeout = setTimeout(() => copyStatus.textContent = "", 3500);

  if (openWhatsapp) {
    window.open("https://web.whatsapp.com/", "_blank", "noopener,noreferrer");
  }
}

async function copyTeamsText() {
  const html = buildTeamsHtml();
  const plainText = buildTeamsPlainText();

  try {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plainText], { type: "text/plain" })
        })
      ]);
    } else {
      await writePlainTextToClipboard(plainText);
    }
    copyStatus.textContent = "Texto copiado para Teams com negrito.";
  } catch (error) {
    await writePlainTextToClipboard(plainText);
    copyStatus.textContent = "Texto copiado para Teams sem asteriscos. Se o negrito não vier, cole no Teams e ajuste os títulos.";
  }

  clearTimeout(window.__copyStatusTimeout);
  window.__copyStatusTimeout = setTimeout(() => copyStatus.textContent = "", 4500);
}

function safeFilenamePart(text) {
  return (text || "passagem-servico")
    .toString()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "passagem-servico";
}

function exportDraft() {
  saveState({ silent: true });
  const payload = {
    version: 5,
    exportedAt: new Date().toISOString(),
    app: "passagem_servico_fiscal",
    data: getState(),
    output: buildOutput()
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const sonda = safeFilenamePart(val("sonda"));
  const inicio = val("periodoInicio") || new Date().toISOString().slice(0, 10);

  a.href = url;
  a.download = `passagem-servico-fiscal_${sonda}_${inicio}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  setDraftStatus(`Rascunho exportado em ${nowLabel()}.`);
}

function importDraftFromFile(file) {
  if (!file) return;
  const reader = new FileReader();

  reader.onload = event => {
    try {
      const parsed = JSON.parse(event.target.result);
      const data = extractSavedData(parsed);
      setState(data);
      updatePreview();
      saveState({ manual: true });
      setDraftStatus(`Rascunho importado e salvo em ${nowLabel()}.`);
    } catch (e) {
      setDraftStatus("Arquivo inválido. Importe um JSON exportado por este formulário.", "error");
    } finally {
      importDraftInput.value = "";
    }
  };

  reader.readAsText(file);
}

function clearHeader() {
  simpleIds.filter(id => el(id).hasAttribute("data-header")).forEach(id => el(id).value = "");
  localStorage.removeItem(HEADER_KEY);
  updatePreview();
}

function clearData() {
  simpleIds.filter(id => !el(id).hasAttribute("data-header")).forEach(id => el(id).value = "");
  state.marcos = [dynamicLists.marcos.makeItem()];
  state.riscos = [dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem()];
  state.observacoes = [dynamicLists.observacoes.makeItem()];
  renderDynamicLists();
  updatePreview();
}

function clearAll() {
  simpleIds.forEach(id => el(id).value = "");
  state.marcos = [dynamicLists.marcos.makeItem()];
  state.riscos = [dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem(), dynamicLists.riscos.makeItem()];
  state.observacoes = [dynamicLists.observacoes.makeItem()];
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(HEADER_KEY);
  renderDynamicLists();
  previewText.textContent = buildOutput();
  setDraftStatus("Rascunho apagado do navegador.", "warning");
}

form.addEventListener("input", event => {
  updateListItem(event.target);
  updatePreview();
});

form.addEventListener("click", event => {
  if (!event.target.classList.contains("item-remove")) return;
  const row = event.target.closest("[data-list]");
  if (!row) return;
  removeListItem(row.dataset.list, Number(row.dataset.index));
});

form.addEventListener("change", updatePreview);

fiscalSaindo.addEventListener("change", () => {
  syncFiscal("fiscalSaindo");
  updatePreview();
});

fiscalEntrando.addEventListener("change", () => {
  syncFiscal("fiscalEntrando");
  updatePreview();
});

document.getElementById("addMarcoBtn").addEventListener("click", () => addListItem("marcos"));
document.getElementById("addRiscoBtn").addEventListener("click", () => addListItem("riscos"));
document.getElementById("addObservacaoBtn").addEventListener("click", () => addListItem("observacoes"));
document.getElementById("copyBtn").addEventListener("click", () => copyText(false));
document.getElementById("copyTeamsBtn").addEventListener("click", copyTeamsText);
document.getElementById("copyWhatsappBtn").addEventListener("click", () => copyText(true));
document.getElementById("saveDraftBtn").addEventListener("click", () => saveState({ manual: true }));
document.getElementById("exportDraftBtn").addEventListener("click", exportDraft);
document.getElementById("importDraftBtn").addEventListener("click", () => importDraftInput.click());
importDraftInput.addEventListener("change", event => importDraftFromFile(event.target.files[0]));
document.getElementById("clearHeaderBtn").addEventListener("click", clearHeader);
document.getElementById("clearDataBtn").addEventListener("click", clearData);
document.getElementById("clearAllBtn").addEventListener("click", clearAll);

loadState();
updatePreview();
