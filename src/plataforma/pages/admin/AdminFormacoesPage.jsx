import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { SortableModuleItem, StatusBadge } from './adminShared';
import {
  inputSx, btnPrimary, btnOutline, btnDanger, persistCourseOrder, removeStorageObject, affectedNothing,
} from './adminSharedStyles';
import {
  COURSE_COVER_BUCKET,
  CONTENT_HAS_PROGRESS_CODE,
  coverPathFromUrl,
  isCourseSlugConflict,
  slugifyTitle,
  uniqueSlug,
} from '../../lib/courses';

const EMPTY_FORM = { title: '', description: '' };
const CLOSED_CONFIRM = { isOpen: false, title: '', message: '', onConfirm: null };

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export default function AdminFormacoesPage() {
  const navigate = useNavigate();
  const [courses, setCourses] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(CLOSED_CONFIRM);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  const loadCourses = useCallback(async () => {
    const { data, error } = await supabase.from('courses').select('*').order('order');
    if (error) {
      toast.error('Erro ao carregar as formações');
      setLoading(false);
      return;
    }
    const list = data ?? [];
    setCourses(list);
    setLoading(false);

    if (list.length === 0) { setCounts({}); return; }
    const { data: mods } = await supabase
      .from('modules')
      .select('id, course_id')
      .in('course_id', list.map((c) => c.id));
    const moduleList = mods ?? [];
    const lessonRes = moduleList.length > 0
      ? await supabase.from('lessons').select('id, module_id, lesson_type').in('module_id', moduleList.map((m) => m.id))
      : { data: [] };
    const courseOfModule = Object.fromEntries(moduleList.map((m) => [m.id, m.course_id]));
    /** @type {Record<string, { modules: number, lessons: number }>} */
    const next = {};
    for (const c of list) next[c.id] = { modules: 0, lessons: 0 };
    for (const m of moduleList) if (next[m.course_id]) next[m.course_id].modules += 1;
    // O simulado do módulo não conta como aula.
    for (const l of lessonRes.data ?? []) {
      const courseId = courseOfModule[l.module_id];
      if (next[courseId] && l.lesson_type !== 'quiz') next[courseId].lessons += 1;
    }
    setCounts(next);
  }, []);

  useEffect(() => {
    Promise.resolve().then(loadCourses);
  }, [loadCourses]);

  async function createCourse(e) {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) return;
    setSaving(true);
    try {
      const base = slugifyTitle(title);
      const { data: lastRows, error: orderError } = await supabase
        .from('courses').select('order').order('order', { ascending: false }).limit(1);
      if (orderError) throw orderError;
      const order = (lastRows?.[0]?.order ?? -1) + 1;

      let created = null;
      // Duas tentativas: se outro admin criou o mesmo slug no meio tempo,
      // relê os slugs parecidos e gera o próximo sufixo.
      for (let attempt = 0; attempt < 2 && !created; attempt += 1) {
        const { data: slugRows, error: slugError } = await supabase
          .from('courses').select('slug').like('slug', `${base}%`);
        if (slugError) throw slugError;
        const slug = uniqueSlug(title, (slugRows ?? []).map((r) => r.slug));
        const { data, error } = await supabase.from('courses').insert({
          title,
          description: form.description.trim() || null,
          slug,
          status: 'draft',
          order,
        }).select('*').single();
        if (error && attempt === 0 && isCourseSlugConflict(error)) continue;
        if (error) throw error;
        created = data;
      }
      toast.success('Formação criada em rascunho');
      setForm(EMPTY_FORM);
      setCreating(false);
      if (created?.id) navigate(`/admin/formacoes/${created.id}`);
      else await loadCourses();
    } catch {
      toast.error('Erro ao criar a formação');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(course) {
    const status = course.status === 'published' ? 'draft' : 'published';
    const res = await supabase.from('courses').update({ status }).eq('id', course.id).select('id');
    if (affectedNothing(res)) {
      toast.error(status === 'published' ? 'Erro ao publicar' : 'Erro ao despublicar');
      return;
    }
    setCourses((p) => p.map((c) => (c.id === course.id ? { ...c, status } : c)));
    toast.success(status === 'published' ? 'Formação publicada' : 'Formação despublicada');
  }

  function askDelete(course) {
    setConfirm({
      isOpen: true,
      title: 'Remover formação',
      message: `Remover "${course.title}" com todos os módulos, aulas e simulados? Esta ação não pode ser desfeita.`,
      onConfirm: () => deleteCourse(course),
    });
  }

  async function deleteCourse(course) {
    setConfirm(CLOSED_CONFIRM);
    const res = await supabase.from('courses').delete().eq('id', course.id).select('id');
    if (affectedNothing(res)) {
      if (res.error?.code === CONTENT_HAS_PROGRESS_CODE) {
        toast.error('Esta formação já tem alunos com aulas concluídas e não pode ser removida. Despublique-a para tirá-la do catálogo.', { duration: 6000 });
      } else {
        toast.error('Erro ao remover a formação');
      }
      return;
    }
    setCourses((p) => p.filter((c) => c.id !== course.id));
    toast.success('Formação removida');
    await removeStorageObject(COURSE_COVER_BUCKET, coverPathFromUrl(course.cover_url));
  }

  async function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const previous = courses;
    const reordered = arrayMove(
      courses,
      courses.findIndex((c) => c.id === active.id),
      courses.findIndex((c) => c.id === over.id),
    );
    setCourses(reordered);
    try {
      await persistCourseOrder(reordered);
      toast.success('Ordem das formações salva');
    } catch {
      setCourses(previous);
      toast.error('Erro ao salvar ordem — revertido');
    }
  }

  return (
    <AdminLayout>
      <div style={{ maxWidth: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap', marginBottom: '32px' }}>
          <div>
            <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', letterSpacing: '.14em', textTransform: 'uppercase', color: 'var(--accent-text)', marginBottom: '8px' }}>Admin</div>
            <h1 style={{ fontSize: '2rem', fontWeight: 700 }}>Formações</h1>
          </div>
          {!creating && (
            <button type="button" style={btnPrimary} onClick={() => { setForm(EMPTY_FORM); setCreating(true); }}>+ Nova Formação</button>
          )}
        </div>

        {creating && (
          <form
            onSubmit={createCourse}
            style={{
              background: 'var(--panel-2)', border: '1px solid var(--line-strong)',
              borderRadius: '6px', padding: '20px', marginBottom: '16px',
              display: 'flex', flexDirection: 'column', gap: '12px',
            }}
          >
            <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.65rem', color: 'var(--accent-text)', textTransform: 'uppercase', letterSpacing: '.1em' }}>
              Nova Formação
            </div>
            <input
              style={inputSx}
              aria-label="Título da formação"
              placeholder="Título da formação"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              required
              autoFocus
            />
            <textarea
              style={{ ...inputSx, minHeight: '96px', resize: 'vertical' }}
              aria-label="Descrição da formação"
              placeholder="Descrição (opcional)"
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
            <p style={{ margin: 0, fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)' }}>
              A formação nasce em rascunho. A capa, os módulos e as aulas são montados no editor.
            </p>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button type="submit" style={btnPrimary} disabled={saving || !form.title.trim()}>
                {saving ? 'Criando...' : 'Criar formação'}
              </button>
              <button type="button" style={btnOutline} onClick={() => setCreating(false)}>Cancelar</button>
            </div>
          </form>
        )}

        {loading && <p style={{ color: 'var(--muted)' }}>Carregando...</p>}

        {!loading && courses.length === 0 && !creating && (
          <div style={{ padding: '32px', border: '1px dashed var(--line-strong)', borderRadius: '6px', color: 'var(--muted)', textAlign: 'center' }}>
            Nenhuma formação ainda. Crie a primeira para começar.
          </div>
        )}

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={courses.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {courses.map((course) => {
                const c = counts[course.id] ?? { modules: 0, lessons: 0 };
                return (
                  <SortableModuleItem key={course.id} mod={course}>
                    {({ dragHandle }) => (
                      <div data-testid="course-row" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', padding: '16px 20px', gap: '12px' }}>
                        {dragHandle}
                        {course.cover_url ? (
                          <img src={course.cover_url} alt="" style={{ width: '64px', height: '40px', objectFit: 'cover', borderRadius: '4px', border: '1px solid var(--line)', flexShrink: 0 }} />
                        ) : (
                          <div aria-hidden="true" style={{ width: '64px', height: '40px', borderRadius: '4px', border: '1px dashed var(--line-strong)', flexShrink: 0 }} />
                        )}
                        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--text)' }}>{course.title}</span>
                            <StatusBadge status={course.status} />
                          </div>
                          <div style={{ fontFamily: 'Space Mono, monospace', fontSize: '.7rem', color: 'var(--muted)', marginTop: '4px' }}>
                            {plural(c.modules, 'módulo', 'módulos')} · {plural(c.lessons, 'aula', 'aulas')}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                          <button type="button" style={btnOutline} onClick={() => navigate(`/admin/formacoes/${course.id}`)}>Editar</button>
                          <button type="button" style={btnOutline} onClick={() => toggleStatus(course)}>
                            {course.status === 'published' ? 'Despublicar' : 'Publicar'}
                          </button>
                          <button type="button" style={btnDanger} onClick={() => askDelete(course)}>Remover</button>
                        </div>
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
