import { useCallback, useId, useMemo, useState } from 'react';
import {
  type AiProviderQuote,
  type AssetGenerationJobItem,
  createHttpMerchantClient,
  createSandboxMerchantClient,
  type GenerationProviderId,
  type IntegrationPlatform,
  type MerchantAnalytics,
  type MerchantApiClient,
  type MerchantAuditEntry,
  type MerchantAuthSession,
  type MerchantEntitlementSummary,
  type MerchantIntegration,
  type MerchantProduct,
  type MerchantProductStatus,
  type MultiAngleCoverageReport,
  type PhotoAngleTag,
  type ProductPhotoItem,
  resolveDefaultSaasApiUrl,
  type WidgetDisplayMode,
} from '../api';
import type { JewelryCategory } from '../assets';

export interface MerchantDashboardProps {
  client?: MerchantApiClient;
}

const CATEGORIES: Array<{ id: JewelryCategory; label: string }> = [
  { id: 'ring', label: 'Rings' },
  { id: 'earring', label: 'Earrings' },
  { id: 'bracelet', label: 'Bracelets' },
  { id: 'necklace', label: 'Necklaces' },
  { id: 'watch', label: 'Watches' },
  { id: 'watch-set', label: 'Watch Set' },
];

export function MerchantDashboard({ client }: MerchantDashboardProps) {
  const emailId = useId();
  const passwordId = useId();
  const bizNameId = useId();
  const prodNameId = useId();
  const prodSkuId = useId();
  const prodCatId = useId();
  const intPlatformId = useId();
  const intOriginId = useId();
  const intModeId = useId();
  const deleteConfirmId = useId();

  const [backendMode, setBackendMode] = useState<'api' | 'sandbox'>('api');
  const activeClient = useMemo(
    () =>
      client ??
      (backendMode === 'sandbox' ? createSandboxMerchantClient() : createHttpMerchantClient()),
    [backendMode, client],
  );

  const [authTab, setAuthTab] = useState<'register' | 'login'>('register');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [session, setSession] = useState<MerchantAuthSession | null>(null);
  const [products, setProducts] = useState<MerchantProduct[]>([]);
  const [integrations, setIntegrations] = useState<MerchantIntegration[]>([]);
  const [aiProviders, setAiProviders] = useState<AiProviderQuote[]>([]);
  const [photosByProduct, setPhotosByProduct] = useState<Record<string, ProductPhotoItem[]>>({});
  const [coverageByProduct, setCoverageByProduct] = useState<
    Record<string, MultiAngleCoverageReport>
  >({});
  const [jobsByProduct, setJobsByProduct] = useState<Record<string, AssetGenerationJobItem[]>>({});
  const [analytics, setAnalytics] = useState<MerchantAnalytics | null>(null);
  const [entitlements, setEntitlements] = useState<MerchantEntitlementSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<MerchantAuditEntry[]>([]);

  const [photoAngle, setPhotoAngle] = useState<PhotoAngleTag>('front');
  const [selectedProvider, setSelectedProvider] = useState<GenerationProviderId>('local_draft');
  const [confirmDeleteName, setConfirmDeleteName] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const [newName, setNewName] = useState('');
  const [newSku, setNewSku] = useState('');
  const [newCategory, setNewCategory] = useState<JewelryCategory>('ring');

  const [intPlatform, setIntPlatform] = useState<IntegrationPlatform>('shopify');
  const [intOrigin, setIntOrigin] = useState('');
  const [intDisplayMode, setIntDisplayMode] = useState<WidgetDisplayMode>('modal');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const refreshProductAiState = useCallback(
    async (token: string, productList: MerchantProduct[]) => {
      if (productList.length === 0) {
        setPhotosByProduct({});
        setCoverageByProduct({});
        setJobsByProduct({});
        return;
      }
      const results = await Promise.all(
        productList.map(async (prod) => {
          const [photoRes, jobsRes] = await Promise.all([
            activeClient.listProductPhotos(token, prod.id),
            activeClient.listGenerationJobs(token, prod.id),
          ]);
          return { productId: prod.id, photoRes, jobsRes };
        }),
      );
      const nextPhotos: Record<string, ProductPhotoItem[]> = {};
      const nextCoverage: Record<string, MultiAngleCoverageReport> = {};
      const nextJobs: Record<string, AssetGenerationJobItem[]> = {};
      for (const entry of results) {
        nextPhotos[entry.productId] = entry.photoRes.photos;
        nextCoverage[entry.productId] = entry.photoRes.angleCoverage;
        nextJobs[entry.productId] = entry.jobsRes.jobs;
      }
      setPhotosByProduct(nextPhotos);
      setCoverageByProduct(nextCoverage);
      setJobsByProduct(nextJobs);
    },
    [activeClient],
  );

  const refreshMerchantData = useCallback(
    async (token: string) => {
      const [prods, ints, providers, stats, ent, logs] = await Promise.all([
        activeClient.listProducts(token),
        activeClient.listIntegrations(token),
        activeClient.listAiProviders(token),
        activeClient.getAnalytics(token),
        activeClient.getEntitlements(token),
        activeClient.listAuditLogs(token),
      ]);
      setProducts(prods);
      setIntegrations(ints);
      setAiProviders(providers);
      setAnalytics(stats);
      setEntitlements(ent);
      setAuditLogs(logs);
      await refreshProductAiState(token, prods);
    },
    [activeClient, refreshProductAiState],
  );

  const handleAuthSubmit = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const result =
        authTab === 'register'
          ? await activeClient.register({ email, password, businessName })
          : await activeClient.login({ email, password });
      setSession(result);
      setPassword('');
      await refreshMerchantData(result.token);
      setStatusMsg(`Signed in as ${result.merchant.name}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateProduct = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await activeClient.createProduct(session.token, {
        name: newName,
        sku: newSku,
        category: newCategory,
      });
      setNewName('');
      setNewSku('');
      await refreshMerchantData(session.token);
      setStatusMsg(`Created draft product "${created.name}".`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create product.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (productId: string, nextStatus: MerchantProductStatus) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const updated = await activeClient.updateProductStatus(session.token, productId, nextStatus);
      await refreshMerchantData(session.token);
      setStatusMsg(`Updated "${updated.name}" to ${updated.status}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Status update rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadAsset = async (productId: string, file: File) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const asset = await activeClient.uploadProductGlb(session.token, productId, file);
      await refreshMerchantData(session.token);
      setStatusMsg(`Uploaded ${asset.filename} (v${String(asset.version)}).`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'GLB asset upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateIntegration = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await activeClient.createIntegration(session.token, {
        platform: intPlatform,
        allowedOrigin: intOrigin,
        displayMode: intDisplayMode,
      });
      setIntOrigin('');
      await refreshMerchantData(session.token);
      setStatusMsg(`Authorized storefront origin ${created.allowedOrigin}.`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add storefront integration.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteIntegration = async (integrationId: string) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await activeClient.deleteIntegration(session.token, integrationId);
      await refreshMerchantData(session.token);
      setStatusMsg('Removed storefront integration origin.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove integration.');
    } finally {
      setBusy(false);
    }
  };

  const buildWidgetEmbedSnippet = (productId: string, mode: WidgetDisplayMode): string => {
    const widgetBase =
      typeof window !== 'undefined' && window.location.origin
        ? window.location.origin
        : 'https://your-ar-app.example';
    const apiBase = resolveDefaultSaasApiUrl();
    return `<div id="jewelry-ar-widget"></div>\n<script src="${widgetBase}/ar-widget.js" data-product="${productId}" data-mode="${mode}" data-api-url="${apiBase}" defer></script>`;
  };

  const handleCopySnippet = async (snippet: string) => {
    try {
      await navigator.clipboard.writeText(snippet);
      setStatusMsg('Copied storefront widget embed snippet.');
    } catch {
      setStatusMsg('Copy snippet manually from the embed box.');
    }
  };

  const handleUploadPhoto = async (productId: string, file: File) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const uploaded = await activeClient.uploadProductPhoto(
        session.token,
        productId,
        file,
        photoAngle,
      );
      await refreshMerchantData(session.token);
      setStatusMsg(
        `Photo ${uploaded.filename} (${uploaded.angleTag}, ${String(uploaded.width)}x${String(uploaded.height)}, score ${String(uploaded.qualityScore)}/100) checked.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Photo inspection failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEnqueueGeneration = async (productId: string) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const job = await activeClient.enqueueGenerationJob(session.token, productId, {
        provider: selectedProvider,
        applyBlenderCleanup: true,
      });
      if (job.status === 'queued' || job.status === 'processing') {
        await new Promise((r) => setTimeout(r, 40));
      }
      await refreshMerchantData(session.token);
      setStatusMsg(
        `Queued AI 3D draft job (${job.provider}). Review the generated GLB before publishing.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'AI generation failed to enqueue.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveGeneration = async (jobId: string) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const outcome = await activeClient.approveGenerationJob(session.token, jobId, {
        mapToProduct: true,
      });
      await refreshMerchantData(session.token);
      setStatusMsg(
        `Approved draft asset v${String(outcome.asset.version)} (${outcome.asset.filename}). Ready to publish.`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not approve draft asset.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectGeneration = async (jobId: string) => {
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await activeClient.rejectGenerationJob(session.token, jobId, {
        reviewNotes: 'Rejected by merchant during draft review.',
      });
      await refreshMerchantData(session.token);
      setStatusMsg('Rejected AI draft asset. Upload a manual GLB or additional photo angles.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not reject draft asset.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (!session) {
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const result = await activeClient.deleteMerchantAccount(session.token, confirmDeleteName);
      setSession(null);
      setProducts([]);
      setIntegrations([]);
      setAiProviders([]);
      setPhotosByProduct({});
      setCoverageByProduct({});
      setJobsByProduct({});
      setAnalytics(null);
      setEntitlements(null);
      setAuditLogs([]);
      setConfirmDeleteName('');
      setDeleteDialogOpen(false);
      setStatusMsg(
        `Erased tenant account ${result.deletedMerchantId} (${String(result.deletedObjects)} stored objects purged).`,
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = () => {
    setSession(null);
    setProducts([]);
    setIntegrations([]);
    setAiProviders([]);
    setPhotosByProduct({});
    setCoverageByProduct({});
    setJobsByProduct({});
    setAnalytics(null);
    setEntitlements(null);
    setAuditLogs([]);
    setConfirmDeleteName('');
    setDeleteDialogOpen(false);
    setErrorMsg(null);
    setStatusMsg('Signed out of merchant session.');
  };

  return (
    <div className="workspace-grid">
      <section className="stage-card" aria-labelledby="merchant-portal-heading">
        <div className="sizer-header">
          <h2 id="merchant-portal-heading">Merchant SaaS Portal</h2>
          {!client && (
            <div className="preset-group" role="group" aria-label="Backend connection mode">
              <button
                type="button"
                className="preset-pill"
                aria-pressed={backendMode === 'api'}
                onClick={() => {
                  setBackendMode('api');
                  handleSignOut();
                }}
              >
                Live API Server
              </button>
              <button
                type="button"
                className="preset-pill"
                aria-pressed={backendMode === 'sandbox'}
                onClick={() => {
                  setBackendMode('sandbox');
                  handleSignOut();
                }}
              >
                Local Sandbox
              </button>
            </div>
          )}
        </div>

        {!session ? (
          <form
            className="panel-section"
            onSubmit={(e) => {
              void handleAuthSubmit(e);
            }}
          >
            <div className="preset-group" role="group" aria-label="Merchant authentication mode">
              <button
                type="button"
                className="preset-pill"
                aria-pressed={authTab === 'register'}
                onClick={() => {
                  setAuthTab('register');
                }}
              >
                Create Account
              </button>
              <button
                type="button"
                className="preset-pill"
                aria-pressed={authTab === 'login'}
                onClick={() => {
                  setAuthTab('login');
                }}
              >
                Sign In
              </button>
            </div>

            {authTab === 'register' && (
              <div className="field-group">
                <label htmlFor={bizNameId} className="field-label">
                  Business name
                </label>
                <input
                  id={bizNameId}
                  name="organization"
                  type="text"
                  required
                  autoComplete="organization"
                  className="select-input"
                  value={businessName}
                  onChange={(e) => {
                    setBusinessName(e.target.value);
                  }}
                />
              </div>
            )}

            <div className="field-group">
              <label htmlFor={emailId} className="field-label">
                Work email
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                required
                autoComplete="email"
                className="select-input"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
              />
            </div>

            <div className="field-group">
              <label htmlFor={passwordId} className="field-label">
                Password
              </label>
              <input
                id={passwordId}
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete={authTab === 'register' ? 'new-password' : 'current-password'}
                className="select-input"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                }}
              />
            </div>

            <div>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {authTab === 'register' ? 'Register Merchant' : 'Sign In'}
              </button>
            </div>
          </form>
        ) : (
          <div className="panel-section">
            <div className="sizer-header">
              <div>
                <h3>{session.merchant.name}</h3>
                <p className="field-label">
                  {session.user.email} · Role: {session.user.role} · Plan: {session.merchant.planId}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={handleSignOut}
              >
                Sign Out
              </button>
            </div>

            <form
              className="sample-ring-card"
              onSubmit={(e) => {
                void handleCreateProduct(e);
              }}
            >
              <h3>Add Jewelry Product</h3>
              <div className="controls-toolbar">
                <div className="field-group">
                  <label htmlFor={prodNameId} className="field-label">
                    Product name
                  </label>
                  <input
                    id={prodNameId}
                    type="text"
                    required
                    className="select-input"
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                    }}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor={prodSkuId} className="field-label">
                    SKU
                  </label>
                  <input
                    id={prodSkuId}
                    type="text"
                    required
                    className="select-input"
                    value={newSku}
                    onChange={(e) => {
                      setNewSku(e.target.value);
                    }}
                  />
                </div>
                <div className="field-group">
                  <label htmlFor={prodCatId} className="field-label">
                    Category
                  </label>
                  <select
                    id={prodCatId}
                    className="select-input"
                    value={newCategory}
                    onChange={(e) => {
                      setNewCategory(e.target.value as JewelryCategory);
                    }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="btn btn-primary btn-compact" disabled={busy}>
                  Create Product
                </button>
              </div>
            </form>

            {products.length === 0 ? (
              <p className="field-label">No products yet. Create your first SKU above.</p>
            ) : (
              <div className="finger-mix-grid">
                {products.map((prod) => (
                  <article key={prod.id} className="sample-ring-card">
                    <div className="sizer-header">
                      <div>
                        <strong>{prod.name}</strong>{' '}
                        <span className="field-label">
                          ({prod.sku} · {prod.category})
                        </span>
                      </div>
                      <span className="field-label">Status: {prod.status}</span>
                    </div>

                    <div className="controls-toolbar">
                      <label className="btn btn-secondary btn-compact">
                        <span>Upload GLB</span>
                        <input
                          type="file"
                          accept=".glb,model/gltf-binary"
                          className="visually-hidden"
                          aria-label={`Upload GLB for ${prod.name}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              void handleUploadAsset(prod.id, file);
                            }
                            e.target.value = '';
                          }}
                        />
                      </label>

                      {prod.status !== 'published' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-compact"
                          disabled={busy}
                          onClick={() => {
                            void handleStatusChange(prod.id, 'published');
                          }}
                        >
                          Publish
                        </button>
                      )}

                      {prod.status !== 'archived' && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-compact"
                          disabled={busy}
                          onClick={() => {
                            void handleStatusChange(prod.id, 'archived');
                          }}
                        >
                          Archive
                        </button>
                      )}

                      <span className="field-label">
                        {prod.activeAssetId ? 'Asset mapped' : 'No GLB asset'} · Try-On URL:{' '}
                        <code>{prod.tryOnUrl}</code>
                      </span>
                    </div>

                    <div className="panel-section">
                      <span className="field-label">
                        AI-Assisted 3D Draft Studio (Drafts require human approval before publish)
                      </span>
                      <div className="controls-toolbar">
                        <select
                          aria-label={`Photo angle for ${prod.name}`}
                          className="select-input"
                          value={photoAngle}
                          onChange={(e) => {
                            setPhotoAngle(e.target.value as PhotoAngleTag);
                          }}
                        >
                          <option value="front">Front view</option>
                          <option value="side">Side view</option>
                          <option value="back">Back view</option>
                          <option value="top">Top view</option>
                          <option value="detail">Macro detail</option>
                        </select>

                        <label className="btn btn-secondary btn-compact">
                          <span>Upload Photo</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="visually-hidden"
                            aria-label={`Upload photo for ${prod.name}`}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void handleUploadPhoto(prod.id, file);
                              }
                              e.target.value = '';
                            }}
                          />
                        </label>

                        <select
                          aria-label={`AI 3D provider for ${prod.name}`}
                          className="select-input"
                          value={selectedProvider}
                          onChange={(e) => {
                            setSelectedProvider(e.target.value as GenerationProviderId);
                          }}
                        >
                          {aiProviders.length > 0 ? (
                            aiProviders.map((prov) => (
                              <option key={prov.provider} value={prov.provider}>
                                {prov.displayName} (${(prov.estimatedCostCents / 100).toFixed(2)})
                              </option>
                            ))
                          ) : (
                            <option value="local_draft">
                              Local Parametric Draft Generator ($0.00)
                            </option>
                          )}
                        </select>

                        <button
                          type="button"
                          className="btn btn-secondary btn-compact"
                          disabled={busy || (photosByProduct[prod.id]?.length ?? 0) === 0}
                          onClick={() => {
                            void handleEnqueueGeneration(prod.id);
                          }}
                        >
                          Generate AI Draft 3D
                        </button>
                      </div>

                      {(photosByProduct[prod.id]?.length ?? 0) > 0 && (
                        <ul className="panel-list">
                          {(photosByProduct[prod.id] ?? []).map((photo) => (
                            <li key={photo.id}>
                              <code>{photo.angleTag}</code> · {photo.filename} (
                              {String(photo.width)}x{String(photo.height)} · quality{' '}
                              {String(photo.qualityScore)}/100)
                            </li>
                          ))}
                        </ul>
                      )}

                      {coverageByProduct[prod.id]?.warnings.map((warning) => (
                        <p key={warning} className="field-label">
                          Warning: {warning}
                        </p>
                      ))}

                      {(jobsByProduct[prod.id]?.length ?? 0) > 0 && (
                        <ul className="panel-list">
                          {(jobsByProduct[prod.id] ?? []).map((job) => (
                            <li key={job.id}>
                              <strong>Job {job.provider}</strong> · Status:{' '}
                              <code>{job.status}</code> · Cost: $
                              {((job.actualCostCents || job.estimatedCostCents) / 100).toFixed(2)}
                              {job.status === 'awaiting_review' && (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-compact"
                                    disabled={busy}
                                    onClick={() => {
                                      void handleApproveGeneration(job.id);
                                    }}
                                  >
                                    Approve Draft GLB
                                  </button>{' '}
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-compact"
                                    disabled={busy}
                                    onClick={() => {
                                      void handleRejectGeneration(job.id);
                                    }}
                                  >
                                    Reject Draft
                                  </button>
                                </>
                              )}
                              {job.errorMessage && <span> · Error: {job.errorMessage}</span>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {prod.status === 'published' && (
                      <div className="panel-section">
                        <span className="field-label">Embeddable Storefront Snippet</span>
                        <code className="embed-snippet-code">
                          {buildWidgetEmbedSnippet(prod.id, intDisplayMode)}
                        </code>
                        <div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-compact"
                            onClick={() => {
                              void handleCopySnippet(
                                buildWidgetEmbedSnippet(prod.id, intDisplayMode),
                              );
                            }}
                          >
                            Copy Embed Snippet
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            <form
              className="sample-ring-card"
              onSubmit={(e) => {
                void handleCreateIntegration(e);
              }}
            >
              <h3>Storefront Integrations &amp; Allowed Origins</h3>
              <div className="controls-toolbar">
                <div className="field-group">
                  <label htmlFor={intPlatformId} className="field-label">
                    Platform
                  </label>
                  <select
                    id={intPlatformId}
                    className="select-input"
                    value={intPlatform}
                    onChange={(e) => {
                      setIntPlatform(e.target.value as IntegrationPlatform);
                    }}
                  >
                    <option value="shopify">Shopify</option>
                    <option value="woocommerce">WooCommerce</option>
                    <option value="custom_html">Generic HTML</option>
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor={intOriginId} className="field-label">
                    Allowed Storefront Origin
                  </label>
                  <input
                    id={intOriginId}
                    type="url"
                    required
                    placeholder="https://store.myshopify.com"
                    className="select-input"
                    value={intOrigin}
                    onChange={(e) => {
                      setIntOrigin(e.target.value);
                    }}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor={intModeId} className="field-label">
                    Widget Mode
                  </label>
                  <select
                    id={intModeId}
                    className="select-input"
                    value={intDisplayMode}
                    onChange={(e) => {
                      setIntDisplayMode(e.target.value as WidgetDisplayMode);
                    }}
                  >
                    <option value="modal">Modal Dialog</option>
                    <option value="inline">Inline Embed</option>
                  </select>
                </div>

                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Add Allowed Origin
                </button>
              </div>

              {integrations.length > 0 && (
                <ul className="panel-list">
                  {integrations.map((item) => (
                    <li key={item.id}>
                      <strong>{item.platform}</strong> · <code>{item.allowedOrigin}</code> (
                      {item.displayMode}){' '}
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact"
                        disabled={busy}
                        onClick={() => {
                          void handleDeleteIntegration(item.id);
                        }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </form>
          </div>
        )}

        {errorMsg && (
          <div className="status-banner status-banner--error" role="alert">
            {errorMsg}
          </div>
        )}

        <div className="status-banner" role="status" aria-live="polite">
          {statusMsg ??
            (session
              ? `Tenant active: ${String(products.length)} product(s).`
              : 'Sign in or create a merchant account to manage products and GLB assets.')}
        </div>
      </section>

      <aside className="panel-card" aria-labelledby="merchant-telemetry-heading">
        <div className="panel-section">
          <h2 id="merchant-telemetry-heading">Usage &amp; Audit Trail</h2>
          {analytics ? (
            <div className="telemetry-grid">
              <div className="telemetry-item">
                <span className="telemetry-label">Widget Opens</span>
                <span className="telemetry-value">{String(analytics.totalWidgetOpens)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Try-On Opens</span>
                <span className="telemetry-value">{String(analytics.totalTryonOpens)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Try-On Sessions</span>
                <span className="telemetry-value">{String(analytics.totalTryonSessions)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Camera Starts</span>
                <span className="telemetry-value">{String(analytics.totalCameraStarts)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">Snapshots Saved</span>
                <span className="telemetry-value">{String(analytics.totalSnapshotsSaved)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">3D Viewer Opens</span>
                <span className="telemetry-value">{String(analytics.totalViewer3DOpens)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">AI Draft Jobs</span>
                <span className="telemetry-value">{String(analytics.totalGenerationJobs)}</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-label">AI Spend</span>
                <span className="telemetry-value">
                  ${(analytics.totalGenerationCostCents / 100).toFixed(2)}
                </span>
              </div>
            </div>
          ) : (
            <p className="field-label">Authenticate to inspect tenant usage metrics.</p>
          )}
        </div>

        <div className="panel-section">
          <h3>Plan, Quotas &amp; Privacy</h3>
          {entitlements ? (
            <>
              <p className="field-label">
                Plan: <strong>{entitlements.plan.displayName}</strong> ($
                {String(entitlements.plan.monthlyPriceUsd)}/mo · Billing:{' '}
                <code>{entitlements.billingStatus}</code>)
              </p>
              <ul className="panel-list">
                <li>
                  Products: {String(entitlements.usage.productsUsed)} /{' '}
                  {String(entitlements.plan.maxProducts)}
                </li>
                <li>
                  AI Draft Jobs: {String(entitlements.usage.aiJobsThisMonth)} /{' '}
                  {String(entitlements.plan.maxAiJobsPerMonth)}
                </li>
                <li>
                  Storefront Origins: {String(entitlements.usage.integrationsUsed)} /{' '}
                  {String(entitlements.plan.maxIntegrations)}
                </li>
                <li>
                  Widget Events: {String(entitlements.usage.widgetEventsThisMonth)} /{' '}
                  {String(entitlements.plan.maxMonthlyWidgetEvents)}
                </li>
                <li>Data retention window: {String(entitlements.retentionDays)} days</li>
              </ul>

              {session && (
                <div className="panel-section">
                  <p className="field-label">
                    Support ID: <code>{session.merchant.id}</code>
                  </p>
                  {!deleteDialogOpen ? (
                    <button
                      type="button"
                      className="btn btn-danger btn-compact"
                      onClick={() => {
                        setDeleteDialogOpen(true);
                      }}
                    >
                      Request Account Deletion
                    </button>
                  ) : (
                    <form
                      className="panel-section"
                      onSubmit={(e) => {
                        void handleDeleteAccount(e);
                      }}
                    >
                      <label htmlFor={deleteConfirmId} className="field-label">
                        Type exact business name ({session.merchant.name}) to permanently delete
                        tenant data
                      </label>
                      <input
                        id={deleteConfirmId}
                        type="text"
                        required
                        className="select-input"
                        value={confirmDeleteName}
                        onChange={(e) => {
                          setConfirmDeleteName(e.target.value);
                        }}
                      />
                      <div className="controls-toolbar">
                        <button
                          type="submit"
                          className="btn btn-danger btn-compact"
                          disabled={busy}
                        >
                          Confirm Permanent Deletion
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-compact"
                          onClick={() => {
                            setDeleteDialogOpen(false);
                            setConfirmDeleteName('');
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="field-label">Sign in to inspect plan entitlements and privacy tools.</p>
          )}
        </div>

        <div className="panel-section">
          <h3>Recent Audit Events</h3>
          {auditLogs.length > 0 ? (
            <ul className="panel-list">
              {auditLogs.slice(0, 8).map((log) => (
                <li key={log.id}>
                  <code>{log.action}</code> ({log.resourceType})
                </li>
              ))}
            </ul>
          ) : (
            <p className="field-label">No audit events recorded in session yet.</p>
          )}
        </div>
      </aside>
    </div>
  );
}
