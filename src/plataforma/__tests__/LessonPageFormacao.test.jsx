import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({ handler: null, fake: null, completed: new Set(), toggle: vi.fn(), quizProps: [] }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return { supabase: { from: (t) => h.fake.from(t) } };
});
vi.mock('../components/Layout', () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock('../components/LessonPlayer', () => ({ default: () => <div>player</div> }));
vi.mock('../components/LessonQA', () => ({ default: () => null }));
vi.mock('../components/LessonQuiz', () => ({
  default: (props) => { h.quizProps.push(props); return <div>quiz {props.maxAttempts ?? 'sem limite'}</div>; },
}));
vi.mock('../hooks/useLessonProgress', () => ({
  useLessonProgress: () => ({
    isComplete: (id) => h.completed.has(id),
    toggleComplete: (id) => { h.toggle(id); return Promise.resolve(); },
    marking: false,
  }),
}));

import LessonPage from '../pages/LessonPage';
import { eqValue } from '../../test/supabaseQuery';

const COURSE = {
  id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA',
  modules: [
    {
      id: 'm1', title: 'Introdução', order: 0,
      lessons: [
        { id: 'l1', title: 'O que é IA', lesson_type: 'video', order: 0 },
        { id: 'l2', title: 'História', lesson_type: 'text', order: 1 },
        { id: 'q1', title: 'Simulado do módulo', lesson_type: 'quiz', order: 2, quiz_questions: [{ id: 'x' }] },
      ],
    },
    { id: 'm2', title: 'Prompts', order: 1, lessons: [{ id: 'l3', title: 'Prompt básico', lesson_type: 'video', order: 0 }] },
  ],
};

const LESSONS = {
  l1: { id: 'l1', title: 'O que é IA', lesson_type: 'video', video_url: 'https://vimeo.com/1' },
  l2: { id: 'l2', title: 'História', lesson_type: 'text', content: '' },
  q1: { id: 'q1', title: 'Simulado do módulo', lesson_type: 'quiz' },
};

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/formacoes/:slug/aulas/:lessonId" element={<LessonPage />} />
        <Route path="/cursos/:moduleId/aulas/:lessonId" element={<LessonPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LessonPage na rota das Formações', () => {
  beforeEach(() => {
    h.fake.calls.length = 0;
    h.completed = new Set();
    h.toggle = vi.fn();
    h.quizProps = [];
    h.handler = (call) => {
      if (call.table === 'lessons') return { data: LESSONS[eqValue(call, 'id')] ?? null, error: null };
      if (call.table === 'courses') return { data: COURSE, error: null };
      return { data: null, error: { message: 'inesperado' } };
    };
  });

  it('migalhas e links ficam sob /formacoes, sem passar por /cursos', async () => {
    renderAt('/formacoes/fundamentos-da-ia/aulas/l2');

    const crumbs = await screen.findByRole('navigation', { name: 'Caminho' });
    expect(await within(crumbs).findByRole('link', { name: 'Formações' })).toHaveAttribute('href', '/formacoes');
    expect(within(crumbs).getByRole('link', { name: 'Fundamentos da IA' })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia');
    expect(crumbs).toHaveTextContent('Aula 2 de 3');

    expect(screen.getByRole('link', { name: '← Anterior' })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia/aulas/l1');
    // Depois da última aula do módulo vem o simulado do módulo.
    expect(screen.getByRole('link', { name: 'Próxima →' })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia/aulas/q1');

    const list = screen.getByRole('complementary', { name: 'Aulas do curso' });
    expect(within(list).getByRole('link', { name: 'Módulo 1 · Introdução' })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia');
    // O progresso da lista cobre só as aulas listadas (as comuns do módulo atual).
    expect(within(list).getByText('0 de 2 concluídas')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /Simulado do Módulo/ })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia/aulas/q1');

    for (const link of screen.getAllByRole('link')) {
      expect(link.getAttribute('href')).not.toMatch(/^\/cursos/);
    }
    expect(h.fake.calls.some((c) => c.table === 'modules')).toBe(false);
    const courseCall = h.fake.calls.find((c) => c.table === 'courses');
    expect(eqValue(courseCall, 'slug')).toBe('fundamentos-da-ia');
    expect(eqValue(courseCall, 'status')).toBe('published');
  });

  it('concluir a última aula do módulo avança para o simulado', async () => {
    renderAt('/formacoes/fundamentos-da-ia/aulas/l2');
    await userEvent.click(await screen.findByRole('button', { name: 'Concluir e avançar' }));
    expect(h.toggle).toHaveBeenCalledWith('l2');
    expect(await screen.findByText('quiz 2')).toBeInTheDocument();
  });

  it('simulado do módulo usa LessonQuiz com 2 tentativas e não conta como aula', async () => {
    renderAt('/formacoes/fundamentos-da-ia/aulas/q1');
    expect(await screen.findByText('quiz 2')).toBeInTheDocument();
    expect(h.quizProps.at(-1)).toMatchObject({ lessonId: 'q1', maxAttempts: 2 });
    expect(screen.getByRole('navigation', { name: 'Caminho' })).toHaveTextContent('Simulado do Módulo 1');
    expect(screen.queryByRole('button', { name: /Marcar como concluída|Concluir e avançar/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Próxima →' })).toHaveAttribute('href', '/formacoes/fundamentos-da-ia/aulas/l3');
  });

  it('quiz a mais fora do esboço cai no módulo que o contém', async () => {
    const course = structuredClone(COURSE);
    course.modules[0].lessons.push({ id: 'qx', title: 'Quiz antigo', lesson_type: 'quiz', order: 3, quiz_questions: [] });
    h.handler = (call) => {
      if (call.table === 'lessons') return { data: { id: 'qx', title: 'Quiz antigo', lesson_type: 'quiz' }, error: null };
      if (call.table === 'courses') return { data: course, error: null };
      return { data: null, error: null };
    };
    renderAt('/formacoes/fundamentos-da-ia/aulas/qx');
    expect(await screen.findByText('quiz 2')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Caminho' })).toHaveTextContent('Simulado do Módulo 1');
    const list = screen.getByRole('complementary', { name: 'Aulas do curso' });
    expect(within(list).getByRole('link', { name: 'Módulo 1 · Introdução' })).toBeInTheDocument();
    expect(within(list).getByText('0 de 2 concluídas')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /O que é IA/ })).toBeInTheDocument();
  });

  it('aula de outro curso ou curso em rascunho: aula não encontrada', async () => {
    h.handler = (call) => {
      if (call.table === 'lessons') return { data: LESSONS.l1, error: null };
      return { data: null, error: null };
    };
    renderAt('/formacoes/rascunho/aulas/l1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Aula não encontrada nesta formação.');
    expect(screen.queryByText('player')).toBeNull();
  });

  it('mentoria segue igual: /cursos, módulo e quiz sem limite', async () => {
    h.handler = (call) => {
      if (call.table === 'lessons') return { data: LESSONS.q1, error: null };
      if (call.table === 'modules') {
        return { data: { id: 'mm', title: 'Módulo da mentoria', lessons: [{ id: 'q1', title: 'Quiz', lesson_type: 'quiz', order: 0 }] }, error: null };
      }
      return { data: null, error: null };
    };
    renderAt('/cursos/mm/aulas/q1');
    expect(await screen.findByText('quiz sem limite')).toBeInTheDocument();
    const crumbs = screen.getByRole('navigation', { name: 'Caminho' });
    expect(within(crumbs).getByRole('link', { name: 'Trilhas' })).toHaveAttribute('href', '/cursos');
    expect(crumbs).toHaveTextContent('Aula 1 de 1');
    expect(screen.getByRole('button', { name: 'Marcar como concluída' })).toBeInTheDocument();
    expect(h.fake.calls.some((c) => c.table === 'courses')).toBe(false);
  });

  it('aula de módulo em breve não abre e sai da navegação (admin lê a aula, o esboço não)', async () => {
    const soon = {
      ...COURSE,
      modules: [
        COURSE.modules[0],
        { ...COURSE.modules[1], coming_soon: true },
      ],
    };
    h.handler = (call) => {
      if (call.table === 'lessons') {
        const id = eqValue(call, 'id');
        return { data: LESSONS[id] ?? (id === 'l3' ? { id: 'l3', title: 'Prompt básico', lesson_type: 'video' } : null), error: null };
      }
      if (call.table === 'courses') return { data: soon, error: null };
      return { data: null, error: { message: 'inesperado' } };
    };
    const { unmount } = renderAt('/formacoes/fundamentos-da-ia/aulas/l3');
    expect(await screen.findByText('Aula não encontrada nesta formação.')).toBeInTheDocument();
    expect(h.fake.calls.find((c) => c.table === 'courses').columns).toContain('coming_soon');
    unmount();

    // O simulado do módulo 1 é o fim da sequência: nada do módulo em breve vem depois.
    renderAt('/formacoes/fundamentos-da-ia/aulas/q1');
    await screen.findByText('quiz 2');
    expect(screen.queryByRole('link', { name: 'Próxima →' })).toBeNull();
  });
});
