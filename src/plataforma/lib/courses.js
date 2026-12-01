// Regras compartilhadas das Formações (cursos).

export const COURSE_COVER_BUCKET = 'course-covers';
export const COURSE_COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COURSE_COVER_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MODULE_QUIZ_MAX_QUESTIONS = 10;
export const MODULE_QUIZ_TITLE = 'Simulado do módulo';

// SQLSTATEs próprios dos triggers da migração 42.
export const CONTENT_HAS_PROGRESS_CODE = 'NHF01';
export const SECOND_MODULE_QUIZ_CODE = 'NHF02';
export const MODULE_QUIZ_LIMIT_CODE = 'NHF03';
// Migração 43: simulado de formação sem tentativas restantes.
export const QUIZ_ATTEMPTS_EXHAUSTED_CODE = 'NHF04';

export const COURSE_QUIZ_MAX_ATTEMPTS = 2;
export const COURSE_QUIZ_SIZE = 20;
export const QUIZ_PASS_SCORE = 70;
export const ACADEMY_LABEL = 'Neural Hub Academy';
export const COMING_SOON_LABEL = 'Em breve';
// Migração 44: courses.notice tem check de 300 caracteres.
export const COURSE_NOTICE_MAX = 300;

export const CONTENT_HAS_PROGRESS_MESSAGE = 'Há alunos com progresso; não é possível remover.';

const COVER_EXTENSION = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/**
 * Violação do único de courses.slug (e só dela): outro admin criou o
 * mesmo slug no meio tempo.
 * @param {{ code?: string, message?: string, details?: string } | null | undefined} error
 */
export function isCourseSlugConflict(error) {
  if (!error || error.code !== '23505') return false;
  const text = `${error.message ?? ''} ${error.details ?? ''}`;
  return /courses_slug_key|\(slug\)/.test(text);
}

/**
 * Extensão do arquivo da capa a partir do tipo MIME já validado.
 * @param {string} mime
 */
export function coverExtension(mime) {
  return COVER_EXTENSION[mime] ?? null;
}

/**
 * Duração em segundos: vazio é nulo; só inteiros >= 0.
 * @param {string | number | null | undefined} raw
 * @returns {{ value: number | null, error: string | null }}
 */
export function parseDuration(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return { value: null, error: null };
  if (!/^\d+$/.test(text)) return { value: null, error: 'A duração deve ser um número inteiro de segundos (0 ou mais).' };
  return { value: Number(text), error: null };
}

/**
 * Título → slug compatível com o check `^[a-z0-9]+(-[a-z0-9]+)*$`.
 * @param {string} title
 * @returns {string}
 */
export function slugifyTitle(title) {
  const slug = String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'curso';
}

/**
 * Slug livre: o base, ou base-2, base-3… quando já existe.
 * @param {string} title
 * @param {Iterable<string>} existingSlugs
 * @returns {string}
 */
