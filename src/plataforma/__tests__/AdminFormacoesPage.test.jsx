import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({
  handler: null,
  fake: null,
  remove: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return {
    supabase: {
      from: (t) => h.fake.from(t),
      storage: { from: () => ({ remove: h.remove }) },
    },
  };
});

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: { email: 'admin@neuralhub.ia.br' }, signOut: vi.fn() }),
}));

vi.mock('sonner', () => ({ toast: h.toast, Toaster: () => null }));

import AdminFormacoesPage from '../pages/admin/AdminFormacoesPage';

const COVER = 'https://x.supabase.co/storage/v1/object/public/course-covers/c2/cover-1.png';
const COURSES = [
  { id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA', status: 'published', order: 0, cover_url: null },
  { id: 'c2', slug: 'notebooklm', title: 'NotebookLM', status: 'draft', order: 4, cover_url: COVER },
];

// 3 módulos e 9 aulas no curso c1, mais um simulado por módulo.
const MODULES = [
  { id: 'm1', course_id: 'c1' }, { id: 'm2', course_id: 'c1' }, { id: 'm3', course_id: 'c1' },
];
const LESSONS = MODULES.flatMap((m) => [
  { id: `${m.id}-a`, module_id: m.id, lesson_type: 'video' },
  { id: `${m.id}-b`, module_id: m.id, lesson_type: 'text' },
  { id: `${m.id}-c`, module_id: m.id, lesson_type: 'activity' },
  { id: `${m.id}-q`, module_id: m.id, lesson_type: 'quiz' },
]);

function defaultHandler(overrides = {}) {
  return (call) => {
    const key = `${call.table}:${call.op}`;
    if (overrides[key]) return overrides[key](call);
    if (key === 'courses:select' && call.columns === 'slug') return { data: [{ slug: 'fundamentos-da-ia' }], error: null };
    if (key === 'courses:select' && call.columns === 'order') return { data: [{ order: 4 }], error: null };
    if (key === 'courses:select') return { data: COURSES, error: null };
    if (key === 'courses:update' || key === 'courses:delete') return { data: [{ id: 'x' }], error: null };
    if (key === 'modules:select') return { data: MODULES, error: null };
    if (key === 'lessons:select') return { data: LESSONS, error: null };
    return { data: null, error: null };
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/formacoes']}>
      <Routes>
        <Route path="/admin/formacoes" element={<AdminFormacoesPage />} />
        <Route path="/admin/formacoes/:courseId" element={<p>Editor aberto</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

function rowOf(title) {
  return screen.getAllByTestId('course-row').find((r) => within(r).queryByText(title));
}

async function createCourse(user, title) {
  await user.click(screen.getByRole('button', { name: '+ Nova Formação' }));
  await user.type(screen.getByLabelText('Título da formação'), title);
  await user.click(screen.getByRole('button', { name: 'Criar formação' }));
}

async function removeCourse(user, title) {
  await user.click(within(rowOf(title)).getByRole('button', { name: 'Remover' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
}

describe('AdminFormacoesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.fake.calls.length = 0;
    h.handler = defaultHandler();
    h.remove.mockResolvedValue({ error: null });
  });

  it('lista os cursos com status e nº de módulos e aulas, sem contar o simulado', async () => {
    renderPage();

    expect(await screen.findByText('Fundamentos da IA')).toBeInTheDocument();
    const row1 = rowOf('Fundamentos da IA');
    expect(within(row1).getByText('Publicado')).toBeInTheDocument();
    await waitFor(() => expect(within(row1).getByText('3 módulos · 9 aulas')).toBeInTheDocument());

    const row2 = rowOf('NotebookLM');
    expect(within(row2).getByText('Rascunho')).toBeInTheDocument();
    expect(within(row2).getByText('0 módulos · 0 aulas')).toBeInTheDocument();
    expect(within(row2).getByRole('button', { name: 'Publicar' })).toBeInTheDocument();
  });

  it('cria em rascunho com slug do título (sufixo quando repete), ordem max+1, e abre o editor', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({
      'courses:insert': (call) => ({ data: { id: 'c-new', ...call.payload }, error: null }),
    });
    renderPage();
    await screen.findByText('Fundamentos da IA');

    await createCourse(user, 'Fundamentos da IA');

    expect(await screen.findByText('Editor aberto')).toBeInTheDocument();
    const slugRead = h.fake.calls.find((c) => c.table === 'courses' && c.columns === 'slug');
    expect(slugRead.filters).toContainEqual(['like', 'slug', 'fundamentos-da-ia%']);
    const insert = h.fake.calls.find((c) => c.table === 'courses' && c.op === 'insert');
    expect(insert.payload).toMatchObject({ title: 'Fundamentos da IA', slug: 'fundamentos-da-ia-2', status: 'draft', order: 5 });
    expect(insert.payload).not.toHaveProperty('institution');
  });

  it('violação do único de slug no meio tempo: relê e usa o próximo sufixo', async () => {
    const user = userEvent.setup();
    let slugReads = 0;
    let inserts = 0;
    h.handler = defaultHandler({
      'courses:select': (call) => {
        if (call.columns === 'order') return { data: [{ order: 4 }], error: null };
        if (call.columns === 'slug') {
          slugReads += 1;
          return { data: slugReads === 1 ? [{ slug: 'fundamentos-da-ia' }] : [{ slug: 'fundamentos-da-ia' }, { slug: 'fundamentos-da-ia-2' }], error: null };
        }
        return { data: COURSES, error: null };
      },
      'courses:insert': (call) => {
        inserts += 1;
        if (inserts === 1) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "courses_slug_key"' } };
        }
        return { data: { id: 'c-new', ...call.payload }, error: null };
      },
    });
    renderPage();
    await screen.findByText('Fundamentos da IA');

    await createCourse(user, 'Fundamentos da IA');

    expect(await screen.findByText('Editor aberto')).toBeInTheDocument();
    const insertsMade = h.fake.calls.filter((c) => c.table === 'courses' && c.op === 'insert');
    expect(insertsMade.map((c) => c.payload.slug)).toEqual(['fundamentos-da-ia-2', 'fundamentos-da-ia-3']);
  });

  it('outra violação 23505 não é tratada como conflito de slug', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({
      'courses:insert': () => ({ data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "outra_key"' } }),
    });
    renderPage();
    await screen.findByText('Fundamentos da IA');

    await createCourse(user, 'Novo curso');

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao criar a formação'));
    expect(h.fake.calls.filter((c) => c.table === 'courses' && c.op === 'insert')).toHaveLength(1);
  });

  it('publica pela lista', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('NotebookLM');

    await user.click(within(rowOf('NotebookLM')).getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(within(rowOf('NotebookLM')).getByText('Publicado')).toBeInTheDocument());
    const update = h.fake.calls.find((c) => c.table === 'courses' && c.op === 'update');
    expect(update.payload).toEqual({ status: 'published' });
  });

  it('publicação sem linha afetada é falha', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({ 'courses:update': () => ({ data: [], error: null }) });
    renderPage();
    await screen.findByText('NotebookLM');

    await user.click(within(rowOf('NotebookLM')).getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao publicar'));
    expect(within(rowOf('NotebookLM')).getByText('Rascunho')).toBeInTheDocument();
  });

  it('remoção recusada pelo banco (NHF01) orienta a despublicar', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({
      'courses:delete': () => ({ data: null, error: { code: 'NHF01', message: 'Curso com progresso de alunos' } }),
    });
    renderPage();
    await screen.findByText('Fundamentos da IA');

    await removeCourse(user, 'Fundamentos da IA');

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(expect.stringMatching(/Despublique/), expect.anything()));
    expect(screen.getByText('Fundamentos da IA')).toBeInTheDocument();
  });

  it('23001 genérico não vira a mensagem de progresso', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({
      'courses:delete': () => ({ data: null, error: { code: '23001', message: 'restrict' } }),
    });
    renderPage();
    await screen.findByText('Fundamentos da IA');

    await removeCourse(user, 'Fundamentos da IA');

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao remover a formação'));
  });

  it('remove curso sem progresso e apaga a capa do bucket', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('NotebookLM');

    await removeCourse(user, 'NotebookLM');

    await waitFor(() => expect(screen.queryByText('NotebookLM')).not.toBeInTheDocument());
    expect(h.toast.success).toHaveBeenCalledWith('Formação removida');
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith(['c2/cover-1.png']));
  });

  it('remoção sem linha afetada não some com o curso', async () => {
    const user = userEvent.setup();
    h.handler = defaultHandler({ 'courses:delete': () => ({ data: [], error: null }) });
    renderPage();
    await screen.findByText('NotebookLM');

    await removeCourse(user, 'NotebookLM');

    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao remover a formação'));
    expect(screen.getByText('NotebookLM')).toBeInTheDocument();
    expect(h.remove).not.toHaveBeenCalled();
  });
});
