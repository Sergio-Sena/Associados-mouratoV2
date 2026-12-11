import { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, Browsers, getAggregateVotesInPollMessage } from '@whiskeysockets/baileys';
import qrcode from 'qrcode-terminal';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.MICA_PORT || 3050;
const AUTH_DIR = path.resolve(__dirname, '../auth_info_baileys');
const DATA_DIR = path.resolve(__dirname, '../mica_data');
const CACHE_FILE = path.resolve(DATA_DIR, 'notified_lead_ids.json');
const SESSIONS_FILE = path.resolve(DATA_DIR, 'mica_sessions.json');
const QUESTAO_HANDOFF_FILE = path.resolve(DATA_DIR, 'mica_questao_handoff.json');
const LOG_FILE = path.resolve(DATA_DIR, 'mica_history.log');
const ALFRED_CIO_URL = process.env.ALFRED_CIO_URL || 'http://127.0.0.1:9000';

// Número da Mica conectado (WhatsApp Business definitivo):
const MICA_OWN_PHONE = process.env.MICA_OWN_PHONE || '5511927940902';

// Número do Diretor Mourato (recebe o Dossiê e Briefing oficial):
const DIRECTOR_PHONE = '5511978990034';
const TEST_CLIENT_PHONE = '5511978990034';
const NOTIFY_TARGETS = [];

// Configuração da API AWS para monitoramento contínuo em nuvem
const AWS_LEADS_URL = 'https://0bwr64p3ie.execute-api.us-east-1.amazonaws.com/prod/leads';
const AWS_ADMIN_PWD = process.env.VITE_ADMIN_PASSWORD || 'admin2026';

let sock = null;
let currentQr = null;
let isConnected = false;
let isConnecting = false;
let reconnectAttempts = 0;
let reconnectTimer = null;
let lastDisconnectReason = '';
let isPollingAws = false;
let lastDispatches = [];
let pendingLeadsMap = new Map(); // id -> lead data
let latestPendingLead = null;
const clientStageMap = new Map(); // sender/phone -> 'TARIFA_800' | 'ENQUETE_BIROS' | 'AGUARDANDO_SENHAS' | 'DONE'
const pollMetaMap = new Map(); // pollMsgId -> { sender, senderDigits, pushName, message }
const questaoHandoffQueue = []; // Pacotes estruturados coletados pela Mica prontos para o Questão
const finalizedBirosProtocols = new Set(); // Evita disparo duplicado de finalização de birôs

// Garante diretórios separados (AUTH_DIR isolado de DATA_DIR para nunca perder histórico/cache em relogin)
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(AUTH_DIR)) fs.mkdirSync(AUTH_DIR, { recursive: true });

// Blindagem Anti-Crash 24/7: nenhum erro transitório de rede pode derrubar o processo da Mica
process.on('uncaughtException', (err) => {
  writeMicaLog(`🛡️ [ANTI-CRASH uncaughtException] ${err?.stack || err?.message || err}`);
});
process.on('unhandledRejection', (reason) => {
  writeMicaLog(`🛡️ [ANTI-CRASH unhandledRejection] ${reason?.stack || reason?.message || reason}`);
});

// Logger persistente em arquivo
function writeMicaLog(msg) {
  const ts = new Date().toISOString();
  const line = `[${ts}] ${msg}\n`;
  console.log(msg);
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch (_) {}
}

// Carrega cache de leads já notificados (migra do AUTH_DIR legado se existir)
let notifiedIds = new Set();
try {
  const legacyCache = path.resolve(AUTH_DIR, 'notified_lead_ids.json');
  const sourceCache = fs.existsSync(CACHE_FILE) ? CACHE_FILE : (fs.existsSync(legacyCache) ? legacyCache : null);
  if (sourceCache) {
    const raw = fs.readFileSync(sourceCache, 'utf8');
    const list = JSON.parse(raw);
    if (Array.isArray(list)) notifiedIds = new Set(list);
  }
} catch (_) {}

// Carrega sessões de clientes persistidas (evita perder estágio após restart do PM2)
try {
  if (fs.existsSync(SESSIONS_FILE)) {
    const savedSessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
    if (savedSessions && typeof savedSessions === 'object') {
      for (const [k, v] of Object.entries(savedSessions)) {
        clientStageMap.set(k, v);
      }
    }
  }
} catch (_) {}

// Carrega fila de handoff pronta para o Questão
try {
  if (fs.existsSync(QUESTAO_HANDOFF_FILE)) {
    const savedQueue = JSON.parse(fs.readFileSync(QUESTAO_HANDOFF_FILE, 'utf8'));
    if (Array.isArray(savedQueue)) questaoHandoffQueue.push(...savedQueue);
  }
} catch (_) {}

function saveNotifiedCache() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(Array.from(notifiedIds), null, 2), 'utf8');
  } catch (_) {}
}

function saveSessionsCache() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(Object.fromEntries(clientStageMap.entries()), null, 2), 'utf8');
  } catch (_) {}
}

function enqueueForQuestao(payload) {
  try {
    const key = payload.protocolo || payload.cnpj || payload.telefone || `pkg-${Date.now()}`;
    const idx = questaoHandoffQueue.findIndex(item => (item.protocolo && item.protocolo === payload.protocolo) || (payload.cnpj && item.cnpj === payload.cnpj));
    const entry = {
      ...payload,
      updated_at: new Date().toISOString(),
      status_questao: payload.status_questao || 'PRONTO_PARA_QUESTAO'
    };
    if (idx >= 0) {
      questaoHandoffQueue[idx] = { ...questaoHandoffQueue[idx], ...entry };
    } else {
      questaoHandoffQueue.unshift(entry);
      if (questaoHandoffQueue.length > 200) questaoHandoffQueue.pop();
    }
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(QUESTAO_HANDOFF_FILE, JSON.stringify(questaoHandoffQueue, null, 2), 'utf8');
    writeMicaLog(`📦 [HANDOFF QUESTÃO] Pacote salvo e disponível em /api/mica/questao-ready (${key})`);
  } catch (e) {
    writeMicaLog(`⚠️ [HANDOFF QUESTÃO] Falha ao salvar pacote: ${e.message}`);
  }
}

function getClientStage(sender, senderDigits) {
  if (clientStageMap.has(sender)) return clientStageMap.get(sender);
  if (senderDigits && clientStageMap.has(senderDigits)) return clientStageMap.get(senderDigits);
  const last8 = (senderDigits || '').slice(-8);
  if (last8.length === 8) {
    for (const [k, v] of clientStageMap.entries()) {
      if (k.includes(last8)) return v;
    }
  }
  return 'TARIFA_800';
}

function setClientStage(sender, senderDigits, stage) {
  if (sender) clientStageMap.set(sender, stage);
  if (senderDigits) {
    clientStageMap.set(senderDigits, stage);
    clientStageMap.set(`${senderDigits}@s.whatsapp.net`, stage);
  }
  saveSessionsCache();
}

function resetClientStageForPhone(digits) {
  const clean = (digits || '').replace(/\D/g, '');
  const last8 = clean.slice(-8);
  for (const key of Array.from(clientStageMap.keys())) {
    if ((last8 && key.includes(last8)) || key === 'default' || key.endsWith('@lid')) {
      clientStageMap.delete(key);
    }
  }
  if (clean) {
    clientStageMap.set(clean, 'TARIFA_800');
    clientStageMap.set(`${clean}@s.whatsapp.net`, 'TARIFA_800');
  }
  saveSessionsCache();
}

// Helper: envia links apenas dos birôs que faltam + aviso obrigatório de senhas
async function enviarLinksFaltantesEAvisoSenhas(sender, senderDigits, pushName, selecionados) {
  const selLower = (selecionados || []).map(s => String(s).toLowerCase());
  const temSerasa = selLower.some(s => s.includes('serasa') || s.includes('todos') || s === '1');
  const temBoaVista = selLower.some(s => s.includes('boa vista') || s.includes('boavista') || s.includes('consumidor') || s.includes('todos') || s === '2');
  const temQuod = selLower.some(s => s.includes('quod') || s.includes('todos') || s === '3');

  const faltantes = [];
  if (!temSerasa) faltantes.push('🔷 *Serasa:* https://www.serasa.com.br/');
  if (!temBoaVista) faltantes.push('🔶 *Boa Vista (Consumidor Positivo):* https://app.consumidorpositivo.com.br/inicio');
  if (!temQuod) faltantes.push('🟣 *Quod:* https://consumidor.quod.com.br/');

  setClientStage(sender, senderDigits, 'AGUARDANDO_SENHAS');
  writeMicaLog(`📋 [ENQUETE BIRÔS] ${pushName} marcou [${selecionados.join(', ')}] | Faltantes: ${faltantes.length}`);

  let msgTexto = '';
  if (faltantes.length > 0) {
    msgTexto =
`✅ *Recebido, ${pushName}!*

Para completarmos os 3 birôs oficiais, acesse e faça o seu cadastro nos portais que ainda faltam abaixo:

${faltantes.join('\n')}

🔐 *IMPORTANTE:* As *senhas de acesso* desses birôs são *necessárias para continuarmos* a auditoria pericial do seu dossiê.

Assim que finalizar o(s) cadastro(s) e estiver com as senhas em mãos, responda diretamente:
👉 *[ SIM ]* para receber a Planilha Oficial de Cadastro`;
  } else {
    msgTexto =
`✅ *Excelente, ${pushName}!* Você já possui cadastro ativo nos 3 birôs (Serasa, Boa Vista e Quod).

🔐 *IMPORTANTE:* As *senhas de acesso* dos birôs são *necessárias para continuarmos* a auditoria pericial do seu dossiê.

Você já está com as senhas em mãos para preencher a planilha?
Responda diretamente:
👉 *[ SIM ]* para receber a Planilha Oficial de Cadastro`;
  }

  await sock.sendMessage(sender, { text: msgTexto });
}

