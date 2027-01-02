/**
 * Nebula Storefront product gallery component (S-19).
 *
 * A scroll-snap track of slides plus thumbnails. Swipe is native scrolling; prev/next,
 * thumbnails and arrow keys scroll the track, and the settled scroll position
 * sets the active item. The image set is passed in from the template (built from
 * the Gallery block's getGalleryImages). No third party gallery library.
 *
 * The lightbox magnifies with a two-finger pinch, a trackpad pinch (ctrl+wheel), a
 * double click or tap, the zoom buttons and the + and - keys. A zoomed image pans
 * by dragging or with the arrow keys. It is a transform only, so nothing reflows.
 */
import { readConfig } from '../util/config';

export interface GalleryImage {
    main: string;
    large?: string; // 2x of main, the srcset candidate for high-density screens
    width?: number; // served size of main
    height?: number;
    large_width?: number;
    srcset?: string; // width ladder of the stage image; wins over the main/large pair
    thumb_width?: number;
    thumb_height?: number;
    full?: string; // original, full-resolution URL used by the lightbox (falls back to main)
    thumb: string;
    caption: string;
    media_type?: string; // 'image' | 'external-video'
    video_url?: string; // embeddable iframe URL for external-video items
    provider?: string;
    video_title?: string; // accessible name for the player iframe
    spin?: boolean; // a frame of a 360 spin, played by the showcase layout
    focus?: string; // focal point as an object-position value, from a `focus:x,y` label
}

/** Detail of nft-variant-images, sent by nftConfigurable. */
export interface VariantImagesDetail {
    images?: GalleryImage[];
    /** gallery_switch_strategy: 'prepend' keeps the parent's images after the variant's. */
    strategy?: 'replace' | 'prepend';
}

/** Lightbox magnification bounds; each button or key press moves one whole step. */
export const MAX_SCALE = 4;
const SCALE_STEP = 1;
/** How long a thumbnail click holds the scroll spy when no scrollend arrives. */
const SCROLL_HOLD_MS = 1500;
/** Share of the viewport one arrow key press pans a zoomed image. */
const PAN_STEP = 0.1;

interface Point {
    x: number;
    y: number;
}

export interface GalleryComponent {
    images: GalleryImage[];
    variantImages: GalleryImage[];
    active: number;
    scrollTarget: number | null;
    playing: boolean;
    zoomOpened: boolean;
    thumbLabelTemplate: string;
    counterTemplate: string;
    slideLabelTemplate: string;
    imageAltTemplate: string;
    zoomLabel: string;
    playLabel: string;
    productName: string;
    stacked: boolean;
    scrollSpy: boolean;
    announcement: string;
    scale: number;
    panX: number;
    panY: number;
    gesturing: boolean;
    init(): void;
    thumbLabel(index: number): string;
    slideLabel(index: number): string;
    altFor(image: GalleryImage | undefined, index: number): string;
    slideActionLabel(image: GalleryImage): string;
    syncLayout(): void;
    watchSlides(): void;
    applyFocus(): void;
    spyOn(index: number): void;
    revealActive(): void;
    slideElement(index: number): HTMLElement | undefined;
    announce(): void;
    select(index: number): void;
    go(index: number): void;
    next(): void;
    prev(): void;
    onKeydown(event: KeyboardEvent): void;
    syncFromScroll(): void;
    releaseScroll(): void;
    scrollToActive(): void;
    onStageClick(event?: Event): void;
    srcsetFor(image: GalleryImage): string | null;
    isActive(index: number): boolean;
    isInert(index: number): boolean;
    setVariant(images?: GalleryImage[] | CustomEvent<VariantImagesDetail>): void;
    resetVariant(): void;
    playVideo(): void;
    resetVideoFrame(): void;
    videoFrame(): HTMLIFrameElement | null;
    openZoom(): void;
    zoomIn(): void;
    zoomOut(): void;
    resetScale(): void;
    setScale(next: number, origin?: Point): void;
    clampPan(): void;
    viewportOffset(event: { clientX: number; clientY: number }): Point;
    onPointerDown(event: PointerEvent): void;
    onPointerMove(event: PointerEvent): void;
    onPointerUp(event: PointerEvent): void;
    onWheel(event: WheelEvent): void;
    onDoubleClick(event: MouseEvent): void;
    readonly zoomStyle: Record<string, string>;
    readonly canZoomIn: boolean;
    readonly canZoomOut: boolean;
    readonly displayed: GalleryImage[];
    readonly clientThumbs: GalleryImage[];
    readonly mainAlt: string;
    readonly mainWidth: number | undefined;
    readonly mainHeight: number | undefined;
    readonly counter: string;
    readonly zoomSrc: string;
    readonly lightboxSrc: string | null;
    readonly isVideo: boolean;
}

