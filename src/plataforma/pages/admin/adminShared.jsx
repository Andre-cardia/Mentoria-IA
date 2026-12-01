// Componentes compartilhados pelas telas de conteúdo da gestão
// (Cursos & Aulas da mentoria e Formações): itens arrastáveis (dnd-kit).
// Estilos, tipos de aula e persistência de ordem ficam em
// adminSharedStyles.js (o Fast Refresh pede arquivo só de componentes).
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// ─── Componente: Handle de drag ──────────────────────────────────────────────

export function DragHandle({ listeners, attributes, isDragging }) {
  return (
    <span
      {...listeners}
      {...attributes}
      title="Arrastar para reordenar"
      style={{
        cursor: isDragging ? 'grabbing' : 'grab',
        color: 'var(--muted)',
        fontSize: '1rem',
        lineHeight: 1,
        padding: '0 6px',
        userSelect: 'none',
        touchAction: 'none',
        flexShrink: 0,
      }}
    >
      ⠿
    </span>
  );
}

// ─── Componente: Item sortável de módulo (ou curso) ──────────────────────────

export function SortableModuleItem({ mod, children, disabled = false }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: mod.id, disabled });

  /** @type {import('react').CSSProperties} */
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    background: 'var(--panel)',
    border: isDragging ? '1px solid var(--accent)' : '1px solid var(--line)',
    borderRadius: '6px',
    overflow: 'hidden',
    position: 'relative',
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ dragHandle: <DragHandle listeners={listeners} attributes={attributes} isDragging={isDragging} /> })}
    </div>
  );
}

// ─── Componente: Item sortável de aula ──────────────────────────────────────

export function SortableLessonItem({ lesson, children }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: lesson.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    borderBottom: '1px solid var(--line)',
    background: isDragging ? 'var(--panel-2)' : 'transparent',
  };

  return (
    <div ref={setNodeRef} style={style}>
      {children({ dragHandle: <DragHandle listeners={listeners} attributes={attributes} isDragging={isDragging} /> })}
    </div>
  );
}

// ─── Componente: selo de status da formação ─────────────────────────────────

const STATUS_LABEL = { published: 'Publicado', draft: 'Rascunho', coming_soon: 'Em breve' };

/** @param {{ status: 'published' | 'draft' | 'coming_soon' | string }} props */
export function StatusBadge({ status }) {
  // Publicado e "em breve" em destaque; rascunho em tom neutro.
  const highlighted = status === 'published' || status === 'coming_soon';
  return (
    <span style={{
      fontFamily: 'Space Mono, monospace', fontSize: '.62rem', fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: '.06em', borderRadius: '3px', padding: '2px 8px',
      background: highlighted ? 'var(--accent-soft)' : 'var(--panel-2)',
      color: highlighted ? 'var(--accent-text)' : 'var(--muted)',
      border: `1px solid ${highlighted ? 'var(--accent)' : 'var(--line-strong)'}`,
      whiteSpace: 'nowrap',
    }}>
      {STATUS_LABEL[status] ?? STATUS_LABEL.draft}
    </span>
  );
}
