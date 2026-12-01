import { useEffect, useMemo, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import Layout from '../components/Layout';
import LessonPlayer from '../components/LessonPlayer';
import LessonTextContent from '../components/LessonTextContent';
import LessonActivityContent from '../components/LessonActivityContent';
import { useLessonProgress } from '../hooks/useLessonProgress';
import LessonQA from '../components/LessonQA';
import LessonQuiz from '../components/LessonQuiz';
import { COURSE_QUIZ_MAX_ATTEMPTS, buildCourseOutline, courseSequence } from '../lib/courses';

const TYPE_LABEL = { video: 'Vídeo', text: 'Leitura', activity: 'Atividade', quiz: 'Quiz' };
const MODULE_QUIZ_LABEL = 'Simulado do Módulo';

const FORMACAO_COURSE_SELECT = 'id, slug, title, modules(id, title, order, coming_soon, lessons(id, title, duration, lesson_type, order, quiz_questions(id)))';

function formatDuration(seconds) {
  if (!seconds) return null;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** @type {import('react').CSSProperties} */
const secondaryButton = {
  display: 'inline-flex', alignItems: 'center', gap: '8px',
  padding: '10px 18px', background: 'var(--panel)', color: 'var(--text)',
  border: '1px solid var(--line-strong)', borderRadius: '8px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '.9rem',
  cursor: 'pointer', textDecoration: 'none',
};

/** @type {import('react').CSSProperties} */
const primaryButton = {
  ...secondaryButton,
  background: 'var(--accent)', color: '#261000', border: '1px solid var(--accent)', fontWeight: 700,
};

/*
 * Lista de aulas do curso, sempre visível ao lado do conteúdo.
 * `progressLessons` são as aulas que contam no progresso (nas formações,
 * o simulado do módulo fica de fora); `quizId` marca o simulado na lista.
 */
function LessonList({ title, titleTo, lessons, progressLessons = lessons, quizId = null, currentId, isComplete, lessonUrl }) {
  const done = progressLessons.filter((l) => isComplete(l.id)).length;
  const pct = progressLessons.length > 0 ? Math.round((done / progressLessons.length) * 100) : 0;

  return (
    <aside aria-label="Aulas do curso" style={{
      background: 'var(--panel)', border: '1px solid var(--line)',
      borderRadius: '12px', padding: '16px 10px',
    }}>
      <div style={{ padding: '0 8px 12px' }}>
        <Link to={titleTo} style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text)', textDecoration: 'none' }}>
          {title}
        </Link>
        <div style={{ fontSize: '.8rem', color: 'var(--muted)', margin: '2px 0 8px' }}>
          {done} de {progressLessons.length} concluída{progressLessons.length !== 1 ? 's' : ''}
        </div>
        <div
          role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do curso"
          style={{ height: '6px', background: 'var(--line)', borderRadius: '3px', overflow: 'hidden' }}
        >
          <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', transition: 'width .3s' }} />
        </div>
      </div>

      <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {lessons.map((l, idx) => {
          const current = l.id === currentId;
          const isQuiz = l.id === quizId;
          const complete = !isQuiz && isComplete(l.id);
          return (
            <li key={l.id}>
              <Link
                to={lessonUrl(l.id)}
                aria-current={current ? 'page' : undefined}
                className="lesson-list-item"
                style={{
                  display: 'flex', alignItems: 'center', gap: '10px',
                  padding: '9px 8px', borderRadius: '8px', textDecoration: 'none',
                  color: 'var(--text)', fontSize: '.9rem',
                  fontWeight: current ? 700 : 400,
                  background: current ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <span aria-hidden="true" style={{
                  width: '24px', height: '24px', borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '.75rem', fontWeight: 700,
                  background: current ? 'var(--accent)' : complete ? 'rgba(21,128,61,.12)' : 'transparent',
                  border: current ? '1px solid var(--accent)' : complete ? '1px solid rgba(21,128,61,.4)' : '1px solid var(--line-strong)',
                  color: current ? '#261000' : complete ? 'var(--success)' : 'var(--muted)',
                }}>
                  {isQuiz ? '?' : complete && !current ? '✓' : idx + 1}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  {isQuiz ? MODULE_QUIZ_LABEL : l.title}
                  {complete && <span style={{ position: 'absolute', left: '-9999px' }}> (concluída)</span>}
                </span>
                {l.duration ? (
                  <span style={{ fontSize: '.75rem', color: 'var(--muted)', flexShrink: 0 }}>{formatDuration(l.duration)}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

export default function LessonPage() {
  const { moduleId, lessonId, slug } = useParams();
  // Mesma tela para a mentoria (/cursos/:moduleId/aulas/:lessonId) e para
  // as formações (/formacoes/:slug/aulas/:lessonId).
  const isFormacao = Boolean(slug);
  const navigate = useNavigate();
  const [lesson, setLesson] = useState(null);
  const [module, setModule] = useState(null);
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { isComplete, toggleComplete, marking } = useLessonProgress();
  const completed = lessonId ? isComplete(lessonId) : false;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const lessonQuery = supabase.from('lessons').select('id, title, video_url, duration, lesson_type, content').eq('id', lessonId).single();
      if (isFormacao) {
        const [lessonRes, courseRes] = await Promise.all([
          lessonQuery,
          supabase.from('courses')
            .select(FORMACAO_COURSE_SELECT)
            .eq('slug', slug)
            .eq('status', 'published')
            .maybeSingle(),
        ]);
        if (cancelled) return;
        // Aula de módulo "em breve" não pertence ao curso para o aluno (o RLS
        // já a esconde dele; o admin a lê, mas aqui ela também fica fora).
        const belongs = (courseRes.data?.modules ?? [])
          .some((m) => !m.coming_soon && (m.lessons ?? []).some((l) => l.id === lessonId));
        if (lessonRes.error || courseRes.error || !courseRes.data || !belongs) {
          setError('Aula não encontrada nesta formação.');
          setLesson(null);
          setCourse(null);
        } else {
          setError('');
          setLesson(lessonRes.data);
          setCourse(courseRes.data);
        }
        setLoading(false);
        return;
      }
      const [lessonRes, moduleRes] = await Promise.all([
        lessonQuery,
        supabase.from('modules')
          .select('id, title, lessons(id, title, duration, lesson_type, order)')
          .eq('id', moduleId)
          .order('order', { referencedTable: 'lessons', ascending: true })
          .single(),
      ]);
      if (cancelled) return;
      if (lessonRes.error || moduleRes.error) {
        setError('Erro ao carregar a aula.');
      } else {
        setError('');
        setLesson(lessonRes.data);
        setModule(moduleRes.data);
      }
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [lessonId, moduleId, slug, isFormacao]);

  const nav = useMemo(() => {
    if (isFormacao) {
      if (!course) return null;
      const outline = buildCourseOutline(course);
      const sequence = courseSequence(outline);
      // Aula do curso fora do esboço (quiz a mais, simulado sem perguntas):
      // usa o módulo que a contém, para a lista e o caminho não ficarem vazios.
      const ownerId = (course.modules ?? []).find((m) => (m.lessons ?? []).some((l) => l.id === lessonId))?.id;
      const current = outline.modules.find((m) => m.quiz?.id === lessonId || m.lessons.some((l) => l.id === lessonId))
        ?? outline.modules.find((m) => m.id === ownerId)
        ?? null;
      const raw = (course.modules ?? []).flatMap((m) => m.lessons ?? []).find((l) => l.id === lessonId);
      const isModuleQuiz = raw?.lesson_type === 'quiz';
      const regularIndex = outline.lessons.findIndex((l) => l.id === lessonId);
      return {
        title: course.title,
        homeUrl: `/formacoes/${slug}`,
        lessonUrl: (id) => `/formacoes/${slug}/aulas/${id}`,
        sequence,
        listTitle: current ? `Módulo ${current.number} · ${current.title}` : course.title,
        listLessons: current ? (current.quiz ? [...current.lessons, current.quiz] : current.lessons) : [],
        // O progresso cobre as mesmas aulas listadas: as comuns do módulo.
        progressLessons: current ? current.lessons : [],
        quizId: current?.quiz?.id ?? null,
        isModuleQuiz,
        position: isModuleQuiz
          ? (current ? `${MODULE_QUIZ_LABEL} ${current.number}` : MODULE_QUIZ_LABEL)
          : regularIndex >= 0 ? `Aula ${regularIndex + 1} de ${outline.lessons.length}` : null,
      };
    }
    if (!module) return null;
    const lessons = (module.lessons ?? []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const index = lessons.findIndex((l) => l.id === lessonId);
    return {
      title: module.title,
      homeUrl: `/cursos/${moduleId}`,
      lessonUrl: (id) => `/cursos/${moduleId}/aulas/${id}`,
      sequence: lessons,
      listTitle: module.title,
      listLessons: lessons,
      progressLessons: lessons,
      quizId: null,
      isModuleQuiz: false,
      position: index >= 0 ? `Aula ${index + 1} de ${lessons.length}` : null,
    };
  }, [isFormacao, course, module, lessonId, slug, moduleId]);

  const sequence = nav?.sequence ?? [];
  const index = sequence.findIndex((l) => l.id === lessonId);
  const prev = index > 0 ? sequence[index - 1] : null;
  const next = index >= 0 && index < sequence.length - 1 ? sequence[index + 1] : null;
  const lessonUrl = (id) => nav?.lessonUrl(id) ?? '';

  // Concluir já leva para a próxima aula; desmarcar fica onde está.
  async function handleComplete() {
    const wasComplete = completed;
    await toggleComplete(lessonId);
    if (!wasComplete && next) navigate(lessonUrl(next.id));
  }

  return (
    <Layout>
      <style>{`
        .lesson-layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 24px; align-items: start; }
        .lesson-list-item:hover { background: var(--hover) !important; }
        @media (max-width: 1100px) { .lesson-layout { grid-template-columns: minmax(0, 1fr); } }
      `}</style>

      <div style={{ maxWidth: '100%' }}>
        {/* Caminho */}
        <nav aria-label="Caminho" style={{ marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '.875rem', color: 'var(--muted)' }}>
          {isFormacao
            ? <Link to="/formacoes" style={{ color: 'var(--muted)', textDecoration: 'none' }}>Formações</Link>
            : <Link to="/cursos" style={{ color: 'var(--muted)', textDecoration: 'none' }}>Trilhas</Link>}
          <span aria-hidden="true">›</span>
          {nav && <Link to={nav.homeUrl} style={{ color: 'var(--muted)', textDecoration: 'none' }}>{nav.title}</Link>}
          {nav?.position && (
            <>
              <span aria-hidden="true">›</span>
              <span style={{ color: 'var(--text)' }}>{nav.position}</span>
            </>
          )}
        </nav>

        {loading && !lesson && <p style={{ color: 'var(--muted)' }}>Carregando aula...</p>}
        {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}

        {lesson && nav && (
          <div className="lesson-layout">
            <div style={{ minWidth: 0 }}>
              {/* Conteúdo principal — renderização por tipo */}
              {(!lesson.lesson_type || lesson.lesson_type === 'video') && (
                <LessonPlayer videoUrl={lesson.video_url} />
              )}
              {lesson.lesson_type === 'text' && <LessonTextContent content={lesson.content} />}
              {lesson.lesson_type === 'activity' && <LessonActivityContent content={lesson.content} />}
              {lesson.lesson_type === 'quiz' && (
                isFormacao
                  ? <LessonQuiz lessonId={lesson.id} maxAttempts={COURSE_QUIZ_MAX_ATTEMPTS} />
                  : <LessonQuiz lessonId={lesson.id} />
              )}

              {/* Título + ações */}
              <div style={{ marginTop: '20px', display: 'flex', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                  <h1 style={{ fontSize: '1.5rem', fontWeight: 700, margin: 0, lineHeight: 1.25 }}>{lesson.title}</h1>
                  <div style={{ marginTop: '4px', fontSize: '.875rem', color: 'var(--muted)' }}>
                    {nav.isModuleQuiz ? MODULE_QUIZ_LABEL : TYPE_LABEL[lesson.lesson_type ?? 'video'] ?? 'Aula'}
                    {lesson.duration ? ` · ${formatDuration(lesson.duration)}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {prev && <Link to={lessonUrl(prev.id)} style={secondaryButton}>← Anterior</Link>}
                  {next && <Link to={lessonUrl(next.id)} style={secondaryButton}>Próxima →</Link>}
                </div>
              </div>

              {/* Progresso — o simulado do módulo não conta como aula */}
              {!nav.isModuleQuiz && (
              <div style={{
                marginTop: '20px', padding: '16px 18px',
                background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '12px',
                display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap',
              }}>
                <div style={{ flex: '1 1 220px', fontSize: '.9rem', color: completed ? 'var(--success)' : 'var(--muted)', fontWeight: completed ? 700 : 400 }}>
                  {completed ? '✓ Aula concluída' : next ? 'Terminou? Marque como concluída para seguir para a próxima.' : 'Última aula do curso. Marque como concluída ao terminar.'}
                </div>
                <button
                  onClick={handleComplete}
                  disabled={marking}
                  style={{ ...(completed ? secondaryButton : primaryButton), cursor: marking ? 'not-allowed' : 'pointer', opacity: marking ? .6 : 1 }}
                >
                  {marking ? 'Salvando...' : completed ? 'Desmarcar conclusão' : next ? 'Concluir e avançar' : 'Marcar como concluída'}
                </button>
              </div>
              )}

              {/* Dúvidas — para todos os tipos de aula */}
              <LessonQA lessonId={lesson.id} />
            </div>

            <LessonList
              title={nav.listTitle}
              titleTo={nav.homeUrl}
              lessons={nav.listLessons}
              progressLessons={nav.progressLessons}
              quizId={nav.quizId}
              currentId={lessonId}
              isComplete={isComplete}
              lessonUrl={lessonUrl}
            />
          </div>
        )}
      </div>
    </Layout>
  );
}
