import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';

const h = vi.hoisted(() => ({ handler: null, fake: null, completed: new Set() }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return { supabase: { from: (t) => h.fake.from(t) } };
});
vi.mock('../components/Layout', () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../hooks/useLessonProgress', () => ({
  useLessonProgress: () => ({ isComplete: (id) => h.completed.has(id) }),
}));

import FormacaoPage from '../pages/FormacaoPage';
import { eqValue } from '../../test/supabaseQuery';

const questions = (n) => Array.from({ length: n }, (_, i) => ({ id: `qq${i}` }));

function makeCourse() {
  return {
    id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA', description: '<p>Do zero à prática.</p>', cover_url: null,
    modules: [
      {
        id: 'm2', title: 'Prompts', order: 1,
        lessons: [
          { id: 'l3', title: 'Prompt básico', duration: 600, lesson_type: 'video', order: 0 },
          // Simulado sem perguntas: não aparece.
          { id: 'q2', title: 'Simulado do módulo', lesson_type: 'quiz', order: 1, quiz_questions: [] },
        ],
      },
      {
        id: 'm1', title: 'Introdução', order: 0,
        lessons: [
          // Simulado gravado antes das aulas: mesmo assim aparece por último.
          { id: 'q1', title: 'Simulado do módulo', lesson_type: 'quiz', order: 0, quiz_questions: questions(3) },
          { id: 'l1', title: 'O que é IA', duration: 300, lesson_type: 'video', order: 1 },
          { id: 'l2', title: 'História', duration: 1500, lesson_type: 'text', order: 2 },
        ],
      },
    ],
  };
}

let course;
let courseAttempts;
let moduleAttempts;

// Aplica o filtro "completed_at is not null" como o banco faria: sem ele,
// a tentativa aberta do fixture seria contada.
function applyCompletedFilter(call, rows) {
  const filtered = call.filters.some(([op, col, val]) => op === 'not.is' && col === 'completed_at' && val === null);
  return filtered ? rows.filter((r) => r.completed_at !== null) : rows;
}

function handler(call) {
  if (call.table === 'courses') return { data: course, error: null };
  if (call.table === 'quiz_attempts') return moduleAttempts;
  if (call.table === 'course_quiz_attempts') return { data: applyCompletedFilter(call, courseAttempts), error: null };
  return { data: [], error: null };
}

function LessonStub() {
  const { lessonId } = useParams();
  return <p>Aula {lessonId}</p>;
}

