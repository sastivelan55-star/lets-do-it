import { useState } from 'react';
import { useApp } from '../context/AppContext';
import ProgressRing from '../components/ui/ProgressRing';
import { Code2, Plus, Check, CheckCircle2, Trash2, Edit3, Clock, Sparkles, FileText } from 'lucide-react';
import { today } from '../utils/dates';
import TaskForm from '../components/tasks/TaskForm';
import EmptyStateCard from '../components/common/EmptyStateCard';
import Modal from '../components/ui/Modal';
import type { Task } from '../types';

export default function TechnicalPage() {
  const { tasks, addTask, completeTask, removeTask, updateTask } = useApp();
  const [addedTasks, setAddedTasks] = useState<Record<string, boolean>>({});
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const techTasks = tasks.filter((t) => t.lifeArea === 'technical' && !t.parentId);
  const completedTech = techTasks.filter((t) => t.status === 'completed').length;
  const techCompletionRate = techTasks.length ? Math.round((completedTech / techTasks.length) * 100) : 0;

  const handleAddDailyTask = async (title: string, defaultMinutes: number) => {
    await addTask({
      title,
      lifeArea: 'technical',
      dueDate: today(),
      priority: 'high',
      status: 'not-started',
      estimatedMinutes: defaultMinutes,
    });
    setAddedTasks((prev) => ({ ...prev, [title]: true }));
    setTimeout(() => {
      setAddedTasks((prev) => ({ ...prev, [title]: false }));
    }, 2500);
  };

  const ONGOING_TASKS = [
    { icon: '🧩', title: 'LeetCode / DSA Practice', sub: '2+ hrs/day · solve problems, review patterns', mins: 120 },
    { icon: '🐙', title: 'GitHub Commits & Push', sub: 'Push code daily · consistent commits', mins: 30 },
    { icon: '☕', title: 'Java & Spring Revision', sub: 'Spaced repetition of core concepts', mins: 45 },
    { icon: '⭐', title: 'STAR Technical Story', sub: 'Document bugs fixed, challenges & architecture', mins: 30 },
    { icon: '🔢', title: 'Aptitude & Logic Practice', sub: 'Problem solving 20–30 min/day', mins: 30 },
    { icon: '🤖', title: 'AI Tools & Systems Awareness', sub: 'Prompting, agents, APIs & models', mins: 45 },
    { icon: '📖', title: 'System Design Reading', sub: 'Architecture blogs, high-scale patterns', mins: 45 },
    { icon: '🧠', title: 'Mindset & Evening Reflection', sub: 'Review learning & prepare tomorrow', mins: 15 },
  ];

  return (
    <div className="page-container pb-safe">
      {/* Hero Progress Header */}
      <div
        className="card"
        style={{
          borderLeft: '3px solid var(--accent)',
          marginBottom: 'var(--space-6)',
          display: 'flex',
          gap: 'var(--space-6)',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        <ProgressRing value={techCompletionRate} size={90} strokeWidth={9} label={`${techCompletionRate}%`} sublabel="Done" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
            <Code2 size={20} style={{ color: 'var(--accent)' }} />
            <h1 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
              Technical Mastery
            </h1>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '0.75rem' }}>
            Core coding, algorithms, system design, and daily engineering practice.
          </p>
          <div className="tabular-nums" style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap' }}>
            <Stat label="Total Tech Tasks" value={String(techTasks.length)} color="var(--accent)" />
            <Stat label="Completed" value={String(completedTech)} color="var(--success)" />
            <Stat label="Remaining" value={String(techTasks.length - completedTech)} color="var(--warning)" />
          </div>
        </div>

        <button type="button" className="btn btn-primary" onClick={() => setShowAddModal(true)}>
          <Plus size={15} /> Add Tech Task
        </button>
      </div>

      {/* Actionable Learning Tasks */}
      <div className="card" style={{ marginBottom: 'var(--space-6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h2 style={{ fontSize: 'var(--text-base)', fontWeight: 700, margin: '0 0 2px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Code2 size={16} style={{ color: 'var(--accent)' }} /> Active Technical Tasks
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: 0 }}>
              Actionable tasks linked directly to your database.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddModal(true)}>
            <Plus size={13} /> New Task
          </button>
        </div>

        {techTasks.length === 0 ? (
          <EmptyStateCard
            compact
            icon={<Code2 size={20} />}
            message="No technical tasks yet. Add a custom task or pick one of the daily practice pillars below."
            actionLabel="Add Tech Task"
            onAction={() => setShowAddModal(true)}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {techTasks.map((t) => {
              const isDone = t.status === 'completed';
              return (
                <div
                  key={t.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-surface-2)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    fontSize: '0.85rem',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, minWidth: 200 }}>
                    <button
                      type="button"
                      onClick={() => completeTask(t.id)}
                      aria-label={isDone ? `Mark "${t.title}" incomplete` : `Complete "${t.title}"`}
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '4px',
                        border: `2px solid ${isDone ? 'var(--success)' : 'var(--border)'}`,
                        background: isDone ? 'var(--success)' : 'transparent',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {isDone && <CheckCircle2 size={11} color="white" />}
                    </button>
                    <div>
                      <span style={{ fontWeight: 600, color: isDone ? 'var(--text-muted)' : 'var(--text-primary)', textDecoration: isDone ? 'line-through' : 'none' }}>
                        {t.title}
                      </span>
                      {t.notes && (
                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '2px 0 0 0', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <FileText size={11} /> <span>{t.notes}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                    {t.estimatedMinutes && (
                      <span className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                        <Clock size={11} /> {t.estimatedMinutes}m
                      </span>
                    )}
                    <span className={`badge priority-${t.priority}`} style={{ fontSize: '0.68rem' }}>
                      {t.priority}
                    </span>
                    <button type="button" className="btn btn-ghost btn-icon btn-xs" onClick={() => setEditingTask(t)} aria-label={`Edit ${t.title}`}>
                      <Edit3 size={13} />
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon btn-xs" style={{ color: 'var(--danger)' }} onClick={() => removeTask(t.id)} aria-label={`Delete ${t.title}`}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Daily practice routines / ongoing habits */}
      <div className="card">
        <h2 style={{ fontSize: 'var(--text-base)', fontWeight: 700, marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Sparkles size={16} style={{ color: 'var(--accent)' }} /> Ongoing Daily Technical Practice
        </h2>
        <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
          One-click additions to today&apos;s schedule to maintain consistent momentum.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: '0.75rem' }}>
          {ONGOING_TASKS.map((item) => (
            <div
              key={item.title}
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                padding: '0.85rem',
                background: 'var(--bg-surface-2)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '0.35rem' }}>
                  <Code2 size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  <span className="badge tabular-nums">
                    <Clock size={10} /> {item.mins}m
                  </span>
                </div>
                <p style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>{item.title}</p>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.75rem', lineHeight: 1.35 }}>{item.sub}</p>
              </div>

              <button
                className={`btn btn-sm ${addedTasks[item.title] ? 'btn-primary' : 'btn-secondary'}`}
                style={{
                  fontSize: '0.72rem',
                  padding: '0.35rem 0.6rem',
                  width: '100%',
                  justifyContent: 'center',
                }}
                disabled={addedTasks[item.title]}
                onClick={() => handleAddDailyTask(item.title, item.mins)}
              >
                {addedTasks[item.title] ? (
                  <>
                    <Check size={12} /> Added to Today!
                  </>
                ) : (
                  <>
                    <Plus size={12} /> Add to Today
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Add Task Modal */}
      {showAddModal && (
        <Modal isOpen={true} onClose={() => setShowAddModal(false)} title="New Technical Task">
          <TaskForm
            initial={{ lifeArea: 'technical', dueDate: today() }}
            onSubmit={async (data) => {
              await addTask({ ...data, lifeArea: 'technical' });
              setShowAddModal(false);
            }}
            onCancel={() => setShowAddModal(false)}
          />
        </Modal>
      )}

      {/* Edit Task Modal */}
      {editingTask && (
        <Modal isOpen={true} onClose={() => setEditingTask(null)} title="Edit Task">
          <TaskForm
            initial={editingTask}
            onSubmit={async (data) => {
              await updateTask({ ...editingTask, ...data });
              setEditingTask(null);
            }}
            onCancel={() => setEditingTask(null)}
          />
        </Modal>
      )}
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div>
      <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: 0 }}>{label}</p>
      <p style={{ fontSize: '1.15rem', fontWeight: 800, color, margin: '2px 0 0 0' }}>{value}</p>
    </div>
  );
}
