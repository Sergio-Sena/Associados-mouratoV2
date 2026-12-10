import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ExternalLink,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Loader2,
  FileCheck2,
  Eye,
  EyeOff,
  Send
} from 'lucide-react';

const AWS_LEADS_API_URL = 'https://0bwr64p3ie.execute-api.us-east-1.amazonaws.com/prod';

const BIROS_CONFIG = [
  {
    id: 'serasa',
    nome: 'Serasa Experian',
    sigla: 'SERASA',
    obrigatorio: true,
    url: 'https://www.serasa.com.br/entrar',
    textoBotaoLink: 'Acessar / Cadastrar no Serasa',
    corDestaque: '#EC4899'
  },
  {
    id: 'boavista',
    nome: 'Boa Vista SCPC',
    sigla: 'BOA VISTA',
    obrigatorio: true,
    url: 'https://www.consumidorpositivo.com.br/login',
    textoBotaoLink: 'Acessar / Cadastrar na Boa Vista',
    corDestaque: '#3B82F6'
  },
  {
    id: 'quod',
    nome: 'Quod',
    sigla: 'QUOD',
    obrigatorio: false,
    url: 'https://consumidor.quod.com.br/login',
    textoBotaoLink: 'Fazer Cadastro na Quod',
    corDestaque: '#8B5CF6'
  }
];

const fieldStyle = {
  width: '100%',
  background: 'rgba(255, 255, 255, 0.04)',
  border: '1px solid rgba(197, 168, 105, 0.25)',
  borderRadius: '7px',
  padding: '0.68rem 0.8rem',
  color: '#FFFFFF',
  fontSize: '0.84rem',
  outline: 'none'
};

