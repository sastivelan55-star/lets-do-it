import React, { useState, useEffect, useRef } from 'react';
import {
  CheckCircle2,
  ListTree,
  FileText,
  FolderOpen,
  Lightbulb,
  AlertCircle,
  Send,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { useApp } from '../../context/AppContext';
import { today } from '../../utils/dates';
import { nanoid } from '../../utils/nanoid';
import type { LifeArea, TaskPriority, ProjectStatus, Project } from '../../types';

export type QuickCaptureType = 'task' | 'note' | 'project' | 'idea';

interface QuickCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialType?: QuickCaptureType;
  onSuccessNavigate?: (destination: string) => void;
}

export default function QuickCaptureModal({
  isOpen,
  onClose,
  initialType = 'task',
  onSuccessNavigate,
}: QuickCaptureModalProps) {
  const { customLifeAreas, addTask, addNote, updateProject } = useApp();
  const availableAreas = customLifeAreas.filter((a) => a.isEnabled !== false);
  const defaultArea = (availableAreas[0]?.id as LifeArea) || 'technical';

  const [activeType, setActiveType] = useState<QuickCaptureType>(initialType);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Form states
  const [taskTitle, setTaskTitle] = useState('');
  const [taskArea, setTaskArea] = useState<LifeArea>(defaultArea);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskDueDate, setTaskDueDate] = useState(today());
  const [taskEstMinutes, setTaskEstMinutes] = useState('30');

  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('General');

  const [projectName, setProjectName] = useState('');
  const [projectDesc, setProjectDesc] = useState('');
  const [projectPriority, setProjectPriority] = useState<TaskPriority>('high');

  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaNotes, setIdeaNotes] = useState('');

  const taskInputRef = useRef<HTMLInputElement>(null);
  const noteInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const ideaInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const focusTarget = () => {
      const target =
        activeType === 'task'
          ? taskInputRef.current
          : activeType === 'note'
          ? noteInputRef.current
          : activeType === 'project'
          ? projectInputRef.current
          : ideaInputRef.current;
      target?.focus();
    };
    const rafId = requestAnimationFrame(focusTarget);
    const timerId = window.setTimeout(focusTarget, 40);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [isOpen, activeType]);

  if (!isOpen) return null;

  const resetForm = () => {
    setTaskTitle('');
    setNoteTitle('');
    setNoteContent('');
    setProjectName('');
    setProjectDesc('');
    setIdeaTitle('');
    setIdeaNotes('');
    setErrorMessage(null);
  };

  const handleTaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) {
      setErrorMessage('Please enter a task title.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const minutesNum = taskEstMinutes ? parseInt(taskEstMinutes, 10) : undefined;
      await addTask({
        title: taskTitle.trim(),
        lifeArea: taskArea,
        priority: taskPriority,
        dueDate: taskDueDate || today(),
        status: 'not-started',
        estimatedMinutes: !isNaN(minutesNum as number) && (minutesNum as number) >= 0 ? minutesNum : undefined,
        orderIndex: 0,
        parentId: null,
      });
      setSuccessBanner('Task captured successfully!');
      setTimeout(() => {
        resetForm();
        onClose();
        onSuccessNavigate?.('tasks');
      }, 700);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to capture task.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim()) {
      setErrorMessage('Please enter a note title.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await addNote({
        title: noteTitle.trim(),
        content: noteContent.trim(),
        category: noteCategory.trim() || 'General',
        isPinned: false,
      });
      setSuccessBanner('Note saved to Knowledge repository!');
      setTimeout(() => {
        resetForm();
        onClose();
        onSuccessNavigate?.('knowledge');
      }, 700);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectName.trim()) {
      setErrorMessage('Please enter a project name.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const newProj: Project = {
        id: nanoid(),
        name: projectName.trim(),
        description: projectDesc.trim(),
        status: 'planned' as ProjectStatus,
        priority: projectPriority,
        startDate: today(),
        goals: [],
        tasks: [],
        milestones: [],
        technologies: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await updateProject(newProj);
      setSuccessBanner('Project initialized in Portfolio!');
      setTimeout(() => {
        resetForm();
        onClose();
        onSuccessNavigate?.('journey');
      }, 700);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaTitle.trim()) {
      setErrorMessage('Please enter an idea title.');
      return;
    }
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      await addNote({
        title: ideaTitle.trim(),
        content: ideaNotes.trim(),
        category: 'Projects & Ideas',
        isPinned: false,
      });
      setSuccessBanner('Idea captured into Projects & Ideas!');
      setTimeout(() => {
        resetForm();
        onClose();
        onSuccessNavigate?.('knowledge');
      }, 700);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to capture idea.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Universal Quick Capture" maxWidth="560px">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
        {/* Type Selector Tabs */}
        <div className="section-tabs" role="tablist" aria-label="Capture type">
          {[
            { id: 'task', label: 'Task', icon: <ListTree size={14} /> },
            { id: 'note', label: 'Note', icon: <FileText size={14} /> },
            { id: 'project', label: 'Project', icon: <FolderOpen size={14} /> },
            { id: 'idea', label: 'Idea', icon: <Lightbulb size={14} /> },
          ].map((item) => {
            const isTabActive = activeType === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isTabActive}
                className={`section-tab${isTabActive ? ' active' : ''}`}
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={() => {
                  setActiveType(item.id as QuickCaptureType);
                  setErrorMessage(null);
                }}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Error message */}
        {errorMessage && (
          <div role="alert" className="alert alert-error">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Success toast */}
        {successBanner && (
          <div role="status" className="alert alert-success">
            <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{successBanner}</span>
          </div>
        )}

        {/* Form: Task */}
        {activeType === 'task' && (
          <form onSubmit={handleTaskSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div>
              <label htmlFor="qc-task-title">Task Title *</label>
              <input
                id="qc-task-title"
                ref={taskInputRef}
                type="text"
                className="input"
                placeholder="What action needs to be executed?"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                autoFocus
                data-autofocus
                required
              />
            </div>

            <div className="form-grid-2">
              <div>
                <label htmlFor="qc-task-area">Life Area</label>
                <select
                  id="qc-task-area"
                  className="input select"
                  value={taskArea}
                  onChange={(e) => setTaskArea(e.target.value as LifeArea)}
                >
                  {availableAreas.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.icon} {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="qc-task-priority">Priority</label>
                <select
                  id="qc-task-priority"
                  className="input select"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
                >
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>

            <div className="form-grid-2">
              <div>
                <label htmlFor="qc-task-due">Due Date</label>
                <input
                  id="qc-task-due"
                  type="date"
                  className="input"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="qc-task-est">Est. Minutes</label>
                <input
                  id="qc-task-est"
                  type="number"
                  className="input"
                  placeholder="30"
                  min="0"
                  value={taskEstMinutes}
                  onChange={(e) => setTaskEstMinutes(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                <Send size={14} /> {isSubmitting ? 'Saving…' : 'Capture Task'}
              </button>
            </div>
          </form>
        )}

        {/* Form: Note */}
        {activeType === 'note' && (
          <form onSubmit={handleNoteSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div>
              <label htmlFor="qc-note-title">Note Title *</label>
              <input
                id="qc-note-title"
                ref={noteInputRef}
                type="text"
                className="input"
                placeholder="Title or summary of insight…"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                autoFocus
                data-autofocus
                required
              />
            </div>

            <div>
              <label htmlFor="qc-note-category">Category</label>
              <select
                id="qc-note-category"
                className="input select"
                value={noteCategory}
                onChange={(e) => setNoteCategory(e.target.value)}
              >
                <option value="General">General Personal</option>
                <option value="Technical & DSA">Technical & DSA</option>
                <option value="System Design">System Design</option>
                <option value="Career & Interview">Career & Interview</option>
                <option value="Personal Reflection">Personal Reflection</option>
                <option value="Projects & Ideas">Projects & Ideas</option>
              </select>
            </div>

            <div>
              <label htmlFor="qc-note-content">Content & Takeaways</label>
              <textarea
                id="qc-note-content"
                className="input"
                rows={4}
                placeholder="Write your notes, code snippets, or thoughts…"
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                <Send size={14} /> {isSubmitting ? 'Saving…' : 'Save Note'}
              </button>
            </div>
          </form>
        )}

        {/* Form: Project */}
        {activeType === 'project' && (
          <form onSubmit={handleProjectSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div>
              <label htmlFor="qc-proj-name">Project Name *</label>
              <input
                id="qc-proj-name"
                ref={projectInputRef}
                type="text"
                className="input"
                placeholder="e.g. Life OS Web Platform, AI Compiler…"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                autoFocus
                data-autofocus
                required
              />
            </div>

            <div>
              <label htmlFor="qc-proj-priority">Priority</label>
              <select
                id="qc-proj-priority"
                className="input select"
                value={projectPriority}
                onChange={(e) => setProjectPriority(e.target.value as TaskPriority)}
              >
                <option value="critical">Critical Priority</option>
                <option value="high">High Priority</option>
                <option value="medium">Medium Priority</option>
                <option value="low">Low Priority</option>
              </select>
            </div>

            <div>
              <label htmlFor="qc-proj-desc">Description & Vision</label>
              <textarea
                id="qc-proj-desc"
                className="input"
                rows={3}
                placeholder="High-level goal, architectural objectives, and deliverables…"
                value={projectDesc}
                onChange={(e) => setProjectDesc(e.target.value)}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                <Send size={14} /> {isSubmitting ? 'Saving…' : 'Initialize Project'}
              </button>
            </div>
          </form>
        )}

        {/* Form: Idea */}
        {activeType === 'idea' && (
          <form onSubmit={handleIdeaSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <div>
              <label htmlFor="qc-idea-title">Idea Concept *</label>
              <input
                id="qc-idea-title"
                ref={ideaInputRef}
                type="text"
                className="input"
                placeholder="What sparks your curiosity?"
                value={ideaTitle}
                onChange={(e) => setIdeaTitle(e.target.value)}
                autoFocus
                data-autofocus
                required
              />
            </div>

            <div>
              <label htmlFor="qc-idea-notes">Notes & Potential Angles</label>
              <textarea
                id="qc-idea-notes"
                className="input"
                rows={4}
                placeholder="Quick brain dump, references, links, or follow-up thoughts…"
                value={ideaNotes}
                onChange={(e) => setIdeaNotes(e.target.value)}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)', marginTop: 'var(--space-2)' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
                <Send size={14} /> {isSubmitting ? 'Saving…' : 'Capture Idea'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
