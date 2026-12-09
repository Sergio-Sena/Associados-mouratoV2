/**
 * Mourato & Associados — Bot de Notificação de Leads em Tempo Real
 * Notifica a Diretoria via WhatsApp Oficial (11) 97899-0034
 * e entrega o link da Ficha Cadastral com atalho de 1 clique para o cliente.
 */

export const DIRETORIA_PHONE_CLEAN = '5511978990034';
export const DIRETORIA_PHONE_FMT = '(11) 97899-0034';
export const DIRETORIA_EMAIL = 'mourato@mouratoassociados.com.br';

export const PRATICAS_MAP = {
  spread: 'Spread Bancário & Auditoria de Crédito',
  consultoria: 'Consultoria de Gestão & Governança',
  hibrido: 'Solução Integrada (Spread + Gestão)'
};

/**
 * Formata qualquer telefone celular brasileiro para o padrão internacional do WhatsApp (55 + DDD + 9 dígitos)
 */
export function formatPhoneForWhatsApp(phoneRaw) {
  if (!phoneRaw) return '';
  const digits = String(phoneRaw).replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('55') && digits.length >= 12) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  if (digits.length >= 8) {
    return `55${digits}`;
  }
  return digits;
}

/**
 * Constrói o pacote completo de notificação do lead para a Diretoria e o cliente
 */
