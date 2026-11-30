import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { generateHTML } from '@tiptap/html';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { supabase } from '../lib/supabase';
import CommentSection from '../components/CommentSection';
import BlogSidebar from '../components/blog/BlogSidebar';
import RecentPostsWidget from '../components/blog/RecentPostsWidget';
import InlinePromo from '../components/blog/InlinePromo';
import '../styles/blog-prose.css';
import { Iframe } from '../plataforma/components/extensions/Iframe';
import '../plataforma/components/RichTextEditor.css';

// Link já incluso no StarterKit v3 — não importar separadamente
const tiptapExtensions = [StarterKit, Image, Iframe];

function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function ShareButtons({ title, url }) {
  const enc = encodeURIComponent;
  return (
    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', margin: '32px 0' }}>
      <span style={{ fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', color: 'var(--muted)', alignSelf: 'center' }}>
        Compartilhar:
      </span>
      <a
        href={`https://wa.me/?text=${enc(title + ' ' + url)}`}
        target="_blank" rel="noopener noreferrer"
        style={{
          display: 'inline-block', padding: '8px 16px',
          background: '#25d366', color: 'var(--blog-share-on-bright, #fff)', textDecoration: 'none',
          borderRadius: '4px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', fontWeight: 600,
        }}
      >
        WhatsApp
      </a>
      <a
        href={`https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}`}
        target="_blank" rel="noopener noreferrer"
        style={{
          display: 'inline-block', padding: '8px 16px',
          background: '#1d9bf0', color: 'var(--blog-share-on-bright, #fff)', textDecoration: 'none',
          borderRadius: '4px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', fontWeight: 600,
        }}
      >
        Twitter / X
      </a>
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`}
        target="_blank" rel="noopener noreferrer"
        style={{
          display: 'inline-block', padding: '8px 16px',
          background: '#0077b5', color: '#fff', textDecoration: 'none',
          borderRadius: '4px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', fontWeight: 600,
        }}
      >
        LinkedIn
      </a>
    </div>
  );
}

export default function BlogPostPage() {
  const { slug } = useParams();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from('posts')
        .select('id, title, content_json, cover_url, author_name, published_at, seo_title, seo_description, visibility, status, post_tags(tags(name, slug))')
        .eq('slug', slug)
        .single();

      if (error || !data) { setNotFound(true); setLoading(false); return; }

      const isPublished = (data.status === 'published' || data.status === 'scheduled')
        && data.published_at && new Date(data.published_at) <= new Date();

      if (!isPublished) { setNotFound(true); setLoading(false); return; }

      setPost(data);
      setLoading(false);
    }
    load();
  }, [slug]);

  if (loading) {
    return (
      <main className="blog-public-state">
        <span role="status">Carregando artigo...</span>
      </main>
    );
  }

  if (notFound) {
    return (
      <main className="blog-public-state">
        <p style={{ fontSize: '1.1rem' }}>Artigo não encontrado.</p>
        <a href="/blog" className="blog-text-link" style={{ fontSize: '.9rem' }}>← Voltar para o Blog</a>
      </main>
    );
  }

  const pageTitle = post.seo_title ?? post.title;
  const pageUrl = window.location.href;
  const htmlContent = post.content_json ? generateHTML(post.content_json, tiptapExtensions) : '';
  // cover_url pode ser relativa (/api/blog/image/...) — OG precisa de URL absoluta
  const ogImage = post.cover_url
    ? (post.cover_url.startsWith('/') ? window.location.origin + post.cover_url : post.cover_url)
    : null;

  return (
    <>
      <Helmet>
        <title>{pageTitle}</title>
        {post.seo_description && <meta name="description" content={post.seo_description} />}
        <meta property="og:title" content={pageTitle} />
        {post.seo_description && <meta property="og:description" content={post.seo_description} />}
        {ogImage && <meta property="og:image" content={ogImage} />}
        <meta property="og:url" content={pageUrl} />
        <meta property="og:type" content="article" />
      </Helmet>

      <main className="blog-public-main blog-public-article blog-gutter">
        <Link reloadDocument to="/blog" className="blog-text-link blog-back-link"><span aria-hidden="true">←</span> Voltar ao blog</Link>
        <div className="blog-grid">
          {/* Article column */}
          <article>
            {/* Cover image */}
            {post.cover_url && (
              <div className="blog-article-cover">
                <img src={post.cover_url} alt={post.title} />
              </div>
            )}

            {/* Breadcrumb */}
            <nav style={{ marginBottom: '24px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', color: 'var(--muted)' }}>
              <a href="/blog" className="blog-text-link">Blog</a>
              <span style={{ margin: '0 8px' }}>›</span>
              <span>{post.title}</span>
            </nav>

            {/* Tags */}
            {post.post_tags?.length > 0 && (
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '16px' }}>
                {post.post_tags.map((pt, i) => pt.tags && (
                  <span key={i} style={{
                    fontFamily: 'Space Mono, monospace', fontSize: '.72rem', color: 'var(--accent-text)',
                  }}>
                    {pt.tags.name}
                  </span>
                ))}
              </div>
            )}

            {/* Title */}
            <h1 className="blog-post-title" style={{
              fontFamily: 'Space Grotesk, sans-serif', fontWeight: 700,
              fontSize: 'clamp(1.6rem, 4vw, 2.4rem)', lineHeight: 1.2,
              margin: '0 0 16px',
            }}>
              {post.title}
            </h1>

            {/* Meta */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', marginBottom: '32px', fontFamily: 'Space Grotesk, sans-serif', fontSize: '.85rem', color: 'var(--muted)' }}>
              {post.author_name && <span>{post.author_name}</span>}
              <span>•</span>
              <span>{fmtDate(post.published_at)}</span>
            </div>

            {/* Article body */}
            <div
              className="blog-prose"
              dangerouslySetInnerHTML={{ __html: htmlContent }}
            />

            {/* Inline promo */}
            <InlinePromo
              title="Mentoria Zero-to-Hero IA"
              description="Aprenda a construir com IA de verdade. 2 encontros por semana."
              cta="Ver planos"
              href="/#planos"
              badge="A partir de R$ 497/mês"
            />

            {/* Share buttons */}
            <ShareButtons title={post.title} url={pageUrl} />

            {/* Comments */}
            <CommentSection postId={post.id} />
          </article>

          {/* Sidebar */}
          <div className="blog-sidebar blog-sidebar--sticky">
            <BlogSidebar excludePostId={post.id} />
          </div>
        </div>
        <RecentPostsWidget key={post.id} excludePostId={post.id} cards />
      </main>
    </>
  );
}
