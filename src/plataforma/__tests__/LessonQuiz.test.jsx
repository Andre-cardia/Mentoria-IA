import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LessonQuiz from '../components/LessonQuiz';

const mockUser = { id: 'user-123' };
const mockRpc = vi.fn();

let questionsResult;
let attemptsResult;
let submitResult;
let userResult;

function eqReturning(value) {
  return vi.fn(() => value);
}

vi.mock('../../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn(() => Promise.resolve(userResult)),
    },
    rpc: vi.fn((name, params) => {
      mockRpc(name, params);
      return Promise.resolve(submitResult);
    }),
    from: vi.fn((table) => {
      if (table === 'quiz_questions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => {
              return {
                order: vi.fn(() => Promise.resolve(questionsResult)),
              };
            }),
          })),
        };
      }

      if (table === 'quiz_attempts') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((_col, lessonId) => ({
              eq: vi.fn(() => ({
                order: vi.fn(() => Promise.resolve(
                  typeof attemptsResult === 'function' ? attemptsResult(lessonId) : attemptsResult,
                )),
              })),
            })),
          })),
        };
      }

      return { select: vi.fn(() => ({ eq: eqReturning(Promise.resolve({ data: [], error: null })) })) };
    }),
  },
}));

describe('LessonQuiz', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    userResult = { data: { user: mockUser }, error: null };
    questionsResult = {
      data: [
        {
          id: 'question-1',
          question: 'Qual resposta esta correta?',
          order: 0,
          quiz_options: [
            { id: 'option-2', label: 'Resposta B', order: 1 },
            { id: 'option-1', label: 'Resposta A', order: 0 },
          ],
        },
      ],
      error: null,
    };
    attemptsResult = { data: [], error: null };
    submitResult = {
      data: {
        id: 'attempt-1', score: 100, correct: 1, total: 1,
        correct_map: { 'question-1': 'option-1' },
        completed_at: '2026-05-08T12:00:00Z', points_earned: 20,
      },
      error: null,
    };
  });

  it('salva a tentativa no servidor antes de exibir o resultado', async () => {
    render(<LessonQuiz lessonId="lesson-1" />);

    await screen.findByText('Qual resposta esta correta?');
    fireEvent.click(screen.getByText('Resposta A'));
    fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('submit_quiz_attempt', {
        p_lesson_id: 'lesson-1',
        p_answers: { 'question-1': 'option-1' },
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('100%')).toHaveLength(2);
    });
    expect(screen.getByText(/1 de 1 correta/i)).toBeTruthy();
    expect(screen.getByText(/\+20 pontos na Corrida Estelar/)).toBeTruthy();
  });

  it('não promete pontos quando a nota fica abaixo de 70%', async () => {
    submitResult = {
      data: { id: 'attempt-2', score: 0, correct: 0, total: 1, correct_map: { 'question-1': 'option-1' }, completed_at: '2026-05-08T12:00:00Z', points_earned: 0 },
      error: null,
    };
    render(<LessonQuiz lessonId="lesson-1" />);

    await screen.findByText('Qual resposta esta correta?');
    fireEvent.click(screen.getByText('Resposta B'));
    fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

    expect(await screen.findByText(/Acerte 70% ou mais/)).toBeTruthy();
    expect(screen.queryByText(/pontos na Corrida Estelar$/)).toBeNull();
  });

  it('mostra erro e nao exibe resultado quando o Supabase rejeita o salvamento', async () => {
    submitResult = { data: null, error: { message: 'denied' } };

    render(<LessonQuiz lessonId="lesson-1" />);

    await screen.findByText('Qual resposta esta correta?');
    fireEvent.click(screen.getByText('Resposta A'));
    fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

    expect(await screen.findByText(/não foi possível salvar suas respostas/i)).toBeTruthy();
    expect(screen.queryByText('100%')).toBeNull();
  });

  describe('com limite de tentativas (simulado de formação)', () => {
    it('mostra tentativas usadas, restantes e a melhor nota', async () => {
      attemptsResult = { data: [{ id: 'a1', score: 40, completed_at: '2026-11-30T10:00:00Z' }], error: null };
      render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      const status = await screen.findByTestId('quiz-attempts-status');
      await waitFor(() => expect(status).toHaveTextContent('Tentativas: 1 de 2'));
      expect(status).toHaveTextContent('Restam 1');
      expect(status).toHaveTextContent('Melhor nota: 40%');
    });

    it('depois da segunda tentativa não oferece tentar novamente', async () => {
      attemptsResult = { data: [{ id: 'a1', score: 40, completed_at: '2026-11-30T10:00:00Z' }], error: null };
      render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 1 de 2'));
      fireEvent.click(screen.getByText('Resposta A'));
      fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 2 de 2'));
      expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Melhor nota: 100% · Aprovado');
      expect(screen.queryByRole('button', { name: /tentar novamente/i })).toBeNull();
    });

    it('com as tentativas esgotadas bloqueia o envio', async () => {
      attemptsResult = {
        data: [
          { id: 'a2', score: 60, completed_at: '2026-11-30T11:00:00Z' },
          { id: 'a1', score: 40, completed_at: '2026-11-30T10:00:00Z' },
        ],
        error: null,
      };
      render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      expect(await screen.findByText('Tentativas esgotadas')).toBeTruthy();
      expect(screen.getByText(/sua melhor nota foi 60%/)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /submeter prova/i })).toBeNull();
    });

    it('quando o servidor recusa com NHF04, mostra tentativas esgotadas', async () => {
      submitResult = { data: null, error: { code: 'NHF04', message: 'Tentativas esgotadas para este simulado.' } };
      render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      await screen.findByText('Qual resposta esta correta?');
      fireEvent.click(screen.getByText('Resposta A'));
      fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

      expect(await screen.findByText('Tentativas esgotadas')).toBeTruthy();
      expect(screen.queryByText(/não foi possível salvar/i)).toBeNull();
    });

    it('depois do NHF04 relê as tentativas para mostrar contagem e melhor nota certas', async () => {
      // A tela abriu sem tentativas; outra aba usou as duas nesse meio tempo.
      let reads = 0;
      attemptsResult = () => {
        reads += 1;
        return reads === 1
          ? { data: [], error: null }
          : {
            data: [
              { id: 'a2', score: 80, completed_at: '2026-11-30T11:00:00Z' },
              { id: 'a1', score: 30, completed_at: '2026-11-30T10:00:00Z' },
            ],
            error: null,
          };
      };
      submitResult = { data: null, error: { code: 'NHF04', message: 'esgotadas' } };
      render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 0 de 2'));
      fireEvent.click(await screen.findByText('Resposta A'));
      fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));

      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 2 de 2'));
      expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Melhor nota: 80% · Aprovado');
      expect(await screen.findByText(/sua melhor nota foi 80%/)).toBeTruthy();
    });

    it('trocar de aula zera resultado, respostas, tentativas e o limite atingido', async () => {
      attemptsResult = (lessonId) => (lessonId === 'lesson-1'
        ? { data: [{ id: 'a1', score: 40, completed_at: '2026-11-30T10:00:00Z' }], error: null }
        : { data: [], error: null });
      submitResult = { data: null, error: { code: 'NHF04', message: 'esgotadas' } };
      const { rerender } = render(<LessonQuiz lessonId="lesson-1" maxAttempts={2} />);

      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 1 de 2'));
      fireEvent.click(screen.getByText('Resposta A'));
      fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));
      expect(await screen.findByText('Tentativas esgotadas')).toBeTruthy();

      rerender(<LessonQuiz lessonId="lesson-2" maxAttempts={2} />);

      const send = await screen.findByRole('button', { name: /submeter prova \(0\/1\)/i });
      expect(send).toBeDisabled();
      expect(screen.queryByText('Tentativas esgotadas')).toBeNull();
      await waitFor(() => expect(screen.getByTestId('quiz-attempts-status')).toHaveTextContent('Tentativas: 0 de 2'));
      expect(screen.getByTestId('quiz-attempts-status')).not.toHaveTextContent('Melhor nota');
    });

    it('trocar de aula some com o resultado da aula anterior', async () => {
      const { rerender } = render(<LessonQuiz lessonId="lesson-1" />);
      await screen.findByText('Qual resposta esta correta?');
      fireEvent.click(screen.getByText('Resposta A'));
      fireEvent.click(screen.getByRole('button', { name: /submeter prova/i }));
      expect(await screen.findByText(/1 de 1 correta/i)).toBeTruthy();

      rerender(<LessonQuiz lessonId="lesson-2" />);
      expect(await screen.findByRole('button', { name: /submeter prova \(0\/1\)/i })).toBeTruthy();
      expect(screen.queryByText(/1 de 1 correta/i)).toBeNull();
    });

    it('sem limite (mentoria) não mostra contagem de tentativas', async () => {
      render(<LessonQuiz lessonId="lesson-1" />);
      await screen.findByText('Qual resposta esta correta?');
      expect(screen.queryByTestId('quiz-attempts-status')).toBeNull();
    });
  });
});