// Helper: salva automaticamente o cliente na aba "Clientes Novos" do Painel Mourato (AWS)
async function registrarClienteNovoPainelMourato(leadData) {
  try {
    await fetch(AWS_LEADS_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nome: leadData.nome || 'Cliente WhatsApp',
        empresa: leadData.empresa || 'Cadastro via Mica WhatsApp',
        telefone: leadData.telefone || '',
        email: leadData.email || 'pendente@mouratoassociados.com.br',
        cnpj: leadData.cnpj || '',
        cpf: leadData.cpf || '',
        pratica: 'cliente_novo',
        status: 'cliente_novo',
        contexto: JSON.stringify({
          protocolo: leadData.protocolo || `MA-WA-${Date.now().toString().slice(-6)}`,
          tarifa_800_aceita: true,
          senhas_confirmadas: true,
          destino_painel: 'Clientes Novos',
          origem: 'Mica WhatsApp v4.0'
        })
      })
    });
    writeMicaLog(`☁️ [PAINEL MOURATO - CLIENTES NOVOS] Cliente ${leadData.nome} salvo na nuvem com sucesso!`);
  } catch (e) {
    writeMicaLog(`⚠️ [PAINEL MOURATO] Falha ao sincronizar Cliente Novo na AWS: ${e.message}`);
  }
}

console.log('====================================================');
console.log('🤖  INICIANDO MOTOR OFICIAL DA MICA • WHATSAPP BOT 24/7');
console.log(`📱  Alerta Prioritário da Diretoria: ${DIRECTOR_PHONE}`);
console.log('☁️  Vigilância Nuvem AWS: ATIVA');
console.log('🔇  Regra de Ouro: Silêncio com o cliente até a aprovação');
console.log('====================================================');

function formatNotificationText(lead) {
  const leadNome = (lead.nome || 'Cliente').trim();
  const leadEmpresa = (lead.empresa || 'Empresa').trim();
  const leadProto = lead.protocolo || `MA-${(lead.id || Date.now()).toString().slice(0, 8).toUpperCase()}`;
  const leadTel = lead.telefone || 'Não informado';
  const leadEmail = lead.email || 'Não informado';
  const leadPratica = lead.pratica || 'Assessoria & Rating';
  const leadMsg = (lead.contexto || lead.mensagem || lead.msg || lead.observacoes || '').trim();

  const linkAprovacaoMobile = `https://www.mouratoassociados.com.br/?view=mica-aprovar&leadId=${encodeURIComponent(lead.id || '')}&protocolo=${encodeURIComponent(leadProto)}&nome=${encodeURIComponent(leadNome)}&empresa=${encodeURIComponent(leadEmpresa)}&telefone=${encodeURIComponent(leadTel)}&email=${encodeURIComponent(leadEmail)}&pratica=${encodeURIComponent(leadPratica)}&token=mrt_sec_${(lead.id || 'sec').slice(0, 8)}`;

  return (
`🚨 *[MICA — NOVA SOLICITAÇÃO RECEBIDA]* 🚨

👤 *Titular:* ${leadNome}
🏢 *Empresa:* ${leadEmpresa}
📋 *Protocolo Oficial:* ${leadProto}
📱 *WhatsApp Cliente:* ${leadTel}
✉️ *E-mail:* ${leadEmail}
⚖️ *Prática:* ${leadPratica}
💬 *Mensagem Deixada pelo Cliente:*
"${leadMsg || 'Sem mensagem adicional descrita.'}"
───────────────────────────────────
🔒 *APROVAR NO CELULAR (1 TOQUE):*
👉 ${linkAprovacaoMobile}

Ou responda esta mensagem com:
*APROVAR*
───────────────────────────────────
_Mica • Atendimento Corporativo — Mourato & Associados Ltda_
_CNPJ: 38.377.738/0001-45 | Atendimento Oficial: (11) 97899-0034_`
  );
}

// Disparo de alerta exclusivo para a Diretoria solicitando aprovação (Cliente NUNCA recebe nada aqui)
async function dispatchAlertToWhatsApp(lead, source = 'NUVEM_AWS') {
  if (!isConnected || !sock) {
    writeMicaLog(`⚠️ [${source}] Mica não conectada ao WhatsApp no momento.`);
    return false;
  }

  const messageText = formatNotificationText(lead);
  let anySuccess = false;
  const dispatchRecord = {
    leadId: lead.id,
    empresa: lead.empresa || lead.nome,
    timestamp: new Date().toISOString(),
    results: []
  };

  // Salva no mapa de pendentes para permitir aprovação via WhatsApp "APROVAR"
  if (lead.id) {
    pendingLeadsMap.set(String(lead.id), lead);
  }
  latestPendingLead = lead;

  for (const target of NOTIFY_TARGETS) {
    try {
      let resolvedJid = `${target.phone}@s.whatsapp.net`;

      try {
        const check = await sock.onWhatsApp(target.phone);
        if (Array.isArray(check) && check[0]?.exists && check[0]?.jid) {
          resolvedJid = check[0].jid;
        } else if (target.phone.startsWith('55119') && target.phone.length === 13) {
          const altPhone = target.phone.slice(0, 4) + target.phone.slice(5);
          const checkAlt = await sock.onWhatsApp(altPhone);
          if (Array.isArray(checkAlt) && checkAlt[0]?.exists && checkAlt[0]?.jid) {
            resolvedJid = checkAlt[0].jid;
          }
        }
      } catch (_) {}

      await sock.sendMessage(resolvedJid, { text: messageText });
      writeMicaLog(`✅ [${source}] Alerta entregue para ${target.label} [${resolvedJid}]!`);
      dispatchRecord.results.push({ target: target.label, jid: resolvedJid, ok: true });
      anySuccess = true;
    } catch (err) {
      writeMicaLog(`❌ [${source}] Falha ao enviar para ${target.label} (${target.phone}): ${err.message}`);
      dispatchRecord.results.push({ target: target.label, error: err.message, ok: false });
    }
  }

  // 📲 DISPARO AUTOMÁTICO PARA O WHATSAPP DO CLIENTE (Mica se apresentando e pedindo Consentimento LGPD)
  const clientRaw = lead.telefone || lead.contato || lead.celular || '';
  let clientDigits = clientRaw.replace(/\D/g, '');
  if (clientDigits.length < 10) clientDigits = TEST_CLIENT_PHONE;
  if (!clientDigits.startsWith('55')) clientDigits = '55' + clientDigits;

  const leadProto = lead.protocolo || `MA-${(lead.id || Date.now()).toString().slice(0, 8).toUpperCase()}`;

  // Atualiza lead pendente ativo com protocolo e cnpj para resposta SIM
  lead.protocolo = leadProto;
  lead.telefone = clientDigits;
  latestPendingLead = lead;
  if (lead.id) pendingLeadsMap.set(String(lead.id), lead);
  pendingLeadsMap.set(leadProto, lead);

  // CRÍTICO: Limpa qualquer estágio antigo para reiniciar na Etapa 1 (TARIFA_800)
  resetClientStageForPhone(clientDigits);

  const clientWelcomeMsg =
`Olá, *${(lead.nome || 'Cliente').trim()}*! Aqui é a *Mica*, secretária executiva da *Mourato & Associados*. 👩‍💼

Recebemos a sua solicitação para a empresa *${(lead.empresa || 'Empresa').trim()}*!
📋 *Protocolo Oficial:* ${leadProto}

Antes de iniciarmos o seu atendimento, informamos que há um custo:
💼 *Consultas Periciais e Dossiê Completo (PF/PJ):* possuem tarifa técnica padrão de *R$ 800,00 (oitocentos reais)*, paga *somente após a conclusão integral das avaliações*.

Você concorda para prosseguirmos e receber o link privado de acesso aos birôs?
Responda diretamente:
👉 *[ SIM ]* para concordar e receber o acesso privado
👉 *[ NÃO ]* para encerrar`;

  try {
    let clientJid = `${clientDigits}@s.whatsapp.net`;
    try {
      const checkCli = await sock.onWhatsApp(clientDigits);
      if (Array.isArray(checkCli) && checkCli[0]?.exists && checkCli[0]?.jid) {
        clientJid = checkCli[0].jid;
      }
    } catch (_) {}
    setClientStage(clientJid, clientDigits, 'TARIFA_800');
    await sock.sendMessage(clientJid, { text: clientWelcomeMsg });
    anySuccess = true;
    dispatchRecord.results.push({ target: clientDigits, jid: clientJid, status: 'sent_welcome' });
    writeMicaLog(`📲 [DISPARO CLIENTE AUTOMÁTICO] Boas-vindas e protocolo ${leadProto} entregues para o cliente ${clientDigits}!`);
  } catch (errCli) {
    writeMicaLog(`⚠️ Falha ao entregar para cliente ${clientDigits}: ${errCli.message}`);
  }

  lastDispatches.unshift(dispatchRecord);
  if (lastDispatches.length > 20) lastDispatches.pop();

  if (anySuccess && lead.id) {
    notifiedIds.add(lead.id);
    saveNotifiedCache();
  }

  return anySuccess;
}

