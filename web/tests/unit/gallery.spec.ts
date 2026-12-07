/**
 * Gallery component (S-19): island-seeded image set, variant takeover,
 * selection bounds, the video poster -> iframe flow driven through $refs, and
 * the zoom dialog that images open but videos never do.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import gallery, { GalleryImage, MAX_SCALE } from '../../ts/components/gallery';

function image(name: string, extra: Partial<GalleryImage> = {}): GalleryImage {
    return {
        main: `/media/${name}-main.jpg`,
        thumb: `/media/${name}-thumb.jpg`,
        caption: name,
        ...extra,
    };
}

function video(name: string): GalleryImage {
    return image(name, {
        media_type: 'external-video',
        video_url: `https://video.test/embed/${name}`,
    });
}

interface FakeRefs {
    videoFrame?: { src: string; title?: string };
    track?: HTMLElement;
    zoomDialog?: { showModal: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> };
    zoomViewport?: HTMLElement;
}

function make(images: GalleryImage[] | null, refs: FakeRefs = {}) {
    const el = document.createElement('div');
    if (images) {
        el.innerHTML = `<script type="application/json">${JSON.stringify(images)}</script>`;
    }
    document.body.append(el);
    const component = gallery() as any;
    component.$el = el;
    component.$refs = refs;
    component.$root = { querySelector: () => refs.videoFrame ?? null };
    component.ticks = [];
    component.$nextTick = (callback: () => void) => component.ticks.push(callback);
    component.init();
    return component;
}

/**
 * Run the $nextTick callbacks queued so far, as Alpine does after it updates the DOM.
 *
 * @param component the component made by make()
 */
