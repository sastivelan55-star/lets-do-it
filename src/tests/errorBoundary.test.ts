import { describe, it, expect } from 'vitest';
import { ErrorBoundary } from '../components/common/ErrorBoundary';

describe('Global ErrorBoundary Recovery Component', () => {
  it('captures thrown runtime Error via getDerivedStateFromError', () => {
    const boom = new Error('Unexpected widget crash');
    const state = ErrorBoundary.getDerivedStateFromError(boom);
    expect(state.error).toBe(boom);
    expect(state.error?.message).toBe('Unexpected widget crash');
  });

  it('clears captured error cleanly via getDerivedStateFromProps when resetKey changes', () => {
    const updated = ErrorBoundary.getDerivedStateFromProps(
      { resetKey: 'tasks', children: null },
      { error: new Error('Boom on home'), lastResetKey: 'home' }
    );
    expect(updated).toEqual({ error: null, lastResetKey: 'tasks' });

    const unchanged = ErrorBoundary.getDerivedStateFromProps(
      { resetKey: 'tasks', children: null },
      { error: new Error('Still tasks'), lastResetKey: 'tasks' }
    );
    expect(unchanged).toBeNull();
  });
});