// 🔐 Processa a FINALIZAÇÃO dos Birôs (importa senhas + dados iniciais e envia botão da Planilha no WhatsApp)
async function processBirosFinalizado(pacote, awsLeadId = '') {
  if (!pacote) return { ok: false, error: 'Pacote vazio' };

  const proto = String(pacote.protocolo || pacote.token || awsLeadId || `MA-${Date.now()}`).trim();
  const dedupKey = `biros_done_${proto}`;
  if (finalizedBirosProtocols.has(dedupKey) || (awsLeadId && notifiedIds.has(awsLeadId))) {
    return { ok: true, alreadyProcessed: true };
  }
  finalizedBirosProtocols.add(dedupKey);

  const nome = String(pacote.nome || 'Cliente').trim();
  const empresa = String(pacote.empresa || 'Empresa').trim();
  const cnpj = String(pacote.cnpj || '').trim();
  const cpf = String(pacote.cpf || '').trim();
  const email = String(pacote.email || '').trim();
  const creds = pacote.credenciais || {};

  let clientDigits = String(pacote.telefone || '').replace(/\D/g, '');
  if (clientDigits.length < 10) clientDigits = TEST_CLIENT_PHONE;
  if (!clientDigits.startsWith('55')) clientDigits = '55' + clientDigits;

  // 1. Persiste senhas + dados iniciais na base oficial (Database/onboarding_biros_recebidos.json)
  try {
    const dbDir = 'C:\\Teia de arranha\\Database';
    if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
    const dbFile = path.join(dbDir, 'onboarding_biros_recebidos.json');
    let existing = [];
    if (fs.existsSync(dbFile)) {
      try { existing = JSON.parse(fs.readFileSync(dbFile, 'utf8')); } catch (_) { existing = []; }
    }
    if (!Array.isArray(existing)) existing = [];
    existing.unshift({
      ...pacote,
      protocolo: proto,
      telefone: clientDigits,
      importadoPelaMicaEm: new Date().toISOString()
    });
    fs.writeFileSync(dbFile, JSON.stringify(existing.slice(0, 500), null, 2), 'utf8');
  } catch (errDb) {
    writeMicaLog(`⚠️ [BIROS FINALIZADO] Falha ao salvar JSON local: ${errDb.message}`);
  }

  // 2. Enfileira pacote completo com senhas para o Questão
  enqueueForQuestao({
    lead_id: awsLeadId || proto,
    protocolo: proto,
    nome,
    empresa,
    cnpj,
    cpf,
    telefone: clientDigits,
    email,
    credenciais_biros: creds,
    etapa_mica: 'PLANILHA_ENVIADA',
    origem: 'BIROS_PRIVADO_FINALIZADO'
  });

  // 3. Monta link oficial da Planilha de Cadastro já com dados iniciais + senhas importadas (telefone SEM 55)
  const telNacional = (clientDigits.startsWith('55') && clientDigits.length >= 12) ? clientDigits.slice(2) : clientDigits;
  const baseUrl = process.env.PUBLIC_PORTAL_URL || 'https://www.mouratoassociados.com.br';
  const qs = new URLSearchParams({
    protocolo: proto,
    token: String(pacote.token || proto),
    nome,
    empresa,
    cnpj,
    cpf,
    telefone: telNacional,
    email,
    serasa_login: creds.serasaLogin || cpf || '',
    serasa_senha: creds.serasaSenha || '',
    boavista_login: creds.boaVistaLogin || cpf || '',
    boavista_senha: creds.boaVistaSenha || '',
    quod_login: creds.quodLogin || '',
    quod_senha: creds.quodSenha || ''
  });
  const linkPlanilha = `${baseUrl}/ficha-cadastral?${qs.toString()}`;

  // 4. Finaliza o atendimento enviando o botão/link da Planilha no WhatsApp do cliente
  let clientSent = false;
  if (isConnected && sock) {
    try {
      let clientJid = `${clientDigits}@s.whatsapp.net`;
      try {
        const checkCli = await sock.onWhatsApp(clientDigits);
        if (Array.isArray(checkCli) && checkCli[0]?.exists && checkCli[0]?.jid) {
          clientJid = checkCli[0].jid;
        }
      } catch (_) {}

      setClientStage(clientJid, clientDigits, 'AGUARDANDO_PLANILHA');

      const msgFinalizacaoCliente =
`✅ *Recebemos seus acessos dos birôs com sucesso, ${nome}!*

📋 *Protocolo Oficial:* ${proto}
🏢 *Empresa:* ${empresa}
🔐 *Status:* Dados iniciais e credenciais (*Serasa e Boa Vista*) já importados automaticamente para a sua planilha!

Para concluir o seu cadastro, clique no botão abaixo e preencha a sua *Planilha Oficial de Cadastro*:

👉 *[ PREENCHER PLANILHA DE CADASTRO ]*
${linkPlanilha}

_Aguardo o envio da planilha para finalizar seu atendimento — Mica | Mourato & Associados Ltda_`;

      await sock.sendMessage(clientJid, { text: msgFinalizacaoCliente });
      clientSent = true;
      writeMicaLog(`🎉 [BIROS FINALIZADO -> PLANILHA ENVIADA] Link da Planilha entregue no WhatsApp de ${clientDigits} (${proto}). Aguardando preenchimento da planilha.`);
    } catch (errCli) {
      writeMicaLog(`⚠️ [BIROS FINALIZADO] Falha ao enviar planilha para cliente ${clientDigits}: ${errCli.message}`);
    }
  }

  if (awsLeadId) {
    notifiedIds.add(awsLeadId);
    saveNotifiedCache();
  }

  return { ok: true, clientSent, linkPlanilha, protocolo: proto };
}