function tick(component: any) {
    component.ticks.splice(0).forEach((callback: () => void) => callback());
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('init and display', () => {
    it('seeds the image set from the island', () => {
        const c = make([image('a'), image('b')]);
        expect(c.images).toHaveLength(2);
        expect(c.displayed[c.active]?.main ?? '').toBe('/media/a-main.jpg');
        expect(c.mainAlt).toBe('a');
    });

    it('falls back to an empty set without an island', () => {
        const c = make(null);
        expect(c.images).toEqual([]);
        expect(c.displayed[c.active]?.main ?? '').toBe('');
        expect(c.mainAlt).toBe('');
        expect(c.zoomSrc).toBe('');
    });

    it('prefers variant images while a variant is selected', () => {
        const c = make([image('base')]);
        c.setVariant([image('variant')]);
        expect(c.displayed.map((i: GalleryImage) => i.caption)).toEqual(['variant']);
        expect(c.displayed[c.active]?.main ?? '').toBe('/media/variant-main.jpg');
    });

    it('zoomSrc uses the full-resolution URL and falls back to main', () => {
        const c = make([image('a', { full: '/media/a-full.jpg' }), image('b')]);
        expect(c.zoomSrc).toBe('/media/a-full.jpg');
        c.select(1);
        expect(c.zoomSrc).toBe('/media/b-main.jpg');
    });
});

describe('select', () => {
    it('changes the active item within bounds', () => {
        const c = make([image('a'), image('b')]);
        c.select(1);
        expect(c.active).toBe(1);
        expect(c.isActive(1)).toBe(true);
        expect(c.isActive(0)).toBe(false);
    });

    it('ignores out-of-range indexes', () => {
        const c = make([image('a'), image('b')]);
        c.select(2);
        expect(c.active).toBe(0);
        c.select(-1);
        expect(c.active).toBe(0);
    });

    it('stops a playing video when switching items', () => {
        const frame = { src: 'https://video.test/embed/clip' };
        const c = make([video('clip'), image('a')], { videoFrame: frame });
        c.playing = true;
        c.select(1);
        expect(c.playing).toBe(false);
        expect(frame.src).toBe('');
    });
});

describe('setVariant', () => {
    it('resets selection and play state', () => {
        const frame = { src: 'busy' };
        const c = make([image('a'), image('b')], { videoFrame: frame });
        c.select(1);
        c.playing = true;
        c.setVariant([image('v')]);
        expect(c.active).toBe(0);
        expect(c.playing).toBe(false);
        expect(frame.src).toBe('');
    });

    it('treats a non-array as clearing the variant', () => {
        const c = make([image('a')]);
        c.setVariant([image('v')]);
        c.setVariant(null as any);
        expect(c.variantImages).toEqual([]);
        expect(c.displayed[c.active]?.main ?? '').toBe('/media/a-main.jpg');
    });

    it('accepts a CustomEvent with detail.images', () => {
        const c = make([image('a')]);
        const customEv = new CustomEvent('nft-variant-images', {
            detail: { images: [image('v2')] },
        });
        c.setVariant(customEv);
        expect(c.variantImages).toHaveLength(1);
        expect(c.displayed[c.active]?.main ?? '').toBe('/media/v2-main.jpg');
    });

    it('reads detail.images from this.$event when called without arguments', () => {
        const c = make([image('a')]);
        c.$event = new CustomEvent('nft-variant-images', {
            detail: { images: [image('v3')] },
        });
        c.setVariant();
        expect(c.variantImages).toHaveLength(1);
        expect(c.displayed[c.active]?.main ?? '').toBe('/media/v3-main.jpg');
    });
});

describe('switch strategy and reset', () => {
    it('replaces the parent images by default', () => {
        const c = make([image('a'), image('b')]);
        c.setVariant(new CustomEvent('nft-variant-images', { detail: { images: [image('v')], strategy: 'replace' } }));
        expect(c.displayed.map((i: GalleryImage) => i.caption)).toEqual(['v']);
    });

    it('puts the variant images before the parent images on prepend, without repeating one', () => {
        const c = make([image('a'), image('v')]);
        c.setVariant(new CustomEvent('nft-variant-images', { detail: { images: [image('v')], strategy: 'prepend' } }));
        expect(c.displayed.map((i: GalleryImage) => i.caption)).toEqual(['v', 'a']);
        expect(c.active).toBe(0);
    });

    it('prepend with no variant images shows the parent set once', () => {
        const c = make([image('a')]);
        c.setVariant(new CustomEvent('nft-variant-images', { detail: { images: [], strategy: 'prepend' } }));
        expect(c.variantImages).toEqual([]);
        expect(c.displayed.map((i: GalleryImage) => i.caption)).toEqual(['a']);
    });

    it('resetVariant brings the parent images back and stops a playing video', () => {
        const frame = { src: 'busy' };
        const c = make([image('a'), image('b')], { videoFrame: frame });
        c.setVariant([video('v'), image('w')]);
        c.select(1);
        c.playing = true;
        c.resetVariant();
        expect(c.displayed.map((i: GalleryImage) => i.caption)).toEqual(['a', 'b']);
        expect(c.active).toBe(0);
        expect(c.playing).toBe(false);
        expect(frame.src).toBe('');
    });

    it('opens the lightbox on the full-size variant image', () => {
        const c = make([image('a')]);
        c.setVariant([image('v', { full: '/media/v-full.jpg' })]);
        expect(c.zoomSrc).toBe('/media/v-full.jpg');
    });
});

describe('video', () => {
    it('isVideo reflects the active item', () => {
        const c = make([image('a'), video('clip')]);
        expect(c.isVideo).toBe(false);
        c.select(1);
        expect(c.isVideo).toBe(true);
    });

    it('playVideo reveals the iframe for a video item', () => {
        const frame = { src: '' };
        const c = make([video('clip')], { videoFrame: frame });
        c.playVideo();
        expect(c.playing).toBe(true);
        expect(frame.src).toBe('https://video.test/embed/clip?autoplay=1');
    });

    // Alpine registers no x-ref on an x-ignore element, so the frame has to be
    // found in the real markup; with a $refs lookup nothing ever played.
    it('playVideo finds the x-ignore iframe in the gallery markup', () => {
        const c = make([video('clip')]);
        c.$el.insertAdjacentHTML('beforeend', '<div class="gallery-frame"><iframe x-ignore></iframe></div>');
        c.$root = c.$el;
        c.playVideo();
        expect(c.$el.querySelector('iframe').src).toBe('https://video.test/embed/clip?autoplay=1');
    });

    it('playVideo names the iframe after the video being played', () => {
        const frame = { src: '', title: 'Product video' };
        const c = make([video('clip'), image('still', { media_type: 'external-video', video_url: 'x', video_title: 'Packing' })], {
            videoFrame: frame,
        });
        c.playVideo();
        expect(frame.title).toBe('clip');
        c.select(1);
        c.playVideo();
        expect(frame.title).toBe('Packing');
    });

    // One press starts playback: without autoplay the player shows its own start screen.
    it('playVideo keeps the embed query and adds autoplay', () => {
        const frame = { src: '' };
        const c = make([image('clip', { media_type: 'external-video', video_url: 'https://www.youtube-nocookie.com/embed/abc?rel=0' })], {
            videoFrame: frame,
        });
        c.playVideo();
        expect(frame.src).toBe('https://www.youtube-nocookie.com/embed/abc?rel=0&autoplay=1');
    });

    it('playVideo is a no-op on an image item', () => {
        const frame = { src: '' };
        const c = make([image('a')], { videoFrame: frame });
        c.playVideo();
        expect(c.playing).toBe(false);
        expect(frame.src).toBe('');
    });

    it('playVideo without a video_url clears the frame', () => {
        const frame = { src: 'stale' };
        const c = make([image('broken', { media_type: 'external-video' })], { videoFrame: frame });
        c.playVideo();
        expect(frame.src).toBe('');
    });
});

describe('zoom dialog', () => {
    it('opens for an image', () => {
        const dialog = { showModal: vi.fn(), close: vi.fn() };
        const c = make([image('a')], { zoomDialog: dialog });
        c.openZoom();
        expect(dialog.showModal).toHaveBeenCalledTimes(1);
    });

    it('never opens for a video (it plays in-frame)', () => {
        const dialog = { showModal: vi.fn(), close: vi.fn() };
        const c = make([video('clip')], { zoomDialog: dialog });
        c.openZoom();
        expect(dialog.showModal).not.toHaveBeenCalled();
    });

    it('tolerates a missing ref', () => {
        const bare = make([image('a')]);
        expect(() => bare.openZoom()).not.toThrow();
    });
});

describe('lightbox source is deferred until the lightbox opens', () => {
    it('has no src before the first open, so a closed dialog downloads nothing', () => {
        const c = make([image('a', { full: '/media/a-full.jpg' })], {
            zoomDialog: { showModal: vi.fn(), close: vi.fn() },
        });
        expect(c.lightboxSrc).toBeNull();

        c.openZoom();
        expect(c.lightboxSrc).toBe('/media/a-full.jpg');
    });

    it('follows the selected image once opened, and keeps it after closing', () => {
        const c = make([image('a', { full: '/media/a-full.jpg' }), image('b')], {
            zoomDialog: { showModal: vi.fn(), close: vi.fn() },
        });
        c.openZoom();
        c.select(1);
        expect(c.lightboxSrc).toBe('/media/b-main.jpg');

        c.resetScale();
        expect(c.lightboxSrc).toBe('/media/b-main.jpg');
    });

    it('stays empty when a video blocks the open', () => {
        const c = make([video('clip')], { zoomDialog: { showModal: vi.fn(), close: vi.fn() } });
        c.openZoom();
        expect(c.lightboxSrc).toBeNull();
    });
});

describe('slide srcset', () => {
    it('offers the medium and large sizes with width descriptors', () => {
        const c = make([]);
        expect(c.srcsetFor(image('a', { large: '/media/a-large.jpg', width: 700, large_width: 1400 })))
            .toBe('/media/a-main.jpg 700w, /media/a-large.jpg 1400w');
    });

    it('prefers the server width ladder when the image carries one', () => {
        const c = make([]);
        expect(c.srcsetFor(image('a', { srcset: '/a-400.jpg 400w, /a-800.jpg 800w', large: '/l.jpg', width: 700, large_width: 1400 })))
            .toBe('/a-400.jpg 400w, /a-800.jpg 800w');
    });

    it('is absent for an image without a large size, so src alone decides', () => {
        const c = make([]);
        expect(c.srcsetFor(image('variant'))).toBeNull();
    });
});

describe('thumbnail rail source', () => {
    it('renders nothing client side while the server-rendered set is shown', () => {
        const c = make([image('a'), image('b')]);
        expect(c.clientThumbs).toEqual([]);
    });

    it('takes over with the variant set, and hands back when it clears', () => {
        const c = make([image('a'), image('b')]);
        c.setVariant([image('v1'), image('v2'), image('v3')]);
        expect(c.clientThumbs.map((i: GalleryImage) => i.caption)).toEqual(['v1', 'v2', 'v3']);
        c.setVariant([]);
        expect(c.clientThumbs).toEqual([]);
    });
});

/**
 * A track with a width, as jsdom lays nothing out.
 *
 * @param width track width in px
 * @returns the track, with a scrollTo spy
 */
function fakeTrack(width = 400): HTMLElement & { scrollTo: ReturnType<typeof vi.fn> } {
    const track = document.createElement('div') as HTMLElement & { scrollTo: ReturnType<typeof vi.fn> };
    Object.defineProperty(track, 'clientWidth', { value: width, configurable: true });
    track.scrollTo = vi.fn();
    document.body.append(track);
    return track;
}

function key(name: string, target: Element | null = null) {
    const event = new KeyboardEvent('keydown', { key: name, cancelable: true });
    if (target) {
        Object.defineProperty(event, 'target', { value: target });
    }
    return event;
}

describe('prev and next', () => {
    it('step through the set and wrap at both ends', () => {
        const c = make([image('a'), image('b'), image('c')]);
        c.next();
        expect(c.active).toBe(1);
        c.next();
        c.next();
        expect(c.active).toBe(0);
        c.prev();
        expect(c.active).toBe(2);
    });

    it('do nothing on an empty set', () => {
        const c = make(null);
        c.next();
        c.prev();
        expect(c.active).toBe(0);
    });

    it('scroll the track to the chosen slide', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        c.next();
        tick(c);
        expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 400 });
        c.prev();
        c.prev();
        tick(c);
        expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 800 });
    });

    it('scroll to a negative offset under RTL', () => {
        const track = fakeTrack();
        track.style.direction = 'rtl';
        const c = make([image('a'), image('b')], { track });
        c.next();
        tick(c);
        expect(track.scrollTo).toHaveBeenLastCalledWith({ left: -400 });
    });

    it('scroll once a track hidden by a playing video shows again', () => {
        let width = 0;
        const track = fakeTrack();
        Object.defineProperty(track, 'clientWidth', { get: () => width });
        const c = make([video('clip'), image('a'), image('b')], { track, videoFrame: { src: 'x' } });
        c.playing = true;
        c.select(2);
        width = 400;
        tick(c);
        expect(track.scrollTo).toHaveBeenLastCalledWith({ left: 800 });
    });
});

