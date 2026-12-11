import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { apiClient } from '../lib/apiClient';
import { SDG_COLORS } from '../lib/sdgColors';
import type { ArticleCategory, ArticleItem } from '../types/api';

export const ArticlesPage: React.FC = () => {
  const [categories, setCategories] = useState<ArticleCategory[]>([]);
  const [articles, setArticles] = useState<ArticleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [homeSdgFilter, setHomeSdgFilter] = useState('all');
  const [homeSearch, setHomeSearch] = useState('');
  const [catSdgFilter, setCatSdgFilter] = useState('all');
  const [catSearch, setCatSearch] = useState('');

  const loadCatalog = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiClient.getArticles();
      setCategories(res.categories);
      setArticles(res.articles);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load articles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId]
  );

  const filteredCategories = useMemo(() => {
    const q = homeSearch.trim().toLowerCase();
    return categories.filter((cat) => {
      const okSdg =
        homeSdgFilter === 'all' || cat.sdgs.includes(Number(homeSdgFilter));
      const okSearch =
        !q ||
        cat.title.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q);
      return okSdg && okSearch;
    });
  }, [categories, homeSdgFilter, homeSearch]);

  const filteredArticles = useMemo(() => {
    if (!selectedCategory) return [];
    const q = catSearch.trim().toLowerCase();
    return articles.filter((art) => {
      const okCat = art.categoryId === selectedCategory.id;
      const okSdg =
        catSdgFilter === 'all' || art.sdgNum === Number(catSdgFilter);
      const okSearch =
        !q ||
        art.title.toLowerCase().includes(q) ||
        art.summary.toLowerCase().includes(q) ||
        art.domain.toLowerCase().includes(q);
      return okCat && okSdg && okSearch;
    });
  }, [articles, selectedCategory, catSdgFilter, catSearch]);

  if (loading) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Articles</h1>
        <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 8 }}>
          Loading curated sustainability articles…
        </p>
      </section>
    );
  }

  if (loadError) {
    return (
      <section className="box">
        <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Articles unavailable</h1>
        <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 8 }}>{loadError}</p>
        <div style={{ marginTop: 14 }}>
          <button type="button" className="w-btn primary" onClick={() => void loadCatalog()}>
            Try again
          </button>
        </div>
      </section>
    );
  }

  if (selectedCategory) {
    return (
      <section className="box">
        <button
          type="button"
          className="w-btn"
          style={{ marginBottom: 16 }}
          onClick={() => {
            setSelectedCategoryId(null);
            setCatSdgFilter('all');
            setCatSearch('');
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to articles
        </button>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ fontSize: 24, lineHeight: '32px' }}>
              {selectedCategory.title}
            </h1>
            <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
              Select Read article to open the full source in a new tab.
            </p>
          </div>
          <input
            type="search"
            className="input-wire"
            style={{ width: 240 }}
            aria-label="Search articles"
            placeholder="Search articles..."
            value={catSearch}
            onChange={(e) => setCatSearch(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
          <button
            type="button"
            className="pill"
            aria-pressed={catSdgFilter === 'all'}
            onClick={() => setCatSdgFilter('all')}
          >
            All goals
          </button>
          {selectedCategory.sdgs.map((num) => (
            <button
              key={num}
              type="button"
              className="pill"
              aria-pressed={catSdgFilter === String(num)}
              onClick={() => setCatSdgFilter(String(num))}
            >
              Goal {num} · {SDG_COLORS[num]?.name ?? `SDG ${num}`}
            </button>
          ))}
        </div>

        {filteredArticles.length === 0 ? (
          <div className="box-dashed" style={{ padding: 28 }}>
            <p style={{ fontSize: 14 }}>
              No articles match your filters. Try another search or goal.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {filteredArticles.map((art) => (
              <article key={art.id} className="article-row">
                <div className="sdg-sq">Goal {art.sdgNum}</div>
                <div>
                  <h2 style={{ fontSize: 16, lineHeight: '24px', fontWeight: 700 }}>
                    {art.title}
                  </h2>
                  <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
                    {art.summary}
                  </p>
                  <span
                    style={{
                      display: 'inline-block',
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--muted)',
                      marginTop: 8,
                    }}
                  >
                    Source: {art.domain}
                  </span>
                </div>
                <a
                  href={art.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-btn primary"
                  aria-label={`Read article: ${art.title} (opens in a new tab)`}
                >
                  <span>Read article</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              </article>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="box">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ fontSize: 24, lineHeight: '32px' }}>Articles</h1>
          <p style={{ fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
            Explore articles on five sustainability topics ({articles.length} curated readings available).
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="input-wire"
            aria-label="Filter by Sustainable Development Goal"
            value={homeSdgFilter}
            onChange={(e) => setHomeSdgFilter(e.target.value)}
          >
            <option value="all">All goals</option>
            {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={String(n)}>
                Goal {n} · {SDG_COLORS[n]?.name ?? `SDG ${n}`}
              </option>
            ))}
          </select>

          <input
            type="search"
            className="input-wire"
            style={{ width: 220 }}
            aria-label="Search articles"
            placeholder="Search topics..."
            value={homeSearch}
            onChange={(e) => setHomeSearch(e.target.value)}
          />
        </div>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="box-dashed" style={{ marginTop: 16, padding: 28 }}>
          <p style={{ fontSize: 14 }}>
            No topics match your filters. Try another search or goal.
          </p>
        </div>
      ) : (
        <div className="cat-grid">
          {filteredCategories.map((cat) => {
            const actualCount = articles.filter((a) => a.categoryId === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                className="cat-card"
                onClick={() => setSelectedCategoryId(cat.id)}
              >
                <div className="img-slot media-skin">
                  {cat.imageUrl ? (
                    <img src={cat.imageUrl} alt={cat.title} />
                  ) : (
                    <div className="topic-fallback">{cat.fallbackLabel}</div>
                  )}
                </div>
                <div className="cat-card-body">
                  <div className="wf-meta-row">
                    <span>{cat.range}</span>
                    <span>
                      {actualCount} article{actualCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <h2 style={{ fontSize: 16, lineHeight: '24px', fontWeight: 700 }}>
                    {cat.title}
                  </h2>
                  <p style={{ fontSize: 14, color: 'var(--muted)' }}>{cat.description}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
