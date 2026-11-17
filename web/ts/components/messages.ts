/**
 * NFT flash messages component (S-13).
 *
 * Replaces Magento's KnockoutJS message component. Magento's MessagePlugin
 * drains session messages into the public 'mage-messages' cookie (JSON array of
 * {type, text}) after every non-AJAX render. This component reads that cookie on
 * init, renders the messages, then deletes the cookie so they do not repeat.
 * The plugin merges into the cookie, so deleting after read also prevents
 * accumulation across requests.
 *
 * Per type styling is driven by the Fylgja `.toast` component: the template
 * binds the message type to `data-type`, which seeds the toast's status colour
 * (WS4d Phase 2) — so this component carries no styling map.
 */
const COOKIE = 'mage-messages';
const AUTO_DISMISS_MS = 6000;
const AUTO_DISMISS_TYPES = ['success', 'notice'];

interface FlashMessage {
    id: number;
    type: string;
    text: string;
}

export interface MessagesComponent {
    messages: FlashMessage[];
    nextId: number;
    init(): void;
    add(type?: string | CustomEvent<{ type?: string; text?: string }>, text?: string): void;
    dismiss(id: number): void;
}

export default function messages(): AlpineComponent<MessagesComponent> {
    return {
        messages: [],
        nextId: 0,

        init() {
            // A restored page's toasts belong to the visit the shopper left.
            window.addEventListener('nft-bfcache-restore', () => {
                this.messages = [];
            });
            const raw = readCookie(COOKIE);
            if (!raw) {
                return;
            }
            deleteCookie(COOKIE);
            let parsed: unknown;
            try {
                parsed = JSON.parse(raw);
            } catch {
                return;
            }
            if (!Array.isArray(parsed)) {
                return;
            }
            parsed.forEach((m) => {
                if (m && typeof m.text === 'string') {
                    this.add(String(m.type || 'notice'), m.text);
                }
            });
        },

        add(type, text) {
            let msgType = 'notice';
            let msgText = '';
            if (typeof type === 'string') {
                msgType = type;
                msgText = text ?? '';
            } else if (type && typeof type === 'object' && 'detail' in type && (type as CustomEvent<{ type?: string; text?: string }>).detail) {
                const detail = (type as CustomEvent<{ type?: string; text?: string }>).detail;
                msgType = String(detail?.type || 'notice');
                msgText = String(detail?.text || '');
            } else if (this.$event && typeof this.$event === 'object' && 'detail' in this.$event) {
                const detail = (this.$event as CustomEvent<{ type?: string; text?: string }>).detail;
                msgType = String(detail?.type || 'notice');
                msgText = String(detail?.text || '');
            }
            if (!msgText) {
                return;
            }
            const id = this.nextId++;
            this.messages.push({ id, type: msgType, text: msgText });
            if (AUTO_DISMISS_TYPES.includes(msgType)) {
                setTimeout(() => this.dismiss(id), AUTO_DISMISS_MS);
            }
        },

        dismiss(id) {
            this.messages = this.messages.filter((m) => m.id !== id);
        },
    };
}

function readCookie(name: string): string | null {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
}

function deleteCookie(name: string): void {
    document.cookie = name + '=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}
