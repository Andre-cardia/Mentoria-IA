// Estilos, tipos de aula e persistência de ordem compartilhados pelas
// telas de conteúdo da gestão (Cursos & Aulas e Formações).
import { formatCourseDuration } from '../../lib/courses';
import { supabase } from '../../../lib/supabase';

// ─── Estilos base ────────────────────────────────────────────────────────────

/** @type {import('react').CSSProperties} */
export const inputSx = {
  width: '100%', background: 'var(--panel-2)',
  border: '1px solid var(--line-strong)', borderRadius: '4px',
  padding: '10px 14px', color: 'var(--text)',
  fontFamily: 'Space Grotesk, sans-serif', fontSize: '.9rem', outline: 'none',
  boxSizing: 'border-box',
};

export const btnPrimary = {
  padding: '9px 20px', background: 'var(--accent)', color: '#000',
  border: 'none', borderRadius: '4px',
  fontFamily: 'Space Grotesk, sans-serif', fontWeight: 700, fontSize: '.875rem', cursor: 'pointer',
};

export const btnOutline = {
  padding: '8px 16px', background: 'transparent',
  border: '1px solid var(--line-strong)', borderRadius: '4px', color: 'var(--muted)',
  fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', cursor: 'pointer',
};

export const btnDanger = {
  padding: '6px 12px', background: 'transparent',
  border: '1px solid rgba(248,113,113,.3)', borderRadius: '4px', color: 'var(--danger)',
  fontFamily: 'Space Mono, monospace', fontSize: '.7rem', cursor: 'pointer',
};

export const LESSON_TYPES = [
  { value: 'video',    label: 'Vídeo' },
  { value: 'text',     label: 'Texto / Leitura' },
  { value: 'activity', label: 'Atividade' },
  { value: 'quiz',     label: 'Quiz' },
];

/** Duração em minutos (unidade de `lessons.duration`) → "12 min", "1h 05min". */
export function formatDuration(minutes) {
  return formatCourseDuration(minutes) ?? '';
}

// ─── Utilitários DnD ────────────────────────────────────────────────────────

async function persistOrder(table, rows) {
  const updates = rows.map((row, i) =>
    supabase.from(table).update({ order: i }).eq('id', row.id)
  );
  const results = await Promise.all(updates);
  const failed = results.find((r) => r.error);
  if (failed) throw failed.error;
}

export function persistModuleOrder(modules) {
  return persistOrder('modules', modules);
}

export function persistLessonOrder(lessons) {
  return persistOrder('lessons', lessons);
}

export function persistCourseOrder(courses) {
  return persistOrder('courses', courses);
}

/**
 * Remove um objeto do Storage sem interromper o fluxo (melhor esforço).
 * @param {string} bucket
 * @param {string | null} path
 */
export async function removeStorageObject(bucket, path) {
  if (!path) return;
  try {
    const { error } = await supabase.storage.from(bucket).remove([path]);
    if (error) console.warn(`[storage] não foi possível remover ${bucket}/${path}:`, error);
  } catch (err) {
    console.warn(`[storage] não foi possível remover ${bucket}/${path}:`, err);
  }
}

/**
 * Resultado de update/delete com `.select('id')`: falha quando há erro
 * ou quando nenhuma linha foi afetada (RLS ou linha já removida).
 * @param {{ data?: any, error?: any }} res
 */
export function affectedNothing(res) {
  return Boolean(res.error) || !Array.isArray(res.data) || res.data.length === 0;
}

