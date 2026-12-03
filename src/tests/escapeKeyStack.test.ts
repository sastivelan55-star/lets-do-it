import { describe, it, expect, vi } from 'vitest';
import {
  registerEscapeHandler,
  handleGlobalEscapeEvent,
  getActiveEscapeDepth,
} from '../hooks/useEscapeKey';

describe('Global Escape Key LIFO Stack', () => {
  it('closes only the topmost open modal/popover/drawer per Escape press', () => {
    const closeParentDrawer = vi.fn();
    const closeChildPopover = vi.fn();

    const unsubParent = registerEscapeHandler(closeParentDrawer);
    const unsubChild = registerEscapeHandler(closeChildPopover);
    expect(getActiveEscapeDepth()).toBe(2);

    const handledFirst = handleGlobalEscapeEvent({
      key: 'Escape',
      defaultPrevented: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });
    expect(handledFirst).toBe(true);
    expect(closeChildPopover).toHaveBeenCalledTimes(1);
    expect(closeParentDrawer).not.toHaveBeenCalled();

    unsubChild();
    expect(getActiveEscapeDepth()).toBe(1);

    const handledSecond = handleGlobalEscapeEvent({
      key: 'Escape',
      defaultPrevented: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    });
    expect(handledSecond).toBe(true);
    expect(closeParentDrawer).toHaveBeenCalledTimes(1);

    unsubParent();
    expect(getActiveEscapeDepth()).toBe(0);
  });

  it('ignores non-Escape keys and already-defaultPrevented Escape events', () => {
    const onClose = vi.fn();
    const unsub = registerEscapeHandler(onClose);

    expect(
      handleGlobalEscapeEvent({
        key: 'Enter',
        defaultPrevented: false,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      })
    ).toBe(false);

    expect(
      handleGlobalEscapeEvent({
        key: 'Escape',
        defaultPrevented: true,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      })
    ).toBe(false);

    expect(onClose).not.toHaveBeenCalled();
    unsub();
  });
});
