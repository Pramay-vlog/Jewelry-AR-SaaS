import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

describe('Usability & Accessibility Compliance', () => {
  beforeEach(() => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockResolvedValue([]),
      },
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses semantic landmarks, single h1, accessible control names, and live status region', () => {
    const { container } = render(<App />);

    expect(container.querySelectorAll('header')).toHaveLength(1);
    expect(container.querySelectorAll('nav')).toHaveLength(1);
    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(container.querySelectorAll('footer')).toHaveLength(1);

    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);

    // Logical heading progression without skipping from h1 to h4
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(2);
    expect(container.querySelectorAll('h4, h5, h6')).toHaveLength(0);

    // All buttons have accessible names
    const buttons = screen.getAllByRole('button');
    for (const btn of buttons) {
      expect(btn.textContent.trim() || btn.getAttribute('aria-label')).toBeTruthy();
    }

    // Active navigation button declares aria-current="page"
    expect(screen.getByRole('button', { name: 'Ring Try-On' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('button', { name: 'Asset QA' })).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('button', { name: 'Merchant Portal' })).not.toHaveAttribute(
      'aria-current',
    );

    // Labeled controls exist
    expect(screen.getByLabelText('Product style')).toBeInTheDocument();
    expect(screen.getByLabelText('Target finger')).toBeInTheDocument();
    expect(screen.getByLabelText('Lighting')).toBeInTheDocument();
    expect(screen.getByLabelText('Size fit scale')).toBeInTheDocument();
    expect(screen.getByLabelText('Axial anchor offset')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});
