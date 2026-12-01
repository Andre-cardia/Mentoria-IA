import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { supabase } from '../../lib/supabase';
import Layout from '../components/Layout';
import CourseCover from '../components/CourseCover';
import { useAuth } from '../context/useAuth';
import { useLessonProgress } from '../hooks/useLessonProgress';
import {
  ACADEMY_LABEL,
  COMING_SOON_LABEL,
  COURSE_QUIZ_MAX_ATTEMPTS,
  COURSE_QUIZ_SIZE,
  LESSON_TYPE_LABEL,
  QUIZ_PASS_SCORE,
  buildCourseOutline,
  formatCourseDuration,
  resumeLesson,
} from '../lib/courses';

const COURSE_SELECT = 'id, slug, title, description, cover_url, notice, '
  + 'modules(id, title, order, coming_soon, lessons(id, title, duration, lesson_type, order, quiz_questions(id)))';

/** @type {import('react').CSSProperties} */
const eyebrow = {
  fontFamily: 'Space Mono, monospace', fontSize: '.7rem', letterSpacing: '.14em',
  textTransform: 'uppercase', color: 'var(--accent-text)',
};

/** @type {import('react').CSSProperties} */
const primaryButton = {
  padding: '12px 28px', background: 'var(--accent)', color: '#261000',
  border: '1px solid var(--accent)', borderRadius: '8px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 700, fontSize: '1rem', cursor: 'pointer',
};

/** @type {import('react').CSSProperties} */
const secondaryButton = {
  padding: '10px 18px', background: 'var(--panel)', color: 'var(--text)',
  border: '1px solid var(--line-strong)', borderRadius: '8px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '.9rem', cursor: 'pointer',
};

/** @type {import('react').CSSProperties} */
const chip = {
  fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)',
  background: 'var(--hover)', border: '1px solid var(--line)', borderRadius: '3px',
  padding: '2px 8px', whiteSpace: 'nowrap',
};

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * Tentativas de um simulado (de 2) e a melhor nota. Sem `scores` (a
 * leitura das tentativas falhou) não mostra nada, para não afirmar
 * "0 de 2" sem saber.
 * @param {{ scores: number[] | null }} props
 */
function AttemptsSummary({ scores }) {
  if (!scores) return null;
  const used = Math.min(scores.length, COURSE_QUIZ_MAX_ATTEMPTS);
  const best = scores.length > 0 ? Math.max(...scores) : null;
  return (
    <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)' }}>
      {used} de {COURSE_QUIZ_MAX_ATTEMPTS} tentativas
      {best !== null && (
        <span style={{ color: best >= QUIZ_PASS_SCORE ? 'var(--success)' : 'var(--muted)' }}>
          {' · '}melhor nota {best}%{best >= QUIZ_PASS_SCORE ? ' · aprovado' : ''}
        </span>
      )}
    </span>
  );
}

/** @type {import('react').CSSProperties} */
const visuallyHidden = {
  position: 'absolute', width: '1px', height: '1px', padding: 0, margin: '-1px',
  overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', whiteSpace: 'nowrap', border: 0,
};

/** @type {import('react').CSSProperties} */
const comingSoonBadge = {
  fontFamily: 'Space Mono, monospace', fontSize: '.65rem', fontWeight: 700,
  textTransform: 'uppercase', letterSpacing: '.06em', whiteSpace: 'nowrap',
  color: 'var(--accent-text)', background: 'var(--accent-soft)',
  border: '1px solid rgba(255,106,0,.25)', borderRadius: '3px', padding: '2px 8px',
};

/** Módulo "em breve": só número, título e etiqueta, sem abrir. */
function ComingSoonPanel({ mod }) {
  const headingId = `modulo-em-breve-titulo-${mod.id}`;
  return (
    <section
      data-testid={`modulo-em-breve-${mod.id}`}
      aria-labelledby={headingId}
      style={{
        background: 'var(--panel)', border: '1px dashed var(--line-strong)', borderRadius: '8px',
        display: 'flex', alignItems: 'center', gap: '16px', padding: '16px 20px',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ ...eyebrow, fontSize: '.65rem', marginBottom: '4px' }}>Módulo {mod.number}</div>
        <h3 id={headingId} style={{ margin: 0, fontWeight: 700, fontSize: '1.05rem', color: 'var(--muted)' }}>
          {mod.title}
          <span style={visuallyHidden}> — conteúdo em breve</span>
        </h3>
      </div>
      <span aria-hidden="true" style={comingSoonBadge}>{COMING_SOON_LABEL}</span>
    </section>
  );
}

