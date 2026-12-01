# Storefront Widget & Commerce Integration Guide (Release 4)

Embed live on-device Jewelry Virtual Try-On into **Shopify**, **WooCommerce**, or any **custom HTML** storefront without theme rewrites.

---

## 1. Prerequisites in Merchant SaaS Portal

1. Open **Merchant Portal**, register or sign in, create a product, upload a validated `.glb` model, and set the product status to **Published**.
2. In **Storefront Integrations & Allowed Origins**, select your platform (`Shopify`, `WooCommerce`, or `Generic HTML`), choose **Modal Dialog** or **Inline Embed**, and register your exact storefront origin (for example `https://your-brand.myshopify.com` or `https://shop.yourbrand.com`).
3. Copy the product's generated embed snippet from the Merchant Portal.

> **Security Note:** Do not pass merchant IDs, API secrets, or plan flags in storefront markup. Public widget requests (`/api/public/products/:id`, `/api/public/usage`, and public `.glb` downloads) validate product publish state and authorized origins on the backend and return `403 ORIGIN_NOT_ALLOWED` for unlisted origins.

---

## 2. Generic HTML Storefront

Place the mount target and deferred loader script anywhere on your product page:

```html
<div id="jewelry-ar-widget"></div>
<script
  src="https://your-ar-app.example/ar-widget.js"
  data-product="PUBLIC_PRODUCT_ID"
  data-mode="modal"
  data-api-url="https://api.your-ar-app.example"
  data-button-label="Try On in AR"
  defer
></script>
```

### Configuration Attributes

| Attribute           | Required | Default               | Description                                                                            |
| ------------------- | -------- | --------------------- | -------------------------------------------------------------------------------------- |
| `data-product`      | Yes      | —                     | Public published product UUID from Merchant Portal                                     |
| `data-mode`         | No       | `modal`               | `modal` (launches lightbox overlay on click) or `inline` (embeds inside card on click) |
| `data-api-url`      | No       | Same origin as script | Backend API base URL                                                                   |
| `data-target`       | No       | `jewelry-ar-widget`   | Custom DOM element ID for widget mount point                                           |
| `data-button-label` | No       | `Try On in AR`        | Accessible button label rendered lazily before iframe load                             |

### Programmatic SPA / Reactive Theme API

```js
const handle = window.JewelryArWidget.mount({
  container: 'jewelry-ar-widget',
  productId: 'PUBLIC_PRODUCT_ID',
  mode: 'modal',
  apiUrl: 'https://api.your-ar-app.example',
});

// Cleanly removes iframe/modal and detaches listeners on route exit
handle?.unmount();
```

---

## 3. Shopify Online Store 2.0 Integration

1. Register both your `*.myshopify.com` preview origin and your custom storefront domain (`https://shop.yourbrand.com`) under **Storefront Integrations & Allowed Origins** with platform `Shopify`.
2. In Shopify Admin, go to **Online Store → Themes → Customize → Product template → Add block → Custom Liquid**.
3. Store your AR product ID in a Shopify product metafield (`custom.ar_product_id`) and paste:

```liquid
{% if product.metafields.custom.ar_product_id != blank %}
  <div id="jewelry-ar-widget"></div>
  <script
    src="https://your-ar-app.example/ar-widget.js"
    data-product="{{ product.metafields.custom.ar_product_id }}"
    data-mode="modal"
    data-api-url="https://api.your-ar-app.example"
    defer
  ></script>
{% endif %}
```

4. Keep any storefront CSP `frame-src` / `script-src` headers allowing `https://your-ar-app.example` if your theme sets custom policies.

---

## 4. WooCommerce (WordPress) Integration

1. Add your WordPress store origin (`https://store.example.com`) under **Storefront Integrations & Allowed Origins** with platform `WooCommerce`.
2. Add the widget loader to your child theme's `functions.php` (rendering only when `_jewelry_ar_product_id` post meta is set on the WooCommerce product):

```php
add_action('woocommerce_after_add_to_cart_button', function () {
  if (!is_product()) {
    return;
  }
  global $product;
  $ar_product_id = get_post_meta($product->get_id(), '_jewelry_ar_product_id', true);
  if (empty($ar_product_id)) {
    return;
  }
  $safe_id = esc_attr($ar_product_id);
  echo '<div id="jewelry-ar-widget"></div>';
  echo '<script src="https://your-ar-app.example/ar-widget.js" data-product="' . $safe_id . '" data-mode="modal" data-api-url="https://api.your-ar-app.example" defer></script>';
});
```

---

## 5. Privacy, Accessibility & Versioning

- **Explicit Consent:** `ar-widget.js` never touches `navigator.mediaDevices.getUserMedia` on page load and never mounts the WebGL iframe until clicked.
- **On-Device Processing:** Video frames remain inside the shopper's browser session; no camera imagery leaves the device.
- **Graceful Fallback:** If a shopper declines camera access or opens the widget on an unsupported browser, the widget switches cleanly to Interactive 3D Viewer / Sample Model / Photo Upload mode.
- **Versioning & Rollback:** Pin storefront integrations to a specific loader version (`ar-widget.v1.js` or CDN path) if rolling back client loader releases, while updating product GLB versions server-side with instant `activeAssetId` switching.