/**
 * Add autoplay=1 to an embed URL, so the press that loads the player also starts it
 * (YouTube and Vimeo otherwise show a start screen that needs a second press).
 *
 * @param {string} url Embeddable iframe URL; an unparsable one is returned as is.
 * @returns {string} The URL with autoplay=1, or '' for an empty URL.
 */
export function withAutoplay(url: string): string {
    if (!url) {
        return '';
    }
    try {
        const parsed = new URL(url);
        parsed.searchParams.set('autoplay', '1');
        return parsed.toString();
    } catch {
        return url;
    }
}

export default function gallery(): AlpineComponent<GalleryComponent> {
    // Gesture bookkeeping lives outside the reactive component: it changes on every
    // pointermove and nothing renders from it.
    const pointers = new Map<number, Point>();
    // The previous two-finger sample; null unless two pointers are down.
    let pinch: { distance: number; mid: Point } | null = null;
    // The `stack-index` scroll spy; replaced whenever the rendered slides change.
    let spy: IntersectionObserver | null = null;

    // Distance and midpoint of the first two pointers.
    const pinchSample = (): { distance: number; mid: Point } | null => {
        const [a, b] = [...pointers.values()];
        if (!a || !b) {
            return null;
        }
        return {
            distance: Math.hypot(b.x - a.x, b.y - a.y),
            mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        };
    };

    return {
        images: [],
        // Non empty while a configurable variant is selected; takes over display.
        variantImages: [],
        active: 0,
        // The slide a prev/next/thumbnail scroll is heading for, until the track reaches it.
        scrollTarget: null,
        // True once the shopper clicks play on a video item (poster -> iframe).
        playing: false,
        // The lightbox <img> gets no src until the first open: a closed <dialog> still
        // downloads a bound src, which cost every PDP view the full-size original.
        zoomOpened: false,
        // Overridden from data-thumb-label: translations go through HTML
        // attribute escaping, never into an Alpine expression literal.
        thumbLabelTemplate: 'View image %1',
        counterTemplate: '%1 of %2',
        slideLabelTemplate: 'Image %1 of %2',
        imageAltTemplate: 'Product image %1',
        zoomLabel: 'View full size image',
        playLabel: 'Play video',
        productName: '',
        // True while a stacked layout (stack, grid) shows every slide at once. The layout
        // CSS decides, through --gallery-stacked, so the container query stays the one
        // breakpoint; below it the same layout is the scroll-snap track.
        stacked: false,
        // `stack-index`: while stacked, the slide in view becomes the active item, so the
        // thumbnail index beside the stack follows the page scroll.
        scrollSpy: false,
        // Text of the polite live region. Empty until the shopper changes slide, so
        // nothing is announced on page load.
        announcement: '',
        // Lightbox magnification: 1 is fitted. The pan is in CSS pixels from the centre.
        scale: 1,
        panX: 0,
        panY: 0,
        // True while fingers or the mouse are down, so the transform follows without easing.
        gesturing: false,

        // CSP build: x-data is a bare name, the image set is read from the JSON
        // island emitted as the first child of the x-data element.
        init() {
            this.images = readConfig<GalleryImage[]>(this.$el, []);
            this.thumbLabelTemplate = this.$el.dataset.thumbLabel || this.thumbLabelTemplate;
            this.counterTemplate = this.$el.dataset.counterLabel || this.counterTemplate;
            this.slideLabelTemplate = this.$el.dataset.slideLabel || this.slideLabelTemplate;
            this.imageAltTemplate = this.$el.dataset.imageAlt || this.imageAltTemplate;
            this.zoomLabel = this.$el.dataset.zoomLabel || this.zoomLabel;
            this.playLabel = this.$el.dataset.playLabel || this.playLabel;
            this.productName = this.$el.dataset.productName || '';
            this.scrollSpy = 'scrollSpy' in this.$el.dataset;
            this.syncLayout();
            if (typeof ResizeObserver !== 'undefined') {
                new ResizeObserver(() => this.syncLayout()).observe(this.$el);
            }
            this.$nextTick(() => {
                this.applyFocus();
                this.watchSlides();
            });
        },
        // Mirrors each slide's data-focus onto --focus through the CSSOM, which style-src-attr does not police.
        // x-for reuses images by index across variants, so a slide without focus must drop the old crop.
        applyFocus() {
            const track = this.$refs.track as HTMLElement | undefined;
            track?.querySelectorAll<HTMLElement>('.gallery-media').forEach((media) => {
                if (media.dataset.focus) media.style.setProperty('--focus', media.dataset.focus);
                else media.style.removeProperty('--focus');
            });
        },
        // Observes the rendered slides against a thin band 40% down the viewport; the slide
        // crossing it is the one in view. Re-run whenever a variant set replaces the slides.
        watchSlides() {
            if (!this.scrollSpy || typeof IntersectionObserver === 'undefined') {
                return;
            }
            spy?.disconnect();
            spy = new IntersectionObserver((entries) => {
                entries.filter((entry) => entry.isIntersecting)
                    .forEach((entry) => this.spyOn(Number((entry.target as HTMLElement).dataset.index)));
            }, { rootMargin: '-40% 0px -59% 0px' });
            const track = this.$refs.track as HTMLElement | undefined;
            track?.querySelectorAll('.gallery-slide').forEach((slide) => spy?.observe(slide));
        },
        // Not announced: the live region would talk over every scroll.
        spyOn(index) {
            if (!this.stacked || !Number.isInteger(index) || index >= this.displayed.length) {
                return;
            }
            // A thumbnail click scrolls past other slides; they must not take over on the way.
            if (this.scrollTarget !== null) {
                if (index === this.scrollTarget) {
                    this.scrollTarget = null;
                }
                return;
            }
            this.active = index;
        },
        // Stacked, selecting an item scrolls the page to its slide instead of the track.
        revealActive() {
            const slide = this.slideElement(this.active);
            if (!slide) {
                return;
            }
            this.scrollTarget = this.scrollSpy ? this.active : null;
            // The target can sit too low to reach the spy band; the scroll ending releases it.
            // The timer covers no scroll at all (page end) and browsers without scrollend.
            window.addEventListener('scrollend', () => this.releaseScroll(), { once: true });
            const held = this.scrollTarget;
            window.setTimeout(() => {
                if (this.scrollTarget === held) {
                    this.releaseScroll();
                }
            }, SCROLL_HOLD_MS);
            const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            slide.scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' });
        },
        syncLayout() {
            const stacked = getComputedStyle(this.$el).getPropertyValue('--gallery-stacked').trim() === '1';
            if (stacked === this.stacked) {
                return;
            }
            this.stacked = stacked;
            this.playing = false;
            this.resetVideoFrame();
            if (!stacked) {
                this.$nextTick(() => this.scrollToActive());
            }
        },

        get displayed() {
            return this.variantImages.length ? this.variantImages : this.images;
        },
        // The product's own thumbnails are server rendered, so the rail is laid out
        // before Alpine runs. Only a variant set, which the server never saw, is
        // rendered client side.
        get clientThumbs() {
            return this.variantImages.length ? this.displayed : [];
        },
        get mainAlt() {
            return this.altFor(this.displayed[this.active], this.active);
        },
        get mainWidth() {
            return this.displayed[this.active]?.width;
        },
        get mainHeight() {
            return this.displayed[this.active]?.height;
        },
        // Full-resolution source for the lightbox; falls back to the medium main.
        get zoomSrc() {
            const current = this.displayed[this.active];
            return current ? current.full || current.main : '';
        },
        // null removes the attribute under Alpine, so nothing is requested.
        get lightboxSrc() {
            return this.zoomOpened ? this.zoomSrc : null;
        },
        get counter() {
            return this.counterTemplate
                .replace('%1', String(this.active + 1))
                .replace('%2', String(this.displayed.length));
        },
        get zoomStyle() {
            return { transform: `translate(${this.panX}px, ${this.panY}px) scale(${this.scale})` };
        },
        get canZoomIn() {
            return this.scale < MAX_SCALE;
        },
        get canZoomOut() {
            return this.scale > 1;
        },
        get isVideo() {
            return this.displayed[this.active]?.media_type === 'external-video';
        },

        select(index) {
            if (index >= 0 && index < this.displayed.length) {
                this.active = index;
                this.playing = false; // reset play state when switching items
                this.resetVideoFrame();
                this.resetScale();
                if (this.stacked) {
                    this.revealActive();
                } else {
                    // The track is display:none while a video plays; scroll once x-show has revealed it.
                    this.$nextTick(() => this.scrollToActive());
                }
                this.announce();
            }
        },
        // Like select, but wraps past either end.
        go(index) {
            const count = this.displayed.length;
            if (count) {
                this.select(((index % count) + count) % count);
            }
        },
        next() {
            this.go(this.active + 1);
        },
        prev() {
            this.go(this.active - 1);
        },
        // Arrow keys on the stage, the thumbnail rail, the pager dots and the lightbox.
        // Left and Right follow the reading direction; Up and Down serve the vertical desktop rail.
        onKeydown(event) {
            if ((event.target as Element | null)?.closest?.('dialog')) {
                if (event.key === '+' || event.key === '=') {
                    event.preventDefault();
                    this.zoomIn();
                    return;
                }
                if (event.key === '-') {
                    event.preventDefault();
                    this.zoomOut();
                    return;
                }
                if (event.key === '0') {
                    event.preventDefault();
                    this.resetScale();
                    return;
                }
                const viewport = this.$refs.zoomViewport as HTMLElement | undefined;
                const pans: Record<string, Point> = {
                    ArrowLeft: { x: 1, y: 0 },
                    ArrowRight: { x: -1, y: 0 },
                    ArrowUp: { x: 0, y: 1 },
                    ArrowDown: { x: 0, y: -1 },
                };
                // Zoomed in, the arrows move around the image instead of changing it.
                if (this.scale > 1 && viewport && event.key in pans) {
                    event.preventDefault();
                    this.panX += pans[event.key].x * viewport.clientWidth * PAN_STEP;
                    this.panY += pans[event.key].y * viewport.clientHeight * PAN_STEP;
                    this.clampPan();
                    return;
                }
            }
            // Stacked, the arrow keys belong to the page scroll, except inside the lightbox and
            // the `stack-index` thumbnail index.
            if (this.stacked && !(event.target as Element | null)?.closest?.('dialog, .gallery-thumbs')) {
                return;
            }
            const rtl = getComputedStyle(this.$el).direction === 'rtl';
            const steps: Record<string, number> = {
                ArrowLeft: rtl ? 1 : -1,
                ArrowRight: rtl ? -1 : 1,
                ArrowUp: -1,
                ArrowDown: 1,
            };
            const rail = (event.target as Element | null)?.closest('.gallery-thumbs, .gallery-pager');
            const items = rail
                ? [...rail.querySelectorAll<HTMLElement>('button')].filter((item) => item.getClientRects().length)
                : [];
            // Stacked, the scroll spy moves `active` while focus stays put; a step starts from what has focus.
            const focused = items.indexOf(event.target as HTMLElement);
            const from = focused >= 0 ? focused : this.active;
            let target: number;
            if (event.key in steps) {
                target = from + steps[event.key];
            } else if (event.key === 'Home') {
                target = 0;
            } else if (event.key === 'End') {
                target = this.displayed.length - 1;
            } else {
                return;
            }
            event.preventDefault();
            this.go(target);
            items[this.active]?.focus();
        },
        // A swipe, a trackpad scroll or scroll-snap settling picks the active item.
        syncFromScroll() {
            const track = this.$refs.track as HTMLElement | undefined;
            if (!track?.clientWidth) {
                return;
            }
            const index = Math.round(Math.abs(track.scrollLeft) / track.clientWidth);
            // A stalled main thread can fire the debounce mid smooth scroll; that
            // intermediate slide must not overwrite the one the shopper picked.
            if (this.scrollTarget !== null) {
                if (index === this.scrollTarget) {
                    this.scrollTarget = null;
                }
                return;
            }
            if (index !== this.active && index < this.displayed.length) {
                this.active = index;
                this.playing = false;
                this.resetVideoFrame();
                this.resetScale();
                this.announce();
            }
        },
        // Pointer, touch or wheel on the track: the shopper takes over from a running scroll.
        releaseScroll() {
            this.scrollTarget = null;
        },
        // Every slide is exactly one track wide, so the target is absolute. A relative
        // scrollBy lands wrong when a smooth scroll is still running. scrollLeft runs
        // negative under RTL.
        scrollToActive() {
            const track = this.$refs.track as HTMLElement | undefined;
            if (this.stacked || !track?.clientWidth) {
                return;
            }
            const rtl = getComputedStyle(track).direction === 'rtl';
            const left = this.active * track.clientWidth * (rtl ? -1 : 1);
            // Already there fires no scroll event, so nothing would clear the target.
            this.scrollTarget = Math.abs(track.scrollLeft - left) < 1 ? null : this.active;
            track.scrollTo({ left });
        },
        // The stage is the zoom trigger for an image and the play trigger for a video.
        // Stacked, every slide is on screen, so the clicked one becomes the active item first.
        onStageClick(event) {
            if (this.stacked) {
                const slide = (event?.target as Element | null)?.closest<HTMLElement>('.gallery-slide');
                const index = Number(slide?.dataset.index);
                if (!slide || !Number.isInteger(index) || index >= this.displayed.length) {
                    return;
                }
                if (index !== this.active) {
                    this.active = index;
                    this.playing = false;
                    this.resetVideoFrame();
                }
            }
            if (this.isVideo) {
                this.playVideo();
            } else {
                this.openZoom();
            }
        },
        // Variant image sets carry no large size; null drops srcset so src decides.
        srcsetFor(image) {
            if (image.srcset) {
                return image.srcset;
            }
            if (!image.large || !image.width || !image.large_width) {
                return null;
            }
            return `${image.main} ${image.width}w, ${image.large} ${image.large_width}w`;
        },
        thumbLabel(index) {
            return this.thumbLabelTemplate.replace('%1', String(index + 1));
        },
        slideLabel(index) {
            return this.slideLabelTemplate
                .replace('%1', String(index + 1))
                .replace('%2', String(this.displayed.length));
        },
        // Variant sets from configurable.ts carry an empty caption when the image has
        // no label, so the product name, then a numbered label, stand in.
        altFor(image, index) {
            if (!image) {
                return '';
            }
            return image.caption || this.productName || this.imageAltTemplate.replace('%1', String(index + 1));
        },
        slideActionLabel(image) {
            return image.media_type === 'external-video' ? this.playLabel : this.zoomLabel;
        },
        announce() {
            this.announcement = this.slideLabel(this.active);
        },
        isActive(index) {
            return this.active === index;
        },
        // Off-screen slides of the track are inert; a stacked layout has none off screen.
        isInert(index) {
            return !this.stacked && !this.isActive(index);
        },
        // The rendered slide for an item: server slides hide once a variant set replaces them.
        slideElement(index) {
            const track = this.$refs.track as HTMLElement | undefined;
            return [...(track?.querySelectorAll<HTMLElement>('.gallery-slide') ?? [])]
                .filter((slide) => slide.getClientRects().length)[index];
        },
        setVariant(images) {
            let detail: VariantImagesDetail | undefined;
            if (Array.isArray(images)) {
                detail = { images };
            } else if (images && typeof images === 'object' && 'detail' in images) {
                detail = images.detail;
            } else if (this.$event && typeof this.$event === 'object' && 'detail' in this.$event) {
                detail = (this.$event as CustomEvent<VariantImagesDetail>).detail;
            }
            const variant = Array.isArray(detail?.images) ? detail.images : [];
            const kept = variant.length && detail?.strategy === 'prepend'
                ? this.images.filter((image) => !variant.some((v) => v.main === image.main))
                : [];
            this.variantImages = [...variant, ...kept];
            this.active = 0;
            this.playing = false;
            this.resetVideoFrame();
            this.resetScale();
            this.$nextTick(() => {
                this.scrollToActive();
                this.applyFocus();
                this.watchSlides();
            });
        },
        // nft-variant-images-reset: the selection no longer names a variant, so the parent's set returns.
        resetVariant() {
            this.setVariant([]);
        },
        // Poster click: reveal and start the video by setting the iframe src imperatively.
        // The iframe carries no Alpine expression (the CSP build throws on any
        // expression bound to an <iframe>), so it is driven from here.
        playVideo() {
            if (!this.isVideo) {
                return;
            }
            this.playing = true;
            const frame = this.videoFrame();
            const current = this.displayed[this.active];
            // Stacked, the player takes the place of its own slide; resetVideoFrame puts it back.
            const slide = this.stacked ? this.slideElement(this.active) : undefined;
            if (frame && slide) {
                slide.append(frame);
            }
            if (frame) {
                frame.title = current?.video_title || current?.caption || frame.title;
                frame.src = withAutoplay(current?.video_url || '');
            }
        },
        // Clear the iframe src so a playing video stops when the item changes.
        resetVideoFrame() {
            const frame = this.videoFrame();
            if (frame) {
                frame.src = '';
                if (frame.closest?.('.gallery-slide')) {
                    this.$root.querySelector('.gallery-frame')?.prepend(frame);
                }
            }
        },
        // Queried rather than an x-ref: the iframe is x-ignore, and Alpine skips
        // every directive on an ignored element, x-ref included.
        videoFrame() {
            return this.$root.querySelector<HTMLIFrameElement>('.gallery-frame iframe');
        },
        // Open the full-size lightbox for the current image. Driven imperatively
        // via the x-ref (native <dialog>.showModal gives top-layer, Escape and
        // focus handling for free, and the CSP build forbids expressions on the
        // dialog itself). Videos play in-frame, so they never open the lightbox.
        openZoom() {
            if (this.isVideo) {
                return;
            }
            this.zoomOpened = true;
            const dialog = this.$refs.zoomDialog as HTMLDialogElement | undefined;
            dialog?.showModal();
        },
        zoomIn() {
            this.setScale(this.scale + SCALE_STEP);
        },
        zoomOut() {
            this.setScale(this.scale - SCALE_STEP);
        },
        // Also the dialog's close handler, so Escape and a backdrop click reset too.
        resetScale() {
            this.scale = 1;
            this.panX = 0;
            this.panY = 0;
            this.gesturing = false;
            pointers.clear();
            pinch = null;
        },
        // Scale within bounds, keeping `origin` (an offset from the viewport centre)
        // under the pointer.
        setScale(next, origin = { x: 0, y: 0 }) {
            const target = Math.min(MAX_SCALE, Math.max(1, next));
            const ratio = target / this.scale;
            this.panX = origin.x - (origin.x - this.panX) * ratio;
            this.panY = origin.y - (origin.y - this.panY) * ratio;
            this.scale = target;
            this.clampPan();
        },
        // Keep the viewport covered: an edge of the image never comes inside it.
        clampPan() {
            const viewport = this.$refs.zoomViewport as HTMLElement | undefined;
            const maxX = viewport ? (viewport.clientWidth * (this.scale - 1)) / 2 : 0;
            const maxY = viewport ? (viewport.clientHeight * (this.scale - 1)) / 2 : 0;
            this.panX = Math.min(maxX, Math.max(-maxX, this.panX)) || 0;
            this.panY = Math.min(maxY, Math.max(-maxY, this.panY)) || 0;
        },
        viewportOffset(event) {
            const viewport = this.$refs.zoomViewport as HTMLElement | undefined;
            const rect = viewport?.getBoundingClientRect();
            if (!rect) {
                return { x: 0, y: 0 };
            }
            return {
                x: event.clientX - rect.left - rect.width / 2,
                y: event.clientY - rect.top - rect.height / 2,
            };
        },
        onPointerDown(event) {
            if (event.pointerType === 'mouse' && event.button !== 0) {
                return;
            }
            pointers.set(event.pointerId, this.viewportOffset(event));
            (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
            pinch = pinchSample();
            this.gesturing = pinch !== null || this.scale > 1;
        },
        // Two pointers pinch around their midpoint and pan as it moves; one pointer
        // drags a zoomed image.
        onPointerMove(event) {
            const previous = pointers.get(event.pointerId);
            if (!previous) {
                return;
            }
            const current = this.viewportOffset(event);
            pointers.set(event.pointerId, current);
            if (pinch) {
                const sample = pinchSample();
                if (!sample || !pinch.distance) {
                    return;
                }
                this.panX += sample.mid.x - pinch.mid.x;
                this.panY += sample.mid.y - pinch.mid.y;
                this.setScale(this.scale * (sample.distance / pinch.distance), sample.mid);
                pinch = sample;
                event.preventDefault();
            } else if (this.scale > 1) {
                this.panX += current.x - previous.x;
                this.panY += current.y - previous.y;
                this.clampPan();
                event.preventDefault();
            }
        },
        onPointerUp(event) {
            pointers.delete(event.pointerId);
            pinch = pinchSample();
            if (!pointers.size) {
                this.gesturing = false;
                // A pinch released just above fitted snaps back rather than leaving a 1.02x crop.
                if (this.scale < 1.05) {
                    this.resetScale();
                }
            }
        },
        // A trackpad pinch arrives as a wheel event with ctrlKey set; a plain wheel scrolls.
        onWheel(event) {
            if (!event.ctrlKey) {
                return;
            }
            event.preventDefault();
            this.setScale(this.scale * Math.exp(-event.deltaY / 100), this.viewportOffset(event));
        },
        onDoubleClick(event) {
            if (this.scale > 1) {
                this.resetScale();
            } else {
                this.setScale(2, this.viewportOffset(event));
            }
        },
    };
}