describe('arrow keys', () => {
    it('move by one, wrap, and jump with Home and End', () => {
        const c = make([image('a'), image('b'), image('c')]);
        const right = key('ArrowRight');
        c.onKeydown(right);
        expect(c.active).toBe(1);
        expect(right.defaultPrevented).toBe(true);
        c.onKeydown(key('ArrowDown'));
        c.onKeydown(key('ArrowRight'));
        expect(c.active).toBe(0);
        c.onKeydown(key('ArrowLeft'));
        expect(c.active).toBe(2);
        c.onKeydown(key('Home'));
        expect(c.active).toBe(0);
        c.onKeydown(key('End'));
        expect(c.active).toBe(2);
        c.onKeydown(key('ArrowUp'));
        expect(c.active).toBe(1);
    });

    it('leave other keys alone', () => {
        const c = make([image('a'), image('b')]);
        const tab = key('Tab');
        c.onKeydown(tab);
        expect(c.active).toBe(0);
        expect(tab.defaultPrevented).toBe(false);
    });

    it('follow the reading direction under RTL', () => {
        const c = make([image('a'), image('b'), image('c')]);
        c.$el.style.direction = 'rtl';
        c.onKeydown(key('ArrowLeft'));
        expect(c.active).toBe(1);
        c.onKeydown(key('ArrowRight'));
        expect(c.active).toBe(0);
    });

    it('move focus along the thumbnail rail with the selection', () => {
        const c = make([image('a'), image('b'), image('c')]);
        const rail = document.createElement('ul');
        rail.className = 'gallery-thumbs';
        const thumbs = [0, 1, 2].map(() => {
            const thumb = document.createElement('button');
            thumb.className = 'gallery-thumb';
            thumb.getClientRects = () => [{}] as unknown as DOMRectList;
            rail.append(thumb);
            return thumb;
        });
        c.$el.append(rail);
        c.onKeydown(key('ArrowRight', thumbs[0]));
        expect(document.activeElement).toBe(thumbs[1]);
    });

    it('move focus along the pager dots with the selection', () => {
        const c = make([image('a'), image('b'), image('c')]);
        const pager = document.createElement('div');
        pager.className = 'gallery-pager';
        const dots = [0, 1, 2].map(() => {
            const dot = document.createElement('button');
            dot.getClientRects = () => [{}] as unknown as DOMRectList;
            pager.append(dot);
            return dot;
        });
        c.$el.append(pager);
        c.onKeydown(key('ArrowLeft', dots[0]));
        expect(document.activeElement).toBe(dots[2]);
    });
});

