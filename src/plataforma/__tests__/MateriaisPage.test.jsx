import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ materials: [] }));

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: () => {
      const query = {
        select: () => query,
        order: () => Promise.resolve({ data: mocks.materials, error: null }),
      };
      return query;
    },
    auth: { getSession: () => Promise.resolve({ data: { session: null } }) },
  },
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

vi.mock('../components/Layout', () => ({
  default: ({ children }) => <main>{children}</main>,
}));

import MateriaisPage from '../pages/MateriaisPage';

function material(id, title, moduleId, module) {
  return { id, title, description: null, file_size: null, created_at: '2026-11-01', module_id: moduleId, modules: module };
}

describe('MateriaisPage — isolamento das formações', () => {
  beforeEach(() => {
    mocks.materials = [];
  });

  it('mostra materiais da mentoria e esconde os de formação ou de módulo não legível', async () => {
    mocks.materials = [
      material('a', 'Slides de Prompt', 'm-mentoria', { id: 'm-mentoria', title: 'Engenharia de Prompt', order: 1, course_id: null }),
      material('b', 'Apostila da Formação', 'm-formacao', { id: 'm-formacao', title: 'Módulo NotebookLM', order: 0, course_id: 'c-1' }),
      material('c', 'Material de rascunho', 'm-rascunho', null),
      material('d', 'Guia extra', null, null),
    ];

    render(<MateriaisPage />);

    expect(await screen.findByText('Slides de Prompt')).toBeInTheDocument();
    expect(screen.getByText('Engenharia de Prompt')).toBeInTheDocument();
    expect(screen.getByText('Guia extra')).toBeInTheDocument();
    expect(screen.getByText('Conteúdo Extra')).toBeInTheDocument();
    expect(screen.queryByText('Apostila da Formação')).not.toBeInTheDocument();
    expect(screen.queryByText('Módulo NotebookLM')).not.toBeInTheDocument();
    expect(screen.queryByText('Material de rascunho')).not.toBeInTheDocument();
  });
});
