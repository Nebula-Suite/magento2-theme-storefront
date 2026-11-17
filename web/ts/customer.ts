/**
 * NFT customer bundle — deferred, loaded only on the customer address form
 * (the template emits the <script> for it). Registers nftAddress against the
 * Alpine that nft-core owns; it does not import Alpine, so Alpine ships once.
 */
import address from './components/address';

if (!window.__nftCustomerReady) {
    window.__nftCustomerReady = true;
    document.addEventListener('alpine:init', () => {
        window.Alpine.data('nftAddress', address);
    });
}
