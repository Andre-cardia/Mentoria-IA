/** Capa do curso com o selo da marca no canto; sem imagem, um degradê dos tokens. */
export default function CourseCover({ course }) {
  return (
    <div style={{
      position: 'relative', width: '100%', height: '100%', overflow: 'hidden',
      background: 'var(--panel-2)',
    }}>
      {course.cover_url ? (
        <img
          src={course.cover_url}
          alt=""
          loading="lazy"
          decoding="async"
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <div aria-hidden="true" style={{
          width: '100%', height: '100%',
          background: 'linear-gradient(135deg, var(--accent-soft), var(--panel-2))',
        }} />
      )}
      <span aria-hidden="true" style={{
        position: 'absolute', top: '10px', left: '10px',
        width: '30px', height: '30px', borderRadius: '8px',
        background: 'var(--accent)', color: '#261000',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontWeight: 700, fontSize: '.75rem', fontFamily: 'Space Grotesk, sans-serif',
      }}>
        NH
      </span>
    </div>
  );
}
