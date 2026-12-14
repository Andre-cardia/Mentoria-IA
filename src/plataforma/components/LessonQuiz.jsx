import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { QUIZ_ATTEMPTS_EXHAUSTED_CODE, QUIZ_PASS_SCORE } from '../lib/courses';

/**
 * Perguntas com opções clicáveis. Com `correctMap` (depois do envio),
 * marca a correta e a errada escolhida; sem ele, só a seleção.
 * @param {{
 *   questions: Array<{ id: string, question: string, quiz_options: Array<{ id: string, label: string }> }>,
 *   answers: Record<string, string>,
 *   correctMap: Record<string, string> | null,
 *   onSelect: (questionId: string, optionId: string) => void,
 * }} props
 */
export function QuizQuestionList({ questions, answers, correctMap, onSelect }) {
  const result = correctMap ? { correctMap } : null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {questions.map((q, qi) => {
        const selected = answers[q.id];
        const correctOptId = result?.correctMap[q.id];
        return (
          <div key={q.id} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '8px', padding: '20px 24px' }}>
            <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--accent-text)', marginBottom: '8px', textTransform: 'uppercase' }}>
              Questão {qi + 1}
            </div>
            <p style={{ margin: '0 0 16px', fontSize: '1rem', fontWeight: 500, lineHeight: '1.5', color: 'var(--text)' }}>
              {q.question}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {q.quiz_options.map((o) => {
                const isSelected = selected === o.id;
                const isCorrect = result && correctOptId === o.id;
                const isWrong = result && isSelected && !isCorrect;

                let border = '1px solid var(--line-strong)';
                let bg = 'var(--panel-2)';
                if (isCorrect) { border = '1px solid rgba(74,222,128,.5)'; bg = 'rgba(74,222,128,.07)'; }
                else if (isWrong) { border = '1px solid rgba(248,113,113,.5)'; bg = 'rgba(248,113,113,.07)'; }
                else if (isSelected && !result) { border = '1px solid var(--accent)'; bg = 'rgba(255,106,0,.07)'; }

                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => { if (!result) onSelect(q.id, o.id); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '12px',
                      padding: '12px 16px', background: bg, border, borderRadius: '6px',
                      color: 'var(--text)', cursor: result ? 'default' : 'pointer',
                      fontFamily: 'Space Grotesk, sans-serif', fontSize: '.9rem',
                      textAlign: 'left', transition: 'background .15s, border .15s',
                      width: '100%',
                    }}
                  >
                    <span style={{
                      width: '16px', height: '16px', borderRadius: '50%', flexShrink: 0,
                      border: isSelected || isCorrect
                        ? `5px solid ${isCorrect ? 'var(--success)' : isWrong ? 'var(--danger)' : 'var(--accent)'}`
                        : '2px solid var(--line-strong)',
                      transition: 'border .15s',
                    }} />
                    <span style={{ flex: 1 }}>{o.label}</span>
                    {isCorrect && <span style={{ color: 'var(--success)', fontSize: '.8rem', flexShrink: 0 }}>✓ Correta</span>}
                    {isWrong && <span style={{ color: 'var(--danger)', fontSize: '.8rem', flexShrink: 0 }}>✕ Errada</span>}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function LessonQuiz({ lessonId, maxAttempts = null }) {
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [noQuiz, setNoQuiz] = useState(false);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [error, setError] = useState('');
  const [limitReached, setLimitReached] = useState(false);
  // Aula exibida: ao trocar de aula, respostas, resultado e tentativas
  // da anterior não podem vazar para a nova.
  const [shownLessonId, setShownLessonId] = useState(lessonId);
  if (shownLessonId !== lessonId) {
    setShownLessonId(lessonId);
    setAnswers({});
    setResult(null);
    setAttempts([]);
    setLimitReached(false);
    setError('');
    setQuestions([]);
    setNoQuiz(false);
    setLoading(true);
  }

  // Com limite (simulado de formação), o servidor é quem conta; a tela
  // só espelha as tentativas já gravadas.
  const limited = Number.isInteger(maxAttempts) && maxAttempts > 0;
  const remaining = limited ? Math.max(maxAttempts - attempts.length, 0) : null;
  const exhausted = limited && !result && (remaining === 0 || limitReached);
  const bestScore = attempts.length > 0 ? Math.max(...attempts.map((a) => a.score)) : null;

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUser(user);
    }).catch(() => {
      setError('Não foi possível validar sua sessão. Atualize a página e tente novamente.');
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    // Busca questões + opções SEM is_correct (ocultado até submissão)
    supabase
      .from('quiz_questions')
      .select('id, question, order, quiz_options(id, label, order)')
      .eq('lesson_id', lessonId)
      .order('order')
      .then(({ data, error: loadError }) => {
        if (cancelled) return;
        if (loadError) {
          setError('Não foi possível carregar o quiz. Tente novamente em instantes.');
          setLoading(false);
          return;
        }
        if (!data || data.length === 0) {
          setNoQuiz(true);
        } else {
          setQuestions(data.map((q) => ({
            ...q,
            quiz_options: [...(q.quiz_options || [])].sort((a, b) => a.order - b.order),
          })));
        }
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [lessonId]);

  const loadAttempts = useCallback((userId, isCancelled = /** @returns {boolean} */ () => false) => supabase
    .from('quiz_attempts')
    .select('id, score, completed_at')
    .eq('lesson_id', lessonId)
    .eq('user_id', userId)
    .order('completed_at', { ascending: false })
    .then(({ data }) => { if (data && !isCancelled()) setAttempts(data); }), [lessonId]);

  useEffect(() => {
    if (!currentUser) return undefined;
    let cancelled = false;
    loadAttempts(currentUser.id, () => cancelled);
    return () => { cancelled = true; };
  }, [loadAttempts, currentUser]);

  function selectAnswer(questionId, optionId) {
    if (result) return;
    setAnswers((p) => ({ ...p, [questionId]: optionId }));
  }

  async function submit() {
    if (Object.keys(answers).length < questions.length) return;
    setError('');
    setSubmitting(true);

    try {
      const user = currentUser || (await supabase.auth.getUser()).data?.user;
      if (!user?.id) {
        throw new Error('Usuário não autenticado.');
      }
      if (!currentUser) setCurrentUser(user);

      // A correção acontece no servidor: é ele que confere as respostas,
      // grava a tentativa e diz se ela rendeu pontos.
      const { data, error: submitError } = await supabase.rpc('submit_quiz_attempt', {
        p_lesson_id: lessonId,
        p_answers: answers,
      });

      if (submitError) throw submitError;
      if (!data?.id) throw new Error('Tentativa não retornada pelo servidor.');

      setAttempts((p) => [{ id: data.id, score: data.score, completed_at: data.completed_at }, ...p]);
      setResult({
        score: data.score,
        correct: data.correct,
        total: data.total,
        correctMap: data.correct_map ?? {},
        pointsEarned: Number(data.points_earned) || 0,
      });
    } catch (err) {
      if (limited && err?.code === QUIZ_ATTEMPTS_EXHAUSTED_CODE) {
        setLimitReached(true);
        // A tela pode estar desatualizada (outra aba): relê as tentativas
        // para mostrar a contagem e a melhor nota certas.
        const userId = currentUser?.id ?? (await supabase.auth.getUser()).data?.user?.id;
        if (userId) await loadAttempts(userId);
        return;
      }
      console.error('Erro ao salvar tentativa do quiz:', err);
      setError('Não foi possível salvar suas respostas no servidor. Revise sua conexão e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  function retry() {
    setAnswers({});
    setResult(null);
  }

  if (loading) {
    return <p style={{ color: 'var(--muted)', fontFamily: 'Space Mono, monospace', fontSize: '.8rem' }}>Carregando quiz...</p>;
  }

  if (noQuiz) {
    return (
      <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '8px', padding: '32px', textAlign: 'center', color: 'var(--muted)', fontFamily: 'Space Mono, monospace', fontSize: '.875rem' }}>
        Quiz ainda sem questões. O mentor adicionará em breve.
      </div>
    );
  }

  return (
    <div>
      {limited && (
        <div
          data-testid="quiz-attempts-status"
          style={{
            display: 'flex', flexWrap: 'wrap', gap: '8px 20px', alignItems: 'center',
            marginBottom: '20px', fontFamily: 'Space Mono, monospace', fontSize: '.75rem', color: 'var(--muted)',
          }}
        >
          <span>Tentativas: {Math.min(attempts.length, maxAttempts)} de {maxAttempts}</span>
          {remaining > 0 && <span>Restam {remaining}</span>}
          {bestScore !== null && (
            <span style={{ color: bestScore >= QUIZ_PASS_SCORE ? 'var(--success)' : 'var(--text)' }}>
              Melhor nota: {bestScore}%{bestScore >= QUIZ_PASS_SCORE ? ' · Aprovado' : ''}
            </span>
          )}
          <span>Aprova com {QUIZ_PASS_SCORE}% ou mais</span>
        </div>
      )}

      {exhausted && (
        <div role="status" style={{
          background: 'var(--panel)', border: '1px solid var(--line-strong)', borderRadius: '8px',
          padding: '24px', marginBottom: '20px',
        }}>
          <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text)', marginBottom: '4px' }}>
            Tentativas esgotadas
          </div>
          <div style={{ color: 'var(--muted)', fontSize: '.9rem' }}>
            Você já usou as {maxAttempts} tentativas deste simulado
            {bestScore !== null ? `; sua melhor nota foi ${bestScore}%.` : '.'}
          </div>
        </div>
      )}

      {/* Banner de resultado */}
      {result && (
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
            </div>
            {result.pointsEarned > 0 && (
              <div style={{ marginTop: '8px', fontWeight: 700, color: 'var(--accent-text)' }}>
                +{result.pointsEarned} pontos na Corrida Estelar
              </div>
            )}
            {result.score < QUIZ_PASS_SCORE && (
              <div style={{ marginTop: '8px', fontSize: '.875rem', color: 'var(--muted)' }}>
                Acerte {QUIZ_PASS_SCORE}% ou mais para ganhar pontos na Corrida Estelar.
              </div>
            )}
          </div>
          {(!limited || remaining > 0) && (
          <button onClick={retry} style={{
            padding: '8px 20px', background: 'transparent', border: '1px solid var(--line-strong)',
            borderRadius: '4px', color: 'var(--muted)', fontFamily: 'Space Grotesk, sans-serif',
            fontSize: '.875rem', cursor: 'pointer',
          }}>
            Tentar novamente
          </button>
          )}
        </div>
      )}

      {error && (
        <div style={{
          background: 'rgba(248,113,113,.08)',
          border: '1px solid rgba(248,113,113,.35)',
          borderRadius: '6px',
          color: 'var(--danger)',
          fontFamily: 'Space Mono, monospace',
          fontSize: '.75rem',
          lineHeight: 1.6,
          marginBottom: '20px',
          padding: '12px 14px',
        }}>
          {error}
        </div>
      )}

      {/* Questões */}
      {!exhausted && (
        <QuizQuestionList questions={questions} answers={answers} correctMap={result?.correctMap ?? null} onSelect={selectAnswer} />
      )}

      {/* Botão submeter */}
      {!result && !exhausted && currentUser && (
        <button
          onClick={submit}
          disabled={submitting || Object.keys(answers).length < questions.length}
          style={{
            marginTop: '24px', padding: '11px 28px', background: 'var(--accent)', color: '#000',
            border: 'none', borderRadius: '6px', fontFamily: 'Space Grotesk, sans-serif',
            fontWeight: 700, fontSize: '.9rem', cursor: 'pointer',
            opacity: (submitting || Object.keys(answers).length < questions.length) ? .5 : 1,
          }}
        >
          {submitting
            ? 'Calculando...'
            : `Submeter Prova (${Object.keys(answers).length}/${questions.length})`
          }
        </button>
      )}

      {/* Histórico de tentativas */}
      {attempts.length > 0 && (
        <div style={{ marginTop: '32px', paddingTop: '24px', borderTop: '1px solid var(--line)' }}>
          <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', textTransform: 'uppercase', letterSpacing: '.1em', color: 'var(--muted)', marginBottom: '12px' }}>
            Minhas Tentativas
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {attempts.map((a, i) => (
              <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '10px 16px', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '6px' }}>
                <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--muted)' }}>
                  #{attempts.length - i}
                </span>
                <span style={{ fontWeight: 700, color: a.score >= QUIZ_PASS_SCORE ? 'var(--success)' : 'var(--danger)', fontFamily: 'Space Mono, monospace', fontSize: '.9rem' }}>
                  {a.score}%
                </span>
                <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--muted)', marginLeft: 'auto' }}>
                  {new Date(a.completed_at).toLocaleDateString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
