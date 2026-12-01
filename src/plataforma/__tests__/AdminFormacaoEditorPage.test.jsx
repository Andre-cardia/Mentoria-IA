import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { eqValue } from '../../test/supabaseQuery';

const h = vi.hoisted(() => ({
  handler: null,
  fake: null,
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return {
    supabase: {
      from: (t) => h.fake.from(t),
      rpc: h.rpc,
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
      storage: {
        from: () => ({
          upload: h.upload,
          remove: h.remove,
          getPublicUrl: (path) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/course-covers/${path}` } }),
        }),
      },
    },
  };
});

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: { email: 'admin@neuralhub.ia.br' }, signOut: vi.fn() }),
}));

vi.mock('sonner', () => ({ toast: h.toast, Toaster: () => null }));

// O editor rico não importa aqui; um textarea basta.
vi.mock('../components/LessonRichEditor', () => ({
  default: ({ value, onChange }) => <textarea aria-label="Conteúdo" value={value} onChange={(e) => onChange(e.target.value)} />,
}));

import AdminFormacaoEditorPage from '../pages/admin/AdminFormacaoEditorPage';

const OLD_COVER = 'https://x.supabase.co/storage/v1/object/public/course-covers/c1/cover-old.png';
const COURSE = { id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA', description: 'Do zero', status: 'draft', cover_url: null };
const MODULES = [
  { id: 'm1', course_id: 'c1', title: 'Primeiros passos', order: 0 },
  { id: 'm2', course_id: 'c1', title: 'Prompts', order: 3 },
];

function lessonsFixture() {
  return [
    // Simulado gravado com ordem baixa: a tela deve mostrá-lo por último.
    { id: 'q1', module_id: 'm1', title: 'Simulado do módulo', lesson_type: 'quiz', order: 0 },
    { id: 'a', module_id: 'm1', title: 'O que é IA', lesson_type: 'video', order: 1, duration: 300 },
    { id: 'b', module_id: 'm1', title: 'Leitura', lesson_type: 'text', order: 2 },
    { id: 'c', module_id: 'm2', title: 'Escrevendo prompts', lesson_type: 'video', order: 0 },
  ];
}

function quizWith(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `qq${i}`, question: `Pergunta ${i + 1}`, order: i,
    quiz_options: [
      { id: `o${i}a`, label: 'Certa', is_correct: true, order: 0 },
      { id: `o${i}b`, label: 'Errada', is_correct: false, order: 1 },
    ],
  }));
}

function handlerWith(overrides = {}, { course = COURSE, lessons: initialLessons = lessonsFixture() } = {}) {
  let lessons = initialLessons;
  return (call) => {
    const key = `${call.table}:${call.op}`;
    if (overrides[key]) return overrides[key](call);
    if (key === 'courses:select') return { data: course, error: null };
    if (key === 'courses:update') return { data: [{ ...course, ...call.payload }], error: null };
    if (key === 'modules:select') return { data: MODULES, error: null };
    if (key === 'modules:update' || key === 'modules:delete') return { data: [{ id: eqValue(call, 'id') }], error: null };
    if (key === 'lessons:select') return { data: lessons, error: null };
    if (key === 'lessons:insert') {
      const row = { id: `new-${lessons.length}`, ...call.payload };
      lessons = [...lessons, row];
      return { data: row, error: null };
    }
    if (key === 'lessons:update' || key === 'lessons:delete') return { data: [{ id: eqValue(call, 'id') }], error: null };
    if (key === 'quiz_questions:select') return { data: [{ id: 'x1', lesson_id: 'q1' }, { id: 'x2', lesson_id: 'q1' }, { id: 'x3', lesson_id: 'q1' }], error: null };
    return { data: null, error: null };
  };
}

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={['/admin/formacoes/c1']}>
      <Routes>
        <Route path="/admin/formacoes/:courseId" element={<AdminFormacaoEditorPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

function calls(table, op) {
  return h.fake.calls.filter((c) => c.table === table && c.op === op);
}

function isBefore(a, b) {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

async function confirmRemoval(user) {
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remover' }));
}

describe('AdminFormacaoEditorPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.fake.calls.length = 0;
    h.handler = handlerWith();
    h.rpc.mockResolvedValue({ data: [], error: null });
    h.upload.mockResolvedValue({ error: null });
    h.remove.mockResolvedValue({ error: null });
  });

  it('mostra dados do curso, módulos e o simulado numa linha fixa depois das aulas', async () => {
    renderEditor();

    expect(await screen.findByLabelText('Título')).toHaveValue('Fundamentos da IA');
    expect(screen.getByText('Rascunho')).toBeInTheDocument();
    expect(screen.queryByLabelText(/institui/i)).not.toBeInTheDocument();

    const box = await screen.findByTestId('module-m1');
    const rows = within(box).getAllByTestId('lesson-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('O que é IA')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Leitura')).toBeInTheDocument();
    const quizRow = within(box).getByTestId('module-quiz-row');
    expect(isBefore(rows[1], quizRow)).toBe(true);
    expect(within(quizRow).getByText('3 perguntas')).toBeInTheDocument();
    expect(within(quizRow).getByRole('button', { name: 'Editar simulado' })).toBeInTheDocument();
  });

  it('erro de carga é diferente de "não encontrado" e permite tentar de novo', async () => {
    const user = userEvent.setup();
    let fail = true;
    h.handler = handlerWith({
      'modules:select': () => (fail ? { data: null, error: { message: 'rede' } } : { data: MODULES, error: null }),
    });
    renderEditor();

    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar a formação.');
    expect(screen.queryByText('Formação não encontrada.')).not.toBeInTheDocument();
    expect(h.toast.error).toHaveBeenCalledWith('Erro ao carregar a formação');

    fail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByTestId('module-m1')).toBeInTheDocument();
  });

  it('curso inexistente mostra "não encontrada" sem erro de carga', async () => {
    h.handler = handlerWith({ 'courses:select': () => ({ data: null, error: null }) });
    renderEditor();

    expect(await screen.findByText('Formação não encontrada.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('o formulário de aula não oferece Quiz: o simulado tem botão próprio', async () => {
    const user = userEvent.setup();
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    await user.click(within(box).getByRole('button', { name: '+ Aula' }));
    const options = within(within(box).getByLabelText('Tipo da aula')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual(['Vídeo', 'Texto / Leitura', 'Atividade']);
  });

  it('adicionar aula mantém o simulado por último na ordem gravada', async () => {
    const user = userEvent.setup();
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    await user.click(within(box).getByRole('button', { name: '+ Aula' }));
    await user.type(within(box).getByLabelText('Título da aula'), 'Nova aula');
    await user.click(within(box).getByRole('button', { name: 'Adicionar aula' }));

    await waitFor(() => {
      const quizUpdate = calls('lessons', 'update').find((c) => eqValue(c, 'id') === 'q1');
      expect(quizUpdate?.payload).toEqual({ order: 3 });
    });
    expect(calls('lessons', 'insert')[0].payload).toMatchObject({ module_id: 'm1', title: 'Nova aula', lesson_type: 'video', order: 2 });

    const rows = within(box).getAllByTestId('lesson-row');
    expect(within(rows[rows.length - 1]).getByText('Nova aula')).toBeInTheDocument();
    expect(isBefore(rows[rows.length - 1], within(box).getByTestId('module-quiz-row'))).toBe(true);
  });

  it('duração só aceita inteiro >= 0', async () => {
    const user = userEvent.setup();
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    await user.click(within(box).getByRole('button', { name: '+ Aula' }));
    await user.type(within(box).getByLabelText('Título da aula'), 'Aula');
    await user.type(within(box).getByLabelText('Duração (segundos)'), '1.5');

    expect(within(box).getByRole('alert')).toHaveTextContent(/número inteiro/);
    expect(within(box).getByRole('button', { name: 'Adicionar aula' })).toBeDisabled();
    expect(calls('lessons', 'insert')).toHaveLength(0);

    await user.clear(within(box).getByLabelText('Duração (segundos)'));
    await user.type(within(box).getByLabelText('Duração (segundos)'), '90');
    await user.click(within(box).getByRole('button', { name: 'Adicionar aula' }));
    await waitFor(() => expect(calls('lessons', 'insert')[0]?.payload.duration).toBe(90));
  });

  it('remover aula comum renumera com o simulado por último', async () => {
    const user = userEvent.setup();
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    const first = within(box).getAllByTestId('lesson-row')[0];
    await user.click(within(first).getByRole('button', { name: 'Remover' }));
    await confirmRemoval(user);

    await waitFor(() => expect(within(box).getAllByTestId('lesson-row')).toHaveLength(1));
    expect(calls('lessons', 'delete')[0].filters).toContainEqual(['eq', 'id', 'a']);
    await waitFor(() => {
      const orders = Object.fromEntries(calls('lessons', 'update').map((c) => [eqValue(c, 'id'), c.payload.order]));
      expect(orders).toEqual({ b: 0, q1: 1 });
    });
    expect(within(box).getByTestId('module-quiz-row')).toHaveTextContent('3 perguntas');
  });

  it('remover o simulado volta para "ainda não criado"', async () => {
    const user = userEvent.setup();
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    await user.click(within(within(box).getByTestId('module-quiz-row')).getByRole('button', { name: 'Remover' }));
    await confirmRemoval(user);

    await waitFor(() => expect(within(box).getByTestId('module-quiz-row')).toHaveTextContent('ainda não criado'));
    expect(within(box).getByRole('button', { name: 'Criar simulado' })).toBeInTheDocument();
    expect(within(box).getAllByTestId('lesson-row')).toHaveLength(2);
  });

  it('NHF01 ao remover aula ou módulo avisa que há alunos com progresso', async () => {
    const user = userEvent.setup();
    const refused = () => ({ data: null, error: { code: 'NHF01', message: 'progresso' } });
    h.handler = handlerWith({ 'lessons:delete': refused, 'modules:delete': refused });
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    await user.click(within(within(box).getAllByTestId('lesson-row')[0]).getByRole('button', { name: 'Remover' }));
    await confirmRemoval(user);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Há alunos com progresso; não é possível remover.'));
    expect(within(box).getAllByTestId('lesson-row')).toHaveLength(2);

    h.toast.error.mockClear();
    const header = within(box).getByRole('button', { name: /Primeiros passos/ }).parentElement;
    await user.click(within(header).getByRole('button', { name: 'Remover' }));
    await confirmRemoval(user);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Há alunos com progresso; não é possível remover.'));
    expect(screen.getByTestId('module-m1')).toBeInTheDocument();
  });

  it('cria módulo com course_id e a próxima ordem; edita e remove módulo', async () => {
    const user = userEvent.setup();
    renderEditor();
    await screen.findByTestId('module-m1');

    await user.click(screen.getByRole('button', { name: '+ Módulo' }));
    await user.type(screen.getByLabelText('Título do módulo'), 'Agentes');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls('modules', 'insert')[0]?.payload).toEqual({
      title: 'Agentes', description: null, course_id: 'c1', order: 4,
    }));

    const box = screen.getByTestId('module-m2');
    const m2Header = within(box).getByRole('button', { name: /Prompts/ }).parentElement;
    await user.click(within(m2Header).getByRole('button', { name: 'Editar' }));
    const title = within(box).getByLabelText('Título do módulo');
    await user.clear(title);
    await user.type(title, 'Prompts avançados');
    await user.click(within(box).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(calls('modules', 'update')[0]?.payload).toEqual({ title: 'Prompts avançados', description: null }));
    expect(eqValue(calls('modules', 'update')[0], 'id')).toBe('m2');

    const header = within(screen.getByTestId('module-m2')).getByRole('button', { name: /Prompts/ }).parentElement;
    await user.click(within(header).getByRole('button', { name: 'Remover' }));
    await confirmRemoval(user);
    await waitFor(() => expect(screen.queryByTestId('module-m2')).not.toBeInTheDocument());
    expect(calls('modules', 'delete')[0].filters).toContainEqual(['eq', 'id', 'm2']);
  });

  it('cria o simulado do módulo e abre o editor com limite de 10 perguntas', async () => {
    const user = userEvent.setup();
    h.rpc.mockResolvedValue({ data: quizWith(10), error: null });
    renderEditor();
    const box = await screen.findByTestId('module-m2');

    await user.click(within(box).getByRole('button', { name: 'Criar simulado' }));

    await waitFor(() => expect(calls('lessons', 'insert')).toHaveLength(1));
    expect(calls('lessons', 'insert')[0].payload).toMatchObject({ module_id: 'm2', lesson_type: 'quiz', title: 'Simulado do módulo', order: 1 });
    expect(await within(box).findByDisplayValue('Pergunta 10')).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledWith('admin_get_quiz', { p_lesson_id: 'new-4' });
    expect(within(box).getByRole('button', { name: '+ Adicionar Questão' })).toBeDisabled();
    expect(within(box).getByText('Limite de 10 questões atingido.')).toBeInTheDocument();
  });

  it('segundo simulado recusado pelo banco (NHF02) vira aviso', async () => {
    const user = userEvent.setup();
    h.handler = handlerWith({
      'lessons:insert': () => ({ data: null, error: { code: 'NHF02', message: 'Este módulo já tem um simulado.' } }),
    });
    renderEditor();
    const box = await screen.findByTestId('module-m2');

    await user.click(within(box).getByRole('button', { name: 'Criar simulado' }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Este módulo já tem um simulado.'));
  });

  it('quiz a mais de dados antigos aparece como simulado, sem edição pelo formulário de aula', async () => {
    h.handler = handlerWith({}, {
      lessons: [...lessonsFixture(), { id: 'q2', module_id: 'm1', title: 'Quiz antigo', lesson_type: 'quiz', order: 5 }],
    });
    renderEditor();
    const box = await screen.findByTestId('module-m1');

    expect(within(box).getAllByTestId('lesson-row')).toHaveLength(2);
    const extra = within(box).getByTestId('module-extra-quiz-row');
    expect(extra).toHaveTextContent('Quiz antigo');
    expect(within(extra).getByRole('button', { name: 'Editar simulado' })).toBeInTheDocument();
    expect(within(box).queryByText('Quiz antigo', { selector: '[data-testid="lesson-row"] *' })).not.toBeInTheDocument();
  });

  it('capa: recusa tipo inválido; envia a válida com extensão do MIME e apaga a antiga', async () => {
    h.handler = handlerWith({}, { course: { ...COURSE, cover_url: OLD_COVER } });
    renderEditor();
    const input = await screen.findByLabelText('Arquivo da capa');

    fireEvent.change(input, { target: { files: [new File(['x'], 'capa.gif', { type: 'image/gif' })] } });
    expect(h.toast.error).toHaveBeenCalledWith(expect.stringMatching(/Formato inválido/));
    expect(h.upload).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { files: [new File(['x'], 'foto.JPEG.exe', { type: 'image/webp' })] } });
    await waitFor(() => expect(h.upload).toHaveBeenCalled());
    expect(h.upload.mock.calls[0][0]).toMatch(/^c1\/cover-\d+\.webp$/);
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith(['c1/cover-old.png']));
    const update = calls('courses', 'update')[0];
    expect(update.payload.cover_url).toMatch(/course-covers\/c1\/cover-\d+\.webp$/);
    expect(await screen.findByAltText('Capa de Fundamentos da IA')).toHaveAttribute('src', update.payload.cover_url);
  });

  it('capa: se gravar cover_url falhar, apaga o arquivo enviado', async () => {
    h.handler = handlerWith({ 'courses:update': () => ({ data: [], error: null }) });
    renderEditor();
    const input = await screen.findByLabelText('Arquivo da capa');

    fireEvent.change(input, { target: { files: [new File(['x'], 'capa.png', { type: 'image/png' })] } });
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao enviar a capa'));
    const uploadedPath = h.upload.mock.calls[0][0];
    expect(h.remove).toHaveBeenCalledWith([uploadedPath]);
  });

  it('publica pelo editor', async () => {
    const user = userEvent.setup();
    renderEditor();

    await user.click(await screen.findByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(screen.getByText('Publicado')).toBeInTheDocument());
    expect(calls('courses', 'update')[0].payload).toEqual(expect.objectContaining({ status: 'published', title: COURSE.title }));
    expect(screen.getByText('Publicado: os alunos já veem este curso.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeInTheDocument();
  });

  it('em rascunho, oferece "Salvar rascunho" e explica quem vê', async () => {
    renderEditor();
    expect(await screen.findByRole('button', { name: 'Salvar rascunho' })).toBeInTheDocument();
    expect(screen.getByText('Rascunho: só a gestão vê. Módulos e aulas são salvos ao adicionar.')).toBeInTheDocument();
  });

  it('publicar grava título e descrição ainda não salvos', async () => {
    const user = userEvent.setup();
    renderEditor();
    const title = await screen.findByLabelText('Título');
    await user.clear(title);
    await user.type(title, 'Fundamentos da IA (novo)');
    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(calls('courses', 'update').length).toBeGreaterThan(0));
    expect(calls('courses', 'update')[0].payload).toEqual(expect.objectContaining({ status: 'published', title: 'Fundamentos da IA (novo)' }));
  });

  it('aviso aos alunos: limita a 300 caracteres e é salvo com título e descrição', async () => {
    const user = userEvent.setup();
    renderEditor();
    const notice = await screen.findByLabelText('Aviso aos alunos (opcional)');
    fireEvent.change(notice, { target: { value: 'x'.repeat(320) } });
    expect(notice).toHaveValue('x'.repeat(300));
    expect(screen.getByText(/300\/300/)).toBeInTheDocument();

    fireEvent.change(notice, { target: { value: '  Módulos 2 e 3 chegam em breve.  ' } });
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(calls('courses', 'update').length).toBe(1));
    expect(calls('courses', 'update')[0].payload).toEqual({
      title: 'Fundamentos da IA', description: 'Do zero', notice: 'Módulos 2 e 3 chegam em breve.',
    });
    // Depois de salvar, o campo mostra o valor gravado (sem os espaços).
    await waitFor(() => expect(notice).toHaveValue('Módulos 2 e 3 chegam em breve.'));
  });

  it('aviso conta e corta por caractere, sem partir emoji', async () => {
    const user = userEvent.setup();
    renderEditor();
    const notice = await screen.findByLabelText('Aviso aos alunos (opcional)');
    // 299 letras + 3 emoji: só o 1º emoji cabe, inteiro.
    fireEvent.change(notice, { target: { value: `${'a'.repeat(299)}🚀🚀🚀` } });
    expect(notice).toHaveValue(`${'a'.repeat(299)}🚀`);
    expect(screen.getByText(/300\/300/)).toBeInTheDocument();

    fireEvent.change(notice, { target: { value: '🚀'.repeat(150) } });
    expect(screen.getByText(/150\/300/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
    await waitFor(() => expect(calls('courses', 'update').length).toBe(1));
    expect(calls('courses', 'update')[0].payload.notice).toBe('🚀'.repeat(150));
  });

  it('aviso vazio é gravado como nulo, também ao publicar', async () => {
    const user = userEvent.setup();
    h.handler = handlerWith({}, { course: { ...COURSE, notice: 'Antigo' } });
    renderEditor();
    const notice = await screen.findByLabelText('Aviso aos alunos (opcional)');
    expect(notice).toHaveValue('Antigo');
    await user.clear(notice);
    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(calls('courses', 'update').length).toBe(1));
    expect(calls('courses', 'update')[0].payload).toEqual(expect.objectContaining({ status: 'published', notice: null }));
  });

  it('marca e libera o módulo em breve com etiqueta visível', async () => {
    const user = userEvent.setup();
    let comingSoon = false;
    h.handler = handlerWith({
      'modules:select': () => ({ data: MODULES.map((m) => (m.id === 'm2' ? { ...m, coming_soon: comingSoon } : m)), error: null }),
    });
    renderEditor();
    const box = await screen.findByTestId('module-m2');
    expect(within(box).queryByText('Em breve')).toBeNull();

    await user.click(within(box).getByRole('button', { name: 'Marcar em breve' }));
    await waitFor(() => expect(calls('modules', 'update').length).toBe(1));
    const [first] = calls('modules', 'update');
    expect(first.payload).toEqual({ coming_soon: true });
    expect(eqValue(first, 'id')).toBe('m2');
    expect(await within(box).findByText('Em breve')).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: 'Liberar módulo' })).toHaveAttribute('aria-pressed', 'true');
    // O módulo do lado continua sem a etiqueta.
    expect(within(screen.getByTestId('module-m1')).queryByText('Em breve')).toBeNull();
    comingSoon = true;

    await user.click(within(box).getByRole('button', { name: 'Liberar módulo' }));
    await waitFor(() => expect(calls('modules', 'update').length).toBe(2));
    expect(calls('modules', 'update')[1].payload).toEqual({ coming_soon: false });
    await waitFor(() => expect(within(box).queryByText('Em breve')).toBeNull());
    expect(h.toast.success).toHaveBeenCalledWith('Módulo liberado para os alunos');
  });

  it('enquanto o em breve grava, as ações dos módulos ficam bloqueadas e o duplo clique faz um update', async () => {
    let release;
    h.handler = handlerWith({
      'modules:update': (call) => new Promise((resolve) => {
        release = () => resolve({ data: [{ id: eqValue(call, 'id') }], error: null });
      }),
    });
    renderEditor();
    const box = await screen.findByTestId('module-m1');
    const toggle = within(box).getByRole('button', { name: 'Marcar em breve' });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    const other = screen.getByTestId('module-m2');
    await waitFor(() => expect(within(other).getByRole('button', { name: 'Marcar em breve' })).toBeDisabled());
    expect(within(other).getAllByRole('button', { name: 'Editar' })[0]).toBeDisabled();
    expect(within(other).getAllByRole('button', { name: 'Remover' })[0]).toBeDisabled();
    expect(within(box).getAllByRole('button', { name: 'Editar' })[0]).toBeDisabled();
    expect(calls('modules', 'update')).toHaveLength(1);
    release();
    expect(await within(box).findByRole('button', { name: 'Liberar módulo' })).toBeEnabled();
    expect(within(other).getAllByRole('button', { name: 'Editar' })[0]).toBeEnabled();
    expect(calls('modules', 'update')).toHaveLength(1);
  });

  it('falha ao marcar em breve mantém o módulo como estava', async () => {
    const user = userEvent.setup();
    h.handler = handlerWith({ 'modules:update': () => ({ data: [], error: null }) });
    renderEditor();
    const box = await screen.findByTestId('module-m1');
    await user.click(within(box).getByRole('button', { name: 'Marcar em breve' }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Erro ao alterar o módulo'));
    expect(within(box).queryByText('Em breve')).toBeNull();
  });
});
