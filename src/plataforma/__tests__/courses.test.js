import { describe, expect, it } from 'vitest';
import {
  coverExtension,
  coverFileError,
  coverPathFromUrl,
  isCourseSlugConflict,
  parseDuration,
  slugifyTitle,
  splitModuleLessons,
  uniqueSlug,
} from '../lib/courses';

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

describe('slug das formações', () => {
  it('gera slug sem acento e compatível com o check do banco', () => {
    expect(slugifyTitle('Fundamentos da IA')).toBe('fundamentos-da-ia');
    expect(slugifyTitle('  Introdução à Programação — Nível 1!  ')).toBe('introducao-a-programacao-nivel-1');
    expect(slugifyTitle('NotebookLM')).toMatch(SLUG_RE);
  });

  it('usa "curso" quando o título não tem letra nem número', () => {
    expect(slugifyTitle('!!!')).toBe('curso');
  });

  it('acrescenta -2, -3 quando o slug já existe', () => {
    expect(uniqueSlug('Fundamentos da IA', [])).toBe('fundamentos-da-ia');
    expect(uniqueSlug('Fundamentos da IA', ['fundamentos-da-ia'])).toBe('fundamentos-da-ia-2');
    expect(uniqueSlug('Fundamentos da IA', ['fundamentos-da-ia', 'fundamentos-da-ia-2'])).toBe('fundamentos-da-ia-3');
  });
});

describe('capa da formação', () => {
  it('aceita jpeg, png e webp até 5 MB', () => {
    expect(coverFileError({ type: 'image/png', size: 5 * 1024 * 1024 })).toBeNull();
    expect(coverFileError({ type: 'image/webp', size: 1000 })).toBeNull();
  });

  it('recusa outro tipo ou arquivo acima de 5 MB', () => {
    expect(coverFileError({ type: 'image/gif', size: 1000 })).toMatch(/Formato inválido/);
    expect(coverFileError({ type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });
});

describe('aulas do módulo de formação', () => {
  it('tira o simulado da lista e o deixa por último, qualquer que seja a ordem gravada', () => {
    const { regular, quiz } = splitModuleLessons([
      { id: 'b', lesson_type: 'video', order: 2 },
      { id: 'q', lesson_type: 'quiz', order: 0 },
      { id: 'a', lesson_type: 'text', order: 1 },
    ]);
    expect(regular.map((l) => l.id)).toEqual(['a', 'b']);
    expect(quiz?.id).toBe('q');
  });

  it('sem simulado devolve quiz nulo', () => {
    expect(splitModuleLessons(undefined)).toEqual({ regular: [], quiz: null, extraQuizzes: [] });
  });
});

describe('regras auxiliares da gestão', () => {
  it('só a violação do único de slug conta como conflito de slug', () => {
    expect(isCourseSlugConflict({ code: '23505', message: 'duplicate key value violates unique constraint "courses_slug_key"' })).toBe(true);
    expect(isCourseSlugConflict({ code: '23505', message: 'x', details: 'Key (slug)=(a) already exists.' })).toBe(true);
    expect(isCourseSlugConflict({ code: '23505', message: 'duplicate key "outra_key"' })).toBe(false);
    expect(isCourseSlugConflict({ code: 'NHF02', message: 'courses_slug_key' })).toBe(false);
    expect(isCourseSlugConflict(null)).toBe(false);
  });

  it('duração aceita vazio ou inteiro >= 0', () => {
    expect(parseDuration('')).toEqual({ value: null, error: null });
    expect(parseDuration(' 90 ')).toEqual({ value: 90, error: null });
    expect(parseDuration('0').value).toBe(0);
    for (const bad of ['-1', '1.5', 'abc', '1e3']) expect(parseDuration(bad).error).toMatch(/inteiro/);
  });

  it('extensão da capa vem do tipo MIME', () => {
    expect(coverExtension('image/jpeg')).toBe('jpg');
    expect(coverExtension('image/webp')).toBe('webp');
    expect(coverExtension('image/gif')).toBeNull();
  });

  it('caminho da capa a partir da URL pública, tolerando URL malformada', () => {
    expect(coverPathFromUrl('https://x.co/storage/v1/object/public/course-covers/c1/cover-1.png?t=2')).toBe('c1/cover-1.png');
    expect(coverPathFromUrl('https://x.co/storage/v1/object/public/course-covers/c1/%E0%A4%A.png')).toBeNull();
    expect(coverPathFromUrl('https://outro.co/imagem.png')).toBeNull();
    expect(coverPathFromUrl(null)).toBeNull();
  });
});

