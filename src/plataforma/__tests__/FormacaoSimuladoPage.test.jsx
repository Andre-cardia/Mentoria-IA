import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({ handler: null, fake: null, rpc: vi.fn() }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return { supabase: { from: (t) => h.fake.from(t), rpc: (...args) => h.rpc(...args) } };
});
vi.mock('../components/Layout', () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));

import FormacaoSimuladoPage from '../pages/FormacaoSimuladoPage';
import { eqValue } from '../../test/supabaseQuery';

const COURSE = { id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA' };
const DRAW = {
  attempt_id: 'att-1', attempts_used: 0, max_attempts: 2, best_score: null,
  questions: [
    { id: 'p1', question: 'O que é um prompt?', quiz_options: [{ id: 'o2', label: 'Um modelo', order: 1 }, { id: 'o1', label: 'Uma instrução', order: 0 }] },
    { id: 'p2', question: 'O que é RAG?', quiz_options: [{ id: 'o3', label: 'Busca + geração', order: 0 }, { id: 'o4', label: 'Um banco', order: 1 }] },
  ],
};

let doneAttempts;

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/formacoes/fundamentos-da-ia/simulado']}>
      <Routes><Route path="/formacoes/:slug/simulado" element={<FormacaoSimuladoPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('FormacaoSimuladoPage — simulado do curso', () => {
  beforeEach(() => {
    h.fake.calls.length = 0;
    doneAttempts = [];
    h.handler = (call) => {
      if (call.table === 'courses') return { data: COURSE, error: null };
      if (call.table === 'course_quiz_attempts') {
        // Como o banco: sem o filtro, a tentativa aberta viria junto.
        const onlyDone = call.filters.some(([op, col, val]) => op === 'not.is' && col === 'completed_at' && val === null);
        return { data: onlyDone ? doneAttempts.filter((a) => a.completed_at !== null) : doneAttempts, error: null };
      }
      return { data: null, error: null };
    };
    h.rpc = vi.fn((name) => {
      if (name === 'start_course_quiz') return Promise.resolve({ data: DRAW, error: null });
      if (name === 'submit_course_quiz') {
        return Promise.resolve({
          data: {
            id: 'att-1', score: 50, correct: 1, total: 2, passed: false,
            correct_map: { p1: 'o1', p2: 'o3' }, attempts_used: 1, max_attempts: 2, best_score: 50,
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });
  });

  it('pede o sorteio ao servidor e envia só as respostas das perguntas sorteadas', async () => {
    renderPage();
    expect(await screen.findByText('O que é um prompt?')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('start_course_quiz', { p_course_id: 'c1' });

    const send = screen.getByRole('button', { name: /Enviar respostas \(0\/2\)/ });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByText('Uma instrução'));
    await userEvent.click(screen.getByText('Um banco'));
    await userEvent.click(screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ }));

    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('submit_course_quiz', {
      p_attempt_id: 'att-1',
      p_answers: { p1: 'o1', p2: 'o4' },
    }));
    expect(await screen.findByText('50%')).toBeInTheDocument();
    expect(screen.getByText(/1 de 2 corretas · Não aprovado/)).toBeInTheDocument();
    expect(screen.getByText('Resta 1 tentativa, com novo sorteio.')).toBeInTheDocument();
    expect(screen.getByTestId('course-quiz-status')).toHaveTextContent('Tentativas: 1 de 2');
    expect(screen.getByText('✕ Errada')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Nova tentativa' }));
    await waitFor(() => expect(h.rpc.mock.calls.filter(([n]) => n === 'start_course_quiz')).toHaveLength(2));
  });

  it('lê só as tentativas concluídas do próprio aluno', async () => {
    doneAttempts = [
      { score: 40, completed_at: '2026-11-30T10:00:00Z' },
      // Aberta: não conta, senão a tela daria "2 de 2" e esgotado.
      { score: null, completed_at: null },
    ];
    renderPage();
    expect(await screen.findByText('O que é um prompt?')).toBeInTheDocument();
    const call = h.fake.calls.find((c) => c.table === 'course_quiz_attempts');
    expect(eqValue(call, 'course_id')).toBe('c1');
    expect(eqValue(call, 'user_id')).toBe('u1');
    expect(call.filters).toContainEqual(['not.is', 'completed_at', null]);
    expect(screen.queryByText('Tentativas esgotadas')).toBeNull();
    expect(h.rpc).toHaveBeenCalledWith('start_course_quiz', { p_course_id: 'c1' });
  });

  it('com duas tentativas feitas mostra tentativas esgotadas sem sortear', async () => {
    doneAttempts = [{ score: 40, completed_at: '2026-11-30T10:00:00Z' }, { score: 60, completed_at: '2026-11-30T11:00:00Z' }];
    renderPage();
    expect(await screen.findByText('Tentativas esgotadas')).toBeInTheDocument();
    expect(screen.getByText(/sua melhor nota foi 60%/)).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('servidor recusando com NHF04 mostra tentativas esgotadas', async () => {
    h.rpc = vi.fn(() => Promise.resolve({ data: null, error: { code: 'NHF04', message: 'esgotadas' } }));
    renderPage();
    expect(await screen.findByText('Tentativas esgotadas')).toBeInTheDocument();
  });

  it('sorteio sem perguntas mostra erro e não oferece envio', async () => {
    h.rpc = vi.fn(() => Promise.resolve({ data: { ...DRAW, questions: [] }, error: null }));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('ainda não tem perguntas');
    expect(screen.queryByRole('button', { name: /Enviar respostas/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('falha no sorteio: Tentar de novo sorteia outra vez', async () => {
    let calls = 0;
    h.rpc = vi.fn(() => {
      calls += 1;
      return Promise.resolve(calls === 1
        ? { data: null, error: { code: '500', message: 'boom' } }
        : { data: DRAW, error: null });
    });
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível preparar o simulado');
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('O que é um prompt?')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it('falha no envio (não NHF04) mostra erro e mantém a prova', async () => {
    h.rpc = vi.fn((name) => Promise.resolve(name === 'start_course_quiz'
      ? { data: DRAW, error: null }
      : { data: null, error: { code: '500', message: 'boom' } }));
    renderPage();
    await userEvent.click(await screen.findByText('Uma instrução'));
    await userEvent.click(screen.getByText('Um banco'));
    await userEvent.click(screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível enviar suas respostas');
    expect(screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ })).toBeEnabled();
    expect(screen.queryByText('Tentativas esgotadas')).toBeNull();
    expect(h.rpc.mock.calls.filter(([n]) => n === 'start_course_quiz')).toHaveLength(1);
  });

  it('tentativa já enviada (22023) recomeça pedindo o sorteio de novo', async () => {
    const NEXT = { ...DRAW, attempt_id: 'att-2', attempts_used: 1 };
    let starts = 0;
    h.rpc = vi.fn((name) => {
      if (name === 'start_course_quiz') {
        starts += 1;
        return Promise.resolve({ data: starts === 1 ? DRAW : NEXT, error: null });
      }
      return Promise.resolve({ data: null, error: { code: '22023', message: 'Esta tentativa já foi enviada' } });
    });
    renderPage();
    await userEvent.click(await screen.findByText('Uma instrução'));
    await userEvent.click(screen.getByText('Um banco'));
    await userEvent.click(screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ }));
    await waitFor(() => expect(starts).toBe(2));
    expect(await screen.findByRole('button', { name: /Enviar respostas \(0\/2\)/ })).toBeDisabled();
    expect(screen.getByTestId('course-quiz-status')).toHaveTextContent('Tentativas: 1 de 2');
    expect(screen.getByRole('alert')).toHaveTextContent('não vale mais');
  });

  it('tentativa descartada ou simulado mudou (22023) também recomeça com aviso', async () => {
    let starts = 0;
    h.rpc = vi.fn((name) => {
      if (name === 'start_course_quiz') {
        starts += 1;
        return Promise.resolve({ data: { ...DRAW, attempt_id: `att-${starts}` }, error: null });
      }
      return Promise.resolve({ data: null, error: { code: '22023', message: 'O simulado mudou desde o sorteio' } });
    });
    renderPage();
    await userEvent.click(await screen.findByText('Uma instrução'));
    await userEvent.click(screen.getByText('Um banco'));
    await userEvent.click(screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ }));
    await waitFor(() => expect(starts).toBe(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('o simulado mudou');
    expect(screen.getByRole('button', { name: /Enviar respostas \(0\/2\)/ })).toBeDisabled();
  });

  it('pergunta sem opções não trava o envio', async () => {
    h.rpc = vi.fn((name) => Promise.resolve(name === 'start_course_quiz'
      ? { data: { ...DRAW, questions: [...DRAW.questions, { id: 'p3', question: 'Sem opções', quiz_options: [] }] }, error: null }
      : { data: { id: 'att-1', score: 100, correct: 2, total: 3, correct_map: {}, attempts_used: 1, best_score: 100 }, error: null }));
    renderPage();
    await userEvent.click(await screen.findByText('Uma instrução'));
    await userEvent.click(screen.getByText('Busca + geração'));
    const send = screen.getByRole('button', { name: /Enviar respostas \(2\/2\)/ });
    expect(send).toBeEnabled();
    await userEvent.click(send);
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith('submit_course_quiz', {
      p_attempt_id: 'att-1',
      p_answers: { p1: 'o1', p2: 'o3' },
    }));
  });

  it('mostra a nota de aprovação compartilhada', async () => {
    renderPage();
    expect(await screen.findByTestId('course-quiz-status')).toHaveTextContent('Aprova com 70% ou mais');
  });

  it('curso inexistente ou rascunho: Formação não encontrada', async () => {
    h.handler = () => ({ data: null, error: null });
    renderPage();
    expect(await screen.findByText('Formação não encontrada')).toBeInTheDocument();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
