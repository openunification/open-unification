// Copy-to-clipboard for the participation prompt.
document.addEventListener('click', function (e) {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const src = document.getElementById(btn.getAttribute('data-copy'));
  navigator.clipboard.writeText(src.textContent).then(() => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = 'Copy'; }, 1800); });
});
