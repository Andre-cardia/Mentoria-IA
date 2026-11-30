import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));

import QuizBuilder from '../components/QuizBuilder';

const QUIZ = [
  {
    id: 'q1',
    question: 'O que é um LLM?',
    order: 0,
    quiz_options: [
      { id: 'o2', label: 'Um banco de dados', is_correct: false, order: 1 },
      { id: 'o1', label: 'Um modelo de linguagem', is_correct: true, order: 0 },
    ],
  },
];

describe('QuizBuilder — gabarito via RPC de admin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.from.mockReset();
  });

  it('carrega questões e gabarito por admin_get_quiz, sem ler quiz_options direto', async () => {
    mocks.rpc.mockResolvedValue({ data: QUIZ, error: null });
    render(<QuizBuilder lessonId="lesson-1" />);

    expect(await screen.findByDisplayValue('O que é um LLM?')).toBeInTheDocument();
    expect(mocks.rpc).toHaveBeenCalledWith('admin_get_quiz', { p_lesson_id: 'lesson-1' });
    expect(mocks.from).not.toHaveBeenCalled();

    const options = screen.getAllByPlaceholderText(/^Opção \d+\.\.\.$/);
    expect(options.map((o) => /** @type {HTMLInputElement} */ (o).value)).toEqual([
      'Um modelo de linguagem',
      'Um banco de dados',
    ]);
    const radios = /** @type {HTMLInputElement[]} */ (screen.getAllByRole('radio'));
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
  });

  it('mostra erro e bloqueia a edição quando a RPC recusa (não admin)', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Apenas administradores' } });
    render(<QuizBuilder lessonId="lesson-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o quiz');
    expect(screen.queryByRole('button', { name: 'Salvar Quiz' })).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('RPC rejeitada não deixa o carregamento infinito nem permite salvar', async () => {
    mocks.rpc.mockRejectedValue(new Error('rede caiu'));
    render(<QuizBuilder lessonId="lesson-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o quiz');
    expect(screen.queryByText('Carregando quiz...')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar Quiz' })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/^Texto da questão/)).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('quiz vazio abre o editor com uma questão em branco', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    render(<QuizBuilder lessonId="lesson-1" />);

    expect(await screen.findByPlaceholderText('Texto da questão 1...')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Salvar Quiz' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('erro ao salvar não é reportado como salvo', async () => {
    mocks.rpc.mockResolvedValue({ data: QUIZ, error: null });
    const insertOptions = vi.fn(() => Promise.resolve({ error: { message: 'permission denied' } }));
    mocks.from.mockImplementation((table) => {
      if (table === 'quiz_questions') {
        return {
          delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
          insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'q-new' }, error: null }) }) }),
        };
      }
      return { insert: insertOptions };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(<QuizBuilder lessonId="lesson-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Salvar Quiz' }));

    expect(await screen.findByText(/Erro ao salvar o quiz/)).toBeInTheDocument();
    await waitFor(() => expect(insertOptions).toHaveBeenCalled());
    expect(screen.queryByText('✓ Quiz salvo!')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar Quiz' })).toBeEnabled();
  });
});

describe('QuizBuilder — limite de questões', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReset();
  });

  function quizWith(n) {
    return Array.from({ length: n }, (_, i) => ({
      id: `q${i}`,
      question: `Pergunta ${i + 1}`,
      order: i,
      quiz_options: [
        { id: `q${i}-a`, label: 'Certa', is_correct: true, order: 0 },
        { id: `q${i}-b`, label: 'Errada', is_correct: false, order: 1 },
      ],
    }));
  }

  it('com maxQuestions atingido desabilita adicionar e avisa', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(10), error: null });
    render(<QuizBuilder lessonId="lesson-1" maxQuestions={10} />);

    expect(await screen.findByDisplayValue('Pergunta 10')).toBeInTheDocument();
    const add = screen.getByRole('button', { name: '+ Adicionar Questão' });
    expect(add).toBeDisabled();
    expect(screen.getByText('Limite de 10 questões atingido.')).toBeInTheDocument();
    fireEvent.click(add);
    expect(screen.queryByPlaceholderText('Texto da questão 11...')).not.toBeInTheDocument();
  });

  it('abaixo do limite permite adicionar até chegar nele', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(9), error: null });
    render(<QuizBuilder lessonId="lesson-1" maxQuestions={10} />);

    const add = await screen.findByRole('button', { name: '+ Adicionar Questão' });
    expect(add).toBeEnabled();
    fireEvent.click(add);
    expect(screen.getByPlaceholderText('Texto da questão 10...')).toBeInTheDocument();
    expect(add).toBeDisabled();
  });

  it('sem maxQuestions não há limite', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(12), error: null });
    render(<QuizBuilder lessonId="lesson-1" />);

    expect(await screen.findByRole('button', { name: '+ Adicionar Questão' })).toBeEnabled();
    expect(screen.queryByText(/Limite de/)).not.toBeInTheDocument();
  });

  it('11 questões carregadas com limite 10: salvar é bloqueado sem apagar nem inserir', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(11), error: null });
    const remove = vi.fn();
    const insert = vi.fn();
    mocks.from.mockImplementation(() => ({ delete: remove, insert }));
    const onSaved = vi.fn();
    render(<QuizBuilder lessonId="lesson-1" maxQuestions={10} onSaved={onSaved} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Salvar Quiz' }));

    expect(await screen.findByText(/O limite é de 10 questões/)).toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('exatamente 10 questões com limite 10 salva', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(10), error: null });
    const questionInsert = vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'q-new' }, error: null }) }) }));
    mocks.from.mockImplementation((table) => {
      if (table === 'quiz_questions') {
        return { delete: () => ({ eq: () => Promise.resolve({ error: null }) }), insert: questionInsert };
      }
      return { insert: () => Promise.resolve({ error: null }) };
    });
    const onSaved = vi.fn();
    render(<QuizBuilder lessonId="lesson-1" maxQuestions={10} onSaved={onSaved} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Salvar Quiz' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(10));
    expect(questionInsert).toHaveBeenCalledTimes(10);
    expect(screen.getByText('✓ Quiz salvo!')).toBeInTheDocument();
  });

  it('avisa onSaved com a quantidade de questões salvas', async () => {
    mocks.rpc.mockResolvedValue({ data: quizWith(2), error: null });
    mocks.from.mockImplementation((table) => {
      if (table === 'quiz_questions') {
        return {
          delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
          insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'q-new' }, error: null }) }) }),
        };
      }
      return { insert: () => Promise.resolve({ error: null }) };
    });
    const onSaved = vi.fn();
    render(<QuizBuilder lessonId="lesson-1" maxQuestions={10} onSaved={onSaved} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Salvar Quiz' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(2));
  });
});
