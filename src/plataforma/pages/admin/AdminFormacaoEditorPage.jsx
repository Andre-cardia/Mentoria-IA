import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable';
import { supabase } from '../../../lib/supabase';
import AdminLayout from '../../components/AdminLayout';
import ConfirmModal from '../../components/ConfirmModal';
import LessonRichEditor from '../../components/LessonRichEditor';
import QuizBuilder from '../../components/QuizBuilder';
import { SortableModuleItem, SortableLessonItem, StatusBadge } from './adminShared';
import {
  inputSx,
  btnPrimary,
  btnOutline,
  btnDanger,
  LESSON_TYPES,
  formatDuration,
  persistModuleOrder,
  persistLessonOrder,
  removeStorageObject,
  affectedNothing,
} from './adminSharedStyles';
import {
  COURSE_COVER_BUCKET,
  COURSE_COVER_TYPES,
  COURSE_NOTICE_MAX,
  CONTENT_HAS_PROGRESS_CODE,
  CONTENT_HAS_PROGRESS_MESSAGE,
  SECOND_MODULE_QUIZ_CODE,
  MODULE_QUIZ_MAX_QUESTIONS,
  MODULE_QUIZ_TITLE,
  coverExtension,
  coverFileError,
  coverPathFromUrl,
  parseDuration,
  splitModuleLessons,
} from '../../lib/courses';

// O simulado tem botão próprio: o formulário de aula não oferece "Quiz".
const COURSE_LESSON_TYPES = LESSON_TYPES.filter((t) => t.value !== 'quiz');
const EMPTY_MOD = { title: '', description: '' };
const EMPTY_LESSON = { title: '', lesson_type: 'video', video_url: '', content: '', duration: '' };
const CLOSED_CONFIRM = { isOpen: false, title: '', message: '', onConfirm: null };

const labelSx = {
  display: 'block', marginBottom: '6px', fontFamily: 'Space Mono, monospace',
  fontSize: '.65rem', textTransform: 'uppercase', letterSpacing: '.1em', color: 'var(--muted)',
};

const panelSx = {
  background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: '6px', padding: '20px',
};

function lessonPayload(form, duration) {
  return {
    title: form.title.trim(),
    lesson_type: form.lesson_type,
    video_url: form.lesson_type === 'video' ? (form.video_url || null) : null,
    content: ['text', 'activity'].includes(form.lesson_type) ? (form.content || null) : null,
    duration,
  };
}

/**
 * Corta pelo número de caracteres (code points), sem partir emoji ao
 * meio. O check do banco usa char_length, que também conta code points.
 */
function clampNotice(raw) {
  return Array.from(String(raw ?? '')).slice(0, COURSE_NOTICE_MAX).join('');
}

function noticeLength(raw) {
  return Array.from(String(raw ?? '')).length;
}

/** Aviso do curso: vazio é nulo; nunca passa do limite do banco. */
function noticeValue(raw) {
  return clampNotice(String(raw ?? '').trim()).trim() || null;
}

async function getToken() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? '';
}

// ─── Carga (lança em erro, para a tela distinguir de "não encontrado") ────────

async function fetchLessons(moduleIds) {
  if (moduleIds.length === 0) return [];
  const { data, error } = await supabase.from('lessons').select('*').in('module_id', moduleIds).order('order');
  if (error) throw error;
  return data ?? [];
}

async function fetchQuizCounts(quizIds) {
  if (quizIds.length === 0) return {};
  const { data, error } = await supabase.from('quiz_questions').select('id, lesson_id').in('lesson_id', quizIds);
  if (error) throw error;
  const counts = Object.fromEntries(quizIds.map((id) => [id, 0]));
  for (const q of data ?? []) counts[q.lesson_id] = (counts[q.lesson_id] ?? 0) + 1;
  return counts;
}

/** Aulas agrupadas por módulo e contagem de perguntas dos simulados. */
async function fetchLessonState(moduleIds) {
  const rows = await fetchLessons(moduleIds);
  const grouped = Object.fromEntries(moduleIds.map((id) => [id, []]));
  for (const l of rows) grouped[l.module_id]?.push(l);
  const counts = await fetchQuizCounts(rows.filter((l) => l.lesson_type === 'quiz').map((l) => l.id));
  return { grouped, counts };
}

async function fetchContent(courseId) {
  const { data, error } = await supabase.from('modules').select('*').eq('course_id', courseId).order('order');
  if (error) throw error;
  const modules = data ?? [];
  const { grouped, counts } = await fetchLessonState(modules.map((m) => m.id));
  return { modules, grouped, counts };
}

function removalError(res, fallback) {
  toast.error(res.error?.code === CONTENT_HAS_PROGRESS_CODE ? CONTENT_HAS_PROGRESS_MESSAGE : fallback);
}

