export default function NotesLoadingState({ count = 6 }: { count?: number }) {
  return (
    <div className="notes-grid" role="status" aria-live="polite" aria-label="Loading notes">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="note-skeleton-card" aria-hidden="true">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="skeleton" style={{ width: '28px', height: '28px', borderRadius: '8px', flexShrink: 0 }} />
            <div className="skeleton" style={{ width: '65%', height: '16px', borderRadius: '6px' }} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
            <div className="skeleton" style={{ width: '100%', height: '12px', borderRadius: '5px' }} />
            <div className="skeleton" style={{ width: '92%', height: '12px', borderRadius: '5px' }} />
            <div className="skeleton" style={{ width: '58%', height: '12px', borderRadius: '5px' }} />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              paddingTop: '10px',
              marginTop: 'auto',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <div className="skeleton" style={{ width: '80px', height: '11px', borderRadius: '5px' }} />
            <div className="skeleton" style={{ width: '64px', height: '11px', borderRadius: '5px' }} />
          </div>
        </div>
      ))}
    </div>
  );
}
