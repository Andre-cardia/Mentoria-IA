import { createHmac } from 'node:crypto';

const mensagens = {
  400: 'Confira seu nome, e-mail e WhatsApp com DDD.',
  503: 'A gravação está temporariamente indisponível. Volte ao cadastro e tente novamente em instantes.',
};

function responderErro(res, status, pagina) {
  return res.status(status).setHeader('Content-Type', 'text/html; charset=utf-8').send(
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inscrição no aulão | Neural Hub</title><link rel="stylesheet" href="/aulao/evento.css"><main class="wrap confirmacao"><p class="rotulo">Aulão Neural Hub</p><h1>Confira sua inscrição.</h1><p>' + mensagens[status] + '</p><a class="cta" href="' + pagina + '#inscricao">Voltar ao cadastro</a></main></html>'
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).setHeader('Allow', 'POST').end();
  const body = typeof req.body === 'string' ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};
  const janeiro = body.edicao === '2027-01-14';
  const aulaAberta = janeiro || body.edicao === '2026-12-17';
  const pagina = janeiro ? '/aula0127' : aulaAberta ? '/juan' : '/aulao';
  const json = aulaAberta && req.headers?.accept === 'application/json';
  const erro = status => json
    ? res.status(status).json({ erro: mensagens[status] })
    : responderErro(res, status, pagina);
  if (body.edicao !== undefined && !aulaAberta) return erro(400);
  const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const whatsapp = typeof body.whatsapp === 'string' ? body.whatsapp.trim() : '';
  if (nome.length < 2 || nome.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || !/^[+\d().\s-]{8,26}$/.test(whatsapp) || !/^\d{10,15}$/.test(whatsapp.replace(/\D/g, ''))) {
    return erro(400);
  }
  const destino = process.env.AULAO_SHEETS_WEBAPP;
  if (!destino || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(destino)) return erro(503);
  // Um Apps Script antigo deve rejeitar a nova edição, sem gravá-la na lista anterior.
  const participante = { nome, email, whatsapp };
  const dados = aulaAberta ? { edicao: body.edicao, participante } : participante;
  try {
    const escrita = await fetch(destino, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados),
      signal: AbortSignal.timeout(20000),
    });
    const resultado = escrita.ok && await escrita.json();
    if (!resultado || typeof resultado !== 'object' || !('inscricao' in resultado) || resultado.inscricao !== 'registrada') {
      return erro(503);
    }
    if (aulaAberta) {
      if (json) return res.status(200).json({ inscricao: 'registrada' });
      return res.status(303).setHeader('Location', pagina + '/obrigado').end();
    }
    const deveMedirLead = !('eventoLead' in resultado) || resultado.eventoLead !== null;
    if (deveMedirLead && process.env.AULAO_CONVERSION_KEY) {
      const id = createHmac('sha256', process.env.AULAO_CONVERSION_KEY)
        .update('aulao-20261119:' + email).digest('hex');
      res.setHeader('Set-Cookie', 'nh_aulao_lead=' + id + '; Path=/aulao/obrigado; Max-Age=300; Secure; SameSite=Lax');
    }
  } catch {
    return erro(503);
  }
  return res.status(303).setHeader('Location', '/aulao/obrigado').end();
}