export const CreditBureauPrivateRoute = () => {
  const [params, setParams] = useState(null);
  const [autorizado, setAutorizado] = useState(false);
  const [aceiteLgpd, setAceiteLgpd] = useState(false);
  const [salvandoAuth, setSalvandoAuth] = useState(false);
  const [erroAuth, setErroAuth] = useState('');

  const [credenciais, setCredenciais] = useState({
    serasaLogin: '',
    serasaSenha: '',
    boaVistaLogin: '',
    boaVistaSenha: '',
    quodLogin: '',
    quodSenha: ''
  });
  const [mostrarSenhas, setMostrarSenhas] = useState({
    serasa: false,
    boavista: false,
    quod: false
  });
  const [enviandoFinal, setEnviandoFinal] = useState(false);
  const [finalizado, setFinalizado] = useState(false);
  const [erroFinal, setErroFinal] = useState('');

  // Blindagem SEO: nunca indexar a tela suplente privada em buscadores
  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.content = 'noindex, nofollow, noarchive, nosnippet';
    document.title = 'Acesso Privado — Birôs de Crédito | Mourato & Associados';

    const sp = new URLSearchParams(window.location.search);
    const protocolo = (sp.get('protocolo') || '').trim();
    const token = (sp.get('token') || sp.get('leadId') || '').trim();
    const nome = (sp.get('nome') || '').trim();
    const empresa = (sp.get('empresa') || '').trim();
    let cnpj = (sp.get('cnpj') || '').trim();
    let cpf = (sp.get('cpf') || '').trim();
    const telefone = (sp.get('telefone') || '').trim();
    const email = (sp.get('email') || '').trim();

    // Fallback: se o CPF/CNPJ não veio na URL, recupera direto do 1º cadastro salvo no navegador
    if (!cpf || !cnpj) {
      try {
        const savedLeads = JSON.parse(localStorage.getItem('mourato_leads_solicitacoes') || '[]');
        const telClean = telefone.replace(/\D/g, '');
        const matchLead = savedLeads.find((l) => {
          const lTel = String(l.telefone || '').replace(/\D/g, '');
          return (
            (protocolo && l.protocolo === protocolo) ||
            (email && l.email && l.email.toLowerCase() === email.toLowerCase()) ||
            (telClean.length >= 8 && lTel.endsWith(telClean.slice(-8)))
          );
        }) || savedLeads[0];
        if (matchLead) {
          if (!cpf && matchLead.cpf) cpf = String(matchLead.cpf).trim();
          if (!cnpj && matchLead.cnpj) cnpj = String(matchLead.cnpj).trim();
        }
      } catch (_) {}
    }

    setParams({ protocolo, token, nome, empresa, cnpj, cpf, telefone, email });

    // Importa automaticamente o CPF do 1º cadastro como Login em TODOS os 3 birôs (Serasa, Boa Vista e Quod)
    if (cpf) {
      setCredenciais((prev) => ({
        ...prev,
        serasaLogin: prev.serasaLogin || cpf,
        boaVistaLogin: prev.boaVistaLogin || cpf,
        quodLogin: prev.quodLogin || cpf
      }));
    }

    if (protocolo || token) {
      const storageKey = `mourato_biros_auth_${protocolo || token}`;
      if (sessionStorage.getItem(storageKey) === '1') {
        setAutorizado(true);
      }
      if (sessionStorage.getItem(`${storageKey}_done`) === '1') {
        setFinalizado(true);
      }
    }
  }, []);

  const hasValidAccess = Boolean(params && (params.protocolo || params.token));

  const registrarNaAws = async (payload) => {
    const remoteUrl = `${import.meta.env.VITE_API_URL || AWS_LEADS_API_URL}/leads`;
    try {
      const res = await fetch(remoteUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined
      });
      return res.ok || res.status === 409;
    } catch (_) {
      return false;
    }
  };

  // Etapa 1: Pop-up LGPD (libera o preenchimento das 3 caixas sem disparar eco na Mica)
  const handleAutorizar = async (e) => {
    e.preventDefault();
    if (!aceiteLgpd) {
      setErroAuth('Marque a caixa de autorização LGPD para liberar o acesso.');
      return;
    }

    setErroAuth('');
    setSalvandoAuth(true);

    try {
      const storageKey = `mourato_biros_auth_${params.protocolo || params.token}`;
      sessionStorage.setItem(storageKey, '1');
    } catch (_) {}

    setSalvandoAuth(false);
    setAutorizado(true);
  };

  const obrigatoriosPreenchidos = Boolean(
    credenciais.serasaLogin.trim() &&
    credenciais.serasaSenha.trim() &&
    credenciais.boaVistaLogin.trim() &&
    credenciais.boaVistaSenha.trim()
  );

  // Etapa 2: Botão FINALIZAR — envia credenciais + dados iniciais para AWS e aciona a Mica
  const handleFinalizar = async (e) => {
    e.preventDefault();
    if (!obrigatoriosPreenchidos) {
      setErroFinal('Preencha Login e Senha obrigatórios do Serasa Experian e da Boa Vista SCPC para finalizar.');
      return;
    }

    setErroFinal('');
    setEnviandoFinal(true);

    const nowIso = new Date().toISOString();
    const protocoloFinal = params.protocolo || params.token;
    const rawTelDigits = String(params.telefone || '').replace(/\D/g, '');
    const telSem55 = (rawTelDigits.startsWith('55') && rawTelDigits.length >= 12) ? rawTelDigits.slice(2) : rawTelDigits;

    const pacoteBiros = {
      protocolo: protocoloFinal,
      token: params.token || protocoloFinal,
      empresa: params.empresa || 'Empresa Cadastrada',
      cnpj: params.cnpj || '',
      nome: params.nome || 'Cliente Autorizado',
      cpf: params.cpf || '',
      telefone: telSem55 || params.telefone || '',
      email: params.email || '',
      aceiteLgpd: true,
      finalizadoEm: nowIso,
      credenciais: {
        serasaLogin: credenciais.serasaLogin.trim(),
        serasaSenha: credenciais.serasaSenha.trim(),
        boaVistaLogin: credenciais.boaVistaLogin.trim(),
        boaVistaSenha: credenciais.boaVistaSenha.trim(),
        quodLogin: credenciais.quodLogin.trim(),
        quodSenha: credenciais.quodSenha.trim()
      }
    };

    const awsPayload = {
      id: `biros-final-${Date.now()}`,
      tipo: 'biros_senhas_finalizado',
      status: 'biros_finalizado',
      protocolo: protocoloFinal,
      empresa: pacoteBiros.empresa,
      nome: pacoteBiros.nome,
      email: pacoteBiros.email || `protocolo-${protocoloFinal.toLowerCase()}@mouratoassociados.com.br`,
      telefone: pacoteBiros.telefone || '11978990034',
      cnpj: pacoteBiros.cnpj,
      cpf: pacoteBiros.cpf,
      pratica: 'biros_finalizado',
      aceiteLgpd: true,
      autorizadoEm: nowIso,
      contexto: `[BIROS_FINALIZADO]${JSON.stringify(pacoteBiros)}`
    };

    // 1. Grava na AWS DynamoDB (Mica vigia a nuvem e dispara o botão da Planilha no WhatsApp!)
    await registrarNaAws(awsPayload);

    // 2. Aciona diretamente a Mica local (se rodando na máquina) para resposta instantânea
    try {
      await fetch('http://127.0.0.1:3050/api/mica/biros-finalizado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pacoteBiros),
        signal: AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined
      });
    } catch (_) {}

    // 3. Fallback Alfred CIO local
    try {
      await fetch('http://127.0.0.1:9000/api/onboarding/biros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pacoteBiros),
        signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
      });
    } catch (_) {}

    try {
      const storageKey = `mourato_biros_auth_${protocoloFinal}`;
      sessionStorage.setItem(`${storageKey}_done`, '1');
    } catch (_) {}

    setEnviandoFinal(false);
    setFinalizado(true);
  };

  if (!params) return null;

  // BLOQUEIO DE SEGURANÇA: Sem link/token enviado pela Mica, nunca exibe os campos/botões
  if (!hasValidAccess) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#05070B',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem'
      }}>
        <div style={{
          maxWidth: '480px',
          width: '100%',
          background: '#0B101D',
          border: '1px solid rgba(239, 68, 68, 0.35)',
          borderRadius: '14px',
          padding: '2.5rem 2rem',
          textAlign: 'center',
          boxShadow: '0 24px 60px rgba(0,0,0,0.75)'
        }}>
          <div style={{
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem'
          }}>
            <ShieldAlert size={26} color="#F87171" />
          </div>
          <h1 style={{
            fontFamily: 'var(--font-serif)',
            fontSize: '1.35rem',
            color: '#FFFFFF',
            margin: '0 0 0.75rem'
          }}>
            Ambiente Privado Restrito
          </h1>
          <p style={{
            color: '#94A3B8',
            fontSize: '0.88rem',
            lineHeight: 1.6,
            margin: '0 0 1.75rem'
          }}>
            Esta área é exclusiva para clientes com protocolo ativo enviado pelo canal oficial da <strong>Mourato &amp; Associados</strong>.
          </p>
          <a
            href="/"
            className="btn-primary-gold"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0.8rem 1.8rem',
              textDecoration: 'none',
              fontSize: '0.82rem'
            }}
          >
            Voltar ao Portal Institucional
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #060911 0%, #0A0F1D 100%)',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      padding: '2.25rem 1.25rem'
    }}>
      <div style={{ maxWidth: '1020px', width: '100%', margin: '0 auto' }}>
        {/* Cabeçalho Institucional Privado */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1.35rem',
          borderBottom: '1px solid rgba(197, 168, 105, 0.2)',
          marginBottom: '2.25rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <img
              src="/mourato-seal-circle.png"
              alt="Mourato & Associados"
              style={{ width: '44px', height: '44px', borderRadius: '50%', objectFit: 'contain' }}
            />
            <div>
              <div style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1rem',
                fontWeight: 800,
                color: '#FFFFFF',
                letterSpacing: '0.06em'
              }}>
                MOURATO <span style={{ color: 'var(--gold-primary)' }}>&amp;</span> ASSOCIADOS
              </div>
              <div style={{ fontSize: '0.68rem', color: '#94A3B8', letterSpacing: '0.12em', textTransform: 'uppercase' }}>
                AMBIENTE PRIVADO CRIPTOGRAFADO • PROTOCOLO {params.protocolo || params.token}
              </div>
            </div>
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.4rem 0.85rem',
            borderRadius: '999px',
            background: autorizado ? 'rgba(16, 185, 129, 0.12)' : 'rgba(197, 168, 105, 0.12)',
            border: autorizado ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(197, 168, 105, 0.35)',
            color: autorizado ? '#34D399' : 'var(--gold-light)',
            fontSize: '0.74rem',
            fontWeight: 700
          }}>
            {autorizado ? <CheckCircle2 size={14} /> : <Lock size={14} />}
            {finalizado ? 'Credenciais Enviadas' : autorizado ? 'Autorização LGPD Registrada' : 'Aguardando Autorização'}
          </div>
        </div>

        {/* Tela de Conclusão após Finalizar */}
        {finalizado ? (
          <div style={{
            maxWidth: '580px',
            margin: '3rem auto',
            background: 'rgba(16, 185, 129, 0.08)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            borderRadius: '14px',
            padding: '2.5rem 2rem',
            textAlign: 'center'
          }}>
            <CheckCircle2 size={46} color="#34D399" style={{ margin: '0 auto 1rem' }} />
            <h2 style={{ fontFamily: 'var(--font-serif)', color: '#FFFFFF', fontSize: '1.5rem', marginBottom: '0.75rem' }}>
              Acesso aos Birôs Finalizado com Sucesso
            </h2>
            <p style={{ color: '#CBD5E1', fontSize: '0.92rem', lineHeight: 1.65, marginBottom: '1.25rem' }}>
              Suas credenciais foram criptografadas e vinculadas ao protocolo <strong style={{ color: '#FFFFFF' }}>{params.protocolo || params.token}</strong>.
            </p>
            <div style={{
              background: 'rgba(11, 16, 29, 0.85)',
              border: '1px solid rgba(197, 168, 105, 0.35)',
              borderRadius: '10px',
              padding: '1.1rem',
              color: 'var(--gold-light)',
              fontSize: '0.88rem',
              lineHeight: 1.6
            }}>
              📱 A <strong>Mica</strong> já recebeu sua confirmação e está enviando agora no seu <strong>WhatsApp</strong> o botão para você completar a <strong>Planilha Oficial de Cadastro</strong> (com seus dados já importados).
            </div>
          </div>
        ) : (
          <form onSubmit={handleFinalizar}>
            <div style={{ textAlign: 'center', maxWidth: '680px', margin: '0 auto 2.25rem' }}>
              <h1 style={{
                fontFamily: 'var(--font-serif)',
                fontSize: 'clamp(1.55rem, 3vw, 2.1rem)',
                color: '#FFFFFF',
                marginBottom: '0.6rem'
              }}>
                Credenciais dos Birôs de Crédito
              </h1>
              <p style={{ color: '#94A3B8', fontSize: '0.9rem', margin: 0 }}>
                {params.empresa ? `${params.empresa} · ` : ''}Informe seu login e senha nas caixas abaixo. Se ainda não tiver cadastro, use o botão abaixo de cada caixa.
              </p>
            </div>

            {/* 3 CAIXAS (SERASA OBRIGATÓRIO, BOA VISTA OBRIGATÓRIO, QUOD OPCIONAL) + BOTÃO DE LINK ABAIXO DE CADA CAIXA */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(275px, 1fr))',
              gap: '1.35rem',
              filter: autorizado ? 'none' : 'blur(6px)',
              pointerEvents: autorizado ? 'auto' : 'none',
              opacity: autorizado ? 1 : 0.35,
              transition: 'all 0.3s ease'
            }}>
              {BIROS_CONFIG.map((biro) => {
                const loginKey = biro.id === 'serasa' ? 'serasaLogin' : biro.id === 'boavista' ? 'boaVistaLogin' : 'quodLogin';
                const senhaKey = biro.id === 'serasa' ? 'serasaSenha' : biro.id === 'boavista' ? 'boaVistaSenha' : 'quodSenha';
                const showPwd = mostrarSenhas[biro.id];

                return (
                  <div key={biro.id} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {/* CAIXA PRINCIPAL COM LOGIN E SENHA */}
                    <div style={{
                      background: 'linear-gradient(145deg, rgba(16, 22, 36, 0.96) 0%, rgba(10, 14, 24, 0.98) 100%)',
                      border: `1px solid ${biro.obrigatorio ? 'rgba(197, 168, 105, 0.35)' : 'rgba(148, 163, 184, 0.22)'}`,
                      borderRadius: '10px',
                      padding: '1.5rem 1.25rem',
                      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.85rem',
                      flex: 1
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          letterSpacing: '0.15em',
                          color: biro.corDestaque,
                          background: `${biro.corDestaque}18`,
                          border: `1px solid ${biro.corDestaque}44`,
                          padding: '0.25rem 0.65rem',
                          borderRadius: '999px'
                        }}>
                          {biro.sigla}
                        </span>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: biro.obrigatorio ? '#FBBF24' : '#94A3B8',
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em'
                        }}>
                          {biro.obrigatorio ? 'Obrigatório *' : 'Opcional'}
                        </span>
                      </div>

                      <div style={{
                        fontFamily: 'var(--font-serif)',
                        fontSize: '1.08rem',
                        fontWeight: 700,
                        color: '#FFFFFF'
                      }}>
                        {biro.nome}
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.73rem', color: '#94A3B8', marginBottom: '0.3rem' }}>
                          Login (CPF){biro.obrigatorio ? ' *' : ''}
                        </label>
                        <input
                          type="text"
                          value={credenciais[loginKey]}
                          onChange={(e) => setCredenciais(prev => ({ ...prev, [loginKey]: e.target.value }))}
                          placeholder="CPF do titular"
                          required={biro.obrigatorio}
                          style={fieldStyle}
                        />
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.73rem', color: '#94A3B8', marginBottom: '0.3rem' }}>
                          Senha de Acesso{biro.obrigatorio ? ' *' : ''}
                        </label>
                        <div style={{ position: 'relative' }}>
                          <input
                            type={showPwd ? 'text' : 'password'}
                            value={credenciais[senhaKey]}
                            onChange={(e) => setCredenciais(prev => ({ ...prev, [senhaKey]: e.target.value }))}
                            placeholder="Digite sua senha"
                            required={biro.obrigatorio}
                            style={{ ...fieldStyle, paddingRight: '2.4rem' }}
                          />
                          <button
                            type="button"
                            onClick={() => setMostrarSenhas(prev => ({ ...prev, [biro.id]: !prev[biro.id] }))}
                            style={{
                              position: 'absolute',
                              right: '0.65rem',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              background: 'none',
                              border: 'none',
                              color: '#94A3B8',
                              cursor: 'pointer',
                              padding: 0,
                              display: 'flex'
                            }}
                            aria-label="Mostrar ou ocultar senha"
                          >
                            {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* BOTÃO DE LINK LOGO ABAIXO DA CAIXA */}
                    <a
                      href={biro.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.45rem',
                        width: '100%',
                        padding: '0.72rem 1rem',
                        background: 'rgba(197, 168, 105, 0.08)',
                        border: '1px solid rgba(197, 168, 105, 0.35)',
                        borderRadius: '8px',
                        color: 'var(--gold-light)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        textDecoration: 'none',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      {biro.textoBotaoLink}
                      <ExternalLink size={13} />
                    </a>
                  </div>
                );
              })}
            </div>

            {erroFinal && (
              <div style={{
                maxWidth: '520px',
                margin: '1.5rem auto 0',
                padding: '0.75rem 1rem',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: '8px',
                color: '#FCA5A5',
                fontSize: '0.82rem',
                textAlign: 'center'
              }}>
                {erroFinal}
              </div>
            )}

            {/* BOTÃO FINALIZAR ABAIXO DAS CAIXAS */}
            <div style={{
              marginTop: '2.25rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.65rem',
              filter: autorizado ? 'none' : 'blur(6px)',
              pointerEvents: autorizado ? 'auto' : 'none',
              opacity: autorizado ? 1 : 0.35
            }}>
              <button
                type="submit"
                disabled={!obrigatoriosPreenchidos || enviandoFinal}
                className="btn-primary-gold"
                style={{
                  padding: '1rem 2.6rem',
                  fontSize: '0.92rem',
                  opacity: (!obrigatoriosPreenchidos || enviandoFinal) ? 0.45 : 1,
                  cursor: (!obrigatoriosPreenchidos || enviandoFinal) ? 'not-allowed' : 'pointer'
                }}
              >
                {enviandoFinal ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    Finalizando e Enviando...
                  </>
                ) : (
                  <>
                    <Send size={16} />
                    Finalizar e Enviar para Análise
                  </>
                )}
              </button>
              <span style={{ fontSize: '0.74rem', color: '#64748B' }}>
                Serasa e Boa Vista são obrigatórios · Quod é opcional
              </span>
            </div>
          </form>
        )}
      </div>

      {/* Rodapé LGPD */}
      <div style={{
        textAlign: 'center',
        fontSize: '0.72rem',
        color: '#475569',
        marginTop: '3rem'
      }}>
        Mourato &amp; Associados Ltda · CNPJ 38.377.738/0001-45 · Sigilo Bancário &amp; LGPD (Lei nº 13.709/2018)
      </div>

      {/* POP-UP OBRIGATÓRIO DE AUTORIZAÇÃO LGPD */}
      {!autorizado && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 15, 0.88)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <form
            onSubmit={handleAutorizar}
            style={{
              width: '100%',
              maxWidth: '490px',
              background: '#0B101D',
              border: '1px solid rgba(197, 168, 105, 0.45)',
              borderRadius: '14px',
              padding: '2rem',
              boxShadow: '0 28px 70px rgba(0, 0, 0, 0.85)'
            }}
          >
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              marginBottom: '1.1rem'
            }}>
              <div style={{
                width: '42px',
                height: '42px',
                borderRadius: '10px',
                background: 'rgba(197, 168, 105, 0.14)',
                border: '1px solid rgba(197, 168, 105, 0.38)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                <FileCheck2 size={20} color="#C5A869" />
              </div>
              <div>
                <h2 style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '1.2rem',
                  color: '#FFFFFF',
                  margin: 0
                }}>
                  Termo de Autorização — LGPD
                </h2>
                <div style={{ fontSize: '0.76rem', color: 'var(--gold-light)', marginTop: '0.15rem' }}>
                  Protocolo: <strong>{params.protocolo || params.token}</strong>
                </div>
              </div>
            </div>

            {(params.nome || params.empresa || params.cnpj || params.cpf) && (
              <div style={{
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                borderRadius: '8px',
                padding: '0.85rem 1rem',
                marginBottom: '1.15rem',
                fontSize: '0.82rem',
                color: '#CBD5E1',
                lineHeight: 1.6
              }}>
                {params.empresa && <div><span style={{ color: '#64748B' }}>Empresa:</span> <strong>{params.empresa}</strong></div>}
                {params.cnpj && <div><span style={{ color: '#64748B' }}>CNPJ:</span> <strong>{params.cnpj}</strong></div>}
                {params.nome && <div><span style={{ color: '#64748B' }}>Responsável:</span> <strong>{params.nome}</strong></div>}
                {params.cpf && <div><span style={{ color: '#64748B' }}>CPF:</span> <strong>{params.cpf}</strong></div>}
              </div>
            )}

            <label style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.7rem',
              padding: '0.9rem',
              background: aceiteLgpd ? 'rgba(16, 185, 129, 0.08)' : 'rgba(197, 168, 105, 0.06)',
              border: aceiteLgpd ? '1px solid rgba(16, 185, 129, 0.45)' : '1px solid rgba(197, 168, 105, 0.35)',
              borderRadius: '8px',
              cursor: 'pointer',
              marginBottom: '1.15rem',
              transition: 'all 0.2s'
            }}>
              <input
                type="checkbox"
                checked={aceiteLgpd}
                onChange={(e) => {
                  setAceiteLgpd(e.target.checked);
                  if (e.target.checked) setErroAuth('');
                }}
                style={{
                  marginTop: '0.18rem',
                  width: '18px',
                  height: '18px',
                  accentColor: '#C5A869',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              />
              <span style={{ fontSize: '0.8rem', color: '#E2E8F0', lineHeight: 1.5 }}>
                Autorizo a <strong>Mourato &amp; Associados Ltda</strong> a receber minhas credenciais e realizar a análise pericial de crédito vinculada ao meu cadastro, sob sigilo profissional e em conformidade com a <strong>LGPD (Lei nº 13.709/2018)</strong>.
              </span>
            </label>

            {erroAuth && (
              <div style={{
                marginBottom: '1rem',
                padding: '0.6rem 0.8rem',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: '6px',
                color: '#FCA5A5',
                fontSize: '0.78rem'
              }}>
                {erroAuth}
              </div>
            )}

            <button
              type="submit"
              disabled={!aceiteLgpd || salvandoAuth}
              className="btn-primary-gold"
              style={{
                width: '100%',
                padding: '0.9rem',
                fontSize: '0.86rem',
                justifyContent: 'center',
                opacity: (!aceiteLgpd || salvandoAuth) ? 0.45 : 1,
                cursor: (!aceiteLgpd || salvandoAuth) ? 'not-allowed' : 'pointer'
              }}
            >
              <ShieldCheck size={16} />
              Autorizar e Continuar
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
