/**
 * NFT cart bundle — deferred, loaded on the cart page.
 *
 * Adds a live character count on the gift-message textarea (pure progressive
 * enhancement). Guarded so a double load is harmless.
 *
 * The native checkout used to be co-bundled here; it is now the standalone
 * Nebula_Checkout module, which ships its own self-contained bundle.
 */
const wireGiftCount = (): void => {
    document
        .querySelectorAll<HTMLTextAreaElement>('[data-nft-gift-count-input]')
        .forEach((textarea) => {
            const counter = textarea
                .closest('[data-nft-gift-message]')
                ?.querySelector<HTMLElement>('[data-nft-gift-count]');
            if (!counter) {
                return;
            }
            const update = (): void => {
                counter.textContent = String(textarea.value.length);
            };
            textarea.addEventListener('input', update);
            update();
        });
};

if (!window.__nftCartReady) {
    window.__nftCartReady = true;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', wireGiftCount);
    } else {
        wireGiftCount();
    }
}
