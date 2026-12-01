import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { createSandboxMerchantClient } from '../api';
import { GLB_MAGIC } from '../assets';
import { MerchantDashboard } from './MerchantDashboard';

function createValidGlbFile(name = 'sample.glb', byteLength = 64): File {
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, byteLength, true);
  return new File([buf], name, { type: 'model/gltf-binary' });
}

function createValidPngFile(name = 'studio-front.png'): File {
  const bytes = new Uint8Array(64);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return new File([bytes], name, { type: 'image/png' });
}

describe('MerchantDashboard', () => {
  afterEach(() => {
    cleanup();
  });

  it('registers a merchant, creates a product, uploads GLB, publishes, and updates audit trail', async () => {
    const user = userEvent.setup();
    const client = createSandboxMerchantClient();

    render(<MerchantDashboard client={client} />);

    await user.type(screen.getByLabelText('Business name'), 'Karat Guild');
    await user.type(screen.getByLabelText('Work email'), 'merchant@karatguild.example');
    await user.type(screen.getByLabelText('Password'), 'SecurePass123!');
    await user.click(screen.getByRole('button', { name: 'Register Merchant' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 3, name: 'Karat Guild' })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText('Product name'), 'Celeste Cuff');
    await user.type(screen.getByLabelText('SKU'), 'CEL-90');
    await user.selectOptions(screen.getByLabelText('Category'), 'bracelet');
    await user.click(screen.getByRole('button', { name: 'Create Product' }));

    await waitFor(() => {
      expect(screen.getByText('Celeste Cuff')).toBeInTheDocument();
      expect(screen.getByText('Status: draft')).toBeInTheDocument();
    });

    // Attempting to publish without a mapped GLB surfaces clear error
    await user.click(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/upload and map an approved glb/i);

    // Upload valid GLB and publish
    const fileInput = screen.getByLabelText('Upload GLB for Celeste Cuff');
    await user.upload(fileInput, createValidGlbFile('celeste.glb'));

    await waitFor(() => {
      expect(screen.getByText(/Asset mapped/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => {
      expect(screen.getByText('Status: published')).toBeInTheDocument();
      expect(screen.getByText('product.published')).toBeInTheDocument();
      expect(screen.getByText(/data-product=/)).toBeInTheDocument();
    });

    // Add Shopify allowed storefront origin integration
    await user.selectOptions(screen.getByLabelText('Platform'), 'shopify');
    await user.type(
      screen.getByLabelText('Allowed Storefront Origin'),
      'https://karatguild.myshopify.com',
    );
    await user.click(screen.getByRole('button', { name: 'Add Allowed Origin' }));

    await waitFor(() => {
      expect(screen.getByText('https://karatguild.myshopify.com')).toBeInTheDocument();
      expect(screen.getByText('integration.created')).toBeInTheDocument();
    });

    // Release 5 AI workflow: upload photo -> generate draft -> approve draft GLB
    const photoInput = screen.getByLabelText('Upload photo for Celeste Cuff');
    await user.upload(photoInput, createValidPngFile('cuff-front.png'));

    await waitFor(() => {
      expect(screen.getByText('photo.uploaded')).toBeInTheDocument();
      expect(screen.getAllByText(/cuff-front\.png/).length).toBeGreaterThanOrEqual(1);
    });

    await user.click(screen.getByRole('button', { name: 'Generate AI Draft 3D' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Approve Draft GLB' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Approve Draft GLB' }));

    await waitFor(() => {
      expect(screen.getByText('generation.approved')).toBeInTheDocument();
      expect(screen.getByText(/Products: 1 \/ 5/)).toBeInTheDocument();
    });

    // Release 7 Privacy & Account Erasure UI flow
    await user.click(screen.getByRole('button', { name: 'Request Account Deletion' }));
    await user.type(
      screen.getByLabelText(/Type exact business name \(Karat Guild\)/),
      'Karat Guild',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Permanent Deletion' }));

    await waitFor(() => {
      expect(screen.getByText(/Erased tenant account/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Register Merchant' })).toBeInTheDocument();
    });
  }, 15_000);
});
