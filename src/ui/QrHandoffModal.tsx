import { useEffect, useId, useMemo, useState } from 'react';
import type { JewelryCategory } from '../assets';
import type { MetalPresetId } from '../rendering';
import { buildTryOnShareUrl, type DeepLinkMode } from './deepLink';
import { encodeQrMatrix } from './qrCode';

export interface QrHandoffModalProps {
  open: boolean;
  productName: string;
  category: JewelryCategory;
  assetId: string;
  metalPreset: MetalPresetId;
  onClose: () => void;
}

const HANDOFF_TARGETS: Array<{ mode: DeepLinkMode; label: string }> = [
  { mode: 'vto', label: 'Mobile Live AR' },
  { mode: '3d', label: 'Mobile 3D Viewer' },
  { mode: 'sizer', label: 'Mobile Ring / Wrist Sizer' },
];

export function QrHandoffModal({
  open,
  productName,
  category,
  assetId,
  metalPreset,
  onClose,
}: QrHandoffModalProps) {
  const titleId = useId();
  const [targetMode, setTargetMode] = useState<DeepLinkMode>('vto');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [open, targetMode, assetId]);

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

  const shareUrl = useMemo(() => {
    const originHref =
      typeof window !== 'undefined' && window.location.href
        ? window.location.href
        : 'https://tryon.local/';
    return buildTryOnShareUrl(originHref, {
      category,
      assetId,
      mode: targetMode,
      metalPreset,
    });
  }, [assetId, category, metalPreset, targetMode]);

  const qrMatrix = useMemo(() => encodeQrMatrix(shareUrl), [shareUrl]);

  if (!open) {
    return null;
  }

  const moduleCount = qrMatrix.length;
  const quiet = 4;
  const viewSize = moduleCount + quiet * 2;
  const pathParts: string[] = [];
  for (let r = 0; r < moduleCount; r += 1) {
    const row = qrMatrix[r];
    if (!row) {
      continue;
    }
    for (let c = 0; c < moduleCount; c += 1) {
      if (row[c]) {
        pathParts.push(`M${String(c + quiet)},${String(r + quiet)}h1v1h-1z`);
      }
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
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
            <h2 id={titleId}>Continue on Mobile (QR)</h2>
            <p className="field-label">
              Scan with Safari on iOS or Chrome on Android to launch {productName}.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-compact" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="preset-group" role="group" aria-label="Mobile deep-link destination">
          {HANDOFF_TARGETS.map((entry) => (
            <button
              key={entry.mode}
              type="button"
              className="preset-pill"
              aria-pressed={targetMode === entry.mode}
              onClick={() => {
                setTargetMode(entry.mode);
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>

        <div className="qr-stage">
          <svg
            className="qr-svg"
            viewBox={`0 0 ${String(viewSize)} ${String(viewSize)}`}
            role="img"
            aria-label={`QR code for ${productName} mobile ${targetMode}`}
            shapeRendering="crispEdges"
          >
            <rect width={viewSize} height={viewSize} fill="#ffffff" />
            <path d={pathParts.join('')} fill="#0f172a" />
          </svg>
        </div>

        <div className="qr-url-row">
          <input
            type="text"
            readOnly
            className="select-input qr-url-input"
            aria-label="Shareable try-on link"
            value={shareUrl}
          />
          <button
            type="button"
            className="btn btn-primary btn-compact"
            onClick={() => {
              void handleCopy();
            }}
          >
            {copied ? 'Copied' : 'Copy Link'}
          </button>
        </div>
      </section>
    </div>
  );
}