describe('scroll sync', () => {
    it('makes the slide the track settled on active', () => {
        const track = fakeTrack();
        const c = make([image('a'), video('b'), image('c')], { track, videoFrame: { src: 'x' } });
        c.playing = true;
        track.scrollLeft = 810;
        c.syncFromScroll();
        expect(c.active).toBe(2);
        expect(c.playing).toBe(false);
        expect(track.scrollTo).not.toHaveBeenCalled();
    });

    it('reads a negative RTL scroll offset by its size', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        track.scrollLeft = -400;
        c.syncFromScroll();
        expect(c.active).toBe(1);
    });

    it('ignores a hidden track, and does not scroll it', () => {
        const track = document.createElement('div');
        track.scrollTo = vi.fn();
        const c = make([image('a'), image('b')], { track });
        c.syncFromScroll();
        expect(c.active).toBe(0);
        c.next();
        tick(c);
        expect(track.scrollTo).not.toHaveBeenCalled();
    });

    it('leaves the selection alone while a prev or next scroll is still running', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        c.next();
        tick(c);
        track.scrollLeft = 120;
        c.syncFromScroll();
        expect(c.active).toBe(1);
        c.prev();
        c.prev();
        tick(c);
        expect(c.active).toBe(2);
    });

    it('follows the track again once the scroll reaches its slide', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        c.next();
        tick(c);
        track.scrollLeft = 400;
        c.syncFromScroll();
        track.scrollLeft = 800;
        c.syncFromScroll();
        expect(c.active).toBe(2);
    });

    it('follows a swipe that interrupts a prev or next scroll', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        c.next();
        tick(c);
        c.releaseScroll();
        track.scrollLeft = 800;
        c.syncFromScroll();
        expect(c.active).toBe(2);
    });
});

