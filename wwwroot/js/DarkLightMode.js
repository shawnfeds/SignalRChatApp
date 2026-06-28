document.getElementById("ModeTheme").addEventListener('click', () => {
    const html = document.documentElement;
    const current = html.getAttribute('data-bs-theme');
    const next = (current === 'dark') ? 'light' : 'dark';

    html.setAttribute('data-bs-theme', next);
    localStorage.setItem('selectedMode', next);
});