import { describe, expect, it } from 'vitest';
import {
  buildCourseOutline,
  courseSequence,
  formatCourseDuration,
  resumeLesson,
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


describe('conteúdo do curso para o aluno', () => {
  const course = {
    modules: [
      { id: 'm2', order: 1, lessons: [{ id: 'c', order: 0, duration: 60 }, { id: 'q2', lesson_type: 'quiz', order: 1, quiz_questions: [] }] },
      {
        id: 'm1', order: 0,
        lessons: [
          { id: 'q1', lesson_type: 'quiz', order: 0, quiz_questions: [{ id: 'x' }, { id: 'y' }] },
          { id: 'a', order: 1, duration: 120 },
          { id: 'b', order: 2, duration: null },
        ],
      },
    ],
  };

  it('ordena módulos, tira o simulado das aulas e o esconde se não tem perguntas', () => {
    const outline = buildCourseOutline(course);
    expect(outline.modules.map((m) => [m.id, m.number])).toEqual([['m1', 1], ['m2', 2]]);
    expect(outline.lessons.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(outline.modules[0].quiz).toMatchObject({ id: 'q1', questionCount: 2 });
    expect(outline.modules[1].quiz).toBeNull();
    expect(outline.modules[0].duration).toBe(120);
    expect(outline.quizQuestionCount).toBe(2);
  });

  it('módulo em breve fica na lista e na numeração, mas fora de aulas, contagens, sequência e banco', () => {
    const withSoon = {
      modules: [
        ...course.modules,
        {
          id: 'm3', order: 2, coming_soon: true,
          // O admin lê as aulas do módulo em breve; o esboço não pode usá-las.
          lessons: [{ id: 'z', order: 0, duration: 999 }, { id: 'q3', lesson_type: 'quiz', order: 1, quiz_questions: [{ id: 'w' }] }],
        },
      ],
    };
    const outline = buildCourseOutline(withSoon);
    expect(outline.modules.map((m) => [m.id, m.number, m.comingSoon])).toEqual([['m1', 1, false], ['m2', 2, false], ['m3', 3, true]]);
    expect(outline.modules[2]).toMatchObject({ lessons: [], quiz: null, duration: 0, bankQuestions: 0 });
    expect(outline.availableModuleCount).toBe(2);
    expect(outline.lessons.map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(outline.quizQuestionCount).toBe(2);
    expect(courseSequence(outline).map((l) => l.id)).toEqual(['a', 'b', 'q1', 'c']);
  });

  it('navega aulas e depois o simulado de cada módulo', () => {
    expect(courseSequence(buildCourseOutline(course)).map((l) => l.id)).toEqual(['a', 'b', 'q1', 'c']);
  });

  it('retoma na primeira aula pendente, volta ao início com 100% e é nulo sem aulas', () => {
    const lessons = [{ id: 'a' }, { id: 'b' }];
    expect(resumeLesson(lessons, (id) => id === 'a')?.id).toBe('b');
    expect(resumeLesson(lessons, () => true)?.id).toBe('a');
    expect(resumeLesson([], () => false)).toBeNull();
  });

  it('formata a duração', () => {
    expect(formatCourseDuration(0)).toBeNull();
    expect(formatCourseDuration(45)).toBe('45s');
    expect(formatCourseDuration(600)).toBe('10 min');
    expect(formatCourseDuration(3900)).toBe('1h 05min');
    expect(formatCourseDuration(7200)).toBe('2h');
  });

  it('formatCourseDuration arredonda segundos fracionários', () => {
    expect(formatCourseDuration(44.6)).toBe('45s');
    expect(formatCourseDuration(0.4)).toBeNull();
    expect(formatCourseDuration('59.7')).toBe('1 min');
  });
});
