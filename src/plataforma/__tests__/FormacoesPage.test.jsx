import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const h = vi.hoisted(() => ({ handler: null, fake: null }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../../test/supabaseQuery');
  h.fake = createFakeSupabase((call) => h.handler(call));
  return { supabase: { from: (t) => h.fake.from(t) } };
});
vi.mock('../components/Layout', () => ({ default: ({ children }) => <main>{children}</main> }));

import FormacoesPage from '../pages/FormacoesPage';
import { eqValue } from '../../test/supabaseQuery';

const COURSES = [
  {
    id: 'c1', slug: 'fundamentos-da-ia', title: 'Fundamentos da IA', cover_url: 'https://cdn/capa.png', order: 0,
    modules: [
      { id: 'm1', order: 0, lessons: [{ id: 'a', lesson_type: 'video' }, { id: 'b', lesson_type: 'text' }, { id: 'q1', lesson_type: 'quiz' }] },
      { id: 'm2', order: 1, lessons: [{ id: 'c', lesson_type: 'activity' }, { id: 'q2', lesson_type: 'quiz' }] },
    ],
  },
  { id: 'c2', slug: 'notebooklm', title: 'NotebookLM', cover_url: null, order: 1, modules: [{ id: 'm3', order: 0, lessons: [{ id: 'd' }] }] },
];

function renderCatalog() {
  return render(
    <MemoryRouter initialEntries={['/formacoes']}>
      <Routes>
        <Route path="/formacoes" element={<FormacoesPage />} />
        <Route path="/formacoes/:slug" element={<p>Página do curso</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('FormacoesPage — catálogo', () => {
  beforeEach(() => {
    h.fake.calls.length = 0;
    h.handler = () => ({ data: COURSES, error: null });
  });

  it('lista cursos publicados com marca, título e contagens sem contar o simulado', async () => {
    renderCatalog();

    expect(await screen.findByText('Fundamentos da IA')).toBeInTheDocument();
    expect(screen.getAllByText('Neural Hub Academy')).toHaveLength(2);
    // O nome acessível do card inclui as contagens (sem os ícones decorativos).
    const card = screen.getByRole('link', { name: /Fundamentos da IA/ });
    expect(card).toHaveAttribute('href', '/formacoes/fundamentos-da-ia');
    expect(card).toHaveAccessibleName(expect.stringContaining('3 aulas · 2 módulos'));
    expect(card).not.toHaveAttribute('aria-label');
    const other = screen.getByRole('link', { name: /NotebookLM/ });
    expect(other).toHaveAttribute('href', '/formacoes/notebooklm');
    expect(other).toHaveAccessibleName(expect.stringContaining('1 aula · 1 módulo'));

    const call = h.fake.calls.find((c) => c.table === 'courses');
    expect(eqValue(call, 'status')).toBe('published');
    expect(screen.queryByText('Em breve')).toBeNull();
  });

  it('contagens do card ignoram módulos em breve e o select pede coming_soon', async () => {
    h.handler = () => ({
      data: [{
        ...COURSES[0],
        modules: [
          ...COURSES[0].modules,
          { id: 'm9', order: 2, coming_soon: true, lessons: [{ id: 'x', lesson_type: 'video' }, { id: 'y', lesson_type: 'video' }] },
        ],
      }],
      error: null,
    });
    renderCatalog();
    const card = await screen.findByRole('link', { name: /Fundamentos da IA/ });
    expect(card).toHaveAccessibleName(expect.stringContaining('3 aulas · 2 módulos'));
    const call = h.fake.calls.find((c) => c.table === 'courses');
    expect(call.columns).toContain('coming_soon');
  });

  it('curso só com módulos em breve mostra "Em breve" no card, não 0 aulas · 0 módulos', async () => {
    h.handler = () => ({
      data: [{ ...COURSES[1], modules: [{ id: 'm3', order: 0, coming_soon: true, lessons: [{ id: 'd' }] }] }],
      error: null,
    });
    renderCatalog();
    const card = await screen.findByRole('link', { name: /NotebookLM/ });
    expect(card).toHaveAccessibleName(expect.stringContaining('Em breve'));
    expect(card).not.toHaveTextContent('0 aulas');
    expect(card).not.toHaveTextContent('0 módulos');
  });

  it('o card inteiro abre a página do curso', async () => {
    renderCatalog();
    await userEvent.click(await screen.findByRole('link', { name: /NotebookLM/ }));
    expect(await screen.findByText('Página do curso')).toBeInTheDocument();
  });

  it('consulta rejeitada mostra o erro em vez de carregar para sempre', async () => {
    h.handler = () => { throw new Error('rede'); };
    renderCatalog();
    expect(await screen.findByRole('alert')).toHaveTextContent('Erro ao carregar as formações.');
    expect(screen.queryByText('Carregando formações...')).toBeNull();
  });

  it('sem cursos publicados mostra o estado vazio', async () => {
    h.handler = () => ({ data: [], error: null });
    renderCatalog();
    expect(await screen.findByText('Nenhuma formação publicada ainda')).toBeInTheDocument();
  });
});
