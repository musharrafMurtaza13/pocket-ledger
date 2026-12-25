export const THEME_KEY = 'theme';

/**
 * Runs in the page head before anything is drawn, so a dark page never flashes white.
 * Until someone picks a theme, the portal follows the device.
 */
export const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem('${THEME_KEY}')}catch(e){}
document.documentElement.dataset.theme=t==='dark'||t==='light'?t:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'})()`;