export function buildLeadNotification(lead) {
  if (!lead) return null;

  const baseUrl = typeof window !== 'undefined' && window.location.origin 
    ? window.location.origin 
    : 'https://www.mouratoassociados.com.br';

  const leadId = lead.id || `lead-${Date.now()}`;
  const leadProtocolo = lead.protocolo || `MA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
  const leadNome = (lead.nome || 'Cliente').trim();
  const leadEmpresa = (lead.empresa || 'Empresa').trim();
  const leadCnpj = (lead.cnpj || '').trim();
  const leadCpf = (lead.cpf || '').trim();
  const leadTelefone = (lead.telefone || '').trim();
  const leadEmail = (lead.email || '').trim().toLowerCase();
  const leadPratica = PRATICAS_MAP[lead.pratica] || lead.pratica || 'Assessoria Corporativa & Rating';
  const leadContexto = (lead.contexto || '').trim();

  // 1. Link oficial exclusivo da Ficha Cadastral para este Lead
  const linkFicha = `${baseUrl}/ficha-cadastral?nome=${encodeURIComponent(leadNome)}&empresa=${encodeURIComponent(leadEmpresa)}&cnpj=${encodeURIComponent(leadCnpj)}&cpf=${encodeURIComponent(leadCpf)}&telefone=${encodeURIComponent(leadTelefone)}&email=${encodeURIComponent(leadEmail)}&leadId=${encodeURIComponent(leadId)}&protocolo=${encodeURIComponent(leadProtocolo)}&token=${encodeURIComponent(leadId)}&origem=lead_bot_notificacao`;

  // 1.1. Link privado exclusivo da Tela Suplente de Birôs (enviado pela Mica após cliente responder SIM)
  const linkBirosPrivado = `${baseUrl}/acesso-biros?protocolo=${encodeURIComponent(leadProtocolo)}&token=${encodeURIComponent(leadId)}&nome=${encodeURIComponent(leadNome)}&empresa=${encodeURIComponent(leadEmpresa)}&cnpj=${encodeURIComponent(leadCnpj)}&cpf=${encodeURIComponent(leadCpf)}&telefone=${encodeURIComponent(leadTelefone)}&email=${encodeURIComponent(leadEmail)}`;

  // 2. Telefone internacional do cliente
  const clientPhoneClean = formatPhoneForWhatsApp(leadTelefone);

  // 3. Mensagem formal pronta com protocolo que a empresa envia ao cliente após confirmar
  const msgProntaParaCliente = 
`Olá, *${leadNome}*!

A *Mourato & Associados Ltda* confirma a aprovação da sua solicitação de assessoria para a empresa *${leadEmpresa}*.

📋 *Protocolo Oficial de Atendimento:* ${leadProtocolo}

Para darmos início imediato à auditoria preliminar e análise dos birôs (Banco Central SCR, Serasa, Boa Vista e Quod), por favor preencha sua Ficha Cadastral no link oficial abaixo:

📋 *Acesse sua Ficha Cadastral:*
${linkFicha}

_Atenciosamente,_
*Mourato & Associados Ltda*
CNPJ: 38.377.738/0001-45 | Atendimento: ${DIRETORIA_PHONE_FMT}
${DIRETORIA_EMAIL} | www.mouratoassociados.com.br`;

  // 4. Mensagem imediata de confirmação com protocolo que o próprio cliente pode levar consigo
  const msgComprovanteCliente = 
`*MOURATO & ASSOCIADOS LTDA — COMPROVANTE DE PROTOCOLO*
Prezado(a) *${leadNome}*, confirmamos o registro da sua solicitação para a empresa *${leadEmpresa}*.

📋 *Protocolo Oficial:* ${leadProtocolo}
🔒 *Status:* Em análise preliminar
📅 *Data:* ${new Date().toLocaleDateString('pt-BR')}

Canal Direto: ${DIRETORIA_PHONE_FMT}
CNPJ: 38.377.738/0001-45 | www.mouratoassociados.com.br`;

  // 5. Links diretos para disparo ao cliente
  const linkDisparoClienteWhatsApp = clientPhoneClean 
    ? `https://wa.me/${clientPhoneClean}?text=${encodeURIComponent(msgProntaParaCliente)}`
    : `https://wa.me/?text=${encodeURIComponent(msgProntaParaCliente)}`;

  const linkDisparoClienteApp = clientPhoneClean 
    ? `whatsapp://send?phone=${clientPhoneClean}&text=${encodeURIComponent(msgProntaParaCliente)}`
    : `whatsapp://send?text=${encodeURIComponent(msgProntaParaCliente)}`;

  const linkDisparoClienteWeb = clientPhoneClean 
    ? `https://web.whatsapp.com/send?phone=${clientPhoneClean}&text=${encodeURIComponent(msgProntaParaCliente)}`
    : `https://web.whatsapp.com/send?text=${encodeURIComponent(msgProntaParaCliente)}`;

  const linkSalvarWhatsAppCliente = clientPhoneClean
    ? `https://wa.me/${clientPhoneClean}?text=${encodeURIComponent(msgComprovanteCliente)}`
    : `https://wa.me/?text=${encodeURIComponent(msgComprovanteCliente)}`;

  // 5.1. Mensagem de envio do CLIENTE diretamente para o Canal Direto (11 97899-0034)
  const msgClienteParaCanalDireto = 
`Olá, *Canal Direto* da Mourato & Associados Ltda!

Acabei de registrar minha solicitação no portal oficial e gostaria de confirmar o recebimento do meu protocolo:

👤 *Titular:* ${leadNome}
🏢 *Empresa:* ${leadEmpresa}
📋 *Protocolo Oficial:* ${leadProtocolo}
📱 *WhatsApp:* ${leadTelefone || 'Informado no cadastro'}
⚖️ *Prática Solicitada:* ${leadPratica}

Solicito confirmação do início da análise pericial e da Ficha Cadastral nos birôs.`;

  const linkEnviarCanalDiretoWhatsApp = `https://wa.me/${DIRETORIA_PHONE_CLEAN}?text=${encodeURIComponent(msgClienteParaCanalDireto)}`;

  // 5.2. Link seguro mobile para aprovar ou negar diretamente pelo celular
  const linkAprovacaoMobile = `${baseUrl}/?view=mica-aprovar&leadId=${encodeURIComponent(leadId)}&protocolo=${encodeURIComponent(leadProtocolo)}&nome=${encodeURIComponent(leadNome)}&empresa=${encodeURIComponent(leadEmpresa)}&telefone=${encodeURIComponent(leadTelefone)}&email=${encodeURIComponent(leadEmail)}&pratica=${encodeURIComponent(leadPratica)}&token=mrt_sec_${leadId.slice(0, 8)}`;

  // 6. Mensagem de Alerta para o WhatsApp do Canal Direto da empresa (11 97899-0034)
  const msgParaDiretoria = 
`🚨 *[MICA — NOVA SOLICITAÇÃO RECEBIDA]* 🚨

👤 *Titular:* ${leadNome}
🏢 *Empresa:* ${leadEmpresa}
📋 *Protocolo:* ${leadProtocolo}
📱 *WhatsApp Cliente:* ${leadTelefone || 'Não informado'}
✉️ *E-mail:* ${leadEmail || 'Não informado'}
⚖️ *Prática:* ${leadPratica}
${leadContexto ? `📝 *Contexto:* ${leadContexto}\n` : ''}
───────────────────────────────────
🔒 *APROVAR OU NEGAR NO CELULAR (1 TOQUE):*
👉 ${linkAprovacaoMobile}
───────────────────────────────────
_Mica • Atendimento Corporativo — Mourato & Associados Ltda_
_CNPJ: 38.377.738/0001-45 | Atendimento: ${DIRETORIA_PHONE_FMT}_`;

  // 7. Links de acionamento para o WhatsApp do Canal Direto (5511978990034)
  const urlDiretoriaUniversal = `https://wa.me/${DIRETORIA_PHONE_CLEAN}?text=${encodeURIComponent(msgParaDiretoria)}`;
  const urlDiretoriaApp = `whatsapp://send?phone=${DIRETORIA_PHONE_CLEAN}&text=${encodeURIComponent(msgParaDiretoria)}`;
  const urlDiretoriaWeb = `https://web.whatsapp.com/send?phone=${DIRETORIA_PHONE_CLEAN}&text=${encodeURIComponent(msgParaDiretoria)}`;

  return {
    leadId,
    leadProtocolo,
    leadNome,
    leadEmpresa,
    leadTelefone,
    leadEmail,
    leadPratica,
    linkFicha,
    linkBirosPrivado,
    clientPhoneClean,
    msgProntaParaCliente,
    msgComprovanteCliente,
    msgClienteParaCanalDireto,
    linkDisparoClienteWhatsApp,
    linkDisparoClienteApp,
    linkDisparoClienteWeb,
    linkSalvarWhatsAppCliente,
    linkEnviarCanalDiretoWhatsApp,
    linkAprovacaoMobile,
    msgParaDiretoria,
    urlDiretoriaUniversal,
    urlDiretoriaApp,
    urlDiretoriaWeb,
    criadoEm: new Date().toISOString()
  };
}

