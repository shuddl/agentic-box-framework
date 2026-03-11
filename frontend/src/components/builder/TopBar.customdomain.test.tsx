import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

vi.mock('@/lib/api', async (importOriginal) => {
  const orig = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...orig,
    getCustomDomain: vi.fn(),
    getSecretStatus: vi.fn().mockResolvedValue({ secrets: [] }),
    publishProject: vi.fn(),
    rollbackVersion: vi.fn(),
  };
});

vi.mock('@/store', () => ({
  useStore: vi.fn(),
}));

vi.mock('@clerk/clerk-react', () => ({
  SignInButton: () => null,
  SignedIn: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SignedOut: () => null,
  UserButton: () => null,
}));

vi.mock('@features/collaboration/frontend', () => ({
  CollaborationModal: () => null,
}));
vi.mock('@features/email/frontend/EmailSettings', () => ({ default: () => null }));
vi.mock('./ShareModal', () => ({ default: () => null }));

import { useStore } from '@/store';
import { getCustomDomain } from '@/lib/api';
import TopBar from './TopBar';

const mockUseStore = useStore as unknown as ReturnType<typeof vi.fn>;
const mockGetCustomDomain = getCustomDomain as ReturnType<typeof vi.fn>;

function makeStoreSel(overrides: Record<string, unknown> = {}) {
  const base = {
    selectedProjectId: 'task-1',
    setSelectedProject: vi.fn(),
    previewMode: 'preview' as const,
    setPreviewMode: vi.fn(),
    previewUrl: 'https://preview.box.j--a.net/abc/',
    activeModule: 'default',
    setActiveModule: vi.fn(),
    buildVersion: null,
    setBuildVersion: vi.fn(),
    mobilePane: 'chat',
    setMobilePane: vi.fn(),
    projects: [{ id: 'task-1', title: 'My App', status: 'completed', previewUrl: null, goalType: 'build' }],
    updateProject: vi.fn(),
    ...overrides,
  };
  return (sel: (s: typeof base) => unknown) => sel(base);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('TopBar custom domain display', () => {
  it('shows the verified custom domain in the URL area', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: 'app.example.com',
      status: 'verified',
      dnsInstructions: [],
      verifiedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    await waitFor(() => {
      expect(screen.getByText('app.example.com')).toBeDefined();
    });
  });

  it('shows pending indicator when domain is pending verification', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    await waitFor(() => {
      expect(screen.getByText(/app\.example\.com/i)).toBeDefined();
      expect(screen.getByText(/pending/i)).toBeDefined();
    });
  });

  it('does not show pending badge when no custom domain is set', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: null,
      status: null,
      dnsInstructions: [],
      verifiedAt: null,
      createdAt: null,
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    await waitFor(() => {
      expect(screen.queryByText(/pending/i)).toBeNull();
    });
  });
});
