import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from './store';

describe('store — project switching resets activeModule', () => {
  beforeEach(() => {
    useStore.setState({
      selectedProjectId: null,
      activeModule: 'default',
    });
  });

  it('resets activeModule to default when switching to a different project', () => {
    useStore.setState({ activeModule: 'pitch_deck', selectedProjectId: 'proj-a' });
    expect(useStore.getState().activeModule).toBe('pitch_deck');

    useStore.getState().setSelectedProject('proj-b');

    expect(useStore.getState().activeModule).toBe('default');
    expect(useStore.getState().selectedProjectId).toBe('proj-b');
  });

  it('preserves activeModule when re-selecting the same project', () => {
    useStore.setState({ activeModule: 'pitch_deck', selectedProjectId: 'proj-a' });

    useStore.getState().setSelectedProject('proj-a');

    expect(useStore.getState().activeModule).toBe('pitch_deck');
  });
});