// ☁️ Monitoramento contínuo da nuvem AWS em tempo real (vigilância a cada 4 segundos)
async function pollAwsLeadsQueue() {
  if (isPollingAws) return;
  isPollingAws = true;

  try {
    const res = await fetch(AWS_LEADS_URL, {
      headers: { 'x-admin-password': AWS_ADMIN_PWD },
      signal: AbortSignal.timeout ? AbortSignal.timeout(6000) : undefined
    });

    if (res.ok) {
      const leads = await res.json();
      if (Array.isArray(leads) && leads.length > 0) {
        for (const lead of leads) {
          const leadId = lead.id;
          if (leadId && !notifiedIds.has(leadId) && lead.status !== 'aprovado') {
            if (!isConnected || !sock) {
              // Não marca como notificado enquanto WhatsApp estiver offline; reprocessa assim que reconectar!
              continue;
            }

            // Anti-eco: ignora eventos simples de aceite LGPD/clique
            if (lead.tipo === 'autorizacao_biros_lgpd' || lead.tipo === 'acesso_portal_biro') {
              notifiedIds.add(leadId);
              saveNotifiedCache();
              continue;
            }

            // Detecta PLANILHA CONCLUÍDA vinda da AWS (pratica === 'onboarding_ficha') -> Salva em Novo Cliente e Finaliza Atendimento!
            if (lead.pratica === 'onboarding_ficha') {
              let fichaMeta = {};
              try { fichaMeta = typeof lead.contexto === 'string' ? JSON.parse(lead.contexto) : (lead.contexto || {}); } catch (_) {}
              const fProto = fichaMeta.protocolo || lead.protocolo || `MA-${String(leadId).slice(0, 8).toUpperCase()}`;
              const fNome = (lead.nome || 'Cliente').trim();
              const fEmpresa = (lead.empresa || 'Empresa').trim();
              let fTel = String(lead.telefone || '').replace(/\D/g, '');
              if (fTel.length >= 10 && !fTel.startsWith('55')) fTel = '55' + fTel;

              // 1. Salva oficialmente na base de Novos Clientes da Teia
              try {
                saveApprovedLeadToTeia({
                  id: leadId,
                  nome: fNome,
                  empresa: fEmpresa,
                  cnpj: fichaMeta.cnpj || lead.cnpj || '',
                  cpf: fichaMeta.cpf || lead.cpf || '',
                  telefone: fTel,
                  email: lead.email || '',
                  protocolo: fProto
                }, 'https://www.mouratoassociados.com.br/ficha-cadastral');
              } catch (_) {}

              // 2. Finaliza atendimento no WhatsApp do cliente
              if (fTel.length >= 12) {
                try {
                  let cliJid = `${fTel}@s.whatsapp.net`;
                  const chk = await sock.onWhatsApp(fTel).catch(() => null);
                  if (Array.isArray(chk) && chk[0]?.exists && chk[0]?.jid) cliJid = chk[0].jid;
                  setClientStage(cliJid, fTel, 'DONE');
                  await sock.sendMessage(cliJid, {
                    text:
`🎉 *Cadastro concluído com sucesso, ${fNome}!*

📋 *Protocolo:* ${fProto}
🏢 *Empresa:* ${fEmpresa}
✅ Sua planilha e documentos foram recebidos e salvos na nossa base oficial.

Nossa equipe pericial já iniciou a análise completa do seu dossiê. Em breve retornaremos com o diagnóstico!
_Mica — Mourato & Associados Ltda_`
                  });
                } catch (_) {}
              }

              // 3. Notifica a Diretoria (apenas se telefone do cliente for diferente do Diretor, evitando duplicar em teste)
              if (DIRECTOR_PHONE && fTel !== DIRECTOR_PHONE) {
                try {
                  let dirJid = `${DIRECTOR_PHONE}@s.whatsapp.net`;
                  const chkD = await sock.onWhatsApp(DIRECTOR_PHONE).catch(() => null);
                  if (Array.isArray(chkD) && chkD[0]?.exists && chkD[0]?.jid) dirJid = chkD[0].jid;
                  await sock.sendMessage(dirJid, {
                    text: `📋 *[MICA — NOVO CLIENTE SALVO]*\n\n👤 *Cliente:* ${fNome}\n🏢 *Empresa:* ${fEmpresa}\n📋 *Protocolo:* ${fProto}\n✅ Planilha completa recebida e gravada na base oficial!`
                  });
                } catch (_) {}
              }

              writeMicaLog(`🎉 [PLANILHA RECEBIDA DA AWS] Novo cliente "${fEmpresa}" (${fProto}) salvo e atendimento finalizado!`);
              notifiedIds.add(leadId);
              saveNotifiedCache();
              continue;
            }

            // Detecta FINALIZAÇÃO DOS BIRÔS vinda da AWS ([BIROS_FINALIZADO]{...})
            const rawCtxStr = typeof lead.contexto === 'string' ? lead.contexto : '';
            if (lead.tipo === 'biros_senhas_finalizado' || lead.status === 'biros_finalizado' || rawCtxStr.startsWith('[BIROS_FINALIZADO]')) {
              let pacoteParsed = {
                protocolo: lead.protocolo || `MA-${String(leadId).slice(0, 8).toUpperCase()}`,
                nome: lead.nome,
                empresa: lead.empresa,
                cnpj: lead.cnpj || '',
                cpf: lead.cpf || '',
                telefone: lead.telefone,
                email: lead.email,
                credenciais: {}
              };
              if (rawCtxStr.startsWith('[BIROS_FINALIZADO]')) {
                try {
                  const parsed = JSON.parse(rawCtxStr.slice('[BIROS_FINALIZADO]'.length));
                  pacoteParsed = { ...pacoteParsed, ...parsed };
                } catch (_) {}
              }
              writeMicaLog(`🔐 [VIGIA AWS] Finalização de birôs detectada para "${pacoteParsed.empresa || pacoteParsed.nome}" (${leadId})`);
              await processBirosFinalizado(pacoteParsed, leadId);
              continue;
            }

            writeMicaLog(`🔔 [VIGIA AWS] Nova solicitação detectada: "${lead.empresa || lead.nome}" (${leadId})`);

            // ⚡ GATILHO PRÓPRIO DO AGENTE QUESTÃO: NOVO CLIENTE DETECTADO NA NUVEM!
            const rawContext = typeof lead.contexto === 'string' ? lead.contexto : JSON.stringify(lead.contexto || {});
            const cnpjMatch = rawContext.match(/\d{14}/) || (lead.empresa && lead.empresa.match(/\d{14}/)) || (lead.cnpj && lead.cnpj.replace(/\D/g, '').match(/^\d{14}$/));
            const cnpjToScan = cnpjMatch ? cnpjMatch[0] : '';

            enqueueForQuestao({
              lead_id: leadId,
              protocolo: lead.protocolo || `MA-${String(leadId).slice(0, 8).toUpperCase()}`,
              nome: lead.nome || 'Cliente',
              empresa: lead.empresa || '',
              cnpj: cnpjToScan,
              telefone: lead.telefone || '',
              email: lead.email || '',
              etapa_mica: 'CONSENT',
              origem: 'VIGIA_AWS'
            });

            if (cnpjToScan && cnpjToScan.length === 14) {
              writeMicaLog(`⚡ [GATILHO QUESTÃO 4.0] Disparando investigação pericial automática para CNPJ: ${cnpjToScan}...`);
              try {
                fetch(`${ALFRED_CIO_URL}/api/pipeline/process`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    cnpj: cnpjToScan,
                    telefone: lead.telefone || '',
                    email: lead.email || '',
                    nome_contato: lead.nome || lead.empresa || 'Cliente',
                    simular_consentimento_imediato: true
                  })
                }).then(r => r.json()).then(qRes => {
                  writeMicaLog(`✅ [QUESTÃO CONCLUÍDO NOVO CLIENTE] ${qRes.empresa} | Score: ${qRes.score_viabilidade}/100 | Parecer: ${qRes.recomendacao_alfred}`);
                }).catch(errQ => {
                  writeMicaLog(`ℹ️ [GATILHO QUESTÃO] Motor remoto/local aguardando coleta via /api/mica/questao-ready (${errQ.message})`);
                });
              } catch (_) {}
            }

            await dispatchAlertToWhatsApp(lead, 'VIGIA_AWS');
          }
        }
      }
    }
  } catch (_) {
    // Erros transitórios de rede ignorados silenciosamente
  } finally {
    isPollingAws = false;
  }
}

// -------------------------------------------------------------
// FUNÇÃO DE OURO: APROVAÇÃO E ABERTURA DE CONVERSA COM O CLIENTE
// -------------------------------------------------------------
async function approveAndSendFichaToClient(lead, customLinkFicha = '') {
  if (!lead) return { ok: false, error: 'Lead não especificado' };

  const leadNome = (lead.nome || 'Cliente').trim();
  const leadEmpresa = (lead.empresa || 'Empresa').trim();
  const leadProto = lead.protocolo || `MA-${(lead.id || Date.now()).toString().slice(0, 8).toUpperCase()}`;
  const leadTel = (lead.telefone || '').replace(/\D/g, '');
  const leadEmail = (lead.email || '').toLowerCase().trim();
  const leadId = lead.id || `lead-${Date.now()}`;

  const baseUrl = 'https://www.mouratoassociados.com.br';
  const leadToken = lead.token || leadId;
  const shortLinkFicha = `${baseUrl}/ficha-cadastral?token=${encodeURIComponent(leadToken)}&id=${encodeURIComponent(leadId)}`;
  const linkFicha = customLinkFicha || shortLinkFicha;

  writeMicaLog(`⚡ [APROVAÇÃO] Processando liberação de Ficha para ${leadNome} (${leadEmpresa})...`);

  // Mensagem oficial institucional para o cliente (enviada pelo WhatsApp conectado da empresa 11 97899-0034)
  const msgCliente = 
`Prezado(a) *${leadNome}* (${leadEmpresa}),

Sua solicitação de assessoria foi formalmente *aprovada pela diretoria da Mourato & Associados*.

Para preencher sua Ficha Cadastral Blindada, acesse o link oficial abaixo:

👉 *[ CLIQUE AQUI PARA PREENCHER SUA FICHA ]*
${shortLinkFicha}

📋 *Protocolo Oficial:* ${leadProto}
🔒 *Sigilo Pericial:* Seus dados e relatórios são protegidos por criptografia de ponta a ponta e estrito sigilo pericial.

Permanecemos à sua inteira disposição.

Atenciosamente,
*Mica • Diretoria Executiva*
*Mourato & Associados Ltda*
Canal Oficial: (11) 97899-0034`;

  let clientSent = false;
  let targetClientJid = '';

  if (isConnected && sock && leadTel && leadTel.length >= 8) {
    let clientDigits = leadTel;
    if (!clientDigits.startsWith('55')) clientDigits = '55' + clientDigits;
    targetClientJid = `${clientDigits}@s.whatsapp.net`;

    try {
      const check = await sock.onWhatsApp(clientDigits);
      if (Array.isArray(check) && check[0]?.exists && check[0]?.jid) {
        targetClientJid = check[0].jid;
      }
    } catch (_) {}

    try {
      await sock.sendMessage(targetClientJid, { text: msgCliente });
      writeMicaLog(`✅ [APROVAÇÃO] Mensagem com Ficha Cadastral entregue com sucesso para o cliente ${leadNome} [${targetClientJid}]!`);
      clientSent = true;
    } catch (err) {
      writeMicaLog(`❌ [APROVAÇÃO] Falha ao enviar para cliente ${targetClientJid}: ${err.message}`);
    }
  }

  // Notifica confirmação de volta para a Diretoria (DIRECTOR_PHONE)
  const directorConfirmation = clientSent
    ? `✅ *[MICA — SOLICITAÇÃO APROVADA]*\n\nA solicitação de *${leadNome}* (${leadEmpresa}) foi aprovada com sucesso!\nO link oficial da ficha cadastral já foi enviado para o WhatsApp do cliente (+${leadTel}).\n\n📋 *Protocolo:* ${leadProto}`
    : `⚠️ *[MICA — SOLICITAÇÃO APROVADA]*\n\nA solicitação de *${leadNome}* (${leadEmpresa}) foi aprovada no sistema, porém não foi possível disparar mensagem automática para o WhatsApp (+${leadTel}).\nLink da Ficha:\n👉 ${linkFicha}`;

  try {
    let dirJid = `${DIRECTOR_PHONE}@s.whatsapp.net`;
    try {
      const checkDir = await sock.onWhatsApp(DIRECTOR_PHONE);
      if (Array.isArray(checkDir) && checkDir[0]?.exists && checkDir[0]?.jid) {
        dirJid = checkDir[0].jid;
      }
    } catch (_) {}
    await sock.sendMessage(dirJid, { text: directorConfirmation });
  } catch (_) {}

  // Atualiza banco oficial da Teia de Aranha com par ordenado PJ + PF
  try {
    saveApprovedLeadToTeia(lead, linkFicha);
  } catch (errDb) {
    writeMicaLog(`⚠️ Falha ao salvar no banco Teia: ${errDb.message}`);
  }

  return { ok: true, clientSent, clientJid: targetClientJid, linkFicha };
}

