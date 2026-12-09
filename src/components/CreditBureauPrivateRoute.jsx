import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ExternalLink,
  CheckCircle2,
  Lock,
  ShieldAlert,
  Loader2,
  FileCheck2
} from 'lucide-react';

const AWS_LEADS_API_URL = 'https://0bwr64p3ie.execute-api.us-east-1.amazonaws.com/prod';

const PORTAIS_BIROS = [
  {
    id: 'serasa',
    nome: 'Serasa Experian',
    sigla: 'SERASA',
    url: 'https://www.serasa.com.br/entrar',
    corDestaque: '#EC4899'
  },
  {
    id: 'boavista',
    nome: 'Boa Vista SCPC',
    sigla: 'BOA VISTA',
    url: 'https://www.consumidorpositivo.com.br/login',
    corDestaque: '#3B82F6'
  },
  {
    id: 'quod',
    nome: 'Quod',
    sigla: 'QUOD',
    url: 'https://consumidor.quod.com.br/login',
    corDestaque: '#8B5CF6'
  },
  {
    id: 'registrato',
    nome: 'Banco Central (Registrato)',
    sigla: 'BACEN',
    url: 'https://registrato.bcb.gov.br/',
    corDestaque: '#10B981'
  }
];

export const CreditBureauPrivateRoute = () => {
  const [params, setParams] = useState(null);
  const [autorizado, setAutorizado] = useState(false);
  const [aceiteLgpd, setAceiteLgpd] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [salvoAws, setSalvoAws] = useState(false);
  const [erro, setErro] = useState('');

  // Blindagem SEO: nunca indexar a tela suplente privada em buscadores
  useEffect(() => {
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.content = 'noindex, nofollow, noarchive, nosnippet';
    document.title = 'Acesso Privado — Autorização de Birôs | Mourato & Associados';

    const sp = new URLSearchParams(window.location.search);
    const protocolo = (sp.get('protocolo') || '').trim();
    const token = (sp.get('token') || sp.get('leadId') || '').trim();
    const nome = (sp.get('nome') || '').trim();
    const empresa = (sp.get('empresa') || '').trim();
    const cnpj = (sp.get('cnpj') || '').trim();
    const cpf = (sp.get('cpf') || '').trim();
    const telefone = (sp.get('telefone') || '').trim();
    const email = (sp.get('email') || '').trim();

    setParams({ protocolo, token, nome, empresa, cnpj, cpf, telefone, email });

    if (protocolo || token) {
      const storageKey = `mourato_biros_auth_${protocolo || token}`;
      if (sessionStorage.getItem(storageKey) === '1') {
        setAutorizado(true);
        setSalvoAws(true);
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
        signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
      });
      return res.ok || res.status === 409;
    } catch (_) {
      return false;
    }
  };

  const handleAutorizar = async (e) => {
    e.preventDefault();
    if (!aceiteLgpd) {
      setErro('Marque a caixa de autorização LGPD para liberar o acesso.');
      return;
    }

    setErro('');
    setSalvando(true);

    const authTimestamp = new Date().toISOString();
    const authPayload = {
      id: `auth-biros-${Date.now()}`,
      tipo: 'autorizacao_biros_lgpd',
      status: 'autorizado_biros',
      protocolo: params.protocolo || params.token,
      leadToken: params.token || params.protocolo,
      nome: params.nome || 'Cliente Autorizado',
      empresa: params.empresa || 'Empresa Cadastrada',
      cnpj: params.cnpj || '',
      cpf: params.cpf || '',
      telefone: params.telefone || '',
      email: params.email || '',
      aceiteLgpd: true,
      autorizadoEm: authTimestamp,
      criadoEm: authTimestamp,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : ''
    };

    // 1. Persiste na AWS (DynamoDB oficial da plataforma)
    const okAws = await registrarNaAws(authPayload);
    setSalvoAws(okAws);

    // 2. Fallback local (Alfred CIO) se acessado em ambiente local
    try {
      await fetch('http://127.0.0.1:9000/api/onboarding/biros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authPayload),
        signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
      });
    } catch (_) {}

    // 3. Registra aceite na sessão atual
    try {
      const storageKey = `mourato_biros_auth_${params.protocolo || params.token}`;
      sessionStorage.setItem(storageKey, '1');
    } catch (_) {}

    setSalvando(false);
    setAutorizado(true);
  };

  const handleAbrirPortal = async (portal) => {
    // Registra auditoria de acesso ao birô na AWS em segundo plano
    registrarNaAws({
      id: `acesso-${portal.id}-${Date.now()}`,
      tipo: 'acesso_portal_biro',
      status: `acessou_${portal.id}`,
      protocolo: params?.protocolo || params?.token || '',
      nome: params?.nome || '',
      empresa: params?.empresa || '',
      portalId: portal.id,
      portalNome: portal.nome,
      criadoEm: new Date().toISOString()
    });

    window.open(portal.url, '_blank', 'noopener,noreferrer');
  };

  // Carregando parâmetros iniciais
  if (!params) return null;

  // BLOQUEIO DE SEGURANÇA: Sem link/token enviado pela Mica, nunca exibe os botões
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
      padding: '2.5rem 1.25rem'
    }}>
      {/* Cabeçalho Institucional Privado */}
      <div style={{ maxWidth: '960px', width: '100%', margin: '0 auto' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1.5rem',
          borderBottom: '1px solid rgba(197, 168, 105, 0.2)',
          marginBottom: '2.75rem'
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
            {autorizado ? 'Autorização LGPD Registrada' : 'Aguardando Autorização'}
          </div>
        </div>

        {/* Tela Suplente Limpa: Apenas os 4 Botões Fixos (Liberados após o Pop-up) */}
        <div style={{
          textAlign: 'center',
          maxWidth: '640px',
          margin: '0 auto 2.5rem'
        }}>
          <h1 style={{
            fontFamily: 'var(--font-serif)',
            fontSize: 'clamp(1.6rem, 3vw, 2.2rem)',
            color: '#FFFFFF',
            marginBottom: '0.65rem'
          }}>
            Acesso Oficial aos Birôs de Crédito
          </h1>
          <p style={{ color: '#94A3B8', fontSize: '0.92rem', margin: 0 }}>
            {params.empresa ? `${params.empresa} · ` : ''}Selecione a instituição para acesso direto.
          </p>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1.15rem',
          maxWidth: '940px',
          margin: '0 auto',
          filter: autorizado ? 'none' : 'blur(6px)',
          pointerEvents: autorizado ? 'auto' : 'none',
          opacity: autorizado ? 1 : 0.35,
          transition: 'all 0.3s ease'
        }}>
          {PORTAIS_BIROS.map((portal) => (
            <button
              key={portal.id}
              type="button"
              onClick={() => handleAbrirPortal(portal)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.85rem',
                padding: '2.1rem 1.25rem',
                background: 'linear-gradient(145deg, rgba(16, 22, 36, 0.96) 0%, rgba(10, 14, 24, 0.98) 100%)',
                border: '1px solid rgba(197, 168, 105, 0.28)',
                borderRadius: '10px',
                cursor: 'pointer',
                transition: 'all 0.22s ease',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
                minHeight: '155px'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--gold-primary)';
                e.currentTarget.style.transform = 'translateY(-3px)';
                e.currentTarget.style.boxShadow = '0 14px 32px rgba(197, 168, 105, 0.18)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'rgba(197, 168, 105, 0.28)';
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 8px 24px rgba(0, 0, 0, 0.45)';
              }}
            >
              <span style={{
                fontSize: '0.68rem',
                fontWeight: 800,
                letterSpacing: '0.16em',
                color: portal.corDestaque,
                background: `${portal.corDestaque}18`,
                border: `1px solid ${portal.corDestaque}44`,
                padding: '0.28rem 0.7rem',
                borderRadius: '999px'
              }}>
                {portal.sigla}
              </span>

              <span style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '1.05rem',
                fontWeight: 700,
                color: '#FFFFFF',
                textAlign: 'center'
              }}>
                {portal.nome}
              </span>

              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.76rem',
                fontWeight: 600,
                color: 'var(--gold-light)'
              }}>
                Acessar Portal
                <ExternalLink size={13} />
              </span>
            </button>
          ))}
        </div>

        {salvoAws && autorizado && (
          <div style={{
            maxWidth: '640px',
            margin: '2rem auto 0',
            textAlign: 'center',
            fontSize: '0.78rem',
            color: '#64748B'
          }}>
            Autorização registrada com criptografia em nuvem (AWS) vinculada ao protocolo <strong style={{ color: '#94A3B8' }}>{params.protocolo || params.token}</strong>.
          </div>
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

      {/* POP-UP OBRIGATÓRIO DE AUTORIZAÇÃO (NÃO REPETE DADOS DA PLANILHA) */}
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

            {/* Resumo dos dados já preenchidos na Audiência Privada (sem repetir campos!) */}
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

            {/* Caixinha Obrigatória de Autorização */}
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
                  if (e.target.checked) setErro('');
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
                Autorizo a <strong>Mourato &amp; Associados Ltda</strong> a registrar meu aceite e realizar a análise pericial de crédito vinculada ao meu cadastro, sob sigilo profissional e em conformidade com a <strong>LGPD (Lei nº 13.709/2018)</strong>.
              </span>
            </label>

            {erro && (
              <div style={{
                marginBottom: '1rem',
                padding: '0.6rem 0.8rem',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: '6px',
                color: '#FCA5A5',
                fontSize: '0.78rem'
              }}>
                {erro}
              </div>
            )}

            <button
              type="submit"
              disabled={!aceiteLgpd || salvando}
              className="btn-primary-gold"
              style={{
                width: '100%',
                padding: '0.9rem',
                fontSize: '0.86rem',
                justifyContent: 'center',
                opacity: (!aceiteLgpd || salvando) ? 0.45 : 1,
                cursor: (!aceiteLgpd || salvando) ? 'not-allowed' : 'pointer'
              }}
            >
              {salvando ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  Registrando Autorização...
                </>
              ) : (
                <>
                  <ShieldCheck size={16} />
                  Autorizar e Liberar Acesso aos Birôs
                </>
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
