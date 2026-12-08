import { useState } from 'react';
import { Sparkles, ChevronDown, ChevronUp, Bot, Clock, CheckCircle, RefreshCw, ExternalLink } from 'lucide-react';
import type { AiBriefingResponse } from '../../services/newsService';
import { sanitizeExternalUrl } from '../../utils/urlSanitizer';

interface JarvisAiBriefingCardProps {
  briefing: AiBriefingResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
}

export default function JarvisAiBriefingCard({
  briefing,
  isLoading,
  onRefresh,
}: JarvisAiBriefingCardProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(true);

  // If no briefing available and not loading, hide card per requirement
  if (!briefing?.available && !isLoading) {
    return null;
  }

  return (
    <div
      className="card"
      style={{
        marginBottom: 'var(--space-6)',
        borderLeft: '3px solid var(--accent)',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2-5)' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--accent-soft)',
              border: '1px solid var(--accent-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
              flexShrink: 0,
            }}
          >
            <Bot size={19} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 'var(--text-base)', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                Jarvis Executive Intelligence Briefing
              </h3>
              <span
                className="badge"
                style={{
                  color: 'var(--accent)',
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--accent-border)',
                  gap: '4px',
                }}
              >
                <Sparkles size={11} /> AI Synthesis
              </span>
            </div>
            <p style={{ margin: '0.15rem 0 0', fontSize: 'var(--text-xs)', color: 'var(--text-secondary)' }}>
              Distilled multi-source briefing across Chennai, National & Global intelligence
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="btn btn-secondary btn-sm"
          >
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            <span>{isLoading ? 'Synthesizing…' : 'Regenerate'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="btn btn-secondary btn-sm"
            style={{ padding: '0.35rem 0.55rem' }}
            title={isExpanded ? 'Collapse Briefing' : 'Expand Briefing'}
            aria-label={isExpanded ? 'Collapse Briefing' : 'Expand Briefing'}
            aria-expanded={isExpanded}
          >
            {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div style={{ marginTop: 'var(--space-4)', borderTop: '1px solid var(--border)', paddingTop: 'var(--space-4)' }}>
          {isLoading ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--space-2)' }}>
              <RefreshCw size={20} className="animate-spin" style={{ color: 'var(--accent)' }} />
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)', margin: 0 }}>
                Jarvis is analyzing live feeds and synthesizing the daily intelligence briefing...
              </p>
            </div>
          ) : briefing?.bullet_points && briefing.bullet_points.length > 0 ? (
            <div>
              {/* 5-Bullet Executive Overview */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2-5)', marginBottom: 'var(--space-5)' }}>
                {briefing.bullet_points.map((bullet, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 'var(--space-2-5)',
                      background: 'var(--bg-surface-2)',
                      padding: 'var(--space-2-5) var(--space-3)',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div
                      className="tabular-nums"
                      style={{
                        width: '20px',
                        height: '20px',
                        borderRadius: 'var(--radius-sm)',
                        background: 'var(--accent-soft)',
                        border: '1px solid var(--accent-border)',
                        color: 'var(--accent)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        flexShrink: 0,
                        marginTop: '1px',
                      }}
                    >
                      {idx + 1}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>
                      {bullet}
                    </p>
                  </div>
                ))}
              </div>

              {/* Top Stories 2-Line Summaries (if present) */}
              {briefing.top_story_summaries && briefing.top_story_summaries.length > 0 && (
                <div style={{ marginTop: 'var(--space-3)' }}>
                  <h4 style={{ margin: '0 0 var(--space-2-5)', fontSize: 'var(--text-xs)', fontWeight: 700, color: 'var(--accent)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Key Focus Story Summaries
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 'var(--space-3)' }}>
                    {briefing.top_story_summaries.map((story: any, sIdx) => {
                      const safeUrl = sanitizeExternalUrl(story.url);
                      return (
                        <div
                          key={sIdx}
                          style={{
                            background: 'var(--bg-surface-2)',
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border)',
                            padding: 'var(--space-3)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.35rem',
                          }}
                        >
                          <h5 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.35 }}>
                            {story.title}
                          </h5>
                          {(story.source || story.publishedAt || story.eventDate) && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              {story.source && <span style={{ fontWeight: 600, color: 'var(--accent)' }}>{story.source}</span>}
                              {story.publishedAt && <span>• Published: {story.publishedAt}</span>}
                              {story.eventDate && <span>• Event: {story.eventDate}</span>}
                            </div>
                          )}
                          <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                            {story.summary}
                          </p>
                          {safeUrl && (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                marginTop: 'auto',
                                paddingTop: '0.25rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                color: 'var(--accent)',
                                textDecoration: 'none',
                              }}
                            >
                              <span>Inspect source</span>
                              <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Cache Telemetry Footer */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: 'var(--space-4)',
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                  flexWrap: 'wrap',
                  gap: 'var(--space-2)',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={12} />
                  {briefing.cached
                    ? `Cached ~${briefing.cache_age_minutes}m ago (Auto-refreshes every 30m)`
                    : briefing.error
                      ? 'Offline / Unverified'
                      : 'Synthesized from live loaded feeds'}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--accent)' }}>
                  <CheckCircle size={12} />
                  Model: {briefing.model || 'Gemini'}
                </span>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
