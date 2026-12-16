<script setup lang="ts">
import LineIcon from './LineIcon.vue'
</script>
<template>
<p class="card row" role="status"><LineIcon name="alert"/><span><slot/></span></p>
</template>
<style scoped>
p{font-size:14px;line-height:21px;align-items:flex-start}
</style>
