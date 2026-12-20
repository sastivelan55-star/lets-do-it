import { X, Keyboard } from 'lucide-react';
import { SLASH_COMMANDS } from '../../utils/commandPalette';

export interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUT_CHORDS = [
  { keys: 'Ctrl + K / ⌘K', desc: 'Open Command & Search Palette' },
  { keys: 'Ctrl + B / ⌘B', desc: 'Expand / Collapse Sidebar Rail' },
  { keys: 'g then h', desc: 'Navigate to Home Dashboard' },
  { keys: 'g then t', desc: 'Navigate to Tasks' },
  { keys: 'g then n', desc: 'Navigate to News' },
  { keys: 'g then v', desc: 'Navigate to Digital Vault' },
  { keys: 'g then p', desc: 'Navigate to Projects' },
  { keys: 'g then r', desc: 'Navigate to Roadmap' },
  { keys: '?', desc: 'Toggle Keyboard Shortcuts Cheatsheet' },
  { keys: 'Esc', desc: 'Close active modal or Focus overlay' },
];

export default function KeyboardShortcutsModal({ isOpen, onClose }: KeyboardShortcutsModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Cheatsheet"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(2, 6, 23, 0.72)',
        backdropFilter: 'blur(6px)',
        padding: '16px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(560px, 100%)',
          maxHeight: '85vh',
          overflowY: 'auto',
          borderRadius: '18px',
          background: 'var(--bg-card, #0f172a)',
          border: '1px solid var(--border, rgba(255,255,255,0.12))',
          padding: '20px',
          boxShadow: '0 24px 56px rgba(0,0,0,0.5)',
          color: 'var(--text-primary, #f8fafc)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '0.95rem' }}>
            <Keyboard size={16} style={{ color: 'var(--accent)' }} />
            <span>Keyboard Shortcuts &amp; Slash Commands</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keyboard Shortcuts"
            style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>
          Navigation &amp; Global Chords
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '16px' }}>
          {SHORTCUT_CHORDS.map((item) => (
            <div
              key={item.keys}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '7px 10px',
                borderRadius: '10px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
              }}
            >
              <span>{item.desc}</span>
              <kbd
                style={{
                  fontFamily: 'monospace',
                  fontSize: '0.72rem',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  border: '1px solid var(--accent-border)',
                  fontWeight: 700,
                }}
              >
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>

        <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase' }}>
          Ctrl+K Slash Commands
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {SLASH_COMMANDS.map((cmd) => (
            <div
              key={cmd.type}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
                padding: '7px 10px',
                borderRadius: '10px',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                fontSize: '0.8rem',
              }}
            >
              <span>{cmd.description}</span>
              <code style={{ fontSize: '0.74rem', color: '#38bdf8', fontWeight: 600 }}>{cmd.usage}</code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
