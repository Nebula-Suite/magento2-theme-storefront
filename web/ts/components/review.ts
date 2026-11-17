/**
 * NFT review form star-rating input (Tier 1 set #5).
 *
 * Interactive star rating per rating dimension: click sets the rating, hover
 * previews it. Each star maps to the rating option's id, posted as
 * ratings[<ratingId>] via a hidden input bound to `selected[ratingId]`.
 * validate() blocks submit until every required rating is set (replacing the
 * legacy validate-rating / rating-required jQuery rules).
 */
import { readConfig } from '../util/config';

export interface ReviewComponent {
    requiredIds: number[];
    selected: Record<number, number>;      // ratingId -> chosen option id (posted)
    selectedValue: Record<number, number>; // ratingId -> chosen star value (1-5)
    hover: Record<number, number>;          // ratingId -> hovered star value
    needsRating: boolean;
    init(): void;
    set(ratingId: number, value: number, optionId: number): void;
    isFilled(ratingId: number, value: number): boolean;
    validate(event?: Event): void;
}

export default function review(): AlpineComponent<ReviewComponent> {
    return {
        requiredIds: [],
        selected: {},
        selectedValue: {},
        hover: {},
        needsRating: false,

        init() {
            this.requiredIds = readConfig<number[]>(this.$el, []);
        },

        set(ratingId, value, optionId) {
            this.selectedValue[ratingId] = value;
            this.selected[ratingId] = optionId;
            this.needsRating = false;
        },

        isFilled(ratingId, value) {
            const active = this.hover[ratingId] || this.selectedValue[ratingId] || 0;
            return active >= value;
        },

        validate(event?: Event) {
            const ev = event ?? (this.$event as Event | undefined);
            const missing = this.requiredIds.some((id) => !this.selected[id]);
            if (missing) {
                ev?.preventDefault();
                this.needsRating = true;
            }
        },
    };
}