function renderAt(slug = 'fundamentos-da-ia') {
  return render(
    <MemoryRouter initialEntries={[`/formacoes/${slug}`]}>
      <Routes>
        <Route path="/formacoes/:slug" element={<FormacaoPage />} />
        <Route path="/formacoes/:slug/aulas/:lessonId" element={<LessonStub />} />
        <Route path="/formacoes/:slug/simulado" element={<p>Simulado do curso aberto</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FormacaoPage — página do curso', () => {
  beforeEach(() => {
    h.fake.calls.length = 0;
    h.completed = new Set();
    course = makeCourse();
    courseAttempts = [];
    moduleAttempts = { data: [{ lesson_id: 'q1', score: 40 }], error: null };
    h.handler = handler;
  });

  it('pede só curso publicado pelo slug e mostra marca, contagens e certificado', async () => {
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Fundamentos da IA' })).toBeInTheDocument();
    expect(screen.getByText('Neural Hub Academy')).toBeInTheDocument();
    expect(screen.getByText('2 módulos · 3 aulas · Certificado ao concluir')).toBeInTheDocument();
    expect(screen.getByText('Do zero à prática.')).toBeInTheDocument();

    const call = h.fake.calls.find((c) => c.table === 'courses');
    expect(eqValue(call, 'slug')).toBe('fundamentos-da-ia');
    expect(eqValue(call, 'status')).toBe('published');
  });

  it('rascunho ou slug inexistente: Formação não encontrada', async () => {
    course = null;
    renderAt('rascunho');
    expect(await screen.findByText('Formação não encontrada')).toBeInTheDocument();
  });

  it('sem progresso diz Começar curso e abre a 1ª aula comum', async () => {
    renderAt();
    const button = await screen.findByRole('button', { name: 'Começar curso' });
    expect(screen.getByRole('progressbar', { name: 'Progresso do curso' })).toHaveAttribute('aria-valuenow', '0');
    await userEvent.click(button);
    expect(await screen.findByText('Aula l1')).toBeInTheDocument();
  });

  it('com progresso diz Continuar curso e abre a 1ª aula não concluída', async () => {
    h.completed = new Set(['l1']);
    renderAt();
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar curso' }));
    expect(await screen.findByText('Aula l2')).toBeInTheDocument();
  });

  it('com 100% volta para a 1ª aula', async () => {
    h.completed = new Set(['l1', 'l2', 'l3']);
    renderAt();
    expect(await screen.findByRole('progressbar', { name: 'Progresso do curso' })).toHaveAttribute('aria-valuenow', '100');
    await userEvent.click(screen.getByRole('button', { name: 'Continuar curso' }));
    expect(await screen.findByText('Aula l1')).toBeInTheDocument();
  });

  it('curso sem aulas: botão desabilitado e simulado do curso oculto', async () => {
    course = { ...makeCourse(), modules: [] };
    renderAt();
    expect(await screen.findByRole('button', { name: 'Começar curso' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Simulado do Curso' })).toBeNull();
  });

  it('acordeão: módulos na ordem, aulas com tipo e duração e simulado por último', async () => {
    h.completed = new Set(['l1']);
    renderAt();
    const first = await screen.findByRole('button', { name: /Módulo 1\s*Introdução/ });
    expect(first).toHaveAttribute('aria-expanded', 'true');
    expect(first).toHaveTextContent('2 aulas');
    expect(first).toHaveTextContent('30 min');

    const list = document.getElementById('modulo-m1');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent('O que é IA (concluída)');
    expect(rows[0]).toHaveTextContent('Vídeo · 5 min');
    expect(rows[1]).toHaveTextContent('Leitura · 25 min');
    expect(rows[2]).toHaveTextContent('Simulado do Módulo · 3 perguntas');
    await waitFor(() => expect(rows[2]).toHaveTextContent('1 de 2 tentativas · melhor nota 40%'));

    await userEvent.click(within(rows[2]).getByRole('button', { name: 'Fazer' }));
    expect(await screen.findByText('Aula q1')).toBeInTheDocument();
  });

  it('simulado do módulo sem perguntas não aparece', async () => {
    renderAt();
    const second = await screen.findByRole('button', { name: /Módulo 2\s*Prompts/ });
    expect(second).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(second);
    expect(second).toHaveAttribute('aria-expanded', 'true');
    const list = document.getElementById('modulo-m2');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByTestId('simulado-m2')).toBeNull();
  });

  it('simulado do curso mostra tamanho do sorteio e tentativas, e abre a tela do simulado', async () => {
    courseAttempts = [
      { id: 'a1', score: 80, completed_at: '2026-11-30T10:00:00Z' },
      // Tentativa aberta (sorteio sem envio): não conta.
      { id: 'a2', score: null, completed_at: null },
    ];
    renderAt();
    const button = await screen.findByRole('button', { name: 'Simulado do Curso' });
    const caption = screen.getByText('3 perguntas misturando as aulas').parentElement;
    await waitFor(() => expect(caption).toHaveTextContent('1 de 2 tentativas · melhor nota 80% · aprovado'));
    const call = h.fake.calls.find((c) => c.table === 'course_quiz_attempts');
    expect(eqValue(call, 'course_id')).toBe('c1');
    expect(eqValue(call, 'user_id')).toBe('u1');
    expect(call.filters).toContainEqual(['not.is', 'completed_at', null]);
    await userEvent.click(button);
    expect(await screen.findByText('Simulado do curso aberto')).toBeInTheDocument();
  });

  it('falha ao ler tentativas: legendas somem em vez de dizer 0 de 2', async () => {
    moduleAttempts = { data: null, error: { message: 'boom' } };
    h.handler = (call) => (call.table === 'course_quiz_attempts'
      ? { data: null, error: { message: 'boom' } }
      : handler(call));
    renderAt();
    await screen.findByRole('button', { name: 'Simulado do Curso' });
    await waitFor(() => {
      expect(h.fake.calls.some((c) => c.table === 'course_quiz_attempts')).toBe(true);
      expect(h.fake.calls.some((c) => c.table === 'quiz_attempts')).toBe(true);
    });
    // Deixa os efeitos secundários assentarem antes de afirmar ausência.
    await waitFor(() => expect(screen.queryByText(/de 2 tentativas/)).toBeNull());
    expect(within(screen.getByTestId('simulado-m1')).getByRole('button', { name: 'Fazer' })).toBeInTheDocument();
  });

  it('simulado do módulo esgotado oferece Ver nota', async () => {
    moduleAttempts = { data: [{ lesson_id: 'q1', score: 40 }, { lesson_id: 'q1', score: 90 }], error: null };
    renderAt();
    const row = await screen.findByTestId('simulado-m1');
    expect(await within(row).findByRole('button', { name: 'Ver nota' })).toBeInTheDocument();
    expect(row).toHaveTextContent('2 de 2 tentativas · melhor nota 90% · aprovado');
    const call = h.fake.calls.find((c) => c.table === 'quiz_attempts');
    expect(eqValue(call, 'user_id')).toBe('u1');
  });

  it('simulado do curso oculto quando os simulados não têm perguntas', async () => {
    course = makeCourse();
    course.modules[1].lessons[0].quiz_questions = [];
    renderAt();
    await screen.findByRole('button', { name: 'Começar curso' });
    expect(screen.queryByRole('button', { name: 'Simulado do Curso' })).toBeNull();
  });

  it('módulo em breve: painel com número, título e etiqueta, sem abrir e fora das contagens', async () => {
    course = makeCourse();
    course.modules.push({
      id: 'm3', title: 'Agentes', order: 2, coming_soon: true,
      lessons: [{ id: 'l9', title: 'Aula escondida', duration: 900, lesson_type: 'video', order: 0 }],
    });
    h.completed = new Set(['l1', 'l2', 'l3']);
    renderAt();
    const panel = await screen.findByRole('region', { name: 'Agentes — conteúdo em breve' });
    expect(within(panel).getByRole('heading', { name: 'Agentes — conteúdo em breve' })).toBeInTheDocument();
    expect(panel).toBe(screen.getByTestId('modulo-em-breve-m3'));
    expect(panel).toHaveTextContent('Módulo 3');
    expect(panel).toHaveTextContent('Agentes');
    expect(panel).toHaveTextContent('Em breve');
    expect(within(panel).queryByRole('button')).toBeNull();
    expect(screen.queryByText('Aula escondida')).toBeNull();
    expect(screen.getByText('2 módulos · 3 aulas · Certificado ao concluir')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progresso do curso' })).toHaveAttribute('aria-valuenow', '100');
    const call = h.fake.calls.find((c) => c.table === 'courses');
    expect(call.columns).toContain('coming_soon');
    expect(call.columns).toContain('notice');
  });

  it('só o módulo 1 disponível: 1 módulo · 3 aulas e o 1º disponível abre', async () => {
    course = makeCourse();
    course.modules[0] = { ...course.modules[0], coming_soon: true };
    h.completed = new Set(['l1', 'l2']);
    renderAt();
    expect(await screen.findByText('1 módulo · 2 aulas · Certificado ao concluir')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progresso do curso' })).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByRole('button', { name: /Módulo 1\s*Introdução/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('modulo-em-breve-m2')).toHaveTextContent('Módulo 2');
  });

  it('módulo 1 em breve: o primeiro disponível abre e o botão começa nele', async () => {
    course = makeCourse();
    course.modules[1] = { ...course.modules[1], coming_soon: true };
    renderAt();
    const second = await screen.findByRole('button', { name: /Módulo 2\s*Prompts/ });
    expect(second).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Começar curso' }));
    expect(await screen.findByText('Aula l3')).toBeInTheDocument();
  });

  it('simulado do curso some quando só módulos em breve têm perguntas', async () => {
    course = makeCourse();
    course.modules[1] = { ...course.modules[1], coming_soon: true };
    renderAt();
    await screen.findByRole('button', { name: 'Começar curso' });
    expect(screen.queryByRole('button', { name: 'Simulado do Curso' })).toBeNull();
  });

  it('todos os módulos em breve: mensagem clara em vez de 0 módulos', async () => {
    course = makeCourse();
    course.modules = course.modules.map((m) => ({ ...m, coming_soon: true }));
    renderAt();
    expect(await screen.findByText('Os módulos serão liberados em breve.')).toBeInTheDocument();
    expect(screen.getByText('Módulos em breve · Certificado ao concluir')).toBeInTheDocument();
    expect(screen.queryByText(/0 módulos/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Começar curso' })).toBeDisabled();
    expect(screen.getAllByRole('heading', { name: /conteúdo em breve/ })).toHaveLength(2);
  });

  it('aviso do curso aparece como faixa; vazio não mostra nada', async () => {
    course = { ...makeCourse(), notice: 'Módulos 2 e 3 em produção. Chegam em breve!' };
    const { unmount } = renderAt();
    expect(await screen.findByRole('note', { name: 'Aviso do curso' })).toHaveTextContent('Módulos 2 e 3 em produção. Chegam em breve!');
    unmount();

    course = { ...makeCourse(), notice: '   ' };
    renderAt();
    await screen.findByRole('heading', { name: 'Fundamentos da IA' });
    expect(screen.queryByRole('note', { name: 'Aviso do curso' })).toBeNull();
  });
});