// Helper para salvar o par ordenado (PJ e PF) na base oficial
function saveApprovedLeadToTeia(lead, linkFicha) {
  const dirs = ['C:\\Teia de arranha\\Database', path.resolve(__dirname, '../../ClientesPF/data')];
  const leadId = String(lead.id || Date.now());
  const leadNome = (lead.nome || 'Cliente').trim().toUpperCase();
  const leadEmpresa = (lead.empresa || '').trim().toUpperCase();
  const leadTel = (lead.telefone || '').trim();
  const leadEmail = (lead.email || '').toLowerCase().trim();
  const leadProto = lead.protocolo || `MA-${Date.now()}`;
  const leadDoc = (lead.documento || lead.cpf || lead.cnpj || '').trim();

  const fichaRecord = {
    id_alias: lead.id_alias || `lead-${leadId.slice(0, 8)}`,
    id: `cli-lead-${leadId}`,
    lead_id: leadId,
    nome_completo: leadNome,
    cpf_raw: leadDoc.replace(/\D/g, ''),
    cpf_formatado: leadDoc,
    rg: '',
    orgao_expedidor: 'SSP/SP',
    nascimento: '',
    profissao: 'Sócio-Administrador',
    estado_civil: '',
    nacionalidade: 'Brasileira',
    nome_mae: '',
    nome_pai: '',
    email_principal: leadEmail,
    email_secundario: '',
    telefone_principal: leadTel,
    telefones_adicionais: [],
    endereco_principal: 'São Paulo - SP',
    endereco_secundario: '',
    cep: '',
    tipo_perfil: leadEmpresa ? 'Híbrido' : 'PF',
    empresa_solicitada: leadEmpresa,
    empresas_vinculadas: leadEmpresa ? [
      {
        razao_social: leadEmpresa,
        cnpj_formatado: '',
        qualificacao: 'Sócio-Administrador'
      }
    ] : [],
    protocolo: leadProto,
    pratica: lead.pratica || 'Assessoria & Rating',
    origem: 'Mica • Portal Oficial',
    rating_geral: 'Em Auditoria Pericial (Aguardando DRE/Balanço)',
    observacoes: `Lead aprovado pela diretoria. Link da ficha: ${linkFicha}`,
    created_at: new Date().toLocaleDateString('pt-BR') + ' ' + new Date().toLocaleTimeString('pt-BR'),
    updated_at: new Date().toISOString(),
    scores: []
  };

  dirs.forEach(d => {
    if (fs.existsSync(d)) {
      const fPath = path.join(d, 'fichas_cadastrais_db.json');
      if (fs.existsSync(fPath)) {
        try {
          const list = JSON.parse(fs.readFileSync(fPath, 'utf8'));
          const idx = list.findIndex(f => f.lead_id === leadId || f.id === `cli-lead-${leadId}` || (leadEmail && f.email_principal === leadEmail));
          if (idx >= 0) {
            list[idx] = { ...list[idx], ...fichaRecord };
          } else {
            list.push(fichaRecord);
          }
          fs.writeFileSync(fPath, JSON.stringify(list, null, 2), 'utf8');
        } catch (_) {}
      }
    }
  });

  // Executa sync do Teia para gerar os cartões PJ e PF
  try {
    const syncScript = path.resolve(__dirname, 'sync_from_teia.mjs');
    if (fs.existsSync(syncScript)) {
      import(`file://${syncScript}`).catch(() => {});
    }
  } catch (_) {}
}

const msgStore = new Map();
const processedMsgIds = new Set(); // Deduplicação estrita: impede que a mesma mensagem avance 2+ etapas
const lastSenderReplyTs = new Map(); // Anti-bounce (1.5s por remetente)

function scheduleReconnect(delayMs) {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectToWhatsApp();
  }, delayMs);
}

