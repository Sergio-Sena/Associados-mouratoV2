import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  ArrowUpRight,
  Lock,
  ExternalLink,
  X,
  CheckCircle2
} from 'lucide-react';
import { useInView } from '../hooks/useInView';

export const CreditBureauSection = ({ onOpenContact }) => {
  const [headerRef, headerInView] = useInView();
  const [institutionsRef, institutionsInView] = useInView({ threshold: 0 });

  const [selectedPortal, setSelectedPortal] = useState(null);
  const [isUnlocked, setIsUnlocked] = useState(() => {
    try {
      return localStorage.getItem('mourato_biros_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [leadForm, setLeadForm] = useState({
    nomeRazao: '',
    documento: '',
    whatsapp: '',
    email: '',
    aceiteLgpd: false,
  });
  const [submitting, setSubmitting] = useState(false);

  const institutions = [
    {
      name: 'Serasa Experian',
      url: 'https://www.serasa.com.br/entrar',
      target: 'Pessoa Física & Jurídica',
      tag: 'SCORE & CADASTRO POSITIVO',
      badgeColor: 'rgba(197, 168, 105, 0.16)',
    },
    {
      name: 'Boa Vista SCPC',
      url: 'https://www.consumidorpositivo.com.br/',
      target: 'Pessoa Física & Jurídica',
      tag: 'CRÉDITO MERCANTIL & SCORE',
      badgeColor: 'rgba(59, 130, 246, 0.16)',
    },
    {
      name: 'Quod',
      url: 'https://consumidor.quod.com.br/',
      target: 'Birô dos 5 Maiores Bancos',
      tag: 'INTELIGÊNCIA BANCÁRIA',
      badgeColor: 'rgba(16, 185, 129, 0.16)',
    },
    {
      name: 'Banco Central (Registrato)',
      url: 'https://registrato.bcb.gov.br/',
      target: 'Sistema SCR & CCS',
      tag: 'RISCO REGULATÓRIO BACEN',
      badgeColor: 'rgba(245, 158, 11, 0.16)',
    },
  ];

  const handleClickPortal = (inst) => {
    if (isUnlocked) {
      window.open(inst.url, '_blank', 'noopener,noreferrer');
      return;
    }
    setSelectedPortal(inst);
  };

  const canContinue =
    leadForm.nomeRazao.trim().length >= 3 &&
    leadForm.documento.replace(/\D/g, '').length >= 11 &&
    leadForm.whatsapp.replace(/\D/g, '').length >= 10 &&
    leadForm.aceiteLgpd;

  const handleConfirmPopup = async (e) => {
    e.preventDefault();
    if (!canContinue || !selectedPortal) return;
    setSubmitting(true);

    const payload = {
      ...leadForm,
      portalEscolhido: selectedPortal.name,
    };

    try {
      await fetch('http://127.0.0.1:9000/api/onboarding/biros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (_) {
      // Ambiente online sem backend local: registra localmente e segue com liberação
    }

    try {
      localStorage.setItem('mourato_biros_unlocked', '1');
      localStorage.setItem('mourato_biros_lead', JSON.stringify(payload));
    } catch (_) {}

    const targetUrl = selectedPortal.url;
    setIsUnlocked(true);
    setSelectedPortal(null);
    setSubmitting(false);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <section
      id="biros"
      style={{
        padding: '5rem 0',
        borderBottom: '1px solid var(--border-subtle)',
        background: 'var(--bg-primary)',
      }}
    >
      <div className="container-xl">
        {/* Cabeçalho Limpo e Institucional */}
        <div
          ref={headerRef}
          className={`fade-up${headerInView ? ' in-view' : ''}`}
          style={{ maxWidth: '760px', marginBottom: '2.75rem' }}
        >
          <span className="badge-institutional" style={{ marginBottom: '0.9rem' }}>
            REGULARIZAÇÃO &amp; AUDITORIA DE CRÉDITO • PF &amp; PJ
          </span>
          <h2 style={{ marginBottom: '0.9rem', color: '#FFFFFF' }}>
            Birôs de Crédito &amp; Banco Central
          </h2>
          <p style={{ color: '#94A3B8', fontSize: '0.98rem', lineHeight: 1.65, margin: 0 }}>
            Selecione abaixo a instituição desejada para iniciar sua consulta orientada sob protocolo de sigilo e conformidade LGPD.
          </p>
        </div>

        {/* Grade Limpa com os 4 Botões Fixos dos Birôs */}
        <div ref={institutionsRef} className="grid-2" style={{ gap: '1.25rem', marginBottom: '2.75rem' }}>
          {institutions.map((inst, idx) => (
            <button
              key={inst.name}
              type="button"
              onClick={() => handleClickPortal(inst)}
              className={`advisory-card fade-up fade-up-delay-${idx % 2}${institutionsInView ? ' in-view' : ''}`}
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                padding: '1.5rem 1.75rem',
                border: '1px solid rgba(197, 168, 105, 0.3)',
                transition: 'transform 0.2s ease, border-color 0.2s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                  <Building2 size={18} color="var(--gold-primary)" />
                  <h3 style={{ color: '#FFFFFF', fontSize: '1.15rem', margin: 0, fontWeight: 700 }}>
                    {inst.name}
                  </h3>
                </div>
                <div style={{ fontSize: '0.8rem', color: '#94A3B8', marginBottom: '0.5rem' }}>
                  {inst.target}
                </div>
                <span
                  style={{
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    padding: '0.22rem 0.6rem',
                    borderRadius: '4px',
                    background: inst.badgeColor,
                    color: '#E2E8F0',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  {inst.tag}
                </span>
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.6rem 1rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #C5A869, #9A7B3E)',
                  color: '#0B0F19',
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {isUnlocked ? 'Acessar' : 'Liberar'}
                <ExternalLink size={14} />
              </div>
            </button>
          ))}
        </div>

        {/* Rodapé Elegante */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(197, 168, 105, 0.08) 0%, rgba(15, 23, 42, 0.6) 100%)',
            border: '1px solid var(--gold-border)',
            borderRadius: '10px',
            padding: '1.6rem 2rem',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', maxWidth: '640px' }}>
            <ShieldCheck size={24} color="var(--gold-primary)" style={{ flexShrink: 0 }} />
            <div>
              <h4 style={{ color: '#FFFFFF', fontSize: '1.05rem', margin: '0 0 0.25rem', fontWeight: 600 }}>
                Diagnóstico Pericial &amp; Reabilitação de Rating
              </h4>
              <p style={{ color: '#94A3B8', fontSize: '0.85rem', margin: 0 }}>
                Atuação amparada pela Lei nº 12.414/2011, CDC e LGPD (Lei nº 13.709/2018).
              </p>
            </div>
          </div>

          <button
            className="btn-primary-gold"
            onClick={onOpenContact}
            style={{ padding: '0.75rem 1.5rem', fontSize: '0.85rem' }}
          >
            Solicitar Diagnóstico Reservado
            <ArrowUpRight size={14} />
          </button>
        </div>
      </div>

      {/* POP-UP OBRIGATÓRIO DE CADASTRO & AUTORIZAÇÃO LGPD */}
      {selectedPortal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.82)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '500px',
              background: '#0B1120',
              border: '1.5px solid rgba(197, 168, 105, 0.55)',
              borderRadius: '14px',
              padding: '1.75rem',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#C5A869', fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  <Lock size={13} /> Acesso Protegido • LGPD
                </div>
                <h3 style={{ color: '#FFFFFF', fontSize: '1.2rem', margin: '0.3rem 0 0', fontWeight: 700 }}>
                  Liberar Acesso — {selectedPortal.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPortal(null)}
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid rgba(255,255,255,0.12)',
                  color: '#CBD5E1',
                  borderRadius: '8px',
                  padding: '0.35rem',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <p style={{ color: '#94A3B8', fontSize: '0.84rem', lineHeight: 1.55, marginBottom: '1.15rem' }}>
              Para continuar e acessar <strong style={{ color: '#E2E8F0' }}>{selectedPortal.name}</strong>, confirme seu cadastro e marque a autorização abaixo:
            </p>

            <form onSubmit={handleConfirmPopup} style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
              <input
                type="text"
                required
                placeholder="Nome Completo ou Razão Social *"
                value={leadForm.nomeRazao}
                onChange={(e) => setLeadForm({ ...leadForm, nomeRazao: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#111827', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="text"
                required
                placeholder="CPF ou CNPJ *"
                value={leadForm.documento}
                onChange={(e) => setLeadForm({ ...leadForm, documento: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#111827', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="text"
                required
                placeholder="WhatsApp (com DDD) *"
                value={leadForm.whatsapp}
                onChange={(e) => setLeadForm({ ...leadForm, whatsapp: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#111827', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="email"
                placeholder="E-mail (opcional)"
                value={leadForm.email}
                onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#111827', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.6rem',
                  padding: '0.75rem',
                  borderRadius: '8px',
                  background: leadForm.aceiteLgpd ? 'rgba(16, 185, 129, 0.1)' : 'rgba(197, 168, 105, 0.08)',
                  border: `1px solid ${leadForm.aceiteLgpd ? 'rgba(16, 185, 129, 0.45)' : 'rgba(197, 168, 105, 0.35)'}`,
                  fontSize: '0.8rem',
                  color: '#E2E8F0',
                  cursor: 'pointer',
                  lineHeight: 1.45,
                }}
              >
                <input
                  type="checkbox"
                  checked={leadForm.aceiteLgpd}
                  onChange={(e) => setLeadForm({ ...leadForm, aceiteLgpd: e.target.checked })}
                  style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0 }}
                />
                <span>
                  Li e autorizo meu cadastro junto à <strong>Mourato &amp; Associados Ltda</strong> para acompanhamento do diagnóstico de crédito, conforme a <strong>LGPD (Lei nº 13.709/2018)</strong>.
                </span>
              </label>

              <button
                type="submit"
                disabled={!canContinue || submitting}
                style={{
                  marginTop: '0.35rem',
                  padding: '0.85rem 1.25rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: canContinue
                    ? 'linear-gradient(135deg, #C5A869, #9A7B3E)'
                    : 'rgba(100, 116, 139, 0.3)',
                  color: canContinue ? '#0B0F19' : '#64748B',
                  fontWeight: 800,
                  fontSize: '0.9rem',
                  cursor: canContinue ? 'pointer' : 'not-allowed',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                }}
              >
                <CheckCircle2 size={16} />
                {submitting
                  ? 'Liberando...'
                  : canContinue
                  ? `Confirmar Cadastro e Abrir ${selectedPortal.name}`
                  : 'Preencha os dados e marque a caixinha para liberar'}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
