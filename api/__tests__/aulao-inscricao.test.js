import { readFileSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import inscricao from '../aulao-inscricao.js';

const app = express();
app.post('/api/aulao-inscricao', express.urlencoded({ extended: false }), inscricao);
const post = () => request(app).post('/api/aulao-inscricao').type('form');
const participante = { nome: 'Teste de Cadastro', email: 'teste@example.invalid', whatsapp: '(11) 90000-0000' };
const edicao = '2026-12-17';
const formulario = { ...participante, edicao };
const janeiro = { ...participante, edicao: '2027-01-14' };
const enviar = vi.fn();

beforeEach(() => {
  vi.stubEnv('AULAO_SHEETS_WEBAPP', 'https://script.google.com/macros/s/teste/exec');
  vi.stubEnv('AULAO_CONVERSION_KEY', 'teste');
  vi.stubGlobal('fetch', enviar.mockReset());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('Inscrições da aula aberta', () => {
  it('mantém o cadastro de novembro no formato original', async () => {
    enviar.mockResolvedValue(Response.json({ inscricao: 'registrada' }));
    const resposta = await post().send(participante).expect(303);
    expect(JSON.parse(enviar.mock.calls[0][1].body)).toEqual(participante);
    expect(resposta.headers.location).toBe('/aulao/obrigado');
    expect(resposta.headers['set-cookie'][0]).toContain('Path=/aulao/obrigado');
  });

  it('separa a edição, normaliza o e-mail e não emite uma conversão de novembro', async () => {
    enviar.mockResolvedValue(Response.json({ inscricao: 'registrada', eventoLead: null }));
    const resposta = await post().send({ ...formulario, email: '  TESTE@example.invalid ' }).expect(303);
    expect(JSON.parse(enviar.mock.calls[0][1].body)).toEqual({ edicao, participante });
    expect(resposta.headers.location).toBe('/juan/obrigado');
    expect(resposta.headers['set-cookie']).toBeUndefined();
  });

  it('devolve apenas a confirmação para o formulário com JS', async () => {
    enviar.mockResolvedValue(Response.json({ inscricao: 'registrada', eventoLead: 'interno' }));
    const resposta = await post().set('Accept', 'application/json').send(formulario).expect(200);
    expect(resposta.body).toEqual({ inscricao: 'registrada' });
  });

  it('separa janeiro de novembro e dezembro, com ou sem JavaScript', async () => {
    enviar.mockImplementation(async () => Response.json({ inscricao: 'registrada', eventoLead: 'interno' }));
    const resposta = await post().send(janeiro).expect(303);
    expect(JSON.parse(enviar.mock.calls[0][1].body)).toEqual({ edicao: janeiro.edicao, participante });
    expect(resposta.headers.location).toBe('/aula0127/obrigado');
    expect(resposta.headers['set-cookie']).toBeUndefined();
    const comJS = await post().set('Accept', 'application/json').send(janeiro).expect(200);
    expect(comJS.body).toEqual({ inscricao: 'registrada' });
  });

  it('não confirma janeiro quando a integração ainda não reconhece a edição', async () => {
    enviar.mockImplementation(async () => Response.json({ inscricao: 'invalida' }));
    const falha = await post().send(janeiro).expect(503);
    expect(falha.text).toContain('/aula0127#inscricao');
    expect(falha.headers.location).toBeUndefined();
    await post().set('Accept', 'application/json').send(janeiro).expect(503);
    await post().set('Accept', 'application/json').send({ ...janeiro, whatsapp: '123' }).expect(400);
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it.each([{ nome: ' ' }, { edicao: 'outra' }, { email: 'nome@' }, { whatsapp: '123' }])(
    'recusa dados inválidos antes de consultar a planilha (%j)', async (dados) => {
      await post().send({ ...formulario, ...dados }).expect(400);
      expect(enviar).not.toHaveBeenCalled();
    }
  );

  it('não confirma se o script recusar os dados, ficar indisponível ou não estiver configurado', async () => {
    enviar.mockResolvedValueOnce(Response.json({ inscricao: 'invalida' }))
      .mockResolvedValueOnce(new Response('login')).mockRejectedValueOnce(new Error('timeout'));
    for (let i = 0; i < 3; i++) {
      const resposta = await post().send(formulario).expect(503);
      expect(resposta.text).toContain('/juan#inscricao');
      expect(resposta.headers.location).toBeUndefined();
    }
    vi.stubEnv('AULAO_SHEETS_WEBAPP', '');
    await post().set('Accept', 'application/json').send(formulario).expect(503);
    expect(enviar).toHaveBeenCalledTimes(3);
  });
});

// Executa o próprio Apps Script com uma planilha em memória.
it('aceita quem já participou e deduplica o e-mail somente na mesma turma', () => {
  const abas = new Map();
  const planilha = {
    getSheetByName: nome => abas.get(nome),
    insertSheet(nome) {
      const linhas = [];
      const aba = {
        linhas,
        getMaxRows: () => 1,
        insertRowsAfter: vi.fn(),
        setFrozenRows() {}, setColumnWidths() {},
        getLastRow: () => linhas.length,
        getRange(linha) {
          return {
            setValues([valores]) { linhas[linha === 'A1:D1' ? 0 : linha - 1] = valores; return this; },
            setFontWeight() {}, setNumberFormat() {},
            createTextFinder(email) {
              return {
                matchCase() { return this; }, matchEntireCell() { return this; },
                useRegularExpression() { return this; },
                findNext: () => linhas.some(row => row[2] === email),
              };
            },
          };
        },
      };
      abas.set(nome, aba);
      return aba;
    },
  };
  const script = readFileSync(new URL('../../scripts/aulao/inscricoes.gs', import.meta.url), 'utf8');
  const doPost = runInNewContext(script + '\ndoPost', {
    SpreadsheetApp: { openById: () => planilha, flush() {} },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => 'criada' },
    ContentService: { MimeType: {}, createTextOutput: str => ({ setMimeType: () => JSON.parse(str) }) },
  });
  const registrar = dados => doPost({ postData: { contents: JSON.stringify(dados) } });
  expect(registrar(participante).eventoLead).toBe('criada');
  expect(registrar({ edicao, participante: { ...participante, nome: '=teste' } }).eventoLead).toBe('criada');
  expect(registrar({ edicao, participante }).eventoLead).toBeNull();
  expect(registrar({ edicao: 'desconhecida', ...participante }).inscricao).toBe('invalida');
  expect(registrar({ edicao: janeiro.edicao, participante }).eventoLead).toBe('criada');
  expect(registrar({ edicao: janeiro.edicao, participante: { ...participante, email: participante.email.toUpperCase() } }).eventoLead).toBeNull();
  expect(abas.size).toBe(3);
  expect(abas.get('Aulão 14-01-2027').linhas).toHaveLength(2);
  expect(abas.get('Inscrições da LP').linhas).toHaveLength(2);
  expect(abas.get('Aula aberta 17-12-2026').insertRowsAfter).toHaveBeenCalledExactlyOnceWith(1, 100);
  const nova = abas.get('Aula aberta 17-12-2026').linhas;
  expect(nova).toHaveLength(2);
  expect(nova[1].slice(1)).toEqual(["'=teste", participante.email, '11900000000']);
});

describe('Página de janeiro', () => {
  const ler = arquivo => readFileSync(new URL('../../' + arquivo, import.meta.url), 'utf8');
  const lp = ler('public/aula0127/index.html');
  const obrigado = ler('public/aula0127/obrigado.html');
  it('preserva as três prévias do André e acrescenta as três do Celso com legendas locais', () => {
    const grade = lp.split('class="clips"')[1].split('class="syllabus ')[0];
    const aulas = [...grade.matchAll(/href="\/aula0127\/midia\/(\w+)\.mp4"/g)].map(m => m[1]);
    expect(aulas).toEqual(['prompts', 'modelos', 'arquitetura', 'sdd', 'loop', 'skills']);
    expect(lp).not.toMatch(/youtu\.be|youtube\.com/);
    for (const nome of [...aulas, 'filme']) {
      const arquivo = 'public/aula0127/midia/' + nome;
      expect(statSync(new URL('../../' + arquivo + '.mp4', import.meta.url)).size).toBeGreaterThan(0);
      expect(ler(arquivo + '.vtt')).toMatch(/^WEBVTT[\s\S]*-->/);
    }
  });
  it('oferece a trilha completa separadamente, sem reprodução automática', () => {
    expect(lp).toContain('href="/aula0127/midia/titan.mp3"');
    expect(lp).toContain('https://www.scottbuckley.com.au/library/titan/');
    expect(lp).toContain('https://creativecommons.org/licenses/by/4.0/');
    expect(lp).toMatch(/<audio controls preload="none"/);
    expect(lp).not.toMatch(/<(?:audio|video)[^>]*autoplay/);
  });
  it('permite ouvir Titan pelo cabeçalho, durante o filme e depois dos créditos', () => {
    const cabecalho = lp.split('</header>')[0];
    const [convite, controles] = lp.split('class="encore"')[1].split('class="controls"');
    for (const trecho of [cabecalho, convite, controles]) {
      expect(trecho).toMatch(/<a class="listen[^"]*" href="\/aula0127\/midia\/titan\.mp3"/);
    }
    expect(cabecalho).toContain('Ouvir trilha');
    expect(statSync(new URL('../../public/aula0127/midia/titan.mp3', import.meta.url)).size).toBeGreaterThan(0);
  });
  it('oferece o filme compacto e mantém a versão principal disponível', () => {
    const arquivos = lp.match(/data-mobile="(\/aula0127\/midia\/filme-mobile\.mp4)"\s+href="(\/aula0127\/midia\/filme\.mp4)"/);
    expect(arquivos).toBeTruthy();
    const tamanho = caminho => statSync(new URL('../../public' + caminho, import.meta.url)).size;
    expect(tamanho(arquivos[1])).toBeGreaterThan(0);
    expect(tamanho(arquivos[1])).toBeLessThan(tamanho(arquivos[2]));
  });
  it('oferece o Reels em duas resoluções para retrato sem baixar o filme ao abrir a página', () => {
    const link = lp.match(/<a class="film"[^>]+>/)[0];
    const [normal, leve] = ['vertical', 'vertical-leve'].map(tipo => {
      const caminho = link.match(new RegExp('data-' + tipo + '="([^"]+)"'))[1];
      expect(caminho).toBe('/aula0127/midia/filme-' + tipo + '.mp4');
      return statSync(new URL('../../public' + caminho, import.meta.url)).size;
    });
    expect(leve).toBeGreaterThan(0);
    expect(leve).toBeLessThan(normal);
    expect(lp).toMatch(/<video controls playsinline preload="none"/);
    expect(lp).not.toMatch(/<link[^>]+as="video"/);
  });
  it('publica os caminhos de janeiro antes da regra geral do domínio institucional', () => {
    const { rewrites } = JSON.parse(ler('vercel.json'));
    const geral = rewrites.findIndex(item => item.source === '/(.*)');
    expect(rewrites.slice(0, geral)).toEqual(expect.arrayContaining([
      { source: '/aula0127', destination: '/aula0127/index.html' },
      { source: '/aula0127/obrigado', destination: '/aula0127/obrigado.html' },
    ]));
  });
  it('envia a edição correta, mantém o mesmo horário e recupera o grupo da página original', () => {
    expect(lp).toContain('id="inscricao"');
    expect(lp).toContain('action="/api/aulao-inscricao" method="post"');
    expect(lp).toContain('name="edicao" value="' + janeiro.edicao + '"');
    const data = janeiro.edicao + 'T19:30:00-03:00';
    for (const pagina of [lp, obrigado]) expect(pagina).toContain('datetime="' + data + '"');
    const utc = new Date(data).toISOString().replace(/[-:]|\.000/g, '');
    expect(ler('public/aula0127/aula.ics')).toContain('DTSTART:' + utc);
    const grupo = /href="https:\/\/chat\.whatsapp\.com\/[^"]+"/;
    expect(obrigado).toContain(ler('public/aulao/obrigado.html').match(grupo)[0]);
  });
});
