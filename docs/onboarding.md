# Merchant Onboarding Guide

Get a jewelry SKU live with interactive on-device WebAR try-on in under 10 minutes.

## Step 1: Create Your Merchant Account

1. Open the **Merchant Portal** tab (`Live API Server` or `Local Sandbox`).
2. Register with your brand/business name, work email, and an 8+ character password.
3. Newly created accounts start on the **Free** plan (`5` products, `3` AI draft jobs, `2` storefront origins, `1,000` monthly widget events).

## Step 2: Prepare Your 3D Jewelry Asset

Choose either workflow:

- **Precision CAD / Blender GLB Upload (Recommended for fine jewelry):** Export a glTF 2.0 `.glb` using `blender/scripts/export_ring_glb.py`, validate it in the **Asset QA** tab, and upload directly via **Upload GLB**.
- **AI-Assisted 3D Draft Studio:** Select an angle (`front`, `side`, `back`, `top`, `detail`), upload high-resolution (`800px+`) studio product photos, click **Generate AI Draft 3D**, review the draft carefully, and click **Approve Draft GLB**.

## Step 3: Publish & Embed on Your Storefront

1. Click **Publish** on the product card once an approved GLB is mapped.
2. Under **Storefront Integrations & Allowed Origins**, register your store's exact origin (e.g., `https://brand.myshopify.com`), choose `Modal Dialog` or `Inline Embed`, and click **Add Allowed Origin**.
3. Copy the product's generated `<script>` embed snippet into your Shopify Liquid section, WooCommerce product hook, or HTML product template (see [integrations.md](integrations.md)).

## Step 4: Monitor Quotas, Billing & Privacy

- Inspect widget opens, live camera starts, try-on sessions, snapshots, and AI spend in **Usage & Audit Trail**.
- Check remaining plan allowances under **Plan, Quotas & Privacy** (`30`-day default event retention).
- Shoppers' camera streams are processed 100% locally in the browser and never transmitted off-device.