describe('stage click', () => {
    it('opens the lightbox on an image and plays a video', () => {
        const zoomDialog = { showModal: vi.fn(), close: vi.fn() };
        const videoFrame = { src: '' };
        const c = make([image('a'), video('b')], { zoomDialog, videoFrame });
        c.onStageClick();
        expect(zoomDialog.showModal).toHaveBeenCalledOnce();
        c.select(1);
        c.onStageClick();
        expect(c.playing).toBe(true);
        expect(videoFrame.src).toBe('https://video.test/embed/b?autoplay=1');
        expect(zoomDialog.showModal).toHaveBeenCalledOnce();
    });
});

describe('stacked layout', () => {
    /**
     * A gallery with real frame, track and slide markup, laid out stacked. jsdom lays
     * nothing out, so every slide reports a box the way a rendered one does.
     *
     * @param images the image set
     * @param refs extra refs
     */
    function stacked(images: GalleryImage[], refs: FakeRefs = {}) {
        const track = document.createElement('div');
        images.forEach((_, i) => {
            const slide = document.createElement('div');
            slide.className = 'gallery-slide';
            slide.dataset.index = String(i);
            slide.innerHTML = '<img class="gallery-media"><button></button>';
            slide.getClientRects = () => [{}] as unknown as DOMRectList;
            track.append(slide);
        });
        const c = make(images, { track, ...refs });
        c.$el.insertAdjacentHTML('beforeend', '<div class="gallery-frame"><iframe x-ignore></iframe></div>');
        c.$el.querySelector('.gallery-frame').append(track);
        c.$root = c.$el;
        c.$el.style.setProperty('--gallery-stacked', '1');
        c.syncLayout();
        return c;
    }

    it('follows --gallery-stacked from the layout CSS', () => {
        const c = make([image('a'), image('b')]);
        expect(c.stacked).toBe(false);
        c.$el.style.setProperty('--gallery-stacked', '1');
        c.syncLayout();
        expect(c.stacked).toBe(true);
    });

    it('leaves no slide inert while stacked, and the off-screen ones inert otherwise', () => {
        const c = make([image('a'), image('b')]);
        expect(c.isInert(1)).toBe(true);
        c.stacked = true;
        expect(c.isInert(1)).toBe(false);
    });

    it('opens the lightbox on the slide that was clicked', () => {
        const zoomDialog = { showModal: vi.fn(), close: vi.fn() };
        const c = stacked([image('a'), image('b'), image('c')], { zoomDialog });
        const button = c.$el.querySelectorAll('.gallery-slide > button')[2];
        c.onStageClick({ target: button });
        expect(c.active).toBe(2);
        expect(zoomDialog.showModal).toHaveBeenCalledOnce();
        expect(c.lightboxSrc).toBe('/media/c-main.jpg');
    });

    it('ignores a click between the slides', () => {
        const zoomDialog = { showModal: vi.fn(), close: vi.fn() };
        const c = stacked([image('a'), image('b')], { zoomDialog });
        c.onStageClick({ target: c.$refs.track });
        expect(zoomDialog.showModal).not.toHaveBeenCalled();
    });

    it('plays a video in its own slide and puts the player back when it stops', () => {
        const c = stacked([image('a'), video('clip')]);
        const slide = c.$el.querySelectorAll('.gallery-slide')[1];
        c.onStageClick({ target: slide.querySelector('button') });
        const frame = c.$el.querySelector('iframe');
        expect(c.playing).toBe(true);
        expect(frame.parentElement).toBe(slide);
        expect(frame.src).toBe('https://video.test/embed/clip?autoplay=1');
        c.onStageClick({ target: c.$el.querySelector('.gallery-slide button') });
        expect(frame.parentElement).toBe(c.$el.querySelector('.gallery-frame'));
        expect(frame.getAttribute('src')).toBe('');
    });

    it('leaves the arrow keys to the page scroll', () => {
        const c = stacked([image('a'), image('b')]);
        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
        c.$refs.track.dispatchEvent(event);
        c.onKeydown(event);
        expect(event.defaultPrevented).toBe(false);
        expect(c.active).toBe(0);
    });

    it('scrolls the track to the active slide when it stops being stacked', () => {
        const c = stacked([image('a'), image('b')]);
        c.active = 1;
        const scrollTo = vi.fn();
        Object.defineProperty(c.$refs.track, 'clientWidth', { value: 400 });
        c.$refs.track.scrollTo = scrollTo;
        c.$el.style.setProperty('--gallery-stacked', '0');
        c.syncLayout();
        tick(c);
        expect(c.stacked).toBe(false);
        expect(scrollTo).toHaveBeenCalledWith({ left: 400 });
    });

    it('turns the scroll spy on from data-scroll-spy', () => {
        expect(make([image('a')]).scrollSpy).toBe(false);
        const el = document.createElement('div');
        el.dataset.scrollSpy = '';
        const c = gallery() as any;
        Object.assign(c, { $el: el, $refs: {}, $nextTick: () => {} });
        c.init();
        expect(c.scrollSpy).toBe(true);
    });

    it('makes the slide in view the active one, silently, only while stacked', () => {
        const c = stacked([image('a'), image('b'), image('c')]);
        c.spyOn(2);
        expect(c.active).toBe(2);
        expect(c.announcement).toBe('');
        c.spyOn(7);
        expect(c.active).toBe(2);
        c.stacked = false;
        c.spyOn(1);
        expect(c.active).toBe(2);
    });

    it('scrolls the page to the selected slide and holds the spy until it arrives', () => {
        const c = stacked([image('a'), image('b'), image('c')]);
        c.scrollSpy = true;
        const slide = c.$el.querySelectorAll('.gallery-slide')[2];
        slide.scrollIntoView = vi.fn();
        c.select(2);
        expect(slide.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
        c.spyOn(1);
        expect(c.active).toBe(2);
        c.spyOn(2);
        c.spyOn(1);
        expect(c.active).toBe(1);
    });

    it('releases the spy when the scroll ends short of the target', () => {
        const c = stacked([image('a'), image('b'), image('c')]);
        c.scrollSpy = true;
        c.$el.querySelectorAll('.gallery-slide')[2].scrollIntoView = vi.fn();
        c.select(2);
        window.dispatchEvent(new Event('scrollend'));
        c.spyOn(1);
        expect(c.active).toBe(1);
    });

    it('releases the spy after a timeout when no scroll happens', () => {
        vi.useFakeTimers();
        try {
            const c = stacked([image('a'), image('b'), image('c')]);
            c.scrollSpy = true;
            c.$el.querySelectorAll('.gallery-slide')[2].scrollIntoView = vi.fn();
            c.select(2);
            c.spyOn(1);
            expect(c.active).toBe(2);
            vi.advanceTimersByTime(2000);
            c.spyOn(1);
            expect(c.active).toBe(1);
        } finally {
            vi.useRealTimers();
        }
    });

    it('moves through the thumbnail index with the arrow keys', () => {
        const c = stacked([image('a'), image('b'), image('c')]);
        c.$el.querySelectorAll('.gallery-slide').forEach((slide: HTMLElement) => {
            slide.scrollIntoView = vi.fn();
        });
        c.$el.insertAdjacentHTML('beforeend',
            '<ul class="gallery-thumbs"><li><button class="gallery-thumb"></button></li></ul>');
        const thumb = c.$el.querySelector('.gallery-thumb');
        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
        thumb.dispatchEvent(event);
        c.onKeydown(event);
        expect(event.defaultPrevented).toBe(true);
        expect(c.active).toBe(1);
    });
});

describe('counter', () => {
    it('reads "N of M" from the translated template', () => {
        const c = make([image('a'), image('b'), image('c')]);
        expect(c.counter).toBe('1 of 3');
        c.$el.dataset.counterLabel = '%1 van %2';
        c.init();
        c.select(2);
        expect(c.counter).toBe('3 van 3');
    });
});

describe('alt text fallback', () => {
    it('uses the caption, then the product name, then a numbered label', () => {
        const c = make([image('a'), image('', { caption: '' })]);
        expect(c.altFor(c.displayed[0], 0)).toBe('a');
        expect(c.altFor(c.displayed[1], 1)).toBe('Product image 2');
        c.$el.dataset.productName = 'Strive Shoulder Pack';
        c.init();
        expect(c.altFor(c.displayed[1], 1)).toBe('Strive Shoulder Pack');
        expect(c.altFor(undefined, 5)).toBe('');
    });

    it('keeps a variant image named after the product when its caption is empty', () => {
        const c = make([image('a')]);
        c.$el.dataset.productName = 'Adrienne Trek-Jacket';
        c.init();
        c.setVariant([image('v1', { caption: '' }), image('v2', { caption: '' })]);
        expect(c.mainAlt).toBe('Adrienne Trek-Jacket');
    });

    it('reads the numbered label from the translated template', () => {
        const c = make([image('', { caption: '' })]);
        c.$el.dataset.imageAlt = 'Productafbeelding %1';
        c.init();
        expect(c.mainAlt).toBe('Productafbeelding 1');
    });
});

describe('slide labels and announcements', () => {
    it('label each slide "Image N of M" against the displayed set', () => {
        const c = make([image('a'), image('b'), image('c')]);
        expect(c.slideLabel(1)).toBe('Image 2 of 3');
        c.setVariant([image('v1'), image('v2')]);
        expect(c.slideLabel(1)).toBe('Image 2 of 2');
    });

    it('announce nothing on load, then the slide a shopper moves to', () => {
        const track = fakeTrack();
        const c = make([image('a'), image('b'), image('c')], { track });
        expect(c.announcement).toBe('');
        c.next();
        expect(c.announcement).toBe('Image 2 of 3');
        track.scrollLeft = 810;
        c.syncFromScroll();
        expect(c.announcement).toBe('Image 3 of 3');
    });

    it('announce from the translated template', () => {
        const c = make([image('a'), image('b')]);
        c.$el.dataset.slideLabel = 'Afbeelding %1 van %2';
        c.init();
        c.select(1);
        expect(c.announcement).toBe('Afbeelding 2 van 2');
    });
});

/** A 400x300 lightbox viewport whose top left corner sits at the page origin. */
function fakeViewport(): HTMLElement {
    const viewport = document.createElement('div');
    Object.defineProperty(viewport, 'clientWidth', { value: 400 });
    Object.defineProperty(viewport, 'clientHeight', { value: 300 });
    viewport.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
    document.body.append(viewport);
    return viewport;
}

function pointer(type: string, id: number, x: number, y: number) {
    return new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, pointerType: 'touch', cancelable: true });
}

