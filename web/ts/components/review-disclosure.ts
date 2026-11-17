/**
 * Opens the PDP review form disclosure when the page address targets the form
 * (a "write a review" link, or a later `hashchange`), and when a control inside
 * it fails native validation. A closed <details> would otherwise swallow both.
 * `invalid` does not bubble, hence the capture listener.
 */
export default function initReviewDisclosure(): void {
    document.querySelectorAll<HTMLDetailsElement>('details[data-nft-review-disclosure]').forEach((details) => {
        const openIfTargeted = (): void => {
            if (details.id && window.location.hash === `#${details.id}`) {
                details.open = true;
            }
        };
        openIfTargeted();
        window.addEventListener('hashchange', openIfTargeted);
        details.addEventListener(
            'invalid',
            () => {
                details.open = true;
            },
            true,
        );
    });
}
