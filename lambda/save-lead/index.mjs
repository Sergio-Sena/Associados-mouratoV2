import { DynamoDBClient, PutItemCommand, ScanCommand } from '@aws-sdk/client-dynamodb';
import { randomUUID } from 'crypto';

const db = new DynamoDBClient({ region: 'us-east-1' });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST,OPTIONS'
};

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS, body: '' };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const {
      tipo,
      empresa,
      nome,
      email,
      telefone,
      pratica,
      contexto,
      protocolo,
      cnpj,
      cpf,
      aceiteLgpd,
      autorizadoEm,
      portalId,
      portalNome,
      status
    } = body;

    // 1. Eventos de Autorização LGPD / Acesso ao Portal de Birôs (Tela Suplente Privada /acesso-biros)
    if (tipo === 'autorizacao_biros_lgpd' || tipo === 'acesso_portal_biro') {
      if (!protocolo && !body.leadToken) {
        return {
          statusCode: 400,
          headers: CORS,
          body: JSON.stringify({ error: 'Protocolo obrigatório ausente.' })
        };
      }

      const nowIso = new Date().toISOString();
      const item = {
        id:         { S: body.id || randomUUID() },
        tipo:       { S: tipo },
        protocolo:  { S: String(protocolo || body.leadToken) },
        empresa:    { S: String(empresa || 'Empresa Cadastrada') },
        nome:       { S: String(nome || 'Cliente Autorizado') },
        email:      { S: String(email || '').toLowerCase().trim() },
        telefone:   { S: String(telefone || '').replace(/\D/g, '') },
        cnpj:       { S: String(cnpj || '') },
        cpf:        { S: String(cpf || '') },
        aceiteLgpd: { BOOL: Boolean(aceiteLgpd || tipo === 'acesso_portal_biro') },
        status:     { S: String(status || (tipo === 'autorizacao_biros_lgpd' ? 'autorizado_biros' : `acessou_${portalId || 'biro'}`)) },
        criadoEm:   { S: autorizadoEm || nowIso }
      };

      if (portalId) item.portalId = { S: String(portalId) };
      if (portalNome) item.portalNome = { S: String(portalNome) };

      await db.send(new PutItemCommand({
        TableName: 'mourato-leads',
        Item: item
      }));

      return {
        statusCode: 201,
        headers: CORS,
        body: JSON.stringify({ ok: true, tipo, status: item.status.S, protocolo: item.protocolo.S })
      };
    }

    // 2. Cadastro normal de Lead (Audiência Privada)
    if (!empresa || !nome || !email || !telefone) {
      return {
        statusCode: 400,
        headers: CORS,
        body: JSON.stringify({ error: 'Campos obrigatórios ausentes.' })
      };
    }

    // Verifica duplicidade por email ou telefone (apenas entre leads normais)
    const existing = await db.send(new ScanCommand({
      TableName: 'mourato-leads',
      FilterExpression: '(email = :e OR telefone = :t) AND attribute_not_exists(tipo)',
      ExpressionAttributeValues: {
        ':e': { S: email.toLowerCase().trim() },
        ':t': { S: telefone.replace(/\D/g, '') }
      }
    }));

    const baseItem = {
      id:        { S: body.id || randomUUID() },
      protocolo: { S: String(protocolo || '') },
      empresa:   { S: empresa },
      cnpj:      { S: String(cnpj || '') },
      nome:      { S: nome },
      cpf:       { S: String(cpf || '') },
      email:     { S: email.toLowerCase().trim() },
      telefone:  { S: telefone.replace(/\D/g, '') },
      pratica:   { S: pratica || 'hibrido' },
      contexto:  { S: contexto || '' },
      criadoEm:  { S: new Date().toISOString() }
    };

    if (existing.Count > 0) {
      await db.send(new PutItemCommand({
        TableName: 'mourato-leads',
        Item: {
          ...baseItem,
          status: { S: 'duplicado' }
        }
      }));
      return {
        statusCode: 409,
        headers: CORS,
        body: JSON.stringify({ error: 'Solicitação já registrada. Aguarde nosso contato.' })
      };
    }

    await db.send(new PutItemCommand({
      TableName: 'mourato-leads',
      Item: {
        ...baseItem,
        status: { S: 'novo' }
      }
    }));

    return {
      statusCode: 201,
      headers: CORS,
      body: JSON.stringify({ ok: true })
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers: CORS,
      body: JSON.stringify({ error: 'Erro interno.' })
    };
  }
};