function inDialog(): Element {
    const dialog = document.createElement('dialog');
    const button = document.createElement('button');
    dialog.append(button);
    document.body.append(dialog);
    return button;
}

describe('lightbox zoom', () => {
    it('steps in and out between fitted and the maximum', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        expect(c.canZoomOut).toBe(false);
        c.zoomIn();
        expect(c.scale).toBe(2);
        for (let i = 0; i < 10; i++) {
            c.zoomIn();
        }
        expect(c.scale).toBe(MAX_SCALE);
        expect(c.canZoomIn).toBe(false);
        for (let i = 0; i < 10; i++) {
            c.zoomOut();
        }
        expect(c.scale).toBe(1);
        expect(c.zoomStyle.transform).toBe('translate(0px, 0px) scale(1)');
    });

    it('keeps the image covering the viewport when panned', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        c.setScale(2, { x: 1000, y: -1000 });
        expect(c.panX).toBe(-200);
        expect(c.panY).toBe(150);
    });

    it('pinches around the midpoint of two fingers', () => {
        const viewport = fakeViewport();
        const c = make([image('a')], { zoomViewport: viewport });
        c.onPointerDown(pointer('pointerdown', 1, 150, 150));
        c.onPointerDown(pointer('pointerdown', 2, 250, 150));
        c.onPointerMove(pointer('pointermove', 2, 350, 150));
        c.onPointerMove(pointer('pointermove', 1, 50, 150));
        expect(c.scale).toBe(3);
        expect(c.panX).toBe(0);
        expect(c.gesturing).toBe(true);

        c.onPointerUp(pointer('pointerup', 1, 50, 150));
        c.onPointerUp(pointer('pointerup', 2, 350, 150));
        expect(c.gesturing).toBe(false);
        expect(c.scale).toBe(3);
    });

    it('drags a zoomed image with one finger but leaves a fitted one alone', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        c.onPointerDown(pointer('pointerdown', 1, 200, 150));
        c.onPointerMove(pointer('pointermove', 1, 260, 150));
        expect(c.panX).toBe(0);
        c.onPointerUp(pointer('pointerup', 1, 260, 150));

        c.zoomIn();
        c.onPointerDown(pointer('pointerdown', 1, 200, 150));
        c.onPointerMove(pointer('pointermove', 1, 260, 170));
        expect([c.panX, c.panY]).toEqual([60, 20]);
    });

    it('snaps a pinch released just above fitted back to fitted', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        c.onPointerDown(pointer('pointerdown', 1, 100, 150));
        c.onPointerDown(pointer('pointerdown', 2, 300, 150));
        c.onPointerMove(pointer('pointermove', 2, 304, 150));
        expect(c.scale).toBeGreaterThan(1);
        c.onPointerUp(pointer('pointerup', 1, 100, 150));
        c.onPointerUp(pointer('pointerup', 2, 304, 150));
        expect(c.scale).toBe(1);
    });

    it('zooms on a trackpad pinch (ctrl+wheel) only', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        c.onWheel(new WheelEvent('wheel', { deltaY: -100, clientX: 200, clientY: 150 }));
        expect(c.scale).toBe(1);
        const pinchWheel = new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: 200, clientY: 150, cancelable: true });
        c.onWheel(pinchWheel);
        expect(c.scale).toBeCloseTo(Math.E);
        expect(pinchWheel.defaultPrevented).toBe(true);
    });

    it('toggles on double click at the clicked point', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        c.onDoubleClick(new MouseEvent('dblclick', { clientX: 300, clientY: 150 }));
        expect([c.scale, c.panX]).toEqual([2, -100]);
        c.onDoubleClick(new MouseEvent('dblclick', { clientX: 300, clientY: 150 }));
        expect([c.scale, c.panX]).toEqual([1, 0]);
    });

    it('zooms with + and - and pans with the arrows inside the lightbox', () => {
        const c = make([image('a'), image('b')], { zoomViewport: fakeViewport() });
        const target = inDialog();
        c.onKeydown(key('+', target));
        expect(c.scale).toBe(2);
        c.onKeydown(key('ArrowRight', target));
        expect([c.active, c.panX]).toEqual([0, -40]);
        c.onKeydown(key('-', target));
        expect(c.scale).toBe(1);
        c.onKeydown(key('ArrowRight', target));
        expect(c.active).toBe(1);
    });

    it('leaves + and - alone outside the lightbox', () => {
        const c = make([image('a')], { zoomViewport: fakeViewport() });
        const event = key('+');
        c.onKeydown(event);
        expect(c.scale).toBe(1);
        expect(event.defaultPrevented).toBe(false);
    });

    it('resets when the image changes, the variant changes, or the lightbox closes', () => {
        const c = make([image('a'), image('b')], { zoomViewport: fakeViewport() });
        c.zoomIn();
        c.select(1);
        expect(c.scale).toBe(1);

        c.zoomIn();
        c.setVariant([image('v')]);
        expect(c.scale).toBe(1);

        c.setScale(3, { x: 100, y: 0 });
        c.resetScale();
        expect([c.scale, c.panX, c.panY]).toEqual([1, 0, 0]);
    });
});

describe('focal point across variants', () => {
    /**
     * Builds a track of reused slide images, as Alpine's index-keyed x-for leaves them.
     *
     * @param focus - The data-focus of each slide, or null for none.
     * @returns The track and its media elements.
     */
    function track(focus: (string | null)[]) {
        const el = document.createElement('div');
        const media = focus.map(() => {
            const img = document.createElement('img');
            img.className = 'gallery-media';
            el.append(img);
            return img;
        });
        const apply = (values: (string | null)[]) =>
            values.forEach((value, i) => {
                if (value === null) delete media[i].dataset.focus;
                else media[i].dataset.focus = value;
            });
        apply(focus);
        return { el, media, apply };
    }

    it('drops the previous variant crop when the next photo has no focus', () => {
        const t = track(['0% 0%']);
        const c = make([image('a')], { track: t.el });
        c.applyFocus();
        expect(t.media[0].style.getPropertyValue('--focus')).toBe('0% 0%');

        t.apply([null]);
        c.applyFocus();
        expect(t.media[0].style.getPropertyValue('--focus')).toBe('');
    });
});
