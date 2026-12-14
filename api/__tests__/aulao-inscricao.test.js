import { readFileSync } from 'node:fs';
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
  expect(abas.size).toBe(2);
  expect(abas.get('Inscrições da LP').linhas).toHaveLength(2);
  expect(abas.get('Aula aberta 17-12-2026').insertRowsAfter).toHaveBeenCalledExactlyOnceWith(1, 100);
  const nova = abas.get('Aula aberta 17-12-2026').linhas;
  expect(nova).toHaveLength(2);
  expect(nova[1].slice(1)).toEqual(["'=teste", participante.email, '11900000000']);
});
