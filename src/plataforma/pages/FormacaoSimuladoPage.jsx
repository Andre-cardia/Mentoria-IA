import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import Layout from '../components/Layout';
import { QuizQuestionList } from '../components/LessonQuiz';
import { useAuth } from '../context/useAuth';
import { COURSE_QUIZ_MAX_ATTEMPTS, QUIZ_ATTEMPTS_EXHAUSTED_CODE, QUIZ_PASS_SCORE } from '../lib/courses';

/** @type {import('react').CSSProperties} */
const primaryButton = {
  padding: '11px 28px', background: 'var(--accent)', color: '#261000',
  border: '1px solid var(--accent)', borderRadius: '8px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 700, fontSize: '.95rem', cursor: 'pointer',
};

/** @type {import('react').CSSProperties} */
const secondaryButton = {
  padding: '9px 18px', background: 'var(--panel)', color: 'var(--text)',
  border: '1px solid var(--line-strong)', borderRadius: '8px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '.9rem',
  cursor: 'pointer', textDecoration: 'none', display: 'inline-block',
};

// "Esta tentativa já foi enviada" (e respostas fora do sorteio) chegam como 22023.
const INVALID_ATTEMPT_CODE = '22023';

function sortOptions(questions) {
  return (questions ?? []).map((q) => ({
    ...q,
    quiz_options: [...(q.quiz_options ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  }));
}

export default function FormacaoSimuladoPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [course, setCourse] = useState(null);
  const [phase, setPhase] = useState('loading'); // loading | not-found | quiz | result | exhausted | error
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [status, setStatus] = useState({ used: 0, best: null });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // Geração da carga atual: muda ao desmontar ou trocar de curso, e
  // respostas antigas do servidor são ignoradas.
  const generation = useRef(0);
  // Outro curso (ou outro aluno): a tela volta ao estado inicial antes
  // da nova carga.
  const loadKey = `${slug}|${userId ?? ''}`;
  const [shownKey, setShownKey] = useState(loadKey);
  if (shownKey !== loadKey) {
    setShownKey(loadKey);
    setCourse(null);
    setAttempt(null);
    setAnswers({});
    setResult(null);
    setStatus({ used: 0, best: null });
    setSubmitting(false);
    setError('');
    setPhase('loading');
  }

  // Sorteio no servidor: uma tentativa aberta é reaproveitada.
  const start = useCallback(async (courseId, notice = '') => {
    const gen = generation.current;
    setError('');
    setAnswers({});
    setResult(null);
    setAttempt(null);
    setPhase('loading');
    let response;
    try {
      response = await supabase.rpc('start_course_quiz', { p_course_id: courseId });
    } catch (err) {
      response = { data: null, error: err ?? new Error('Falha no sorteio') };
    }
    if (gen !== generation.current) return;
    const { data, error: startError } = response;
    if (startError) {
      if (startError.code === QUIZ_ATTEMPTS_EXHAUSTED_CODE) {
        setPhase('exhausted');
        return;
      }
      setError('Não foi possível preparar o simulado. Tente novamente em instantes.');
      setPhase('error');
      return;
    }
    const drawn = sortOptions(data?.questions);
    setStatus({ used: Number(data?.attempts_used) || 0, best: data?.best_score ?? null });
    if (!data?.attempt_id || !drawn.some((q) => q.quiz_options.length > 0)) {
      setError('Este simulado ainda não tem perguntas disponíveis. Tente novamente mais tarde.');
      setPhase('error');
      return;
    }
    setAttempt({ id: data.attempt_id, questions: drawn });
    if (notice) setError(notice);
    setPhase('quiz');
  }, []);

  useEffect(() => {
    generation.current += 1;
    const gen = generation.current;
    const cancelledNow = () => gen !== generation.current;
    if (!userId) return () => { generation.current += 1; };
    async function load() {
      const { data, error: loadError } = await supabase
        .from('courses')
        .select('id, slug, title')
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();
      if (cancelledNow()) return;
      if (loadError || !data) {
        setPhase('not-found');
        return;
      }
      setCourse(data);
      // Admin lê as tentativas de todos: o filtro por aluno é obrigatório.
      const { data: done } = await supabase
        .from('course_quiz_attempts')
        .select('score')
        .eq('course_id', data.id)
        .eq('user_id', userId)
        .not('completed_at', 'is', null);
      if (cancelledNow()) return;
      const scores = (done ?? []).map((a) => a.score);
      setStatus({ used: scores.length, best: scores.length ? Math.max(...scores) : null });
      if (scores.length >= COURSE_QUIZ_MAX_ATTEMPTS) {
        setPhase('exhausted');
        return;
      }
      start(data.id);
    }
    load().catch(() => {
      if (cancelledNow()) return;
      setError('Não foi possível carregar o simulado. Tente novamente em instantes.');
      setPhase('not-found');
    });
    return () => { generation.current += 1; };
  }, [slug, userId, start]);

  // Pergunta sem opções não tem como ser respondida: não trava o envio.
  const questions = attempt?.questions ?? [];
  const answerable = questions.filter((q) => q.quiz_options.length > 0);
  const answeredCount = answerable.filter((q) => answers[q.id]).length;
  const canSubmit = answerable.length > 0 && answeredCount >= answerable.length;

  async function submit() {
    if (!attempt || !canSubmit) return;
    const gen = generation.current;
    setSubmitting(true);
    setError('');
    let response;
    try {
      response = await supabase.rpc('submit_course_quiz', {
        p_attempt_id: attempt.id,
        p_answers: answers,
      });
    } catch (err) {
      response = { data: null, error: err ?? new Error('Falha no envio') };
    }
    if (gen !== generation.current) return;
    setSubmitting(false);
    const { data, error: submitError } = response;
    if (submitError) {
      if (submitError.code === QUIZ_ATTEMPTS_EXHAUSTED_CODE) {
        setPhase('exhausted');
        return;
      }
      if (submitError.code === INVALID_ATTEMPT_CODE && course) {
        // A tentativa já foi enviada ou descartada (outra aba), ou o
        // simulado mudou (pergunta removida, módulo "em breve"): recomeça
        // com a tentativa que o servidor indicar.
        start(course.id, 'Esta tentativa não vale mais (já foi enviada ou o simulado mudou). Carregamos o simulado de novo.');
        return;
      }
      setError('Não foi possível enviar suas respostas. Revise sua conexão e tente novamente.');
      return;
    }
    setResult({
      score: data.score,
      correct: data.correct,
      total: data.total,
      correctMap: data.correct_map ?? {},
    });
    setStatus({ used: Number(data.attempts_used) || 0, best: data.best_score ?? data.score });
    setPhase('result');
  }

  const remaining = Math.max(COURSE_QUIZ_MAX_ATTEMPTS - status.used, 0);

  return (
    <Layout>
      <div style={{ maxWidth: '860px' }}>
        <nav aria-label="Caminho" style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', fontSize: '.85rem', color: 'var(--muted)' }}>
          <Link to="/formacoes" style={{ color: 'var(--muted)', textDecoration: 'none' }}>Formações</Link>
          <span aria-hidden="true">›</span>
          {course ? (
            <Link to={`/formacoes/${slug}`} style={{ color: 'var(--muted)', textDecoration: 'none' }}>{course.title}</Link>
          ) : <span>...</span>}
          <span aria-hidden="true">›</span>
          <span style={{ color: 'var(--text)' }}>Simulado do Curso</span>
        </nav>

        {phase === 'not-found' && (
          <div style={{ background: 'var(--panel)', border: '1px dashed var(--line-strong)', borderRadius: '8px', padding: '40px 24px', textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: '1.15rem', marginBottom: '6px' }}>Formação não encontrada</div>
            <Link to="/formacoes" style={{ color: 'var(--accent-text)' }}>Ver todas as formações</Link>
          </div>
        )}

        {phase !== 'not-found' && (
          <>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 8px 0' }}>Simulado do Curso</h1>
            <div
              data-testid="course-quiz-status"
              style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px', marginBottom: '24px', fontFamily: 'Space Mono, monospace', fontSize: '.75rem', color: 'var(--muted)' }}
            >
              <span>Tentativas: {Math.min(status.used, COURSE_QUIZ_MAX_ATTEMPTS)} de {COURSE_QUIZ_MAX_ATTEMPTS}</span>
              {status.best !== null && (
                <span style={{ color: status.best >= QUIZ_PASS_SCORE ? 'var(--success)' : 'var(--text)' }}>
                  Melhor nota: {status.best}%{status.best >= QUIZ_PASS_SCORE ? ' · Aprovado' : ''}
                </span>
              )}
              <span>Aprova com {QUIZ_PASS_SCORE}% ou mais</span>
            </div>
          </>
        )}

        {phase === 'loading' && <p style={{ color: 'var(--muted)' }}>Sorteando as perguntas...</p>}

        {error && (
          <div role="alert" style={{
            background: 'rgba(248,113,113,.08)', border: '1px solid rgba(248,113,113,.35)', borderRadius: '6px',
            color: 'var(--danger)', fontSize: '.85rem', marginBottom: '20px', padding: '12px 14px',
          }}>
            {error}
          </div>
        )}

        {phase === 'error' && course && (
          <button type="button" style={secondaryButton} onClick={() => start(course.id)}>Tentar de novo</button>
        )}

        {phase === 'exhausted' && (
          <div role="status" style={{ background: 'var(--panel)', border: '1px solid var(--line-strong)', borderRadius: '8px', padding: '24px' }}>
            <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: '4px' }}>Tentativas esgotadas</div>
            <div style={{ color: 'var(--muted)', fontSize: '.9rem', marginBottom: '16px' }}>
              Você já usou as {COURSE_QUIZ_MAX_ATTEMPTS} tentativas do simulado do curso
              {status.best !== null ? `; sua melhor nota foi ${status.best}%.` : '.'}
            </div>
            <Link to={`/formacoes/${slug}`} style={secondaryButton}>Voltar ao curso</Link>
          </div>
        )}

        {phase === 'result' && result && (
          <div style={{
            background: result.score >= QUIZ_PASS_SCORE ? 'rgba(74,222,128,.08)' : 'rgba(248,113,113,.08)',
            border: `1px solid ${result.score >= QUIZ_PASS_SCORE ? 'rgba(74,222,128,.3)' : 'rgba(248,113,113,.3)'}`,
            borderRadius: '8px', padding: '20px 24px', marginBottom: '28px',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px',
          }}>
            <div>
              <div style={{ fontSize: '2rem', fontWeight: 700, color: result.score >= QUIZ_PASS_SCORE ? 'var(--success)' : 'var(--danger)' }}>
                {result.score}%
              </div>
              <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.75rem', color: 'var(--muted)', marginTop: '4px' }}>
                {result.correct} de {result.total} {result.total === 1 ? 'correta' : 'corretas'}
                {' · '}{result.score >= QUIZ_PASS_SCORE ? 'Aprovado' : 'Não aprovado'}
              </div>
              <div style={{ marginTop: '6px', fontSize: '.85rem', color: 'var(--muted)' }}>
                {remaining > 0
                  ? `Resta ${remaining} tentativa${remaining !== 1 ? 's' : ''}, com novo sorteio.`
                  : 'Você usou todas as tentativas.'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {remaining > 0 && course && (
                <button type="button" style={secondaryButton} onClick={() => start(course.id)}>Nova tentativa</button>
              )}
              <Link to={`/formacoes/${slug}`} style={secondaryButton}>Voltar ao curso</Link>
            </div>
          </div>
        )}

        {(phase === 'quiz' || phase === 'result') && (
          <>
            <QuizQuestionList
              questions={questions}
              answers={answers}
              correctMap={phase === 'result' ? result?.correctMap ?? {} : null}
              onSelect={(qid, oid) => setAnswers((p) => ({ ...p, [qid]: oid }))}
            />
            {phase === 'quiz' && (
              <button
                type="button"
                onClick={submit}
                disabled={submitting || !canSubmit}
                style={{ ...primaryButton, marginTop: '24px', opacity: (submitting || !canSubmit) ? .5 : 1 }}
              >
                {submitting ? 'Calculando...' : `Enviar respostas (${answeredCount}/${answerable.length})`}
              </button>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
