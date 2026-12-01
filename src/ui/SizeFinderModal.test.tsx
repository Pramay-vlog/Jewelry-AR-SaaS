import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SizeFinderModal } from './SizeFinderModal';

describe('SizeFinderModal', () => {
  afterEach(() => {
    cleanup();
  });

  it('calibrates ring diameter in mm, converts international sizes, and applies selection', async () => {
    const user = userEvent.setup();
    const onApplyRingDiameter = vi.fn();
    const onClose = vi.fn();

    render(
      <SizeFinderModal
        open={true}
        mode="ring"
        ringDiameterMm={17.3}
        wristWidthMm={52}
        onApplyRingDiameter={onApplyRingDiameter}
        onApplyWristWidth={vi.fn()}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Interactive Ring Sizer' })).toBeInTheDocument();
    expect(screen.getByText(/US 7 · UK N½ · EU 54/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Increase finger diameter' }));
    expect(screen.getAllByText('17.8 mm').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: 'Show International Ring Size Chart' }));
    expect(screen.getByRole('table')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Apply Calibration to Try-On' }));
    expect(onApplyRingDiameter).toHaveBeenCalledWith(17.8);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calibrates wrist width in mm with circumference estimate', async () => {
    const user = userEvent.setup();
    const onApplyWristWidth = vi.fn();
    const onClose = vi.fn();

    render(
      <SizeFinderModal
        open={true}
        mode="wrist"
        ringDiameterMm={17.3}
        wristWidthMm={52}
        onApplyRingDiameter={vi.fn()}
        onApplyWristWidth={onApplyWristWidth}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Interactive Wrist Sizer' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Decrease wrist width' }));
    await user.click(screen.getByRole('button', { name: 'Apply Calibration to Try-On' }));

    expect(onApplyWristWidth).toHaveBeenCalledWith(51);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
