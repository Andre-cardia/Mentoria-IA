import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';

const defaultCover = '/identidade-neuralhub/compartilhamento.jpg';

export default function RecentPostsWidget({ excludePostId = null, cards = false, includeMemberPosts = false } = {}) {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function fetchRecentPosts() {
      try {
        let query = supabase
          .from('posts')
          .select('id, title, slug, published_at, cover_url')
          .eq('status', 'published')
          .lte('published_at', new Date().toISOString());
        if (!includeMemberPosts) query = query.eq('visibility', 'public');
        if (excludePostId) query = query.neq('id', excludePostId);

        const { data, error: fetchError } = await query
          .order('published_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(cards ? 3 : 5);

        if (cancelled) return;
        if (fetchError) throw fetchError;

        setPosts(data ?? []);
        setError(false);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchRecentPosts();
    return () => { cancelled = true; };
  }, [excludePostId, cards, includeMemberPosts]);

  if (error || (!loading && posts.length === 0)) return null;

  if (cards) {
    if (loading) return null;
    return (
      <section className="blog-latest" aria-labelledby="latest-articles-title">
        <h2 id="latest-articles-title" className="blog-post-title">Últimos artigos</h2>
        <ul>
          {posts.map(post => (
            <li key={post.id}>
              <Link reloadDocument to={`/blog/${post.slug}`} className="blog-post-title">
                <img
                  src={post.cover_url || defaultCover}
                  alt=""
                  loading="lazy"
                  onError={event => {
                    const image = event.currentTarget;
                    if (image.getAttribute('src') !== defaultCover) image.src = defaultCover;
                  }}
                />
                <h3>{post.title}</h3>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const formatDate = (dateStr) => {
    try {
      return new Date(dateStr).toLocaleDateString('pt-BR', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  return (
    <div>
      <h3 className="blog-post-title" style={styles.heading}>Posts Recentes</h3>

      {loading ? (
        <div style={styles.skeletonList}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={styles.skeletonItem}>
              <div style={styles.skeletonTitle} />
              <div style={styles.skeletonDate} />
            </div>
          ))}
        </div>
      ) : (
        <ul style={styles.list}>
          {posts.map((post) => (
            <li key={post.id} style={styles.item}>
              <a href={`/blog/${post.slug}`} className="blog-post-title" style={styles.link}>
                {post.title}
              </a>
              <span style={styles.date}>{formatDate(post.published_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** @type {Record<string, import('react').CSSProperties>} */
const styles = {
  heading: {
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: '.9rem',
    fontWeight: 600,
    marginBottom: 12,
    letterSpacing: '.02em',
  },
  list: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
  },
  item: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    paddingBottom: 10,
    marginBottom: 10,
    borderBottom: '1px solid var(--line)',
  },
  link: {
    fontFamily: "'Space Grotesk', sans-serif",
    fontSize: '.85rem',
    lineHeight: 1.4,
    display: '-webkit-box',
    WebkitLineClamp: 2,
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
  },
  date: {
    fontSize: '.75rem',
    color: 'var(--muted)',
    fontFamily: "'Space Grotesk', sans-serif",
  },
  skeletonList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
  },
  skeletonItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  skeletonTitle: {
    height: 14,
    borderRadius: 4,
    background: 'var(--line)',
    width: '85%',
  },
  skeletonDate: {
    height: 10,
    borderRadius: 4,
    background: 'var(--line)',
    width: '40%',
  },
};
