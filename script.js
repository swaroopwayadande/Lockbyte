/* Lockbyte landing page — minimal progressive enhancement. */
(() => {
  const header = document.querySelector('.site-header');
  const toggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('site-nav');

  if (header && toggle && nav) {
    const setOpen = (open) => {
      header.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
    };

    toggle.addEventListener('click', () => {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });

    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && header.classList.contains('nav-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    document.addEventListener('click', (event) => {
      if (header.classList.contains('nav-open') && !header.contains(event.target)) {
        setOpen(false);
      }
    });

    window.addEventListener('resize', () => {
      if (window.matchMedia('(min-width: 960px)').matches) setOpen(false);
    });
  }

  const status = document.getElementById('copy-status');

  const fallbackCopy = (text) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (!ok) throw new Error('Copy failed');
  };

  const copyText = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return;
      } catch {
        // Fall through to the legacy copy path when clipboard permission is denied.
      }
    }
    fallbackCopy(text);
  };

  document.querySelectorAll('[data-copy]').forEach((button) => {
    const target = document.getElementById(button.dataset.copy);
    const label = button.querySelector('[data-copy-label]');
    if (!target || !label) return;

    const original = label.textContent;
    let timer;

    button.addEventListener('click', async () => {
      try {
        await copyText(target.textContent.trim());
        label.textContent = 'Copied';
        if (status) status.textContent = 'Command copied to clipboard.';
      } catch {
        label.textContent = 'Failed';
        if (status) status.textContent = 'Copy failed. Select the command and copy it manually.';
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        label.textContent = original;
        if (status) status.textContent = '';
      }, 2000);
    });
  });
})();