export default function AdminFormacaoEditorPage() {
  const { courseId } = useParams();
  const [course, setCourse] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [courseForm, setCourseForm] = useState({ title: '', description: '', notice: '' });
  const [savingCourse, setSavingCourse] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const togglingRef = useRef(false);

  const [modules, setModules] = useState([]);
  const [lessons, setLessons] = useState(/** @type {Record<string, any[]>} */ ({}));
  const [quizCounts, setQuizCounts] = useState(/** @type {Record<string, number>} */ ({}));
  const [collapsed, setCollapsed] = useState(/** @type {Record<string, boolean>} */ ({}));

  const [editingModId, setEditingModId] = useState(null);
  const [modForm, setModForm] = useState(EMPTY_MOD);
  const [showLessonForm, setShowLessonForm] = useState(null);
  const [lessonForm, setLessonForm] = useState(EMPTY_LESSON);
  const [editingLessonId, setEditingLessonId] = useState(null);
  const [lessonEditForm, setLessonEditForm] = useState(EMPTY_LESSON);
  const [quizOpenId, setQuizOpenId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(CLOSED_CONFIRM);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // ── Carga ────────────────────────────────────────────────────────────────

  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      setNotFound(false);
      setLoadError(false);
      setCourse(null);
      setModules([]);
      setLessons({});
      setQuizCounts({});
      setQuizOpenId(null);
      setEditingModId(null);
      setEditingLessonId(null);
      setShowLessonForm(null);
      try {
        const { data, error } = await supabase.from('courses').select('*').eq('id', courseId).maybeSingle();
        if (error) throw error;
        if (!data) {
          if (active) setNotFound(true);
          return;
        }
        const content = await fetchContent(courseId);
        if (!active) return;
        setCourse(data);
        setCourseForm({ title: data.title ?? '', description: data.description ?? '', notice: data.notice ?? '' });
        setModules(content.modules);
        setLessons(content.grouped);
        setQuizCounts(content.counts);
      } catch {
        if (!active) return;
        setLoadError(true);
        toast.error('Erro ao carregar a formação');
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; };
  }, [courseId, reloadKey]);

  async function reloadContent() {
    try {
      const content = await fetchContent(courseId);
      setModules(content.modules);
      setLessons(content.grouped);
      setQuizCounts(content.counts);
    } catch {
      toast.error('Erro ao recarregar o conteúdo');
    }
  }

  async function reloadLessons(moduleIds) {
    try {
      const { grouped, counts } = await fetchLessonState(moduleIds);
      setLessons((p) => ({ ...p, ...grouped }));
      setQuizCounts((p) => ({ ...p, ...counts }));
    } catch {
      toast.error('Erro ao recarregar as aulas');
    }
  }

  // ── Curso ────────────────────────────────────────────────────────────────

  async function saveCourse(e) {
    e.preventDefault();
    const title = courseForm.title.trim();
    if (!title) return;
    setSavingCourse(true);
    const res = await supabase.from('courses').update({
      title,
      description: courseForm.description.trim() || null,
      notice: noticeValue(courseForm.notice),
    }).eq('id', courseId).select('*');
    setSavingCourse(false);
    if (affectedNothing(res)) { toast.error('Erro ao salvar os dados da formação'); return; }
    setCourse(res.data[0]);
    setCourseForm((p) => ({ ...p, notice: res.data[0].notice ?? '' }));
    toast.success(res.data[0].status === 'published' ? 'Alterações salvas' : 'Rascunho salvo');
  }

  async function toggleStatus() {
    const status = course.status === 'published' ? 'draft' : 'published';
    const title = courseForm.title.trim();
    if (!title) { toast.error('Informe o título antes de publicar'); return; }
    // Publicar também grava título, descrição e aviso ainda não salvos.
    const notice = noticeValue(courseForm.notice);
    const res = await supabase.from('courses').update({
      status,
      title,
      description: courseForm.description.trim() || null,
      notice,
    }).eq('id', courseId).select('id');
    if (affectedNothing(res)) {
      toast.error(status === 'published' ? 'Erro ao publicar' : 'Erro ao despublicar');
      return;
    }
    setCourse((p) => ({ ...p, status, title, description: courseForm.description.trim() || null, notice }));
    setCourseForm((p) => ({ ...p, notice: notice ?? '' }));
    toast.success(status === 'published' ? 'Formação publicada' : 'Formação despublicada');
  }

  async function handleCoverSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const invalid = coverFileError(file);
    if (invalid) { toast.error(invalid); return; }

    setUploading(true);
    const path = `${courseId}/cover-${Date.now()}.${coverExtension(file.type)}`;
    let uploaded = false;
    try {
      const { error: uploadError } = await supabase.storage
        .from(COURSE_COVER_BUCKET)
        .upload(path, file, { contentType: file.type });
      if (uploadError) throw uploadError;
      uploaded = true;

      const { data: urlData } = supabase.storage.from(COURSE_COVER_BUCKET).getPublicUrl(path);
      const res = await supabase.from('courses').update({ cover_url: urlData.publicUrl }).eq('id', courseId).select('id');
      if (affectedNothing(res)) throw res.error ?? new Error('Capa não gravada');

      // A capa anterior sai do bucket (melhor esforço).
      const oldPath = coverPathFromUrl(course?.cover_url);
      if (oldPath && oldPath !== path) await removeStorageObject(COURSE_COVER_BUCKET, oldPath);
      setCourse((p) => ({ ...p, cover_url: urlData.publicUrl }));
      toast.success('Capa atualizada');
    } catch {
      // Sem cover_url gravado, o arquivo enviado ficaria órfão.
      if (uploaded) await removeStorageObject(COURSE_COVER_BUCKET, path);
      toast.error('Erro ao enviar a capa');
    } finally {
      setUploading(false);
    }
  }

  // ── Módulos ──────────────────────────────────────────────────────────────

  function startNewMod() {
    setModForm(EMPTY_MOD);
    setEditingModId('new');
  }

  function startEditMod(mod) {
    setModForm({ title: mod.title ?? '', description: mod.description ?? '' });
    setEditingModId(mod.id);
  }

  function cancelModForm() {
    setEditingModId(null);
    setModForm(EMPTY_MOD);
  }

  async function saveMod(e) {
    e.preventDefault();
    const title = modForm.title.trim();
    if (!title) return;
    setSaving(true);
    try {
      const payload = { title, description: modForm.description.trim() || null };
      if (editingModId === 'new') {
        const nextOrder = modules.reduce((max, m) => Math.max(max, m.order ?? 0), -1) + 1;
        const { error } = await supabase.from('modules').insert({
          ...payload, course_id: courseId, order: nextOrder,
        });
        if (error) throw error;
        toast.success('Módulo criado');
      } else {
        const res = await supabase.from('modules').update(payload).eq('id', editingModId).select('id');
        if (affectedNothing(res)) throw res.error ?? new Error('Módulo não atualizado');
        toast.success('Módulo atualizado');
      }
      cancelModForm();
      await reloadContent();
    } catch {
      toast.error('Erro ao salvar o módulo');
    } finally {
      setSaving(false);
    }
  }

  function askDeleteMod(mod) {
    setConfirm({
      isOpen: true,
      title: 'Remover módulo',
      message: `Remover o módulo "${mod.title}" com todas as aulas e o simulado? Esta ação não pode ser desfeita.`,
      onConfirm: () => deleteMod(mod.id),
    });
  }

  async function toggleComingSoon(mod) {
    // Guarda síncrona: dois cliques antes do re-render fariam dois updates.
    if (togglingRef.current) return;
    togglingRef.current = true;
    const comingSoon = !mod.coming_soon;
    setSaving(true);
    const res = await supabase.from('modules').update({ coming_soon: comingSoon }).eq('id', mod.id).select('id');
    togglingRef.current = false;
    setSaving(false);
    if (affectedNothing(res)) { toast.error('Erro ao alterar o módulo'); return; }
    setModules((p) => p.map((m) => (m.id === mod.id ? { ...m, coming_soon: comingSoon } : m)));
    toast.success(comingSoon ? 'Módulo marcado como em breve' : 'Módulo liberado para os alunos');
  }

  async function deleteMod(id) {
    setConfirm(CLOSED_CONFIRM);
    const res = await supabase.from('modules').delete().eq('id', id).select('id');
    if (affectedNothing(res)) { removalError(res, 'Erro ao remover o módulo'); return; }
    const removed = lessons[id] ?? [];
    const rest = modules.filter((m) => m.id !== id);
    setModules(rest);
    setLessons((p) => { const next = { ...p }; delete next[id]; return next; });
    setQuizCounts((p) => {
      const next = { ...p };
      for (const l of removed) delete next[l.id];
      return next;
    });
    if (removed.some((l) => l.id === quizOpenId)) setQuizOpenId(null);
    toast.success('Módulo removido');
    try { await persistModuleOrder(rest); } catch { /* a ordem relativa segue correta */ }
  }

  async function handleModuleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const previous = modules;
    const reordered = arrayMove(
      modules,
      modules.findIndex((m) => m.id === active.id),
      modules.findIndex((m) => m.id === over.id),
    );
    setModules(reordered);
    try {
      await persistModuleOrder(reordered);
      toast.success('Ordem dos módulos salva');
    } catch {
      setModules(previous);
      toast.error('Erro ao salvar ordem — revertido');
    }
  }

  // ── Aulas ────────────────────────────────────────────────────────────────

  /** Grava a ordem com as aulas comuns primeiro e os simulados por último. */
  async function persistModuleLessons(moduleId, regular, quizzes) {
    const full = [...regular, ...quizzes];
    setLessons((p) => ({ ...p, [moduleId]: full.map((l, i) => ({ ...l, order: i })) }));
    await persistLessonOrder(full);
  }

  function quizzesOf(split) {
    return split.quiz ? [split.quiz, ...split.extraQuizzes] : split.extraQuizzes;
  }

  async function saveLesson(e, moduleId) {
    e.preventDefault();
    if (!lessonForm.title.trim()) return;
    const duration = parseDuration(lessonForm.duration);
    if (duration.error) { toast.error(duration.error); return; }
    setSaving(true);
    try {
      const split = splitModuleLessons(lessons[moduleId]);
      const { data: created, error } = await supabase.from('lessons').insert({
        module_id: moduleId,
        ...lessonPayload(lessonForm, duration.value),
        order: split.regular.length,
      }).select('*').single();
      if (error) throw error;
      toast.success('Aula adicionada');
      setLessonForm(EMPTY_LESSON);
      setShowLessonForm(null);
      try {
        await persistModuleLessons(moduleId, [...split.regular, created], quizzesOf(split));
      } catch {
        await reloadLessons([moduleId]);
      }
    } catch {
      toast.error('Erro ao adicionar aula');
    } finally {
      setSaving(false);
    }
  }

  function startEditLesson(lesson) {
    // Simulados só se editam pelo editor de perguntas.
    if (lesson.lesson_type === 'quiz') return;
    setQuizOpenId(null);
    setEditingLessonId(lesson.id);
    setLessonEditForm({
      title: lesson.title ?? '',
      lesson_type: lesson.lesson_type ?? 'video',
      video_url: lesson.video_url ?? '',
      content: lesson.content ?? '',
      duration: lesson.duration != null ? String(lesson.duration) : '',
    });
  }

  function cancelEditLesson() {
    setEditingLessonId(null);
    setLessonEditForm(EMPTY_LESSON);
  }

  async function updateLesson(moduleId) {
    if (!lessonEditForm.title.trim()) return;
    const duration = parseDuration(lessonEditForm.duration);
    if (duration.error) { toast.error(duration.error); return; }
    setSaving(true);
    const res = await supabase.from('lessons')
      .update(lessonPayload(lessonEditForm, duration.value))
      .eq('id', editingLessonId)
      .select('id');
    setSaving(false);
    if (affectedNothing(res)) { toast.error('Erro ao atualizar aula'); return; }
    toast.success('Aula atualizada');
    cancelEditLesson();
    await reloadLessons([moduleId]);
  }

  function askDeleteLesson(lesson, moduleId) {
    const isQuiz = lesson.lesson_type === 'quiz';
    setConfirm({
      isOpen: true,
      title: isQuiz ? 'Remover simulado' : 'Remover aula',
      message: isQuiz
        ? 'Remover o simulado do módulo com todas as perguntas?'
        : `Remover a aula "${lesson.title}"?`,
      onConfirm: () => deleteLesson(lesson, moduleId),
    });
  }

  async function deleteLesson(lesson, moduleId) {
    setConfirm(CLOSED_CONFIRM);
    const res = await supabase.from('lessons').delete().eq('id', lesson.id).select('id');
    if (affectedNothing(res)) { removalError(res, 'Erro ao remover'); return; }
    if (quizOpenId === lesson.id) setQuizOpenId(null);
    if (editingLessonId === lesson.id) cancelEditLesson();
    if (lesson.lesson_type === 'quiz') {
      setQuizCounts((p) => { const next = { ...p }; delete next[lesson.id]; return next; });
    }
    const split = splitModuleLessons((lessons[moduleId] ?? []).filter((l) => l.id !== lesson.id));
    toast.success(lesson.lesson_type === 'quiz' ? 'Simulado removido' : 'Aula removida');
    try { await persistModuleLessons(moduleId, split.regular, quizzesOf(split)); } catch { /* ordem relativa preservada */ }
  }

  async function handleLessonDragEnd(event, moduleId) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const current = lessons[moduleId] ?? [];
    const split = splitModuleLessons(current);
    const reordered = arrayMove(
      split.regular,
      split.regular.findIndex((l) => l.id === active.id),
      split.regular.findIndex((l) => l.id === over.id),
    );
    try {
      await persistModuleLessons(moduleId, reordered, quizzesOf(split));
      toast.success('Ordem das aulas salva');
    } catch {
      setLessons((p) => ({ ...p, [moduleId]: current }));
      toast.error('Erro ao salvar ordem — revertido');
    }
  }

  // ── Simulado do módulo ───────────────────────────────────────────────────

  async function openModuleQuiz(moduleId) {
    const split = splitModuleLessons(lessons[moduleId]);
    cancelEditLesson();
    if (split.quiz) { setQuizOpenId(split.quiz.id); return; }

    setSaving(true);
    const { data: created, error } = await supabase.from('lessons').insert({
      module_id: moduleId,
      title: MODULE_QUIZ_TITLE,
      lesson_type: 'quiz',
      order: split.regular.length,
    }).select('*').single();
    setSaving(false);
    if (error) {
      toast.error(error.code === SECOND_MODULE_QUIZ_CODE ? 'Este módulo já tem um simulado.' : 'Erro ao criar o simulado');
      await reloadLessons([moduleId]);
      return;
    }
    setLessons((p) => ({ ...p, [moduleId]: [...split.regular, created] }));
    setQuizCounts((p) => ({ ...p, [created.id]: 0 }));
    setQuizOpenId(created.id);
  }

  // ── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return <AdminLayout><p style={{ color: 'var(--muted)' }}>Carregando...</p></AdminLayout>;
  }

  if (loadError) {
    return (
      <AdminLayout>
        <div role="alert" style={{ padding: '28px', border: '1px dashed var(--line-strong)', borderRadius: '6px', color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'flex-start' }}>
          <span>Não foi possível carregar a formação.</span>
          <button type="button" style={btnOutline} onClick={() => setReloadKey((k) => k + 1)}>Tentar de novo</button>
        </div>
        <Link to="/admin/formacoes" style={{ display: 'inline-block', marginTop: '12px', color: 'var(--accent-text)' }}>← Voltar às formações</Link>
      </AdminLayout>
    );
  }

  if (notFound || !course) {
    return (
      <AdminLayout>
        <p style={{ color: 'var(--muted)' }}>Formação não encontrada.</p>
        <Link to="/admin/formacoes" style={{ color: 'var(--accent-text)' }}>← Voltar às formações</Link>
      </AdminLayout>
    );
  }

  const published = course.status === 'published';

  function renderQuizRow(quiz, moduleId, { extra = false } = {}) {
    const count = quiz ? (quizCounts[quiz.id] ?? 0) : 0;
    const open = quiz && quizOpenId === quiz.id;
    return (
      <div key={quiz?.id ?? `quiz-${moduleId}`} data-testid={extra ? 'module-extra-quiz-row' : 'module-quiz-row'} style={{ padding: '14px 20px', background: 'var(--panel-2)', borderTop: extra ? '1px solid var(--line)' : 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ flex: '1 1 200px', fontSize: '.9rem', color: 'var(--text)', fontWeight: 600 }}>
            {extra ? `Simulado extra — ${quiz.title}` : 'Simulado do módulo'}
            <span style={{ marginLeft: '10px', fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)', fontWeight: 400 }}>
              {quiz ? `${count} ${count === 1 ? 'pergunta' : 'perguntas'}` : 'ainda não criado'}
            </span>
          </span>
          <div style={{ display: 'flex', gap: '6px' }}>
            {open ? (
              <button type="button" style={btnOutline} onClick={() => setQuizOpenId(null)}>Fechar simulado</button>
            ) : (
              <button
                type="button"
                style={btnOutline}
                disabled={saving}
                onClick={() => {
                  if (!quiz) { openModuleQuiz(moduleId); return; }
                  cancelEditLesson();
                  setQuizOpenId(quiz.id);
                }}
              >
                {quiz ? 'Editar simulado' : 'Criar simulado'}
              </button>
            )}
            {quiz && (
              <button type="button" style={btnDanger} onClick={() => askDeleteLesson(quiz, moduleId)}>Remover</button>
            )}
          </div>
        </div>
        {extra && (
          <p style={{ margin: '6px 0 0', fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--muted)' }}>
            Cada módulo deve ter um único simulado. Este veio de dados anteriores; remova-o ou mantenha só um.
          </p>
        )}
        {open && (
          <QuizBuilder
            lessonId={quiz.id}
            maxQuestions={MODULE_QUIZ_MAX_QUESTIONS}
            onSaved={(n) => setQuizCounts((p) => ({ ...p, [quiz.id]: n }))}
          />
        )}
      </div>
    );
  }

  return (
    <AdminLayout>
      <div style={{ maxWidth: '100%' }}>
        {/* Cabeçalho */}
        <Link to="/admin/formacoes" style={{ fontFamily: 'Space Mono, monospace', fontSize: '.72rem', color: 'var(--muted)', textDecoration: 'none' }}>
          ← Formações
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', margin: '12px 0 28px' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--accent-text)', marginBottom: '8px' }}>Neural Hub Academy</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '2rem', fontWeight: 700, margin: 0 }}>{course.title}</h1>
              <StatusBadge status={course.status} />
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '6px' }}>
            <button type="button" style={published ? btnOutline : btnPrimary} onClick={toggleStatus}>
              {published ? 'Despublicar' : 'Publicar'}
            </button>
            <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.68rem', color: 'var(--muted)', maxWidth: '280px', textAlign: 'right' }}>
              {published
                ? 'Publicado: os alunos já veem este curso.'
                : 'Rascunho: só a gestão vê. Módulos e aulas são salvos ao adicionar.'}
            </span>
          </div>
        </div>

        {/* Dados e capa */}
        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginBottom: '36px' }}>
          <form onSubmit={saveCourse} style={{ ...panelSx, flex: '2 1 360px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label htmlFor="course-title" style={labelSx}>Título</label>
              <input
                id="course-title"
                style={inputSx}
                value={courseForm.title}
                onChange={(e) => setCourseForm((p) => ({ ...p, title: e.target.value }))}
                required
              />
            </div>
            <div>
              <label htmlFor="course-description" style={labelSx}>Descrição</label>
              <textarea
                id="course-description"
                style={{ ...inputSx, minHeight: '120px', resize: 'vertical' }}
                value={courseForm.description}
                onChange={(e) => setCourseForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>
            <div>
              <label htmlFor="course-notice" style={labelSx}>Aviso aos alunos (opcional)</label>
              <textarea
                id="course-notice"
                style={{ ...inputSx, minHeight: '64px', resize: 'vertical' }}
                placeholder="Ex.: os módulos 2 e 3 estão em produção e chegam em breve."
                aria-describedby="course-notice-help"
                value={courseForm.notice}
                onChange={(e) => setCourseForm((p) => ({ ...p, notice: clampNotice(e.target.value) }))}
              />
              <div id="course-notice-help" style={{ marginTop: '4px', fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--muted)' }}>
                Aparece em destaque no topo da página do curso. {noticeLength(courseForm.notice)}/{COURSE_NOTICE_MAX}
              </div>
            </div>
            <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)' }}>
              Endereço: /formacoes/{course.slug}
            </div>
            <div>
              <button type="submit" style={btnPrimary} disabled={savingCourse || !courseForm.title.trim()}>
                {savingCourse ? 'Salvando...' : (published ? 'Salvar alterações' : 'Salvar rascunho')}
              </button>
            </div>
          </form>

          <div style={{ ...panelSx, flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <span style={labelSx}>Capa</span>
            {course.cover_url ? (
              <img src={course.cover_url} alt={`Capa de ${course.title}`} style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--line)' }} />
            ) : (
              <div style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: '4px', border: '1px dashed var(--line-strong)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: '.85rem' }}>
                Sem capa
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept={COURSE_COVER_TYPES.join(',')}
              aria-label="Arquivo da capa"
              onChange={handleCoverSelect}
              style={{ display: 'none' }}
            />
            <button type="button" style={btnOutline} disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? 'Enviando...' : course.cover_url ? 'Trocar capa' : 'Enviar capa'}
            </button>
            <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--muted)' }}>JPEG, PNG ou WebP até 5 MB.</span>
          </div>
        </div>

        {/* Conteúdo */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '1.3rem', fontWeight: 700, margin: 0 }}>Conteúdo do curso</h2>
          {editingModId !== 'new' && (
            <button type="button" style={btnPrimary} onClick={startNewMod}>+ Módulo</button>
          )}
        </div>

        {editingModId === 'new' && (
          <ModuleForm title="Novo módulo" form={modForm} onChange={setModForm} onSubmit={saveMod} onCancel={cancelModForm} saving={saving} />
        )}

        {modules.length === 0 && editingModId !== 'new' && (
          <div style={{ padding: '28px', border: '1px dashed var(--line-strong)', borderRadius: '6px', color: 'var(--muted)', textAlign: 'center' }}>
            Nenhum módulo ainda. Adicione o primeiro.
          </div>
        )}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleModuleDragEnd}>
          <SortableContext items={modules.map((m) => m.id)} strategy={verticalListSortingStrategy}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {modules.map((mod, mi) => {
                const { regular, quiz, extraQuizzes } = splitModuleLessons(lessons[mod.id]);
                const isOpen = !collapsed[mod.id];
                return (
                  <SortableModuleItem key={mod.id} mod={mod} disabled={saving}>
                    {({ dragHandle }) => (
                      <div data-testid={`module-${mod.id}`}>
                        {editingModId === mod.id ? (
                          <div style={{ padding: '20px 20px 0' }}>
                            <ModuleForm title="Editar módulo" form={modForm} onChange={setModForm} onSubmit={saveMod} onCancel={cancelModForm} saving={saving} />
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', padding: '16px 20px', gap: '8px' }}>
                            {dragHandle}
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              onClick={() => setCollapsed((p) => ({ ...p, [mod.id]: isOpen }))}
                              style={{ flex: '1 1 200px', background: 'transparent', border: 'none', cursor: 'pointer', textAlign: 'left', color: 'var(--text)', fontFamily: 'Space Grotesk, sans-serif', fontWeight: 600, fontSize: '1rem', padding: 0 }}
                            >
                              <span style={{ color: 'var(--muted)', fontFamily: 'Space Mono, monospace', fontSize: '.7rem', marginRight: '10px', textTransform: 'uppercase' }}>Módulo {mi + 1}</span>
                              {mod.title}
                              <span style={{ marginLeft: '10px', color: 'var(--muted)', fontFamily: 'Space Mono, monospace', fontSize: '.7rem', fontWeight: 400 }}>
                                {regular.length} {regular.length === 1 ? 'aula' : 'aulas'}
                              </span>
                              <span style={{ marginLeft: '12px', color: 'var(--accent-text)', fontSize: '.85rem' }}>{isOpen ? '▲' : '▼'}</span>
                            </button>
                            {mod.coming_soon && <StatusBadge status="coming_soon" />}
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                type="button"
                                style={btnOutline}
                                aria-pressed={!!mod.coming_soon}
                                title={mod.coming_soon
                                  ? 'Liberar: os alunos passam a ver as aulas e o simulado deste módulo.'
                                  : 'Em breve: os alunos veem só o título, sem aulas nem simulado.'}
                                disabled={saving}
                                onClick={() => toggleComingSoon(mod)}
                              >
                                {mod.coming_soon ? 'Liberar módulo' : 'Marcar em breve'}
                              </button>
                              <button type="button" style={btnOutline} disabled={saving} onClick={() => startEditMod(mod)}>Editar</button>
                              <button type="button" style={btnDanger} disabled={saving} onClick={() => askDeleteMod(mod)}>Remover</button>
                            </div>
                          </div>
                        )}

                        {isOpen && editingModId !== mod.id && (
                          <div style={{ borderTop: '1px solid var(--line)' }}>
                            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => handleLessonDragEnd(e, mod.id)}>
                              <SortableContext items={regular.map((l) => l.id)} strategy={verticalListSortingStrategy}>
                                {regular.map((lesson, li) => (
                                  <SortableLessonItem key={lesson.id} lesson={lesson}>
                                    {({ dragHandle: lessonDragHandle }) => (editingLessonId !== lesson.id ? (
                                      <div data-testid="lesson-row" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px 20px' }}>
                                        {lessonDragHandle}
                                        <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)', minWidth: '24px' }}>{li + 1}</span>
                                        <span style={{ flex: '1 1 160px', fontSize: '.9rem', color: 'var(--text)' }}>{lesson.title}</span>
                                        <span style={{ fontFamily: 'Space Mono, monospace', fontSize: '.68rem', color: 'var(--muted)' }}>
                                          {COURSE_LESSON_TYPES.find((t) => t.value === lesson.lesson_type)?.label ?? lesson.lesson_type}
                                          {lesson.duration != null && ` · ${formatDuration(lesson.duration)}`}
                                        </span>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                          <button type="button" style={btnOutline} onClick={() => startEditLesson(lesson)}>Editar</button>
                                          <button type="button" style={btnDanger} onClick={() => askDeleteLesson(lesson, mod.id)}>Remover</button>
                                        </div>
                                      </div>
                                    ) : (
                                      <LessonFields
                                        heading="Editando aula"
                                        form={lessonEditForm}
                                        onChange={setLessonEditForm}
                                        actions={(
                                          <>
                                            <button type="button" style={btnPrimary} onClick={() => updateLesson(mod.id)} disabled={saving || !lessonEditForm.title.trim() || Boolean(parseDuration(lessonEditForm.duration).error)}>{saving ? 'Salvando...' : 'Salvar'}</button>
                                            <button type="button" style={btnOutline} onClick={cancelEditLesson}>Cancelar</button>
                                          </>
                                        )}
                                      />
                                    ))}
                                  </SortableLessonItem>
                                ))}
                              </SortableContext>
                            </DndContext>

                            {/* Nova aula */}
                            {showLessonForm === mod.id ? (
                              <form onSubmit={(e) => saveLesson(e, mod.id)} style={{ borderBottom: '1px solid var(--line)' }}>
                                <LessonFields
                                  heading="Nova aula"
                                  form={lessonForm}
                                  onChange={setLessonForm}
                                  actions={(
                                    <>
                                      <button type="submit" style={btnPrimary} disabled={saving || !lessonForm.title.trim() || Boolean(parseDuration(lessonForm.duration).error)}>{saving ? 'Salvando...' : 'Adicionar aula'}</button>
                                      <button type="button" style={btnOutline} onClick={() => { setShowLessonForm(null); setLessonForm(EMPTY_LESSON); }}>Cancelar</button>
                                    </>
                                  )}
                                />
                              </form>
                            ) : (
                              <div style={{ padding: '12px 20px', borderBottom: '1px solid var(--line)' }}>
                                <button type="button" style={btnOutline} onClick={() => { setLessonForm(EMPTY_LESSON); setShowLessonForm(mod.id); cancelEditLesson(); }}>
                                  + Aula
                                </button>
                              </div>
                            )}

                            {/* Simulado do módulo: sempre por último, fora da lista ordenável */}
                            {renderQuizRow(quiz, mod.id)}
                            {extraQuizzes.map((q) => renderQuizRow(q, mod.id, { extra: true }))}
                          </div>
                        )}
                      </div>
                    )}
                  </SortableModuleItem>
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      <ConfirmModal
        isOpen={confirm.isOpen}
        title={confirm.title}
        message={confirm.message}
        confirmLabel="Remover"
        onConfirm={confirm.onConfirm}
        onCancel={() => setConfirm(CLOSED_CONFIRM)}
      />
    </AdminLayout>
  );
}

// ─── Subcomponentes ──────────────────────────────────────────────────────────

function ModuleForm({ title, form, onChange, onSubmit, onCancel, saving }) {
  return (
    <form
      onSubmit={onSubmit}
      style={{
        background: 'var(--panel-2)', border: '1px solid var(--line-strong)',
        borderRadius: '6px', padding: '20px', marginBottom: '16px',
        display: 'flex', flexDirection: 'column', gap: '12px',
      }}
    >
      <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--accent-text)', textTransform: 'uppercase', letterSpacing: '.1em' }}>
        {title}
      </div>
      <input
        style={inputSx}
        aria-label="Título do módulo"
        placeholder="Título do módulo"
        value={form.title}
        onChange={(e) => onChange((p) => ({ ...p, title: e.target.value }))}
        required
        autoFocus
      />
      <textarea
        style={{ ...inputSx, minHeight: '72px', resize: 'vertical' }}
        aria-label="Descrição do módulo"
        placeholder="Descrição (opcional)"
        value={form.description}
        onChange={(e) => onChange((p) => ({ ...p, description: e.target.value }))}
      />
      <div style={{ display: 'flex', gap: '10px' }}>
        <button type="submit" style={btnPrimary} disabled={saving || !form.title.trim()}>
          {saving ? 'Salvando...' : 'Salvar'}
        </button>
        <button type="button" style={btnOutline} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

function LessonFields({ heading, form, onChange, actions }) {
  const durationError = parseDuration(form.duration).error;
  return (
    <div style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: '10px', background: 'var(--hover)' }}>
      <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--accent-text)', textTransform: 'uppercase' }}>{heading}</div>
      <input style={inputSx} aria-label="Título da aula" placeholder="Título da aula" value={form.title} onChange={(e) => onChange((p) => ({ ...p, title: e.target.value }))} required />
      <select style={{ ...inputSx, cursor: 'pointer' }} aria-label="Tipo da aula" value={form.lesson_type} onChange={(e) => onChange((p) => ({ ...p, lesson_type: e.target.value }))}>
        {COURSE_LESSON_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
      </select>
      {form.lesson_type === 'video' && (
        <input style={inputSx} placeholder="URL do vídeo (opcional)" value={form.video_url} onChange={(e) => onChange((p) => ({ ...p, video_url: e.target.value }))} />
      )}
      {['text', 'activity'].includes(form.lesson_type) && (
        <LessonRichEditor
          value={form.content}
          onChange={(html) => onChange((p) => ({ ...p, content: html }))}
          placeholder={form.lesson_type === 'activity' ? 'Instruções da atividade...' : 'Conteúdo da aula...'}
          getToken={getToken}
        />
      )}
      <input style={{ ...inputSx, maxWidth: '220px' }} aria-label="Duração (segundos)" placeholder="Duração (segundos)" inputMode="numeric" value={form.duration} onChange={(e) => onChange((p) => ({ ...p, duration: e.target.value }))} />
      {durationError && (
        <p role="alert" style={{ margin: 0, color: 'var(--danger)', fontFamily: 'Space Mono, monospace', fontSize: '.7rem' }}>{durationError}</p>
      )}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>{actions}</div>
    </div>
  );
}
