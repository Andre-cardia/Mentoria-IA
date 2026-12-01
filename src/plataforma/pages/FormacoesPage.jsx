import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import Layout from '../components/Layout';
import CourseCover from '../components/CourseCover';
import { ACADEMY_LABEL, buildCourseOutline } from '../lib/courses';

/** @type {import('react').CSSProperties} */
const eyebrowStyle = {
  fontFamily: 'Space Mono, monospace', fontSize: '.7rem', letterSpacing: '.14em',
  textTransform: 'uppercase', color: 'var(--accent-text)',
};

function CourseCard({ course }) {
  const outline = buildCourseOutline(course);
  const lessonCount = outline.lessons.length;
  const moduleCount = outline.availableModuleCount;
  // Módulos cadastrados, mas todos "em breve".
  const allComingSoon = outline.modules.length > 0 && moduleCount === 0;
  return (
    <Link
      to={`/formacoes/${course.slug}`}
      className="formacao-card"
      style={{
        background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '8px',
        overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column',
        transition: 'border-color .15s, background .15s',
        color: 'inherit', textDecoration: 'none',
      }}
    >
      <div style={{ aspectRatio: '16 / 9', borderBottom: '1px solid var(--line)' }}>
        <CourseCover course={course} />
      </div>
      <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ ...eyebrowStyle, fontSize: '.65rem', marginBottom: '6px' }}>{ACADEMY_LABEL}</div>
        <div style={{ fontWeight: 700, fontSize: '1.05rem', color: 'var(--text)', lineHeight: 1.3, flex: 1 }}>
          {course.title}
        </div>
        <div style={{ borderTop: '1px solid var(--line)', margin: '14px 0 10px' }} />
        <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.72rem', color: 'var(--muted)' }}>
          {allComingSoon ? 'Em breve' : (
            <>
              <span aria-hidden="true">▷ </span>
              {lessonCount} aula{lessonCount !== 1 ? 's' : ''}
              {' · '}
              <span aria-hidden="true">≋ </span>
              {moduleCount} módulo{moduleCount !== 1 ? 's' : ''}
            </>
          )}
        </div>
      </div>
    </Link>
  );
}

export default function FormacoesPage() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    // O RLS já esconde rascunhos do aluno; o filtro evita que um admin
    // navegando como aluno veja rascunhos no catálogo.
    Promise.resolve(
      supabase
        .from('courses')
        .select('id, slug, title, cover_url, order, modules(id, order, coming_soon, lessons(id, lesson_type, order))')
        .eq('status', 'published')
        .order('order', { ascending: true }),
    ).then(({ data, error: loadError }) => {
      if (cancelled) return;
      if (loadError) setError('Erro ao carregar as formações.');
      else setCourses(data ?? []);
      setLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setError('Erro ao carregar as formações.');
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  return (
    <Layout>
      <style>{`
        .formacoes-grid { display: grid; gap: 20px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
        @media (max-width: 1280px) { .formacoes-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 960px) { .formacoes-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 640px) { .formacoes-grid { grid-template-columns: minmax(0, 1fr); } }
        .formacao-card:hover, .formacao-card:focus-visible { border-color: rgba(255,106,0,.4) !important; background: var(--hover) !important; }
      `}</style>
      <div style={{ maxWidth: '100%' }}>
        <div style={{ ...eyebrowStyle, marginBottom: '8px' }}>Formação</div>
        <h1 style={{ fontSize: '2rem', fontWeight: 700, marginBottom: '12px' }}>Cursos de Formação</h1>
        <p style={{ color: 'var(--muted)', fontSize: '1rem', lineHeight: 1.6, marginBottom: '32px' }}>
          Cursos completos, com começo, meio e fim, independentes das aulas da mentoria.
        </p>

        {loading && <p style={{ color: 'var(--muted)' }}>Carregando formações...</p>}
        {error && <p role="alert" style={{ color: 'var(--danger)', fontFamily: 'Space Mono, monospace', fontSize: '.8rem' }}>{error}</p>}

        {!loading && !error && courses.length === 0 && (
          <div style={{
            background: 'var(--panel)', border: '1px dashed var(--line-strong)',
            borderRadius: '8px', padding: '40px 24px', textAlign: 'center',
          }}>
            <div style={{ fontWeight: 700, fontSize: '1.15rem', color: 'var(--text)', marginBottom: '6px' }}>
              Nenhuma formação publicada ainda
            </div>
            <div style={{ color: 'var(--muted)', fontSize: '.95rem' }}>
              Avisaremos aqui na plataforma quando o primeiro curso for lançado.
            </div>
          </div>
        )}

        {!loading && !error && courses.length > 0 && (
          <div className="formacoes-grid">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
