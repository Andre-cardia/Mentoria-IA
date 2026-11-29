import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const mocks = vi.hoisted(() => ({ queries: [], moduleResult: { data: null, error: null } }));

function createQuery(table) {
  const query = {
    table,
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    is: vi.fn(() => query),
    order: vi.fn(() => query),
    single: vi.fn(() => Promise.resolve(mocks.moduleResult)),
    then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
  };
  mocks.queries.push(query);
  return query;
}

vi.mock('../../lib/supabase', () => ({ supabase: { from: (table) => createQuery(table) } }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('../components/Layout', () => ({
  default: ({ children }) => <main>{children}</main>,
}));
vi.mock('../hooks/useLessonProgress', () => ({
  useLessonProgress: () => ({
    isComplete: () => false,
    getModuleProgress: (moduleId, lessons = []) => ({ moduleId, total: lessons.length, completed: 0 }),
  }),
}));

import CursoPage from '../pages/CursoPage';

function renderAt(moduleId) {
  return render(
    <MemoryRouter initialEntries={[`/cursos/${moduleId}`]}>
      <Routes><Route path="/cursos/:moduleId" element={<CursoPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('CursoPage — isolamento das formações', () => {
  beforeEach(() => {
    mocks.queries = [];
  });

  it('pede o módulo filtrando course_id nulo e mostra não encontrado para módulo de formação', async () => {
    // Com o filtro, um módulo de formação não volta: .single() responde erro.
    mocks.moduleResult = { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    renderAt('m-formacao');

    expect(await screen.findByText('Curso não encontrado.')).toBeInTheDocument();
    const modulesQuery = mocks.queries.find((q) => q.table === 'modules');
    expect(modulesQuery.eq).toHaveBeenCalledWith('id', 'm-formacao');
    expect(modulesQuery.is).toHaveBeenCalledWith('course_id', null);
  });
});
