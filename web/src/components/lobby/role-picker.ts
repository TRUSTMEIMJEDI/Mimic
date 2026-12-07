import { defineComponent, type PropType } from "vue";
import { type Role, roleImage } from "../../constants";

/**
 * Simple role picker. Pressing the X emits the 'selected' event with the same roles.
 */
export default defineComponent({
    props: {
        // If the picker should be shown.
        show: { type: Boolean, default: false },

        // If the user is selecting the first role.
        selectingFirst: { type: Boolean, default: false },

        // What the current first role is.
        firstRole: { type: String as PropType<Role>, required: true },

        // What the current second role is.
        secondRole: { type: String as PropType<Role>, required: true },

        // Picks a single position (Quick Play slots): no Fill, and the choice is emitted as-is with
        // 'picked' (null when closed) instead of 'selected'.
        single: { type: Boolean, default: false }
    },

    emits: ["selected", "picked"],

    data() {
        return {
            ROLES: [{
                name: "Top",
                key: "TOP"
            }, {
                name: "Jungle",
                key: "JUNGLE"
            }, {
                name: "Mid",
                key: "MIDDLE"
            }, {
                name: "Bot",
                key: "BOTTOM"
            }, {
                name: "Support",
                key: "UTILITY"
            }, {
                name: "Fill",
                key: "FILL"
            }] as { name: string, key: Role }[]
        };
    },

    computed: {
        roles(): { name: string, key: Role }[] {
            return this.single ? this.ROLES.filter(x => x.key !== "FILL") : this.ROLES;
        }
    },

    methods: {
        /**
         * Closes the modal. Simply emits the 'selected' event with the old roles.
         */
        close() {
            if (this.single) return this.$emit("picked", null);
            this.$emit("selected", { firstPreference: this.firstRole, secondPreference: this.secondRole });
        },

        /**
         * Computes the new roles and notifies the parent of them.
         */
        select(newRole: Role) {
            if (this.single) return this.$emit("picked", newRole);

            const roles = { firstPreference: this.firstRole, secondPreference: this.secondRole };
            if (this.selectingFirst && newRole === roles.secondPreference) {
                roles.secondPreference = roles.firstPreference;
                roles.firstPreference = newRole;
            } else if (newRole === roles.firstPreference) {
                roles.secondPreference = "UNSELECTED";
            } else if (this.selectingFirst) {
                roles.firstPreference = newRole;
                if (newRole === "FILL") roles.secondPreference = "UNSELECTED";
            } else {
                roles.secondPreference = newRole;
            }

            this.$emit("selected", roles);
        },

        /**
         * @returns the role image for the specified role
         */
        roleImage
    }
});