/**
 * Dispara o registro do lead e notifica a diretoria
 */
export function dispatchLeadNotification(lead, options = { autoOpen: false }) {
  const notification = buildLeadNotification(lead);
  if (!notification) return null;

  // Persiste no histórico de notificações do bot
  try {
    if (typeof localStorage !== 'undefined') {
      const historyRaw = localStorage.getItem('mourato_lead_bot_history');
      const history = historyRaw ? JSON.parse(historyRaw) : [];
      history.unshift(notification);
      // Mantém os últimos 50 registros
      localStorage.setItem('mourato_lead_bot_history', JSON.stringify(history.slice(0, 50)));
      localStorage.setItem('mourato_latest_lead_notification', JSON.stringify(notification));
    }
  } catch (err) {
    console.warn('Erro ao salvar histórico de notificações do bot:', err);
  }

  // Notifica componentes em tempo real via CustomEvent
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('mourato_lead_bot_notified', { detail: notification }));
    } catch (_) {}
  }

  // Se autoOpen habilitado (ex: disparado por ação explícita)
  if (options && options.autoOpen && typeof window !== 'undefined') {
    try {
      window.open(notification.urlDiretoriaUniversal, '_blank', 'noopener,noreferrer');
    } catch (_) {}
  }

  return notification;
}
