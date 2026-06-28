(function () {
    var themeItems = document.querySelectorAll('.theme-item');

    // Helper to check if a theme file is for a light theme
    function isLight(themePath) {
        if (!themePath) return false;
        var p = themePath.toLowerCase();
        // Morph, Quartz, Sketchy, Minty, Materia and Default Bootstrap are light themes
        return p.includes('morph') || 
               p.includes('quartz') || 
               p.includes('sketchy') || 
               p.includes('minty') || 
               p.includes('materia') || 
               p.includes('bootstrap.css') ||
               p.includes('bootstrap.min.css');
    }

    // Apply saved theme on startup
    var savedTheme = localStorage.getItem('selectedTheme');
    if (savedTheme) {
        var linkTag = document.getElementById("mainCSS");
        if (linkTag) {
            linkTag.setAttribute("href", savedTheme);
        }
        // Set appropriate light/dark mode attribute
        document.documentElement.setAttribute('data-bs-theme', isLight(savedTheme) ? 'light' : 'dark');
        
        // Sync the checkbox switch state if it exists
        var modeSwitch = document.getElementById('flexSwitchCheckDefault');
        if (modeSwitch) {
            modeSwitch.checked = !isLight(savedTheme);
        }
    }

    // Add a click event listener to each theme item
    themeItems.forEach(function (item) {
        item.addEventListener('click', function (e) {
            e.preventDefault();

            var themeName = this.textContent.trim();
            console.log('Selected theme:', themeName);

            var cssFileToReference = "";
            var linkTag = document.getElementById("mainCSS");
            if (!linkTag) return;

            switch (themeName) {
                case "Slate":
                    cssFileToReference = "/css/Themes/Slate.bootstrap.min.css";
                    break;
                case "Solar":
                    cssFileToReference = "/css/Themes/Solar.bootstrap.min.css";
                    break;
                case "Superhero":
                    cssFileToReference = "/css/Themes/Superhero.bootstrap.min.css";
                    break;
                case "Vapor":
                    cssFileToReference = "/css/Themes/Vapor.bootstrap.min.css";
                    break;
                case "Morph":
                    cssFileToReference = "/css/Themes/Morph.bootstrap.min.css";
                    break;
                case "Quartz":
                    cssFileToReference = "/css/Themes/Quartz.bootstrap.min.css";
                    break;
                case "Sketchy":
                    cssFileToReference = "/css/Themes/Sketchy.bootstrap.min.css";
                    break;
                case "Minty":
                    cssFileToReference = "/css/Themes/Minty.bootstrap.min.css";
                    break;
                case "Materia":
                    cssFileToReference = "/css/Themes/Materia.bootstrap.min.css";
                    break;
                default: // "Default" / fallbacks
                    cssFileToReference = "/lib/bootstrap/dist/css/bootstrap.css";
            }

            linkTag.setAttribute("href", cssFileToReference);
            localStorage.setItem('selectedTheme', cssFileToReference);

            // Set appropriate light/dark mode attribute
            var lightMode = isLight(cssFileToReference);
            document.documentElement.setAttribute('data-bs-theme', lightMode ? 'light' : 'dark');

            // Sync the checkbox switch state if it exists
            var modeSwitch = document.getElementById('flexSwitchCheckDefault');
            if (modeSwitch) {
                modeSwitch.checked = !lightMode;
            }
        });
    });
})();