async function connectToWhatsApp() {
  if (isConnecting) {
    writeMicaLog('⏳ [MICA] Conexão já em andamento — ignorando chamada duplicada.');
    return;
  }
  isConnecting = true;
  let saveCreds = null;

  try {
    if (!fs.existsSync(AUTH_DIR)) {
      fs.mkdirSync(AUTH_DIR, { recursive: true });
    }

    const authState = await useMultiFileAuthState(AUTH_DIR);
    const state = authState.state;
    saveCreds = authState.saveCreds;
    let version;
    try {
      const latest = await fetchLatestBaileysVersion();
      version = latest?.version;
      writeMicaLog(`📡 [MICA] Versão WhatsApp Web sincronizada: ${Array.isArray(version) ? version.join('.') : 'padrão'}`);
    } catch (_) {}

    sock = makeWASocket({
      auth: state,
      ...(version ? { version } : {}),
      printQRInTerminal: false,
      browser: Browsers.ubuntu('Chrome'),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      generateHighQualityLinkPreview: false,
      markOnlineOnConnect: false,
      keepAliveIntervalMs: 25000,
      connectTimeoutMs: 60000,
      defaultQueryTimeoutMs: 60000,
      retryRequestDelayMs: 2000,
      getMessage: async (key) => {
        return msgStore.get(key.id)?.message || undefined;
      }
    });
  } catch (initErr) {
    isConnecting = false;
    reconnectAttempts += 1;
    const waitMs = Math.min(45000, 3000 * Math.pow(2, Math.min(reconnectAttempts - 1, 4)));
    writeMicaLog(`❌ [MICA] Erro ao iniciar socket Baileys: ${initErr.message}. Tentando novamente em ${Math.round(waitMs / 1000)}s...`);
    scheduleReconnect(waitMs);
    return;
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      currentQr = qr;
      isConnecting = false;
      console.log('\n📱 [MICA QR CODE] ESCANEIE COM O WHATSAPP PARA AUTORIZAR A MICA:');
      qrcode.generate(qr, { small: true });
      console.log('💡 Ou acesse pelo navegador: http://localhost:' + PORT + '/qrcode\n');
    }

    if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const reasonMsg = lastDisconnect?.error?.message || `statusCode=${statusCode || 'Desconhecido'}`;
      lastDisconnectReason = `${reasonMsg} (code=${statusCode || 'N/A'})`;
      isConnected = false;
      isConnecting = false;
      writeMicaLog(`⚠️ Conexão da Mica fechada. Motivo: ${lastDisconnectReason}`);

      if (statusCode === DisconnectReason.loggedOut) {
        reconnectAttempts = 0;
        writeMicaLog('❌ Sessão deslogada pelo WhatsApp (401). Limpando APENAS auth_info_baileys (mica_data preservado) e gerando novo QR Code...');
        try {
          fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        } catch (_) {}
        scheduleReconnect(2000);
      } else if (statusCode === DisconnectReason.restartRequired) {
        reconnectAttempts = 0;
        writeMicaLog('🔄 Restart normal solicitado pelo WhatsApp (515 pós-pareamento). Reconectando em 1.5s...');
        scheduleReconnect(1500);
      } else if (statusCode === DisconnectReason.connectionReplaced) {
        reconnectAttempts += 1;
        writeMicaLog('⚠️ Conflito de sessão (440 connectionReplaced): outra instância conectou no mesmo número! Aguardando 30s antes de reconectar.');
        scheduleReconnect(30000);
      } else {
        reconnectAttempts += 1;
        const waitMs = Math.min(45000, 3000 * Math.pow(2, Math.min(reconnectAttempts - 1, 4)));
        writeMicaLog(`🔄 Reconectando Mica automaticamente em ${Math.round(waitMs / 1000)}s (tentativa #${reconnectAttempts}, credenciais preservadas)...`);
        scheduleReconnect(waitMs);
      }
    } else if (connection === 'open') {
      isConnected = true;
      isConnecting = false;
      reconnectAttempts = 0;
      lastDisconnectReason = '';
      currentQr = null;
      writeMicaLog('✅ [MICA CONECTADA COM SUCESSO AO WHATSAPP 24/7!]');
      writeMicaLog(`🚀 Alerta para a Diretoria: ${DIRECTOR_PHONE}`);
      
      // Inicia verificação imediata dos leads pendentes na nuvem
      pollAwsLeadsQueue();
    }
  });

  sock.ev.on('creds.update', saveCreds);

  // Escuta votos na Enquete Nativa do WhatsApp (caixas clicáveis dos birôs de crédito)
  sock.ev.on('messages.update', async (updates) => {
    for (const { key, update } of updates) {
      if (!update?.pollUpdates || !key?.id) continue;
      const meta = pollMetaMap.get(key.id);
      if (!meta) continue;
      try {
        const votes = getAggregateVotesInPollMessage({
          message: meta.message,
          pollUpdates: update.pollUpdates,
        });
        const marcados = votes.filter(v => Array.isArray(v.voters) && v.voters.length > 0).map(v => v.name);
        if (marcados.length > 0 && getClientStage(meta.sender, meta.senderDigits) === 'ENQUETE_BIROS') {
          await enviarLinksFaltantesEAvisoSenhas(meta.sender, meta.senderDigits, meta.pushName, marcados);
        }
      } catch (errPoll) {
        writeMicaLog(`⚠️ [ENQUETE POLL] Erro ao decodificar voto: ${errPoll.message}`);
      }
    }
  });

  // Escuta mensagens recebidas no WhatsApp da Mica (somente tempo real notify + deduplicação anti-pulo de etapa)
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return; // Ignora replays históricos (append) que faziam pular etapas

    for (const msg of messages) {
      const msgId = msg.key?.id;
      if (msgId) {
        if (processedMsgIds.has(msgId)) continue; // Nunca processar o mesmo ID duas vezes
        processedMsgIds.add(msgId);
        if (processedMsgIds.size > 1000) {
          const oldest = processedMsgIds.values().next().value;
          processedMsgIds.delete(oldest);
        }
        msgStore.set(msgId, msg);
        if (msgStore.size > 200) {
          const firstKey = msgStore.keys().next().value;
          msgStore.delete(firstKey);
        }
      }

      if (msg.key?.fromMe) continue;

      // Ignora mensagens antigas (> 2 min) entregues após reconexão
      const msgTsSec = Number(msg.messageTimestamp || 0);
      if (msgTsSec > 0 && (Date.now() / 1000 - msgTsSec) > 120) continue;

      const sender = msg.key?.remoteJid || '';
      const altJid = msg.key?.remoteJidAlt || msg.key?.participantAlt || '';

      // Ignora grupos e broadcast
      if (!sender || sender.includes('@g.us') || sender === 'status@broadcast') continue;

      const raw = msg.message?.ephemeralMessage?.message ||
                  msg.message?.viewOnceMessage?.message ||
                  msg.message?.viewOnceMessageV2?.message ||
                  msg.message;
      if (!raw) continue;

      const text = (
        raw.conversation ||
        raw.extendedTextMessage?.text ||
        raw.imageMessage?.caption ||
        raw.documentMessage?.caption ||
        raw.buttonsResponseMessage?.selectedButtonId ||
        raw.templateButtonReplyMessage?.selectedId ||
        ''
      ).trim();

      const pushName = (msg.pushName || '').trim() || 'Cliente';
      // Prioriza remoteJidAlt (telefone real) quando remoteJid vier como @lid no Baileys v7
      const phoneSource = (altJid && altJid.includes('@s.whatsapp.net')) ? altJid : sender;
      const senderDigits = phoneSource.replace(/\D/g, '');

      // Anti-bounce de 1.5s para evitar avanço duplo em rajada
      const nowMs = Date.now();
      const bounceKey = senderDigits || sender;
      if (nowMs - (lastSenderReplyTs.get(bounceKey) || 0) < 1500) continue;
      lastSenderReplyTs.set(bounceKey, nowMs);

      writeMicaLog(`📩 Mensagem recebida [type=${type}] de ${pushName} (${sender}${altJid ? ' / alt=' + altJid : ''}): "${text}"`);
      if (!text) continue;

      // 1. COMANDOS VINDOS DA DIRETORIA AUTORIZADA (APROVAR, STATUS ou RESET)
      const cleanCmd = text.trim().toUpperCase();
      const isDirectorCmd = (cleanCmd.startsWith('APROVAR') || cleanCmd === 'STATUS' || cleanCmd === 'RESET' || cleanCmd === 'REINICIAR') && 
                            Boolean(DIRECTOR_PHONE && DIRECTOR_PHONE.length >= 8 && (sender.includes(DIRECTOR_PHONE.slice(-8)) || senderDigits.includes(DIRECTOR_PHONE.slice(-8))));
      if (isDirectorCmd) {
        if (cleanCmd.startsWith('APROVAR')) {
          writeMicaLog('⚡ [COMANDO EXECUTIVO DA DIRETORIA] Autorização confirmada via WhatsApp!');
          
          const parts = text.trim().split(/\s+/);
          let targetLead = null;
          if (parts.length > 1 && pendingLeadsMap.has(parts[1])) {
            targetLead = pendingLeadsMap.get(parts[1]);
          } else {
            targetLead = latestPendingLead;
          }

          if (targetLead) {
            await approveAndSendFichaToClient(targetLead);
          } else {
            await sock.sendMessage(sender, {
              text: '⚠️ *[MICA]* Não encontrei nenhuma solicitação pendente recente para aprovar. Envie "APROVAR <ID>" ou aguarde novo lead.'
            });
          }
        } else if (cleanCmd === 'RESET' || cleanCmd === 'REINICIAR') {
          resetClientStageForPhone(senderDigits || DIRECTOR_PHONE);
          await sock.sendMessage(sender, {
            text: '🔄 *[MICA]* Estágio de atendimento reiniciado para *CONSENT* (Etapa 0). Pronto para novo teste!'
          });
        } else if (cleanCmd === 'STATUS') {
          await sock.sendMessage(sender, {
            text: `🤖 *[MICA STATUS 24/7 — v3.0]*\n\n🟢 Conectada: Sim\n☁️ Vigilância Nuvem AWS: Ativa\n📱 Diretor Mourato: ${DIRECTOR_PHONE}\n📋 Leads Notificados: ${notifiedIds.size}\n📦 Pacotes Prontos p/ Questão: ${questaoHandoffQueue.length}`
          });
        }
        continue;
      }

      // 2. EXTRAÇÃO AUTOMÁTICA DE DADOS REAIS (CNPJ / CPF / E-MAIL) PARA O QUESTÃO
      const digitsOnly = text.replace(/\D/g, '');
      const foundCnpj = (text.match(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/) || [])[0]?.replace(/\D/g, '') || (digitsOnly.length === 14 ? digitsOnly : '');
      const foundCpf = (!foundCnpj && (text.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/) || [])[0]?.replace(/\D/g, '')) || (digitsOnly.length === 11 ? digitsOnly : '');
      const foundEmail = (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || '';
      if (foundCnpj || foundCpf || foundEmail) {
        if (latestPendingLead) {
          if (foundCnpj) latestPendingLead.cnpj = foundCnpj;
          if (foundCpf) latestPendingLead.cpf = foundCpf;
          if (foundEmail) latestPendingLead.email = foundEmail;
        }
        enqueueForQuestao({
          protocolo: latestPendingLead?.protocolo || `MA-WA-${senderDigits.slice(-6)}`,
          nome: pushName || latestPendingLead?.nome || 'Cliente',
          empresa: latestPendingLead?.empresa || '',
          cnpj: foundCnpj || (latestPendingLead?.cnpj || '').replace(/\D/g, ''),
          cpf: foundCpf || (latestPendingLead?.cpf || '').replace(/\D/g, ''),
          email: foundEmail || latestPendingLead?.email || '',
          telefone: senderDigits,
          etapa_mica: getClientStage(sender, senderDigits),
          origem: 'WHATSAPP_COLETA_DIRETA'
        });
      }

      // 3. MENSAGEM VINDA DE CLIENTE / TERCEIRO (MODELO FINAL MICA v4.0 — 4 ETAPAS):
      const cleanClientText = text.trim().toUpperCase();
      let currentStage = getClientStage(sender, senderDigits);

      writeMicaLog(`📩 [ETAPA CLIENTE: ${currentStage}] ${pushName} (${sender}): "${text}"`);

      const isSim = /^(SIM|S|YES|OK|AUTORIZO|CONFIRMO|CONCORDO|CADASTRADO|CONCLUIDO|CONCLUÍDO|PRONTO|TENHO|JA TENHO|JÁ TENHO)$/i.test(cleanClientText) || cleanClientText.startsWith('SIM');
      const isNao = /^(NAO|NÃO|N|NO|RECUSO|CANCELAR)$/i.test(cleanClientText) || cleanClientText.startsWith('NÃO') || cleanClientText.startsWith('NAO');

      // ETAPA 1: TARIFA PADRÃO DE R$ 800,00 (SIM ou NÃO) -> ENVIA LINK PRIVADO /acesso-biros (TELA SUPLENTE LGPD)
      if (currentStage === 'TARIFA_800' || currentStage === 'CONSENT' || currentStage === 'TAXA_DOSSIE') {
        if (isSim) {
          setClientStage(sender, senderDigits, 'AGUARDANDO_BIROS_PRIVADO');

          // Localiza o lead correspondente ao telefone do cliente
          let matchedLead = null;
          for (const item of pendingLeadsMap.values()) {
            const itemTel = String(item?.telefone || '').replace(/\D/g, '');
            if (itemTel && senderDigits && (itemTel.endsWith(senderDigits.slice(-8)) || senderDigits.endsWith(itemTel.slice(-8)))) {
              matchedLead = item;
              break;
            }
          }
          if (!matchedLead) matchedLead = latestPendingLead || {};

          const leadProto = matchedLead.protocolo || `MA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
          const leadToken = matchedLead.id || leadProto;
          const leadNome = (matchedLead.nome || pushName || 'Cliente').trim();
          const leadEmpresa = (matchedLead.empresa || '').trim();
          const rawCtxLead = String(matchedLead.contexto || '');
          const cnpjFromCtx = (rawCtxLead.match(/\[CNPJ:(\d{14})\]/) || [])[1] || '';
          const cpfFromCtx = (rawCtxLead.match(/\[CPF:(\d{11})\]/) || [])[1] || '';
          const leadCnpj = String(matchedLead.cnpj || cnpjFromCtx || '').trim();
          const leadCpf = String(matchedLead.cpf || cpfFromCtx || '').trim();
          const leadEmail = (matchedLead.email || '').trim();
          const rawLeadTel = String(matchedLead.telefone || senderDigits || '').replace(/\D/g, '');
          const leadTel = (rawLeadTel.startsWith('55') && rawLeadTel.length >= 12) ? rawLeadTel.slice(2) : rawLeadTel;

          const baseUrl = process.env.PUBLIC_PORTAL_URL || 'https://www.mouratoassociados.com.br';
          const qs = new URLSearchParams({
            protocolo: leadProto,
            token: String(leadToken),
            nome: leadNome,
            empresa: leadEmpresa,
            cnpj: leadCnpj,
            cpf: leadCpf,
            telefone: leadTel,
            email: leadEmail
          });
          const linkBirosPrivado = `${baseUrl}/acesso-biros?${qs.toString()}`;

          writeMicaLog(`✅ [TARIFA R$ 800 ACEITA] ${pushName} concordou! Enviando link privado /acesso-biros (${leadProto}).`);

          await sock.sendMessage(sender, {
            text:
`Perfeito, *${leadNome}*! Acordo confirmado com sucesso. ✅

📋 *Protocolo Oficial:* ${leadProto}

Para darmos andamento imediato à sua análise de crédito, acesse o seu *Ambiente Privado de Birôs* no link exclusivo abaixo:

🔐 *Link Privado (Uso Exclusivo):*
${linkBirosPrivado}

📌 *Como funciona (2 passos rápidos):*
1️⃣ Ao abrir, confirme a *Autorização LGPD* no pop-up (seus dados já estão preenchidos pelo protocolo).
2️⃣ O painel seguro será liberado com os acessos oficiais (*Serasa, Boa Vista, Quod e Banco Central*).

Qualquer dúvida, estou à disposição aqui no WhatsApp!
_Mica — Mourato & Associados Ltda_`
          });
          continue;
        } else if (isNao) {
          await sock.sendMessage(sender, {
            text: 'Compreendemos perfeitamente. Seu protocolo foi encerrado sem nenhum custo ou compromisso. A *Mourato & Associados* permanece à disposição!'
          });
          continue;
        } else {
          await sock.sendMessage(sender, {
            text: `💼 As consultas periciais e o dossiê completo possuem tarifa padrão de *R$ 800,00* (paga somente após a conclusão das avaliações).\n\nVocê concorda para prosseguirmos?\n👉 *[ SIM ]* para concordar e receber o acesso privado aos birôs\n👉 *[ NÃO ]* para encerrar`
          });
          continue;
        }
      }

      // ETAPA 2: RESPOSTA DO QUESTIONÁRIO DOS BIRÔS (POR ENQUETE OU TEXTO) -> LINKS FALTANTES + AVISO DE SENHAS
      if (currentStage === 'ENQUETE_BIROS') {
        const lowerTxt = text.toLowerCase();
        const marcadosTexto = [];
        if (lowerTxt.includes('todos') || lowerTxt.includes('os 3') || lowerTxt.includes('os tres') || lowerTxt.includes('os três')) {
          marcadosTexto.push('Serasa', 'Boa Vista (Consumidor Positivo)', 'Quod');
        } else {
          if (lowerTxt.includes('serasa') || /\b1\b/.test(lowerTxt)) marcadosTexto.push('Serasa');
          if (lowerTxt.includes('boa vista') || lowerTxt.includes('boavista') || lowerTxt.includes('consumidor') || /\b2\b/.test(lowerTxt)) marcadosTexto.push('Boa Vista (Consumidor Positivo)');
          if (lowerTxt.includes('quod') || /\b3\b/.test(lowerTxt)) marcadosTexto.push('Quod');
          if (lowerTxt.includes('nenhum') || isNao || /\b4\b/.test(lowerTxt)) marcadosTexto.push('Nenhum');
        }

        if (marcadosTexto.length > 0) {
          await enviarLinksFaltantesEAvisoSenhas(sender, senderDigits, pushName, marcadosTexto);
          continue;
        } else {
          await sock.sendMessage(sender, {
            text: `Por favor, marque as caixas na enquete acima ou responda quais birôs você já possui cadastro (*Serasa*, *Boa Vista*, *Quod*, *Todos* ou *Nenhum*).`
          });
          continue;
        }
      }

      // ETAPA 3: CONFIRMAÇÃO DAS SENHAS -> ENVIO DA PLANILHA OFICIAL (CPF + CNPJ OBRIGATÓRIOS) + AGRADECIMENTO + SALVAR CLIENTES NOVOS
      if (currentStage === 'AGUARDANDO_SENHAS' || currentStage === 'SERASA' || currentStage === 'BOAVISTA' || currentStage === 'QUOD' || currentStage === 'PLANILHA') {
        if (isSim) {
          setClientStage(sender, senderDigits, 'DONE');
          writeMicaLog(`🎉 [SENHAS CONFIRMADAS] ${pushName} confirmou que já possui as senhas! Enviando Planilha Oficial e salvando em Clientes Novos.`);

          const currentLead = latestPendingLead || {};
          const proto = currentLead.protocolo || `MA-WA-${senderDigits.slice(-6)}`;
          const cnpjToProcess = (currentLead.cnpj || '').replace(/\D/g, '');
          const cpfToProcess = (currentLead.cpf || '').replace(/\D/g, '');
          const planilhaLink = `https://www.mouratoassociados.com.br/cadastro?nome=${encodeURIComponent(pushName || currentLead.nome || '')}&telefone=${encodeURIComponent(senderDigits || '')}${cnpjToProcess ? `&cnpj=${cnpjToProcess}` : ''}`;

          const msgPlanilhaFinal =
`✅ *Perfeito, ${pushName}!*

Segue o link da nossa *Planilha Oficial de Cadastro* para você preencher seus dados e informar as senhas dos birôs:

👉 *[ ACESSAR PLANILHA OFICIAL ]*
${planilhaLink}

⚠️ *Obrigatório na Planilha:* Informe um *CPF válido* e um *CNPJ válido* (os campos são validados automaticamente pela Receita Federal).

🤝 *Agradecimento:*
A *Mourato & Associados* agradece imensamente a sua confiança! Assim que concluir a planilha, seu dossiê entra automaticamente na nossa esteira pericial (Painel Mourato — Clientes Novos). Tenha um excelente dia!`;

          await sock.sendMessage(sender, { text: msgPlanilhaFinal });

          // Salva automaticamente em Painel Mourato (Clientes Novos) + Fila do Questão
          await registrarClienteNovoPainelMourato({
            protocolo: proto,
            nome: pushName || currentLead.nome || 'Cliente',
            empresa: currentLead.empresa || '',
            cnpj: cnpjToProcess,
            cpf: cpfToProcess,
            telefone: senderDigits || currentLead.telefone || '',
            email: currentLead.email || ''
          });

          enqueueForQuestao({
            protocolo: proto,
            nome: pushName || currentLead.nome || 'Cliente',
            empresa: currentLead.empresa || '',
            cnpj: cnpjToProcess.length === 14 ? cnpjToProcess : '',
            cpf: cpfToProcess.length === 11 ? cpfToProcess : '',
            telefone: senderDigits || currentLead.telefone || '',
            email: currentLead.email || '',
            tarifa_800_aceita: true,
            senhas_confirmadas: true,
            destino_painel: 'Clientes Novos',
            etapa_mica: 'DONE',
            status_questao: cnpjToProcess.length === 14 ? 'PRONTO_INVESTIGACAO_75_25' : 'AGUARDANDO_CNPJ_PLANILHA',
            origem: 'MICA_V4_CLIENTES_NOVOS'
          });
          continue;
        } else {
          await sock.sendMessage(sender, {
            text: `Assim que concluir os cadastros nos birôs e estiver com as *senhas de acesso em mãos*, responda *[ SIM ]* aqui para receber o link da Planilha Oficial de Cadastro!`
          });
          continue;
        }
      }

      // FLUXO CONCLUÍDO:
      if (currentStage === 'DONE') {
        await sock.sendMessage(sender, {
          text: `Prezado(a) *${pushName}*, sua planilha oficial já foi enviada e seu cadastro está registrado em *Clientes Novos* na *Mourato & Associados*!\n\nCaso precise do link novamente:\n👉 https://www.mouratoassociados.com.br/cadastro`
        });
        continue;
      }
    }
  });
}