export function uniqueSlug(title, existingSlugs) {
  const base = slugifyTitle(title);
  const taken = new Set(existingSlugs);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/**
 * Valida o arquivo da capa. Devolve a mensagem de erro ou null.
 * @param {{ type: string, size: number }} file
 * @returns {string | null}
 */
export function coverFileError(file) {
  if (!COURSE_COVER_TYPES.includes(file.type)) return 'Formato inválido. Use JPEG, PNG ou WebP.';
  if (file.size > COURSE_COVER_MAX_BYTES) return 'Imagem muito grande. Máximo: 5 MB.';
  return null;
}

/**
 * Separa as aulas de um módulo de formação: as comuns, na ordem, e o
 * simulado (primeira aula quiz), que fica fora da lista e por último.
 * Quizzes a mais (dados anteriores à regra de um por módulo) vêm em
 * `extraQuizzes`, para a tela mostrá-los como simulados.
 * @template {{ lesson_type?: string | null, order?: number | null }} T
 * @param {T[] | null | undefined} lessons
 * @returns {{ regular: T[], quiz: T | null, extraQuizzes: T[] }}
 */
export function splitModuleLessons(lessons) {
  const sorted = [...(lessons ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const quizzes = sorted.filter((l) => l.lesson_type === 'quiz');
  return {
    regular: sorted.filter((l) => l.lesson_type !== 'quiz'),
    quiz: quizzes[0] ?? null,
    extraQuizzes: quizzes.slice(1),
  };
}

/**
 * Caminho do objeto no bucket a partir da URL pública da capa, ou null
 * quando a URL não é do bucket (ou está malformada).
 * @param {string | null | undefined} url
 * @returns {string | null}
 */
export function coverPathFromUrl(url) {
  if (!url) return null;
  const marker = `/object/public/${COURSE_COVER_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  try {
    return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]) || null;
  } catch {
    return null;
  }
}


export const LESSON_TYPE_LABEL = { video: 'Vídeo', text: 'Leitura', activity: 'Atividade', quiz: 'Simulado' };

/**
 * Duração legível a partir de segundos: "45s", "12 min", "1h 05min".
 * @param {number | null | undefined} seconds
 * @returns {string | null}
 */
export function formatCourseDuration(seconds) {
  const total = Math.round(Number(seconds) || 0);
  if (total <= 0) return null;
  if (total < 60) return `${total}s`;
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${String(m).padStart(2, '0')}min`;
}

/**
 * Conteúdo do curso como o aluno vê: módulos na ordem, aulas comuns e o
 * simulado do módulo por último (só quando tem perguntas). O simulado
 * fica fora da contagem de aulas. `quizQuestionCount` soma as perguntas
 * de todas as aulas quiz dos módulos disponíveis, que formam o banco do
 * simulado do curso.
 *
 * Módulo "em breve" (`coming_soon`) continua na lista, com o número na
 * ordem de todos os módulos, mas sem aulas, simulado nem duração: fica
 * fora das contagens, do progresso, da sequência e do banco. O admin lê
 * as aulas dele, por isso a regra não pode depender só do RLS.
 * @param {{ modules?: Array<{ id: string, title?: string, order?: number | null, coming_soon?: boolean | null, lessons?: any[] | null }> | null } | null | undefined} course
 */
export function buildCourseOutline(course) {
  const modules = [...(course?.modules ?? [])]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((mod, index) => {
      const comingSoon = mod.coming_soon === true;
      const base = { id: mod.id, title: mod.title ?? '', number: index + 1, comingSoon };
      if (comingSoon) return { ...base, lessons: [], quiz: null, duration: 0, bankQuestions: 0 };
      const { regular, quiz, extraQuizzes } = splitModuleLessons(mod.lessons);
      const quizQuestions = quiz?.quiz_questions?.length ?? 0;
      const bankQuestions = [quiz, ...extraQuizzes]
        .filter(Boolean)
        .reduce((sum, q) => sum + (q.quiz_questions?.length ?? 0), 0);
      return {
        ...base,
        lessons: regular,
        quiz: quiz && quizQuestions > 0 ? { ...quiz, questionCount: quizQuestions } : null,
        duration: regular.reduce((sum, l) => sum + (Number(l.duration) || 0), 0),
        bankQuestions,
      };
    });
  const available = modules.filter((m) => !m.comingSoon);
  const lessons = available.flatMap((m) => m.lessons);
  return {
    modules,
    availableModuleCount: available.length,
    lessons,
    quizQuestionCount: available.reduce((sum, m) => sum + m.bankQuestions, 0),
  };
}

/**
 * Sequência de navegação do curso: aulas comuns de cada módulo e o
 * simulado do módulo logo depois delas.
 * @param {ReturnType<typeof buildCourseOutline>} outline
 */
export function courseSequence(outline) {
  return outline.modules.flatMap((m) => (m.quiz ? [...m.lessons, m.quiz] : m.lessons));
}

/**
 * Aula para começar ou continuar: a primeira comum não concluída; com o
 * curso completo, a primeira; sem aulas, null.
 * @template {{ id: string }} T
 * @param {T[]} lessons
 * @param {(id: string) => boolean} isComplete
 * @returns {T | null}
 */
export function resumeLesson(lessons, isComplete) {
  return lessons.find((l) => !isComplete(l.id)) ?? lessons[0] ?? null;
}
