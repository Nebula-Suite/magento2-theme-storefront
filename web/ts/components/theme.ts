/**
 * NFT colour-mode toggle.
 *
 * The .dark class is set on <html> before paint by the no-flash inline setter
 * in theme-head.phtml. This component just reflects and flips that state from a
 * header button, persisting the visitor's choice so it sticks across pages and
 * overrides the configured default / OS preference.
 */
import { setItem } from '../util/storage';

export interface ThemeComponent {
    dark: boolean;
    init(): void;
    toggle(): void;
}

const STORAGE_KEY = 'nft-color-mode';

export default function theme(): AlpineComponent<ThemeComponent> {
    return {
        dark: false,
        init(): void {
            this.dark = document.documentElement.classList.contains('dark');
        },
        toggle(): void {
            this.dark = !this.dark;
            document.documentElement.classList.toggle('dark', this.dark);
            // Consent-gated (a preference): persists only when storage is allowed;
            // the toggle still works for the session either way.
            setItem(STORAGE_KEY, this.dark ? 'dark' : 'light', 'preferences');
        },
    };
}