// Servidor HTTP interno da Mica
const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    return res.end();
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Status da Mica
  if (url.pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      online: true,
      version: '4.0.0-FINAL',
      whatsappConnected: isConnected,
      isConnecting,
      hasQrPending: Boolean(currentQr),
      reconnectAttempts,
      lastDisconnectReason: lastDisconnectReason || null,
      uptimeSeconds: Math.round(process.uptime()),
      directorPhone: DIRECTOR_PHONE,
      awsQueueWatcher: true,
      notifiedLeadsCount: notifiedIds.size,
      pendingCount: pendingLeadsMap.size,
      questaoReadyCount: questaoHandoffQueue.length,
      recentDispatches: lastDispatches.slice(0, 5)
    }, null, 2));
  }

  // Endpoint Oficial: Pacotes coletados pela Mica prontos para o Agente Questão puxar
  if (url.pathname === '/api/mica/questao-ready' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({
      ok: true,
      total: questaoHandoffQueue.length,
      items: questaoHandoffQueue
    }, null, 2));
  }

  // Endpoint Oficial: Resetar estágio de um telefone para CONSENT (útil para testes e reatendimentos)
  if (url.pathname === '/api/mica/reset-stage' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', chunk => { bodyRaw += chunk; });
    req.on('end', () => {
      try {
        const { telefone } = JSON.parse(bodyRaw || '{}');
        resetClientStageForPhone(telefone || DIRECTOR_PHONE);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, stage: 'CONSENT', telefone: telefone || DIRECTOR_PHONE }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // Visualizar QR Code no navegador
  if (url.pathname === '/qrcode') {
    if (isConnected) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`
        <div style="font-family: sans-serif; text-align: center; padding: 50px; background: #0B0F19; color: #fff;">
          <h2 style="color: #10B981;">✅ MICA CONECTADA E OPERACIONAL 24/7!</h2>
          <p>Alertas direcionados para a Diretoria: <strong style="color: #C5A869;">${DIRECTOR_PHONE}</strong></p>
          <p style="color: #94A3B8;">Vigilância da nuvem AWS ativa a cada 4s.</p>
        </div>
      `);
    }

    if (currentQr) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`
        <div style="font-family: sans-serif; text-align: center; padding: 40px; background: #0B0F19; color: #fff;">
          <h2 style="color: #C5A869;">📱 ESCANEIE COM SEU WHATSAPP PARA AUTORIZAR A MICA</h2>
          <p style="color: #94A3B8;">WhatsApp > Aparelhos Conectados > Conectar Aparelho</p>
          <div id="qrcode" style="display: inline-block; padding: 20px; background: #fff; border-radius: 12px; margin-top: 20px;"></div>
          <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
          <script>
            new QRCode(document.getElementById("qrcode"), { text: "${currentQr}", width: 256, height: 256 });
            setTimeout(() => window.location.reload(), 15000);
          </script>
        </div>
      `);
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<p>Gerando QR Code... Aguarde alguns segundos e recarregue a página.</p>');
  }

  // Endpoint Oficial: Recebe finalização dos Birôs (Login/Senha Serasa, Boa Vista, Quod) e dispara botão da Planilha no WhatsApp
  if (url.pathname === '/api/mica/biros-finalizado' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', chunk => { bodyRaw += chunk; });
    req.on('end', async () => {
      try {
        const pacote = JSON.parse(bodyRaw || '{}');
        const result = await processBirosFinalizado(pacote, '');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // Endpoint Oficial: Ficha Cadastral preenchida e concluída pelo cliente
  if (url.pathname === '/api/mica/ficha-completed' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', chunk => { bodyRaw += chunk; });
    req.on('end', async () => {
      try {
        const data = JSON.parse(bodyRaw || '{}');
        const nome = (data.nome || 'Cliente').trim();
        const empresa = (data.empresa || '').trim();
        const protocolo = data.protocolo || 'MA-OFICIAL';
        const telefone = (data.telefone || '').trim();
        const email = (data.email || '').trim();

        writeMicaLog(`🎉 [FICHA CONCLUÍDA] Cadastro concluído por ${nome} (${empresa}) Protocolo ${protocolo}`);

        // Rotina de envio oficial: 0034 para 2275 avisando que o cadastro foi concluído
        const alertaConclusao = 
`📋 *[MICA — CADASTRO CONCLUÍDO]* 📋

👤 *Titular:* ${nome}
🏢 *Empresa:* ${empresa || 'Não informada'}
📋 *Protocolo:* ${protocolo}
📱 *WhatsApp:* ${telefone || 'Não informado'}
✉️ *E-mail:* ${email || 'Não informado'}
───────────────────────────────────
✅ Ficha cadastral transmitida pelo cliente!
Par ordenado PJ e PF integrado à esteira pericial.
A equipe humana e a Teia já podem iniciar a análise dos birôs.
───────────────────────────────────
_Mica • Atendimento Corporativo — Mourato & Associados_`;

        let ok = false;
        if (isConnected && sock && DIRECTOR_PHONE) {
          try {
            let dirJid = `${DIRECTOR_PHONE}@s.whatsapp.net`;
            try {
              const checkDir = await sock.onWhatsApp(DIRECTOR_PHONE);
              if (Array.isArray(checkDir) && checkDir[0]?.exists && checkDir[0]?.jid) {
                dirJid = checkDir[0].jid;
              }
            } catch (_) {}
            await sock.sendMessage(dirJid, { text: alertaConclusao });
            writeMicaLog(`🔔 [AVISO DIRETORIA] Alerta de cadastro concluído entregue para ${DIRECTOR_PHONE}!`);
            ok = true;
          } catch (errSend) {
            writeMicaLog(`⚠️ Falha ao avisar diretoria: ${errSend.message}`);
          }
        }

        // Sem disparo repetido ao cliente após a planilha (fluxo já encerrado na entrega do link da planilha)
        let clientDigits = (telefone || '').replace(/\D/g, '');
        if (clientDigits.length < 10) clientDigits = TEST_CLIENT_PHONE;
        if (!clientDigits.startsWith('55')) clientDigits = '55' + clientDigits;
        writeMicaLog(`✅ [FICHA CONCLUÍDA] Fluxo do cliente ${clientDigits} finalizado sem mensagens extras.`);

        // Armazena no estado ativo para responder ao consentimento SIM via WhatsApp (Zero CNPJ inventado)
        const cnpjReal = String(data.cnpj || data.payload?.empresa?.cnpj || '').replace(/\D/g, '');
        const cpfReal = String(data.cpf || data.payload?.titular?.cpf || '').replace(/\D/g, '');
        const leadObj = {
          nome,
          empresa,
          protocolo,
          telefone: clientDigits,
          email,
          cnpj: cnpjReal.length === 14 ? cnpjReal : '',
          cpf: cpfReal.length === 11 ? cpfReal : '',
          data_criacao: new Date().toISOString()
        };
        latestPendingLead = leadObj;
        pendingLeadsMap.set(protocolo, leadObj);
        resetClientStageForPhone(clientDigits);
        enqueueForQuestao({
          ...leadObj,
          etapa_mica: 'CONSENT',
          status_questao: leadObj.cnpj ? 'PRONTO_INVESTIGACAO_75_25' : 'AGUARDANDO_CNPJ',
          origem: 'FICHA_WEB_CONCLUIDA'
        });

        // Atualiza banco oficial da Teia
        try {
          saveApprovedLeadToTeia({
            nome,
            empresa,
            protocolo,
            telefone,
            email,
            documento: data.payload?.documento || data.payload?.titular?.cpf || ''
          }, '');
        } catch (_) {}

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, sent: ok }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // Endpoint Oficial: Aprovação de Lead disparada pelo Painel / Modal Web
  if (url.pathname === '/api/mica/approve-lead' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', chunk => { bodyRaw += chunk; });
    req.on('end', async () => {
      try {
        const { lead, linkFicha } = JSON.parse(bodyRaw || '{}');
        const result = await approveAndSendFichaToClient(lead, linkFicha);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  // Disparo manual de alerta para novo lead
  if (url.pathname === '/api/mica/notify-lead' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', chunk => { bodyRaw += chunk; });
    req.on('end', async () => {
      try {
        const lead = JSON.parse(bodyRaw || '{}');
        const ok = await dispatchAlertToWhatsApp(lead, 'WEBHOOK_LOCAL');
        res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Rota não encontrada.');
});

// Inicia o servidor HTTP e conecta ao WhatsApp
server.listen(PORT, () => {
  console.log(`🚀 Servidor HTTP da Mica v3.0-24x7 ativo em: http://localhost:${PORT}`);
  connectToWhatsApp();

  // Inicia o loop de vigilância na AWS a cada 4 segundos
  setInterval(pollAwsLeadsQueue, 4000);

  // Watchdog 24/7: garante reconexão automática se a sessão cair silenciosamente sem disparar evento close
  setInterval(() => {
    if (!isConnected && !isConnecting && !currentQr && !reconnectTimer) {
      writeMicaLog('🩺 [WATCHDOG 24/7] Sessão WhatsApp desconectada sem reconexão agendada — disparando reconexão automática...');
      connectToWhatsApp();
    }
  }, 60000);
});

// Encerramento limpo (evita socket zumbi 440 ao reiniciar no PM2)
function gracefulShutdown(signal) {
  writeMicaLog(`🛑 [MICA] Sinal ${signal} recebido. Encerrando socket e HTTP com segurança...`);
  try { if (reconnectTimer) clearTimeout(reconnectTimer); } catch (_) {}
  try { sock?.end?.(undefined); } catch (_) {}
  try { server.close(() => process.exit(0)); } catch (_) { process.exit(0); }
  setTimeout(() => process.exit(0), 3000);
}
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
