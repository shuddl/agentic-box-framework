import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ShareModal from './ShareModal';

vi.mock('@/lib/api', () => ({
  createShareLink: vi.fn().mockResolvedValue({ shareUrl: 'https://share.box.spencers.app/test-token' }),
  exportProject: vi.fn().mockResolvedValue({ files: [] }),
  exportProjectZip: vi.fn().mockResolvedValue({ downloadUrl: 'https://r2.example.com/export.zip' }),
}));

afterEach(cleanup);

describe('ShareModal — build goalType support', () => {
  it('renders the modal for build module without TypeScript error', () => {
    render(
      <ShareModal
        taskId="task-abc"
        module="build"
        onClose={vi.fn()}
        onPublished={vi.fn()}
      />
    );
    expect(screen.getByText(/publish share link/i)).toBeDefined();
  });

  it('shows Agency Delivery section for build module', () => {
    render(
      <ShareModal
        taskId="task-abc"
        module="build"
        onClose={vi.fn()}
        onPublished={vi.fn()}
      />
    );
    expect(screen.getByText(/agency delivery/i)).toBeDefined();
  });

  it('shows Publish button', () => {
    render(
      <ShareModal
        taskId="task-abc"
        module="build"
        onClose={vi.fn()}
        onPublished={vi.fn()}
      />
    );
    expect(screen.getByText('Publish')).toBeDefined();
  });

  it('renders for existing module types without regression', () => {
    render(
      <ShareModal
        taskId="task-xyz"
        module="operate"
        onClose={vi.fn()}
        onPublished={vi.fn()}
      />
    );
    expect(screen.getByText(/publish share link/i)).toBeDefined();
  });
});

describe('ShareModal — zip export', () => {
  it('shows "Download Source Files" button in Agency Delivery section', () => {
    render(
      <ShareModal taskId="task-abc" module="build" onClose={vi.fn()} onPublished={vi.fn()} />
    );
    expect(screen.getByText(/download source files/i)).toBeDefined();
  });
});