function ModulePanel({ mod, open, onToggle, isComplete, quizScores, lessonUrl, onOpenLesson }) {
  const panelId = `modulo-${mod.id}`;
  const duration = formatCourseDuration(mod.duration);
  const quizExhausted = !!quizScores && quizScores.length >= COURSE_QUIZ_MAX_ATTEMPTS;
  return (
    <section style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '8px', overflow: 'hidden' }}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: '16px',
          padding: '16px 20px', background: 'transparent', border: 'none',
          color: 'var(--text)', cursor: 'pointer', textAlign: 'left',
          fontFamily: 'Space Grotesk, sans-serif',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...eyebrow, fontSize: '.65rem', marginBottom: '4px' }}>Módulo {mod.number}</div>
          <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{mod.title}</div>
        </div>
        <span style={chip}><span aria-hidden="true">▷ </span>{plural(mod.lessons.length, 'aula', 'aulas')}</span>
        {duration && <span style={chip}><span aria-hidden="true">◷ </span>{duration}</span>}
        <span aria-hidden="true" style={{ color: 'var(--muted)', transition: 'transform .2s', transform: open ? 'rotate(180deg)' : 'none' }}>▾</span>
      </button>

      {open && (
        <ol id={panelId} style={{ listStyle: 'none', margin: 0, padding: '0 8px 8px', borderTop: '1px solid var(--line)' }}>
          {mod.lessons.length === 0 && !mod.quiz && (
            <li style={{ padding: '14px 12px', color: 'var(--muted)', fontSize: '.9rem' }}>As aulas serão adicionadas em breve.</li>
          )}
          {mod.lessons.map((lesson) => {
            const done = isComplete(lesson.id);
            const lessonDuration = formatCourseDuration(lesson.duration);
            return (
              <li key={lesson.id}>
                <Link
                  to={lessonUrl(lesson.id)}
                  className="formacao-lesson-row"
                  style={{
                    display: 'flex', alignItems: 'center', gap: '14px',
                    padding: '12px', borderRadius: '6px', textDecoration: 'none', color: 'var(--text)',
                  }}
                >
                  <span aria-hidden="true" style={{
                    width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '.75rem',
                    background: done ? 'rgba(34,197,94,.1)' : 'var(--accent-soft)',
                    border: done ? '1px solid rgba(34,197,94,.3)' : '1px solid rgba(255,106,0,.3)',
                    color: done ? 'var(--success)' : 'var(--accent-text)',
                  }}>
                    {done ? '✓' : '▷'}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 500, fontSize: '.95rem' }}>
                      {lesson.title}
                      {done && <span style={{ position: 'absolute', left: '-9999px' }}> (concluída)</span>}
                    </span>
                    <span style={{ display: 'block', fontSize: '.8rem', color: 'var(--muted)', marginTop: '2px' }}>
                      {LESSON_TYPE_LABEL[lesson.lesson_type ?? 'video'] ?? 'Aula'}
                      {lessonDuration ? ` · ${lessonDuration}` : ''}
                    </span>
                  </span>
                  <span aria-hidden="true" style={{ color: 'var(--muted)' }}>›</span>
                </Link>
              </li>
            );
          })}
          {mod.quiz && (
            <li
              data-testid={`simulado-${mod.id}`}
              style={{
                display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap',
                padding: '12px', marginTop: '4px', borderTop: '1px dashed var(--line)',
              }}
            >
              <span aria-hidden="true" style={{
                width: '28px', height: '28px', borderRadius: '50%', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '.75rem',
                background: 'var(--hover)', border: '1px solid var(--line-strong)', color: 'var(--text)',
              }}>
                ?
              </span>
              <span style={{ flex: '1 1 200px', minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, fontSize: '.95rem' }}>
                  Simulado do Módulo · {plural(mod.quiz.questionCount, 'pergunta', 'perguntas')}
                </span>
                <AttemptsSummary scores={quizScores} />
              </span>
              <button type="button" style={secondaryButton} onClick={() => onOpenLesson(mod.quiz.id)}>
                {quizExhausted ? 'Ver nota' : 'Fazer'}
              </button>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}

export default function FormacaoPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { isComplete } = useLessonProgress();
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  // null = leitura das tentativas falhou (a legenda some).
  const [quizAttempts, setQuizAttempts] = useState([]);
  const [courseAttempts, setCourseAttempts] = useState([]);
  // Aberto/fechado escolhido pelo aluno; sem escolha, só o 1º módulo abre.
  const [openState, setOpenState] = useState({});

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setNotFound(false);
      const { data, error } = await supabase
        .from('courses')
        .select(COURSE_SELECT)
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();
      if (cancelled) return;
      if (error || !data) {
        setCourse(null);
        setNotFound(true);
      } else {
        setCourse(data);
      }
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [slug]);

  const outline = useMemo(() => buildCourseOutline(course), [course]);
  const quizLessonIds = useMemo(
    () => outline.modules.filter((m) => m.quiz).map((m) => m.quiz.id),
    [outline],
  );
  const quizKey = quizLessonIds.join(',');

  useEffect(() => {
    if (!userId || !quizKey) return undefined;
    let cancelled = false;
    Promise.resolve(
      supabase
        .from('quiz_attempts')
        .select('lesson_id, score')
        .eq('user_id', userId)
        .in('lesson_id', quizKey.split(',')),
    ).then(
      ({ data, error }) => { if (!cancelled) setQuizAttempts(error ? null : (data ?? [])); },
      () => { if (!cancelled) setQuizAttempts(null); },
    );
    return () => { cancelled = true; };
  }, [userId, quizKey]);

  const courseId = course?.id ?? null;
  useEffect(() => {
    if (!userId || !courseId) return undefined;
    let cancelled = false;
    Promise.resolve(
      supabase
        .from('course_quiz_attempts')
        .select('id, score, completed_at')
        .eq('user_id', userId)
        .eq('course_id', courseId)
        .not('completed_at', 'is', null),
    ).then(
      ({ data, error }) => { if (!cancelled) setCourseAttempts(error ? null : (data ?? [])); },
      () => { if (!cancelled) setCourseAttempts(null); },
    );
    return () => { cancelled = true; };
  }, [userId, courseId]);

  const lessonUrl = (id) => `/formacoes/${slug}/aulas/${id}`;
  const lessons = outline.lessons;
  const completed = lessons.filter((l) => isComplete(l.id)).length;
  const pct = lessons.length > 0 ? Math.round((completed / lessons.length) * 100) : 0;
  const target = resumeLesson(lessons, isComplete);
  const courseQuizSize = Math.min(outline.quizQuestionCount, COURSE_QUIZ_SIZE);
  const courseScores = courseAttempts ? courseAttempts.map((a) => a.score) : null;
  const courseQuizExhausted = !!courseScores && courseScores.length >= COURSE_QUIZ_MAX_ATTEMPTS;

  const firstAvailableId = outline.modules.find((m) => !m.comingSoon)?.id ?? null;
  const moduleCount = outline.availableModuleCount;
  // Há módulos, mas nenhum liberado: nada de "0 módulos · 0 aulas".
  const allComingSoon = outline.modules.length > 0 && moduleCount === 0;
  const countsLine = allComingSoon
    ? 'Os módulos serão liberados em breve.'
    : `${plural(moduleCount, 'módulo', 'módulos')} · ${plural(lessons.length, 'aula', 'aulas')}`;
  const notice = course?.notice?.trim() ?? '';
  const isOpen = (mod) => openState[mod.id] ?? mod.id === firstAvailableId;
  function toggle(mod) {
    setOpenState((prev) => ({ ...prev, [mod.id]: !isOpen(mod) }));
  }

  return (
    <Layout>
      <style>{`
        .formacao-hero { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 28px; align-items: start; }
        @media (max-width: 860px) { .formacao-hero { grid-template-columns: minmax(0, 1fr); } }
        .formacao-lesson-row:hover, .formacao-lesson-row:focus-visible { background: var(--hover); }
      `}</style>
      <div style={{ maxWidth: '100%' }}>
        <nav aria-label="Caminho" style={{ marginBottom: '24px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '.85rem', color: 'var(--muted)' }}>
          <Link to="/formacoes" style={{ color: 'var(--muted)', textDecoration: 'none' }}>Formações</Link>
          <span aria-hidden="true">›</span>
          <span style={{ color: 'var(--text)' }}>{course?.title ?? '...'}</span>
        </nav>

        {loading && <p style={{ color: 'var(--muted)' }}>Carregando formação...</p>}
        {notFound && !loading && (
          <div style={{ background: 'var(--panel)', border: '1px dashed var(--line-strong)', borderRadius: '8px', padding: '40px 24px', textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: '1.15rem', marginBottom: '6px' }}>Formação não encontrada</div>
            <Link to="/formacoes" style={{ color: 'var(--accent-text)' }}>Ver todas as formações</Link>
          </div>
        )}

        {course && !loading && (
          <>
            {notice && (
              <div
                role="note"
                aria-label="Aviso do curso"
                style={{
                  display: 'flex', gap: '12px', alignItems: 'flex-start',
                  marginBottom: '24px', padding: '14px 18px',
                  background: 'var(--accent-soft)', border: '1px solid rgba(255,106,0,.3)', borderRadius: '8px',
                  color: 'var(--text)', fontSize: '.95rem', lineHeight: 1.6,
                }}
              >
                <span aria-hidden="true" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>!</span>
                <span style={{ whiteSpace: 'pre-line', minWidth: 0, overflowWrap: 'anywhere' }}>{notice}</span>
              </div>
            )}
            {/* Destaque */}
            <div className="formacao-hero" style={{ marginBottom: '40px' }}>
              <div style={{ aspectRatio: '16 / 9', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--line)' }}>
                <CourseCover course={course} />
              </div>
              <div style={{ minWidth: 0 }}>
                <span style={{
                  display: 'inline-block', marginBottom: '10px',
                  fontFamily: 'Space Mono, monospace', fontSize: '.7rem', letterSpacing: '.1em', textTransform: 'uppercase',
                  color: 'var(--accent-text)', background: 'var(--accent-soft)',
                  border: '1px solid rgba(255,106,0,.25)', borderRadius: '3px', padding: '3px 10px',
                }}>
                  {ACADEMY_LABEL}
                </span>
                <h1 style={{ fontSize: '2rem', fontWeight: 700, margin: '0 0 12px 0', lineHeight: 1.2 }}>{course.title}</h1>
                {course.description && (
                  <div
                    style={{ color: 'var(--muted)', lineHeight: 1.7, marginBottom: '14px' }}
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(course.description) }}
                  />
                )}
                <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.75rem', color: 'var(--muted)', marginBottom: '20px' }}>
                  {allComingSoon ? 'Módulos em breve' : countsLine} · Certificado ao concluir
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'center', marginBottom: '16px' }}>
                  <button
                    type="button"
                    disabled={!target}
                    onClick={() => target && navigate(lessonUrl(target.id))}
                    style={{ ...primaryButton, cursor: target ? 'pointer' : 'not-allowed', opacity: target ? 1 : .5 }}
                  >
                    {completed > 0 ? 'Continuar curso' : 'Começar curso'}
                  </button>
                  <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '.8rem', marginBottom: '6px' }}>
                      <span style={{ color: 'var(--muted)' }}>{completed} de {lessons.length} aulas</span>
                      <span style={{ fontWeight: 700 }}>{pct}%</span>
                    </div>
                    <div
                      role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do curso"
                      style={{ height: '6px', background: 'var(--line)', borderRadius: '3px', overflow: 'hidden' }}
                    >
                      <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', transition: 'width .3s' }} />
                    </div>
                  </div>
                </div>

                {courseQuizSize > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'center' }}>
                    <button
                      type="button"
                      style={secondaryButton}
                      onClick={() => navigate(`/formacoes/${slug}/simulado`)}
                    >
                      Simulado do Curso
                    </button>
                    <span style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span style={{ fontSize: '.85rem', color: 'var(--muted)' }}>
                        {plural(courseQuizSize, 'pergunta', 'perguntas')} misturando as aulas
                      </span>
                      <AttemptsSummary scores={courseScores} />
                      {courseQuizExhausted && (
                        <span style={{ fontSize: '.8rem', color: 'var(--muted)' }}>Tentativas esgotadas</span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Conteúdo */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Conteúdo do curso</h2>
              <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.75rem', color: 'var(--muted)' }}>
                {countsLine}
              </span>
            </div>
            {outline.modules.length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: '.95rem' }}>Os módulos serão adicionados em breve.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {outline.modules.map((mod) => (mod.comingSoon ? (
                  <ComingSoonPanel key={mod.id} mod={mod} />
                ) : (
                  <ModulePanel
                    key={mod.id}
                    mod={mod}
                    open={isOpen(mod)}
                    onToggle={() => toggle(mod)}
                    isComplete={isComplete}
                    quizScores={!mod.quiz ? [] : quizAttempts
                      ? quizAttempts.filter((a) => a.lesson_id === mod.quiz.id).map((a) => a.score)
                      : null}
                    lessonUrl={lessonUrl}
                    onOpenLesson={(id) => navigate(lessonUrl(id))}
                  />
                )))}
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
