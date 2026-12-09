import React, { useState } from 'react';
import { 
  ShieldCheck, 
  CheckCircle2, 
  Scale, 
  Building2, 
  UserCheck, 
  ArrowUpRight, 
  FileCheck, 
  TrendingUp, 
  Percent, 
  Landmark, 
  Lock,
  ExternalLink,
  Send
} from 'lucide-react';
import { useInView } from '../hooks/useInView';

export const CreditBureauSection = ({ onOpenContact, onOpenOnboarding }) => {
  const [headerRef, headerInView] = useInView();
  const [institutionsRef, institutionsInView] = useInView({ threshold: 0 });
  const [advantagesRef, advantagesInView] = useInView({ threshold: 0 });
  const [legalRef, legalInView] = useInView({ threshold: 0 });

  const [coletaForm, setColetaForm] = useState({
    nomeRazao: '',
    documento: '',
    whatsapp: '',
    email: '',
    serasaLogin: '',
    serasaSenha: '',
    boaVistaLogin: '',
    boaVistaSenha: '',
    quodLogin: '',
    quodSenha: '',
    aceiteLgpd: false,
  });
  const [coletaStatus, setColetaStatus] = useState({ type: '', msg: '' });
  const [enviandoColeta, setEnviandoColeta] = useState(false);

  const handleSubmitColetaBiros = async (e) => {
    e.preventDefault();
    if (!coletaForm.nomeRazao.trim() || !coletaForm.documento.trim() || !coletaForm.whatsapp.trim()) {
      setColetaStatus({ type: 'error', msg: 'Preencha Nome/Razão Social, CPF/CNPJ e WhatsApp.' });
      return;
    }
    if (!coletaForm.aceiteLgpd) {
      setColetaStatus({ type: 'error', msg: 'É obrigatório marcar o Termo de Autorização LGPD para prosseguir.' });
      return;
    }
    setEnviandoColeta(true);
    setColetaStatus({ type: '', msg: '' });
    try {
      const res = await fetch('http://127.0.0.1:9000/api/onboarding/biros', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(coletaForm),
      });
      if (res.ok) {
        setColetaStatus({
          type: 'ok',
          msg: '✅ Dados recebidos e gravados automaticamente na planilha/base segura da Mourato & Associados! Nossa equipe iniciará a auditoria.',
        });
        setColetaForm({
          nomeRazao: '', documento: '', whatsapp: '', email: '',
          serasaLogin: '', serasaSenha: '', boaVistaLogin: '', boaVistaSenha: '',
          quodLogin: '', quodSenha: '', aceiteLgpd: false,
        });
      } else {
        throw new Error('Servidor local indisponível');
      }
    } catch (_) {
      const resumoWa = encodeURIComponent(
        `Olá Mourato & Associados! Enviei meu cadastro de Birôs de Crédito (LGPD autorizado):\n` +
        `• Nome/Empresa: ${coletaForm.nomeRazao}\n` +
        `• CPF/CNPJ: ${coletaForm.documento}\n` +
        `• WhatsApp: ${coletaForm.whatsapp}\n` +
        `• E-mail: ${coletaForm.email || '-'}\n` +
        `• Portais informados: ${[coletaForm.serasaLogin && 'Serasa', coletaForm.boaVistaLogin && 'Boa Vista', coletaForm.quodLogin && 'Quod'].filter(Boolean).join(', ') || 'A definir na auditoria'}`
      );
      window.open(`https://wa.me/5511978990034?text=${resumoWa}`, '_blank');
      setColetaStatus({
        type: 'ok',
        msg: '✅ Solicitação preparada! Abrimos o WhatsApp oficial da Mourato & Associados para envio seguro com protocolo de atendimento.',
      });
    } finally {
      setEnviandoColeta(false);
    }
  };

  const institutions = [
    {
      name: "Serasa Experian",
      url: "https://www.serasa.com.br/entrar",
      target: "Pessoa Física & Jurídica",
      tag: "SCORE & CADASTRO POSITIVO",
      scope: "Auditoria e saneamento do score de crédito, Cadastro Positivo e exclusão de apontamentos comerciais vencidos ou desatualizados.",
      impact: "Elevação imediata do rating estatístico e desbloqueio de propostas em mesas de crédito corporativo e pessoal.",
      badgeColor: "rgba(197, 168, 105, 0.15)"
    },
    {
      name: "Boa Vista SCPC",
      url: "https://www.consumidorpositivo.com.br/",
      target: "Pessoa Física & Jurídica",
      tag: "CRÉDITO MERCANTIL & SCORE",
      scope: "Revisão e retificação de pendências no banco de dados de proteção ao crédito mercantil e histórico de pontualidade de pagamentos.",
      impact: "Restabelecimento da credibilidade com fornecedores, distribuidores e operadoras de crédito rotativo.",
      badgeColor: "rgba(59, 130, 246, 0.15)"
    },
    {
      name: "Quod (Gestora de Crédito)",
      url: "https://consumidor.quod.com.br/",
      target: "Birô dos 5 Maiores Bancos",
      tag: "INTELIGÊNCIA BANCÁRIA",
      scope: "Saneamento de dados no birô oficial fundado pelos 5 maiores conglomerados financeiros do país (Itaú, Bradesco, Santander, BB e Caixa).",
      impact: "Adequação estrita às políticas internas e aos algoritmos preditivos das maiores instituições de atacado bancário.",
      badgeColor: "rgba(16, 185, 129, 0.15)"
    },
    {
      name: "Banco Central do Brasil (SCR)",
      url: "https://registrato.bcb.gov.br/",
      target: "Sistema Registrato & SCR",
      tag: "RISCO REGULATÓRIO & BACEN",
      scope: "Perícia e requisição formal de baixa de operações classificadas indevidamente como prejuízo (Prejuízo V / V1) e créditos prescritos.",
      impact: "Reclassificação do rating regulatório BACEN (níveis de A a H), destravando a tomada de recursos no Sistema Financeiro Nacional.",
      badgeColor: "rgba(245, 158, 11, 0.15)"
    }
  ];

  const advantages = [
    {
      icon: TrendingUp,
      title: "Desbloqueio de Linhas Corporativas",
      desc: "Liberação de capital de giro, limites em conta corrente, antecipação estruturada de recebíveis e financiamentos de frotas e maquinários."
    },
    {
      icon: Percent,
      title: "Redução Agressiva de Spread e Juros",
      desc: "Scores altos e cadastro saneado enquadram a empresa e seus sócios em faixas preferenciais de risco, diminuindo as taxas praticadas pelos bancos."
    },
    {
      icon: UserCheck,
      title: "Sinergia Sócio (PF) e Empresa (PJ)",
      desc: "Harmonização do histórico financeiro dos sócios garantidores com a governança da empresa, evitando contaminações mútuas de rating."
    },
    {
      icon: ShieldCheck,
      title: "Segurança Jurídica & Celeridade",
      desc: "Atuação conduzida estritamente por vias administrativas e fundamentação pericial, sem métodos obscuros e em total conformidade com a lei."
    }
  ];

  const legalBases = [
    {
      code: "Lei Federal nº 12.414/2011",
      name: "Lei do Cadastro Positivo",
      detail: "Artigos 5º e 9º: Garante ao cadastrado o direito inalienável ao acesso irrestrito, à transparência e à retificação imediata de dados incompletos ou inexatos constantes nos bancos de dados."
    },
    {
      code: "Lei Federal nº 8.078/1990 (CDC)",
      name: "Código de Defesa do Consumidor",
      detail: "Artigo 43, § 3º: Determina que o arquivista deve efetuar a correção de inexatidões no prazo impreterível de 5 (cinco) dias úteis após a notificação, vedando anotações prescritas."
    },
    {
      code: "Lei Federal nº 13.709/2018 (LGPD)",
      name: "Lei Geral de Proteção de Dados",
      detail: "Arts. 6º e 18: Princípios da exatidão dos dados e livre acesso, assegurando ao titular a correção imediata de informações desatualizadas ou tratadas em desconformidade."
    },
    {
      code: "Resoluções CMN / BACEN",
      name: "Regulamentação do SCR Registrato",
      detail: "Normas de integridade do Sistema de Informações de Crédito (SCR), garantindo a baixa de lançamentos indevidos de prejuízo após quitações ou prescrição legal."
    }
  ];

  return (
    <section id="biros" style={{ padding: '5.5rem 0', borderBottom: '1px solid var(--border-subtle)', background: 'var(--bg-primary)' }}>
      <div className="container-xl">
        
        {/* Header da Seção */}
        <div ref={headerRef} className={`fade-up${headerInView ? ' in-view' : ''}`} style={{ maxWidth: '840px', marginBottom: '2.2rem' }}>
          <span className="badge-institutional" style={{ marginBottom: '0.9rem' }}>
            REGULARIZAÇÃO DE CRÉDITO • PF &amp; PJ
          </span>
          <h2 style={{ marginBottom: '1.2rem', color: '#FFFFFF' }}>
            Birôs de Crédito &amp; Reabilitação Estratégica de Rating
          </h2>
          <p style={{ color: '#94A3B8', fontSize: '1.02rem', lineHeight: 1.68 }}>
            Assessoria consultiva e pericial para revisão, saneamento e atualização cadastral do histórico financeiro junto aos 4 principais organismos de proteção ao crédito e ao Banco Central. Restabelecemos a capacidade de financiamento e a idoneidade cadastral com rigor técnico e absoluto respaldo na legislação federal.
          </p>
        </div>

        {/* 0. ACESSO RÁPIDO & CADASTRO GUIADO NOS BIRÔS (LOGO NO TOPO) */}
        <div style={{
          background: 'rgba(11, 15, 25, 0.92)',
          border: '1.5px solid rgba(197, 168, 105, 0.5)',
          borderRadius: '12px',
          padding: '2rem',
          marginBottom: '3rem',
          boxShadow: '0 10px 30px rgba(0, 0, 0, 0.35)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
            <Lock size={18} color="var(--gold-primary)" />
            <h3 style={{ fontSize: '1.15rem', color: '#FFFFFF', fontWeight: 700, margin: 0 }}>
              Acesso Direto aos 4 Birôs &amp; Envio Seguro para Auditoria (LGPD)
            </h3>
          </div>
          <p style={{ color: '#94A3B8', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: '1.25rem' }}>
            <strong style={{ color: '#E2E8F0' }}>Passo 1:</strong> Clique abaixo para abrir os portais oficiais (Serasa, Boa Vista, Quod e Banco Central).{' '}
            <strong style={{ color: '#E2E8F0' }}>Passo 2:</strong> Preencha seus dados no formulário seguro logo abaixo para envio automático à nossa mesa pericial.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
            {[
              { label: 'Serasa Oficial', url: 'https://www.serasa.com.br/entrar' },
              { label: 'Boa Vista Consumidor Positivo', url: 'https://www.consumidorpositivo.com.br/' },
              { label: 'Quod Consumidor', url: 'https://consumidor.quod.com.br/' },
              { label: 'Banco Central (Registrato)', url: 'https://registrato.bcb.gov.br/' },
            ].map((portal) => (
              <a
                key={portal.label}
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.65rem 1.15rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, rgba(197, 168, 105, 0.22), rgba(197, 168, 105, 0.1))',
                  border: '1px solid rgba(197, 168, 105, 0.5)',
                  color: '#FEF08A',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none'
                }}
              >
                {portal.label} <ExternalLink size={14} />
              </a>
            ))}
          </div>

          <form onSubmit={handleSubmitColetaBiros} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="grid-2" style={{ gap: '0.9rem' }}>
              <input
                type="text"
                placeholder="Nome Completo ou Razão Social *"
                value={coletaForm.nomeRazao}
                onChange={(e) => setColetaForm({ ...coletaForm, nomeRazao: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="text"
                placeholder="CPF ou CNPJ *"
                value={coletaForm.documento}
                onChange={(e) => setColetaForm({ ...coletaForm, documento: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="text"
                placeholder="WhatsApp (com DDD) *"
                value={coletaForm.whatsapp}
                onChange={(e) => setColetaForm({ ...coletaForm, whatsapp: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
              <input
                type="email"
                placeholder="E-mail Principal"
                value={coletaForm.email}
                onChange={(e) => setColetaForm({ ...coletaForm, email: e.target.value })}
                style={{ padding: '0.75rem 0.9rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.88rem' }}
              />
            </div>

            <div style={{ fontSize: '0.78rem', color: '#94A3B8', fontWeight: 600, marginTop: '0.25rem' }}>
              Acessos Autorizados para Conferência Pericial (opcional — se preferir, envie os PDFs diretamente após o contato):
            </div>
            <div className="grid-2" style={{ gap: '0.75rem' }}>
              <input
                type="text"
                placeholder="Serasa — Login/CPF"
                value={coletaForm.serasaLogin}
                onChange={(e) => setColetaForm({ ...coletaForm, serasaLogin: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
              <input
                type="password"
                placeholder="Serasa — Senha de consulta"
                value={coletaForm.serasaSenha}
                onChange={(e) => setColetaForm({ ...coletaForm, serasaSenha: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
              <input
                type="text"
                placeholder="Boa Vista — Login/CPF"
                value={coletaForm.boaVistaLogin}
                onChange={(e) => setColetaForm({ ...coletaForm, boaVistaLogin: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
              <input
                type="password"
                placeholder="Boa Vista — Senha de consulta"
                value={coletaForm.boaVistaSenha}
                onChange={(e) => setColetaForm({ ...coletaForm, boaVistaSenha: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
              <input
                type="text"
                placeholder="Quod — Login/CPF"
                value={coletaForm.quodLogin}
                onChange={(e) => setColetaForm({ ...coletaForm, quodLogin: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
              <input
                type="password"
                placeholder="Quod — Senha de consulta"
                value={coletaForm.quodSenha}
                onChange={(e) => setColetaForm({ ...coletaForm, quodSenha: e.target.value })}
                style={{ padding: '0.65rem 0.85rem', borderRadius: '8px', background: '#0F172A', border: '1px solid #334155', color: '#FFFFFF', fontSize: '0.84rem' }}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', fontSize: '0.82rem', color: '#CBD5E1', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={coletaForm.aceiteLgpd}
                onChange={(e) => setColetaForm({ ...coletaForm, aceiteLgpd: e.target.checked })}
                style={{ marginTop: '3px' }}
              />
              <span>
                Autorizo a <strong>Mourato &amp; Associados Ltda (CNPJ 38.377.738/0001-45)</strong> a tratar os dados informados exclusivamente para fins de diagnóstico de crédito e auditoria cadastral, nos termos da <strong>LGPD (Lei nº 13.709/2018)</strong>.
              </span>
            </label>

            {coletaStatus.msg && (
              <div style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: coletaStatus.type === 'ok' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                border: `1px solid ${coletaStatus.type === 'ok' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                color: coletaStatus.type === 'ok' ? '#6EE7B7' : '#FCA5A5'
              }}>
                {coletaStatus.msg}
              </div>
            )}

            <div>
              <button
                type="submit"
                disabled={enviandoColeta}
                className="btn-primary-gold"
                style={{ padding: '0.8rem 1.8rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <Send size={14} />
                {enviandoColeta ? 'Enviando com Sigilo...' : 'Enviar Cadastro para Auditoria Automática'}
              </button>
            </div>
          </form>
        </div>

        {/* 1. As 4 Instituições Oficiais */}
        <div style={{ marginBottom: '3.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.25rem' }}>
            <Building2 size={18} color="var(--gold-primary)" />
            <h3 style={{ fontSize: '1.15rem', color: '#FFFFFF', fontWeight: 600 }}>
              Instituições Abrangidas &amp; Escopo de Atualização
            </h3>
          </div>

          <div ref={institutionsRef} className="grid-2" style={{ gap: '1.5rem' }}>
            {institutions.map((inst, idx) => (
              <div 
                key={idx} 
                className={`advisory-card fade-up fade-up-delay-${idx % 2}${institutionsInView ? ' in-view' : ''}`}
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
              >
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.85rem' }}>
                    <div>
                      <h4 style={{ color: '#FFFFFF', fontSize: '1.2rem', marginBottom: '0.2rem' }}>
                        {inst.name}
                      </h4>
                      <span style={{ fontSize: '0.75rem', color: 'var(--gold-light)', fontWeight: 600 }}>
                        {inst.target}
                      </span>
                    </div>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      padding: '0.3rem 0.65rem',
                      borderRadius: '4px',
                      background: inst.badgeColor,
                      color: '#E2E8F0',
                      border: '1px solid rgba(255,255,255,0.1)'
                    }}>
                      {inst.tag}
                    </span>
                  </div>

                  <p style={{ fontSize: '0.88rem', color: '#94A3B8', lineHeight: 1.6, marginBottom: '1rem' }}>
                    {inst.scope}
                  </p>
                </div>

                <div style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '1px solid rgba(197, 168, 105, 0.15)',
                  fontSize: '0.82rem',
                  color: '#CBD5E1',
                  lineHeight: 1.5
                }}>
                  <strong style={{ color: 'var(--gold-light)' }}>Impacto Prático: </strong>
                  {inst.impact}
                </div>

                {inst.url && (
                  <a
                    href={inst.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      marginTop: '0.9rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.45rem',
                      padding: '0.55rem 0.95rem',
                      borderRadius: '6px',
                      background: 'rgba(197, 168, 105, 0.14)',
                      border: '1px solid rgba(197, 168, 105, 0.4)',
                      color: '#FEF08A',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      textDecoration: 'none'
                    }}
                  >
                    Acessar {inst.name} <ExternalLink size={13} />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 2. Vantagens Estratégicas para o Cliente Final */}
        <div style={{ marginBottom: '3.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.25rem' }}>
            <TrendingUp size={18} color="var(--gold-primary)" />
            <h3 style={{ fontSize: '1.15rem', color: '#FFFFFF', fontWeight: 600 }}>
              Vantagens para Companhias e Sócios
            </h3>
          </div>

          <div ref={advantagesRef} className="grid-2" style={{ gap: '1.5rem' }}>
            {advantages.map((adv, idx) => {
              const IconComp = adv.icon;
              return (
                <div key={idx} className={`advisory-card fade-up fade-up-delay-${idx % 2}${advantagesInView ? ' in-view' : ''}`}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '8px',
                      background: 'rgba(197, 168, 105, 0.1)',
                      border: '1px solid rgba(197, 168, 105, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <IconComp size={18} color="var(--gold-primary)" />
                    </div>
                    <h4 style={{ color: '#FFFFFF', fontSize: '1.05rem', margin: 0 }}>
                      {adv.title}
                    </h4>
                  </div>
                  <p style={{ fontSize: '0.88rem', color: '#94A3B8', lineHeight: 1.6, margin: 0 }}>
                    {adv.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. Marco Regulatório & Fundamentação Jurídica */}
        <div style={{ marginBottom: '3rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1.25rem' }}>
            <Scale size={18} color="var(--gold-primary)" />
            <h3 style={{ fontSize: '1.15rem', color: '#FFFFFF', fontWeight: 600 }}>
              Fundamentação Jurídica &amp; Marco Legal Vigente
            </h3>
          </div>

          <div ref={legalRef} className="grid-2" style={{ gap: '1.25rem' }}>
            {legalBases.map((base, idx) => (
              <div 
                key={idx} 
                style={{
                  background: 'rgba(15, 23, 42, 0.4)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--gold-light)', fontWeight: 700, letterSpacing: '0.04em' }}>
                    {base.code}
                  </span>
                  <FileCheck size={14} color="var(--gold-primary)" />
                </div>
                <h5 style={{ color: '#FFFFFF', fontSize: '0.98rem', margin: 0, fontWeight: 600 }}>
                  {base.name}
                </h5>
                <p style={{ color: '#94A3B8', fontSize: '0.84rem', lineHeight: 1.55, margin: 0 }}>
                  {base.detail}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Rodapé da Seção com Ações Elegantes */}
        <div style={{
          background: 'linear-gradient(135deg, rgba(197, 168, 105, 0.08) 0%, rgba(15, 23, 42, 0.6) 100%)',
          border: '1px solid var(--gold-border)',
          borderRadius: '10px',
          padding: '2rem 2.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1.5rem'
        }}>
          <div style={{ maxWidth: '620px' }}>
            <h4 style={{ color: '#FFFFFF', fontSize: '1.2rem', marginBottom: '0.4rem', fontWeight: 600 }}>
              Pronto para Avaliar o Histórico Financeiro da Sua Companhia?
            </h4>
            <p style={{ color: '#94A3B8', fontSize: '0.88rem', lineHeight: 1.6, margin: 0 }}>
              Nossos especialistas realizam diagnóstico prévio sob termo de sigilo para identificar restrições sanáveis e planejar a recomposição integral de rating.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap' }}>
            <button 
              className="btn-primary-gold"
              onClick={onOpenContact}
              style={{ padding: '0.8rem 1.8rem', fontSize: '0.88rem' }}
            >
              Solicitar Diagnóstico Reservado
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

      </div>
    </section>
  );
};
