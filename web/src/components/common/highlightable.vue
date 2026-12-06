<template>
    <a class="highlightable">
        <slot></slot>
    </a>
</template>

<script lang="ts">
    import { defineComponent } from "vue";

    export default defineComponent({});
</script>

<style lang="stylus" scoped>
    .highlightable:active
        opacity 0.7
</style>
