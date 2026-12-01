import { useEffect, useId, useState } from 'react';
import {
  DEFAULT_JEWELRY_CATALOG,
  type GlbValidationReport,
  type JewelryCategory,
  parseGlbJsonExtensions,
  parseJewelryAssetMetadata,
  toRingAssetSpec,
  validateGlbBinaryHeader,
  validateParsedRingScene,
} from '../assets';
import {
  disposeObject3D,
  LIGHTING_PRESETS,
  type LightingPresetId,
  METAL_PRESETS,
  type MetalPresetId,
  parseRingAssetBuffer,
} from '../rendering';
import { FallbackRingViewer } from './FallbackRingViewer';

const METAL_PRESET_LIST = Object.values(METAL_PRESETS);
const LIGHTING_PRESET_LIST = Object.values(LIGHTING_PRESETS);

export function AssetQaPanel() {
  const fileInputId = useId();
  const catalogSelectId = useId();
  const lightingSelectId = useId();
  const metadataTextareaId = useId();

  const initialMeta = DEFAULT_JEWELRY_CATALOG[0];
  if (!initialMeta) {
    throw new Error('Default jewelry catalog cannot be empty.');
  }

  const [selectedCatalogId, setSelectedCatalogId] = useState(initialMeta.assetId);
  const [sourceLabel, setSourceLabel] = useState(`Catalog: ${initialMeta.name}`);
  const [modelBuffer, setModelBuffer] = useState<ArrayBuffer | null>(null);
  const [report, setReport] = useState<GlbValidationReport | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  const [metalPreset, setMetalPreset] = useState<MetalPresetId>(initialMeta.materialPreset);
  const [lightingPreset, setLightingPreset] = useState<LightingPresetId>('studio');
  const [metadataText, setMetadataText] = useState(() => JSON.stringify(initialMeta, null, 2));

  const activeCatalogMeta =
    DEFAULT_JEWELRY_CATALOG.find((item) => item.assetId === selectedCatalogId) ?? initialMeta;

  const inspectGlbBuffer = async (
    buffer: ArrayBuffer,
    label: string,
    category: JewelryCategory = 'ring',
  ) => {
    setIsInspecting(true);
    setInspectError(null);
    setSourceLabel(label);

    const headerResult = validateGlbBinaryHeader(buffer);
    const extReport = parseGlbJsonExtensions(buffer);
    if (!headerResult.valid) {
      setReport({
        valid: false,
        errors: headerResult.errors,
        warnings: headerResult.warnings,
        stats: {
          byteLength: buffer.byteLength,
          meshCount: 0,
          triangleCount: 0,
          materialCount: 0,
          textureCount: 0,
          maxTextureDimension: 0,
          boundingBox: { x: 0, y: 0, z: 0 },
          centerOffset: { x: 0, y: 0, z: 0 },
          extensionsUsed: extReport.extensionsUsed,
          usesDraco: extReport.usesDraco,
          usesKtx2: extReport.usesKtx2,
        },
      });
      setModelBuffer(null);
      setIsInspecting(false);
      return;
    }

    try {
      const { root, rawScene } = await parseRingAssetBuffer(buffer);
      const sceneReport = validateParsedRingScene(rawScene, buffer.byteLength, category);
      disposeObject3D(root);
      disposeObject3D(rawScene);

      setReport({
        valid: sceneReport.valid,
        errors: [...headerResult.errors, ...sceneReport.errors],
        warnings: [...headerResult.warnings, ...sceneReport.warnings],
        stats: {
          ...sceneReport.stats,
          extensionsUsed: extReport.extensionsUsed,
          usesDraco: extReport.usesDraco,
          usesKtx2: extReport.usesKtx2,
        },
      });
      setModelBuffer(buffer);
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Failed to parse GLB scene for inspection.',
      );
      setReport(null);
      setModelBuffer(null);
    } finally {
      setIsInspecting(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setIsInspecting(true);

    void fetch(activeCatalogMeta.modelUrl)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${String(res.status)}`);
        }
        return await res.arrayBuffer();
      })
      .then(async (buffer) => {
        if (cancelled) {
          return;
        }
        await inspectGlbBuffer(
          buffer,
          `Catalog: ${activeCatalogMeta.name}`,
          activeCatalogMeta.category,
        );
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        setInspectError(err instanceof Error ? err.message : 'Could not fetch sample GLB asset.');
        setIsInspecting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCatalogMeta.category, activeCatalogMeta.modelUrl, activeCatalogMeta.name]);

  let metadataValidation = parseJewelryAssetMetadata(null);
  let jsonParseError: string | null = null;
  try {
    const parsedJson: unknown = JSON.parse(metadataText);
    metadataValidation = parseJewelryAssetMetadata(parsedJson);
  } catch (err) {
    jsonParseError = err instanceof Error ? err.message : 'Invalid JSON syntax.';
  }

  return (
    <div className="workspace-grid">
      <section className="stage-card" aria-labelledby="asset-qa-heading">
        <h2 id="asset-qa-heading">Asset QA &amp; GLB Preview</h2>

        <div className="camera-viewport">
          <FallbackRingViewer
            asset={toRingAssetSpec(activeCatalogMeta)}
            metalPreset={metalPreset}
            lightingPreset={lightingPreset}
            modelBuffer={modelBuffer}
          />
        </div>

        <div className="controls-toolbar">
          <div className="field-group">
            <label htmlFor={catalogSelectId} className="field-label">
              Catalog asset
            </label>
            <select
              id={catalogSelectId}
              className="select-input"
              value={selectedCatalogId}
              onChange={(event) => {
                const nextId = event.target.value;
                setSelectedCatalogId(nextId);
                const nextMeta = DEFAULT_JEWELRY_CATALOG.find((item) => item.assetId === nextId);
                if (nextMeta) {
                  setMetalPreset(nextMeta.materialPreset);
                  setMetadataText(JSON.stringify(nextMeta, null, 2));
                }
              }}
            >
              {DEFAULT_JEWELRY_CATALOG.map((item) => (
                <option key={item.assetId} value={item.assetId}>
                  {item.name} ({item.category})
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label htmlFor={fileInputId} className="field-label">
              Inspect local GLB
            </label>
            <input
              id={fileInputId}
              type="file"
              accept=".glb,model/gltf-binary"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) {
                  return;
                }
                void file.arrayBuffer().then((buf) => inspectGlbBuffer(buf, file.name));
              }}
            />
          </div>

          <div className="field-group">
            <label htmlFor={lightingSelectId} className="field-label">
              Lighting
            </label>
            <select
              id={lightingSelectId}
              className="select-input"
              value={lightingPreset}
              onChange={(event) => {
                setLightingPreset(event.target.value as LightingPresetId);
              }}
            >
              {LIGHTING_PRESET_LIST.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="panel-section">
          <span className="field-label">Metal finish test</span>
          <div className="preset-group" role="group" aria-label="Asset QA metal presets">
            {METAL_PRESET_LIST.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="preset-pill"
                aria-pressed={metalPreset === preset.id}
                onClick={() => {
                  setMetalPreset(preset.id);
                }}
              >
                <span
                  className="swatch-dot"
                  style={{ background: preset.swatchGradient }}
                  aria-hidden="true"
                />
                <span>{preset.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div
          className={`status-banner ${inspectError || report?.valid === false ? 'status-banner--error' : ''}`}
          role="status"
          aria-live="polite"
        >
          {isInspecting && `Validating ${sourceLabel}…`}
          {!isInspecting && inspectError && `Inspection error (${sourceLabel}): ${inspectError}`}
          {!isInspecting &&
            !inspectError &&
            report &&
            `${sourceLabel}: ${report.valid ? 'Passed GLB validation' : 'Validation failed'}.`}
        </div>
      </section>

      <aside className="panel-card" aria-labelledby="validation-report-heading">
        <div className="panel-section">
          <h2 id="validation-report-heading">Validation Report</h2>
          {report ? (
            <>
              <div className="telemetry-grid">
                <div className="telemetry-item">
                  <span className="telemetry-label">Payload Size</span>
                  <span className="telemetry-value">
                    {(report.stats.byteLength / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Triangles</span>
                  <span className="telemetry-value">
                    {report.stats.triangleCount.toLocaleString()}
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Meshes / Materials</span>
                  <span className="telemetry-value">
                    {String(report.stats.meshCount)} / {String(report.stats.materialCount)}
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Textures (Max px)</span>
                  <span className="telemetry-value">
                    {String(report.stats.textureCount)} ({String(report.stats.maxTextureDimension)})
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Compression</span>
                  <span className="telemetry-value">
                    {[
                      report.stats.usesDraco ? 'Draco' : null,
                      report.stats.usesKtx2 ? 'KTX2' : null,
                    ]
                      .filter(Boolean)
                      .join(' + ') || 'Raw glTF'}
                  </span>
                </div>
                <div className="telemetry-item">
                  <span className="telemetry-label">Extensions</span>
                  <span className="telemetry-value">
                    {report.stats.extensionsUsed && report.stats.extensionsUsed.length > 0
                      ? report.stats.extensionsUsed.join(', ')
                      : 'Core PBR'}
                  </span>
                </div>
              </div>

              <p className="field-label">
                Bounding box (raw units): {report.stats.boundingBox.x.toFixed(3)} ×{' '}
                {report.stats.boundingBox.y.toFixed(3)} × {report.stats.boundingBox.z.toFixed(3)}
              </p>

              {report.errors.length > 0 && (
                <ul className="panel-list" aria-label="Validation errors">
                  {report.errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              )}

              {report.warnings.length > 0 && (
                <ul className="panel-list" aria-label="Validation warnings">
                  {report.warnings.map((warn) => (
                    <li key={warn}>{warn}</li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="field-label">Select a GLB asset to inspect geometry and textures.</p>
          )}
        </div>

        <div className="panel-section">
          <label htmlFor={metadataTextareaId} className="field-label">
            Asset Metadata JSON Validator
          </label>
          <textarea
            id={metadataTextareaId}
            className="metadata-textarea"
            rows={10}
            value={metadataText}
            onChange={(event) => {
              setMetadataText(event.target.value);
            }}
          />
          {jsonParseError ? (
            <p className="field-label" role="alert">
              JSON syntax error: {jsonParseError}
            </p>
          ) : metadataValidation.ok ? (
            <p className="field-label">
              Metadata valid: {metadataValidation.value.assetId} (v
              {String(metadataValidation.value.version)}, {metadataValidation.value.status})
            </p>
          ) : (
            <ul className="panel-list" role="alert">
              {metadataValidation.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}
