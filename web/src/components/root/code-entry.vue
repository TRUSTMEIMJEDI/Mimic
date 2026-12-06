<template>
    <div class="code-entry">
        <input type="number" ref="d0" data-next="d1" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
        <input type="number" ref="d1" data-next="d2" data-prev="d0" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
        <input type="number" ref="d2" data-next="d3" data-prev="d1" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
        <input type="number" ref="d3" data-next="d4" data-prev="d2" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
        <input type="number" ref="d4" data-next="d5" data-prev="d3" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
        <input type="number" ref="d5" data-prev="d4" @keyup="nextCharacter" @keydown="maybePreviousCharacter" placeholder="0">
    </div>
</template>

<script lang="ts">
    import { defineComponent } from "vue";

    export default defineComponent({
        props: {
            modelValue: { type: String, default: "" }
        },

        emits: ["update:modelValue"],

        mounted() {
            // Import previous value.
            const inputs = this.inputs();

            this.modelValue.split("").forEach((digit, idx) => {
                if (inputs[idx]) inputs[idx].value = digit;
            });

            for (const input of inputs) {
                input.addEventListener("focus", () => {
                    document.body.classList.add("in-input");
                });

                input.addEventListener("blur", () => {
                    document.body.classList.remove("in-input");
                });
            }
        },

        methods: {
            /**
             * @returns the six digit inputs, in order
             */
            inputs(): HTMLInputElement[] {
                return ["d0", "d1", "d2", "d3", "d4", "d5"].map(x => this.$refs[x] as HTMLInputElement);
            },

            nextCharacter(ev: KeyboardEvent) {
                const tgt = <HTMLInputElement>ev.target;
                const next = tgt.getAttribute("data-next");

                if (tgt.value.length > 0 && next) {
                    // Go to next.
                    (this.$refs[next] as HTMLInputElement).focus();
                }

                const total = this.inputs().map(x => x.value).join("");
                this.$emit("update:modelValue", total);
            },

            maybePreviousCharacter(ev: KeyboardEvent) {
                const tgt = <HTMLInputElement>ev.target;

                // If this is backspace and we're currently empty, go back to previous.
                if (isBackspace(ev) && !tgt.value) {
                    const prev = tgt.getAttribute("data-prev");
                    if (!prev) return;

                    // Clear previous and focus.
                    const prevInput = this.$refs[prev] as HTMLInputElement;
                    prevInput.value = "";
                    prevInput.focus();

                    return;
                }

                // If there was already a value in here, don't accept another.
                if (tgt.value.length && !isBackspace(ev)) {
                    ev.preventDefault();
                }
            }
        }
    });

    // Some mobile keyboards only report the legacy key code.
    function isBackspace(ev: KeyboardEvent) {
        return ev.key === "Backspace" || ev.keyCode === 8;
    }
</script>

<style lang="stylus">
    .code-entry input
        margin-right 10px
        width 120px
        box-sizing border-box
        height 180px
        padding 20px
        -webkit-appearance none
        outline none
        border-radius 0
        color #f0e6d2
        font-size 110px
        text-align center
        font-family "LoL Body", sans-serif
        border 3px solid #785a28
        background-color black
</style>
