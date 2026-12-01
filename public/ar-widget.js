/*!
 * Jewelry AR Try-On Embeddable Storefront Widget Loader v1.0.0
 * Zero-dependency loader for Shopify, WooCommerce, and custom HTML storefronts.
 * Privacy: never starts the camera on page load or transmits camera frames off-device.
 */
(function (globalScope, doc) {
  'use strict';

  var WIDGET_VERSION = '1.0.0';
  var STYLE_ID = 'jewelry-ar-widget-styles';
  var DEFAULT_CONTAINER_ID = 'jewelry-ar-widget';

  function injectStyles() {
    if (doc.getElementById(STYLE_ID)) {
      return;
    }
    var style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.jarw-root{font-family:Inter,system-ui,-apple-system,sans-serif;box-sizing:border-box}',
      '.jarw-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 20px;border-radius:999px;border:1px solid #d4af37;background:linear-gradient(135deg,#18181b,#27272a);color:#fef3c7;font-size:14px;font-weight:600;cursor:pointer;transition:transform .15s ease,box-shadow .15s ease}',
      '.jarw-btn:hover{transform:translateY(-1px);box-shadow:0 8px 20px rgba(0,0,0,.22)}',
      '.jarw-btn:focus-visible{outline:2px solid #f59e0b;outline-offset:2px}',
      '.jarw-backdrop{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(9,9,11,.78);backdrop-filter:blur(6px)}',
      '.jarw-dialog{position:relative;width:min(960px,100%);height:min(88vh,740px);background:#09090b;border:1px solid rgba(255,255,255,.14);border-radius:18px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,.55);display:flex;flex-direction:column}',
      '.jarw-header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid rgba(255,255,255,.1);color:#f4f4f5;font-size:13px;font-weight:600}',
      '.jarw-close{border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:4px 10px;font-size:12px;cursor:pointer}',
      '.jarw-close:hover{background:rgba(255,255,255,.16)}',
      '.jarw-frame-wrap{position:relative;flex:1 1 auto;min-height:460px;background:#09090b}',
      '.jarw-frame{width:100%;height:100%;border:0;display:block}',
      '.jarw-inline-card{width:100%;min-height:540px;height:620px;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,.14);background:#09090b;display:flex;flex-direction:column}',
      '.jarw-fallback{padding:14px 16px;border-radius:12px;border:1px solid rgba(245,158,11,.35);background:rgba(24,24,27,.95);color:#fef3c7;font-size:13px;line-height:1.5}',
    ].join('');
    (doc.head || doc.documentElement).appendChild(style);
  }

  function resolveWidgetBaseUrl(scriptEl, explicitBaseUrl) {
    if (explicitBaseUrl) {
      return explicitBaseUrl.replace(/\/+$/, '');
    }
    if (scriptEl && scriptEl.src) {
      try {
        var parsed = new URL(scriptEl.src, globalScope.location.href);
        var dir = parsed.pathname.replace(/\/[^/]*$/, '');
        return parsed.origin + dir;
      } catch {
        return globalScope.location.origin;
      }
    }
    return globalScope.location.origin;
  }

  function buildIframeUrl(options) {
    var base = options.widgetUrl.replace(/\/+$/, '');
    var url = new URL(base + '/', globalScope.location.href);
    url.searchParams.set('embed', 'widget');
    url.searchParams.set('productId', options.productId);
    url.searchParams.set('widgetVersion', WIDGET_VERSION);
    if (options.apiUrl) {
      url.searchParams.set('apiUrl', options.apiUrl);
    }
    if (options.storeOrigin) {
      url.searchParams.set('embedOrigin', options.storeOrigin);
    }
    return url.toString();
  }

  function createIframe(src, title) {
    var iframe = doc.createElement('iframe');
    iframe.className = 'jarw-frame';
    iframe.src = src;
    iframe.title = title;
    iframe.setAttribute('allow', 'camera; fullscreen; accelerometer; gyroscope');
    iframe.setAttribute('loading', 'lazy');
    return iframe;
  }

  function mount(rawConfig) {
    var config = rawConfig || {};
    var productId = String(config.productId || '').trim();
    var container =
      typeof config.container === 'string'
        ? doc.getElementById(config.container)
        : config.container || doc.getElementById(DEFAULT_CONTAINER_ID);

    if (!container) {
      return null;
    }

    injectStyles();
    container.innerHTML = '';

    var root = doc.createElement('div');
    root.className = 'jarw-root';

    if (!productId) {
      var missingBox = doc.createElement('div');
      missingBox.className = 'jarw-fallback';
      missingBox.setAttribute('role', 'status');
      missingBox.textContent = 'Virtual Try-On unavailable: missing data-product identifier.';
      root.appendChild(missingBox);
      container.appendChild(root);
      return { unmount: function () {} };
    }

    var mode = config.mode === 'inline' ? 'inline' : 'modal';
    var buttonLabel = String(config.buttonLabel || 'Try On in AR');
    var widgetUrl = resolveWidgetBaseUrl(config.scriptEl || null, config.widgetUrl);
    var apiUrl = config.apiUrl ? String(config.apiUrl).replace(/\/+$/, '') : widgetUrl;
    var storeOrigin =
      config.storeOrigin || (globalScope.location && globalScope.location.origin) || '';
    var expectedWidgetOrigin = new URL(widgetUrl, globalScope.location.href).origin;

    var activeBackdrop = null;
    var activeIframe = null;
    var triggerBtn = null;
    var messageHandler = null;
    var keyHandler = null;

    function notifyUsageOpen() {
      try {
        if (typeof globalScope.fetch !== 'function') {
          return;
        }
        var sessionId = 'w_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36);
        globalScope
          .fetch(apiUrl + '/api/public/usage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              productId: productId,
              eventType: 'widget_open',
              sessionId: sessionId,
              embedOrigin: storeOrigin,
            }),
          })
          .catch(function () {});
      } catch {
        // Non-blocking telemetry
      }
    }

    function cleanupModalListeners() {
      if (keyHandler) {
        doc.removeEventListener('keydown', keyHandler);
        keyHandler = null;
      }
    }

    function closeModal() {
      cleanupModalListeners();
      if (activeBackdrop && activeBackdrop.parentNode) {
        activeBackdrop.parentNode.removeChild(activeBackdrop);
      }
      activeBackdrop = null;
      activeIframe = null;
      if (triggerBtn && typeof triggerBtn.focus === 'function') {
        triggerBtn.focus();
      }
    }

    function openModal() {
      if (activeBackdrop) {
        return;
      }
      notifyUsageOpen();

      var backdrop = doc.createElement('div');
      backdrop.className = 'jarw-backdrop';
      backdrop.setAttribute('data-jarw-modal', 'true');

      var dialog = doc.createElement('div');
      dialog.className = 'jarw-dialog';
      dialog.setAttribute('role', 'dialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-label', 'Jewelry Virtual Try-On');

      var header = doc.createElement('div');
      header.className = 'jarw-header';
      var titleSpan = doc.createElement('span');
      titleSpan.textContent = 'Virtual Try-On Studio';
      var closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'jarw-close';
      closeBtn.setAttribute('aria-label', 'Close Virtual Try-On');
      closeBtn.textContent = 'Close';
      closeBtn.addEventListener('click', closeModal);
      header.appendChild(titleSpan);
      header.appendChild(closeBtn);

      var frameWrap = doc.createElement('div');
      frameWrap.className = 'jarw-frame-wrap';
      var iframe = createIframe(
        buildIframeUrl({
          widgetUrl: widgetUrl,
          apiUrl: apiUrl,
          productId: productId,
          storeOrigin: storeOrigin,
        }),
        'Jewelry Virtual Try-On',
      );
      activeIframe = iframe;
      frameWrap.appendChild(iframe);

      dialog.appendChild(header);
      dialog.appendChild(frameWrap);
      backdrop.appendChild(dialog);
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop) {
          closeModal();
        }
      });

      keyHandler = function (ev) {
        if (ev.key === 'Escape') {
          closeModal();
        }
      };
      doc.addEventListener('keydown', keyHandler);

      doc.body.appendChild(backdrop);
      activeBackdrop = backdrop;
      closeBtn.focus();
    }

    messageHandler = function (ev) {
      if (!ev.data || typeof ev.data !== 'object') {
        return;
      }
      var fromSameWidgetOrigin = ev.origin === expectedWidgetOrigin;
      var fromActiveIframe = Boolean(activeIframe && ev.source === activeIframe.contentWindow);
      if (!fromSameWidgetOrigin && !fromActiveIframe) {
        return;
      }
      if (ev.data.type === 'jewelry-ar-widget:close') {
        closeModal();
      }
    };
    globalScope.addEventListener('message', messageHandler);

    if (mode === 'inline') {
      var inlineCard = doc.createElement('div');
      inlineCard.className = 'jarw-inline-card';
      var inlineBtn = doc.createElement('button');
      inlineBtn.type = 'button';
      inlineBtn.className = 'jarw-btn';
      inlineBtn.style.margin = 'auto';
      inlineBtn.textContent = buttonLabel;
      inlineBtn.addEventListener('click', function () {
        notifyUsageOpen();
        inlineCard.innerHTML = '';
        inlineCard.appendChild(
          createIframe(
            buildIframeUrl({
              widgetUrl: widgetUrl,
              apiUrl: apiUrl,
              productId: productId,
              storeOrigin: storeOrigin,
            }),
            'Jewelry Virtual Try-On',
          ),
        );
      });
      inlineCard.appendChild(inlineBtn);
      root.appendChild(inlineCard);
    } else {
      triggerBtn = doc.createElement('button');
      triggerBtn.type = 'button';
      triggerBtn.className = 'jarw-btn';
      triggerBtn.textContent = buttonLabel;
      triggerBtn.addEventListener('click', openModal);
      root.appendChild(triggerBtn);
    }

    container.appendChild(root);

    return {
      mode: mode,
      productId: productId,
      unmount: function () {
        closeModal();
        if (messageHandler) {
          globalScope.removeEventListener('message', messageHandler);
          messageHandler = null;
        }
        container.innerHTML = '';
      },
    };
  }

  function autoInit() {
    var scripts = doc.querySelectorAll('script[data-product]');
    for (var i = 0; i < scripts.length; i += 1) {
      var scriptEl = scripts[i];
      if (scriptEl.getAttribute('data-jarw-initialized') === 'true') {
        continue;
      }
      scriptEl.setAttribute('data-jarw-initialized', 'true');
      var containerId = scriptEl.getAttribute('data-target') || DEFAULT_CONTAINER_ID;
      var containerEl = doc.getElementById(containerId);
      if (!containerEl) {
        continue;
      }
      mount({
        container: containerEl,
        productId: scriptEl.getAttribute('data-product'),
        mode: scriptEl.getAttribute('data-mode') || 'modal',
        apiUrl: scriptEl.getAttribute('data-api-url') || undefined,
        widgetUrl: scriptEl.getAttribute('data-widget-url') || undefined,
        buttonLabel: scriptEl.getAttribute('data-button-label') || 'Try On in AR',
        scriptEl: scriptEl,
      });
    }
  }

  globalScope.JewelryArWidget = {
    version: WIDGET_VERSION,
    mount: mount,
    autoInit: autoInit,
  };

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', autoInit);
  } else {
    autoInit();
  }
})(window, document);
