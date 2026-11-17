/**
 * NFT "Email to a Friend" recipient rows (verification-backlog, SendFriend).
 *
 * Progressive enhancement only: one recipient row is server-rendered (works with
 * JS off), and this adds/removes extra rows up to the configured maximum. The
 * form posts natively; validation is native (required + type=email). Replaces the
 * legacy rowBuilder + jQuery validation widgets.
 */
export interface SendFriendComponent {
    max: number;
    extra: number[]; // stable keys for added rows; also used as the field index
    nextKey: number;
    readonly canAdd: boolean;
    init(): void;
    add(): void;
    remove(key: number): void;
}

export default function sendFriend(): AlpineComponent<SendFriendComponent> {
    return {
        max: 1,
        extra: [],
        nextKey: 1,

        init() {
            this.max = Number(this.$el.dataset.max) || 1;
        },

        get canAdd() {
            return 1 + this.extra.length < this.max;
        },
        add() {
            if (this.canAdd) {
                this.extra.push(this.nextKey++);
            }
        },
        remove(key) {
            this.extra = this.extra.filter((k) => k !== key);
        },
    };
}
