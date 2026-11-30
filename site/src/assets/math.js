// Renders $...$ inline math with KaTeX. trust:false and strict mode prevent \href/\url/HTML injection.
document.addEventListener('DOMContentLoaded', function () {
  if (typeof renderMathInElement !== 'function') return;
  renderMathInElement(document.getElementById('main'), {
    delimiters: [{ left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
    throwOnError: false, trust: false, strict: 'ignore', maxExpand: 500, maxSize: 20,
    ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option', 'select'],
  });
});
