import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

const h = vi.hoisted(() => ({ fake: null, toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => {
    if (call.table === 'modules' && call.op === 'select') {
      return { data: [{ id: 'm1', title: 'Agentes de IA', order: 0, course_id: null }], error: null };
    }
    if (call.table === 'tracks') return { data: [], error: null };
    if (call.table === 'lessons' && call.op === 'select') {
      return { data: [{ id: 'l1', module_id: 'm1', title: 'Primeira aula', lesson_type: 'video', order: 0, duration: 90 }], error: null };
    }
    return { data: null, error: null };
  });
  return {
    supabase: {
      from: (t) => h.fake.from(t),
      rpc: vi.fn(),
      auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
    },
  };
});

vi.mock('../context/useAuth', () => ({
  useAuth: () => ({ user: { email: 'admin@neuralhub.ia.br' }, signOut: vi.fn() }),
}));

vi.mock('sonner', () => ({ toast: h.toast, Toaster: () => null }));
vi.mock('../components/RichTextEditor', () => ({ default: () => null }));
vi.mock('../components/LessonRichEditor', () => ({ default: () => null }));

import AdminModulosPage from '../pages/admin/AdminModulosPage';

describe('AdminModulosPage após a extração das peças compartilhadas', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.fake.calls.length = 0;
  });

  it('lista só módulos da mentoria e abre as aulas com arrastar, editar e duplicar', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><AdminModulosPage /></MemoryRouter>);

    expect(await screen.findByText('Agentes de IA')).toBeInTheDocument();
    const modSelect = h.fake.calls.find((c) => c.table === 'modules' && c.op === 'select');
    expect(modSelect.filters).toContainEqual(['is', 'course_id', null]);
    expect(screen.getByRole('link', { name: 'Formações' })).toHaveAttribute('href', '/admin/formacoes');

    await user.click(screen.getByRole('button', { name: /Agentes de IA/ }));
    await waitFor(() => expect(screen.getByText('Primeira aula')).toBeInTheDocument());
    expect(screen.getByText('1h 30min')).toBeInTheDocument();
    expect(screen.getAllByTitle('Arrastar para reordenar')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Duplicar' })).toBeInTheDocument();
  });
});
