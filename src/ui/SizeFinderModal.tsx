import { useEffect, useId, useState } from 'react';
import {
  DEFAULT_RING_DIAMETER_MM,
  DEFAULT_WRIST_WIDTH_MM,
  estimateWristCircumferenceMm,
  findClosestRingSize,
  RING_SIZE_CHART,
  STANDARD_CREDIT_CARD_WIDTH_MM,
} from '../tracking';

export type SizerMode = 'ring' | 'wrist';

export interface SizeFinderModalProps {
  open: boolean;
  mode: SizerMode;
  ringDiameterMm: number;
  wristWidthMm: number;
  onApplyRingDiameter: (diameterMm: number) => void;
  onApplyWristWidth: (wristWidthMm: number) => void;
  onClose: () => void;
}

const DEFAULT_PX_PER_MM = 3.78;

export function SizeFinderModal({
  open,
  mode,
  ringDiameterMm,
  wristWidthMm,
  onApplyRingDiameter,
  onApplyWristWidth,
  onClose,
}: SizeFinderModalProps) {
  const titleId = useId();
  const dpiSliderId = useId();
  const measureSliderId = useId();

  const [handSide, setHandSide] = useState<'Left' | 'Right'>('Left');
  const [pxPerMm, setPxPerMm] = useState(DEFAULT_PX_PER_MM);
  const [draftRingMm, setDraftRingMm] = useState(ringDiameterMm);
  const [draftWristMm, setDraftWristMm] = useState(wristWidthMm);
  const [showChart, setShowChart] = useState(false);

  useEffect(() => {
    setDraftRingMm(ringDiameterMm);
  }, [ringDiameterMm, open]);

  useEffect(() => {
    setDraftWristMm(wristWidthMm);
  }, [wristWidthMm, open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  const closestRing = findClosestRingSize(draftRingMm);
  const wristCircumferenceMm = estimateWristCircumferenceMm(draftWristMm);
  const caliperPx =
    mode === 'ring' ? Math.round(draftRingMm * pxPerMm) : Math.round(draftWristMm * pxPerMm);
  const cardPreviewWidthPx = Math.round(STANDARD_CREDIT_CARD_WIDTH_MM * pxPerMm);

  const adjustMeasure = (delta: number) => {
    if (mode === 'ring') {
      setDraftRingMm((prev) => Math.min(22.5, Math.max(14.5, Number((prev + delta).toFixed(1)))));
    } else {
      setDraftWristMm((prev) => Math.min(76, Math.max(38, Math.round(prev + delta))));
    }
  };

  const handleApply = () => {
    if (mode === 'ring') {
      onApplyRingDiameter(draftRingMm);
    } else {
      onApplyWristWidth(draftWristMm);
    }
    onClose();
  };

  const handleResetDefault = () => {
    if (mode === 'ring') {
      setDraftRingMm(DEFAULT_RING_DIAMETER_MM);
    } else {
      setDraftWristMm(DEFAULT_WRIST_WIDTH_MM);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <section
        className="sizer-dialog panel-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="sizer-header">
          <div>
            <h2 id={titleId}>
              {mode === 'ring' ? 'Interactive Ring Sizer' : 'Interactive Wrist Sizer'}
            </h2>
            <p className="field-label">
              {mode === 'ring'
                ? 'Match the caliper guides to your finger width to calibrate AR fit & find your size.'
                : 'Align parallel wrist guides to your forearm breadth to calibrate watch & bracelet proportions.'}
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-compact" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="sizer-controls-row">
          <div className="preset-group" role="group" aria-label="Measured hand side">
            {(['Left', 'Right'] as const).map((side) => (
              <button
                key={side}
                type="button"
                className="preset-pill"
                aria-pressed={handSide === side}
                onClick={() => {
                  setHandSide(side);
                }}
              >
                {side} Hand
              </button>
            ))}
          </div>

          <div className="sizer-stepper" role="group" aria-label="Caliper step controls">
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              aria-label={mode === 'ring' ? 'Decrease finger diameter' : 'Decrease wrist width'}
              onClick={() => {
                adjustMeasure(mode === 'ring' ? -0.5 : -1);
              }}
            >
              −
            </button>
            <strong className="sizer-readout">
              {mode === 'ring'
                ? `${draftRingMm.toFixed(1)} mm`
                : `${String(draftWristMm)} mm (${String(wristCircumferenceMm)} mm circ.)`}
            </strong>
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              aria-label={mode === 'ring' ? 'Increase finger diameter' : 'Increase wrist width'}
              onClick={() => {
                adjustMeasure(mode === 'ring' ? 0.5 : 1);
              }}
            >
              +
            </button>
          </div>
        </div>

        <div className="caliper-stage" aria-label={`${handSide} hand ${mode} caliper guide`}>
          {mode === 'ring' ? (
            <div className="caliper-finger-band" style={{ inlineSize: `${String(caliperPx)}px` }}>
              <span className="caliper-line caliper-line--fixed" aria-hidden="true" />
              <span className="caliper-label">{draftRingMm.toFixed(1)} mm</span>
              <span className="caliper-line caliper-line--movable" aria-hidden="true" />
            </div>
          ) : (
            <div className="caliper-wrist-band" style={{ blockSize: `${String(caliperPx)}px` }}>
              <span className="caliper-wrist-rule caliper-wrist-rule--top" aria-hidden="true" />
              <span className="caliper-label">{String(draftWristMm)} mm</span>
              <span className="caliper-wrist-rule caliper-wrist-rule--bottom" aria-hidden="true" />
            </div>
          )}
        </div>

        <div className="range-field">
          <div className="range-header">
            <label htmlFor={measureSliderId} className="field-label">
              {mode === 'ring' ? 'Finger inner diameter (mm)' : 'Dorsal wrist width (mm)'}
            </label>
            <span className="field-label">
              {mode === 'ring'
                ? `US ${closestRing.us} · UK ${closestRing.uk} · EU ${String(closestRing.eu)} · JP ${String(closestRing.jp)}`
                : `Approx. wrist ${String(wristCircumferenceMm)} mm`}
            </span>
          </div>
          <input
            id={measureSliderId}
            className="range-input"
            type="range"
            min={mode === 'ring' ? 14.5 : 38}
            max={mode === 'ring' ? 22.5 : 76}
            step={mode === 'ring' ? 0.1 : 1}
            value={mode === 'ring' ? draftRingMm : draftWristMm}
            onChange={(event) => {
              const val = Number(event.target.value);
              if (mode === 'ring') {
                setDraftRingMm(val);
              } else {
                setDraftWristMm(val);
              }
            }}
          />
        </div>

        <div className="range-field">
          <div className="range-header">
            <label htmlFor={dpiSliderId} className="field-label">
              Screen scale calibration (match an 85.6 mm card edge)
            </label>
            <span className="field-label">{pxPerMm.toFixed(2)} px/mm</span>
          </div>
          <input
            id={dpiSliderId}
            className="range-input"
            type="range"
            min={2.4}
            max={6.5}
            step={0.05}
            value={pxPerMm}
            onChange={(event) => {
              setPxPerMm(Number(event.target.value));
            }}
          />
          <div className="card-ref-bar" style={{ inlineSize: `${String(cardPreviewWidthPx)}px` }}>
            <span>85.6 mm standard card reference</span>
          </div>
        </div>

        {mode === 'ring' && (
          <div className="panel-section">
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              aria-expanded={showChart}
              onClick={() => {
                setShowChart((prev) => !prev);
              }}
            >
              {showChart ? 'Hide Ring Size Chart' : 'Show International Ring Size Chart'}
            </button>

            {showChart && (
              <div className="size-chart-scroll">
                <table className="size-chart-table">
                  <thead>
                    <tr>
                      <th>US / CA</th>
                      <th>UK / AU</th>
                      <th>EU / ISO</th>
                      <th>JP</th>
                      <th>Diameter (mm)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {RING_SIZE_CHART.map((row) => (
                      <tr
                        key={row.us}
                        className={row.us === closestRing.us ? 'size-chart-row--active' : ''}
                      >
                        <td>{row.us}</td>
                        <td>{row.uk}</td>
                        <td>{row.eu}</td>
                        <td>{row.jp}</td>
                        <td>{row.diameterMm.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="sizer-footer">
          <button type="button" className="btn btn-secondary" onClick={handleResetDefault}>
            Reset Default
          </button>
          <button type="button" className="btn btn-primary" onClick={handleApply}>
            Apply Calibration to Try-On
          </button>
        </div>
      </section>
    </div>
  );
}
