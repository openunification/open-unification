// Copy-to-clipboard for the participation prompt, with a fallback for browsers that refuse clipboard access.
document.addEventListener('click', function (e) {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const src = document.getElementById(btn.getAttribute('data-copy'));
  const flash = (msg) => { btn.textContent = msg; setTimeout(() => { btn.textContent = 'Copy'; }, 2200); };
  const fallback = () => {
    // Select the text so the user can copy it by hand if even execCommand is unavailable.
    const range = document.createRange(); range.selectNodeContents(src);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    flash(ok ? 'Copied' : 'Press Ctrl+C');
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(src.textContent).then(() => flash('Copied'), fallback);
  else fallback();
});
