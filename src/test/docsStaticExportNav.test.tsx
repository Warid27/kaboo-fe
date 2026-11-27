import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { HomeScreen } from '@/components/home/HomeScreen';
import { DocsLayout } from '@/components/docs/DocsLayout';

// Static export (`output: 'export'`, see next.config.ts) has no server to
// serve RSC payloads on demand. next/link prefetches
// `/docs/__next.docs.__PAGE__.txt`, which 404s — the real file is
// `out/docs/__next.docs/__PAGE__.txt`. Native anchors load the prerendered
// `out/docs.html` / `out/index.html` via full page navigation instead.
vi.mock('next/link', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/gameApi', () => ({
  gameApi: { listRooms: vi.fn(async () => []), getMe: vi.fn(async () => null), getProfile: vi.fn(async () => null) },
}));

vi.mock('@/hooks/useProfile', () => ({
  useProfile: () => ({ profile: null, isLoading: false, error: null, status: 'logged_out' }),
}));

afterEach(() => {
  cleanup();
});

describe('static-export Docs navigation', () => {
  it('HomeScreen Docs link is a native anchor to /docs (no RSC prefetch)', () => {
    render(<HomeScreen />);
    const docs = screen.getByRole('link', { name: 'Docs' });
    expect(docs.tagName).toBe('A');
    expect(docs.getAttribute('href')).toBe('/docs');
    // Appearance preserved (was on next/link; must not be dropped)
    expect(docs.className).toContain('font-body');
    expect(docs.className).toContain('text-primary/70');
    expect(docs.className).toContain('underline-offset-2');
    expect(docs.className).toContain('hover:text-primary');
    expect(docs.className).toContain('hover:underline');
  });

  it('DocsLayout Back link is a native anchor to / (no RSC prefetch)', () => {
    render(<DocsLayout />);
    const back = screen.getByRole('link', { name: /back/i });
    expect(back.tagName).toBe('A');
    expect(back.getAttribute('href')).toBe('/');
    expect(back.className).toContain('flex');
    expect(back.className).toContain('items-center');
    expect(back.className).toContain('hover:bg-muted');
    expect(back.className).toContain('hover:text-foreground');
    // Accessible name still resolves to "Back"
    expect(back.textContent).toContain('Back');
  });
});
