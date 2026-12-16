<script setup lang="ts">
const paths={
calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4',
pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
people:'M16 21v-2q0-4-4-4H6q-4 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 3a4 4 0 0 1 0 8m1 4q4 1 4 5',
copy:'M8 8h13v13H8zM15 5V2H2v13h3',
check:'M4 12l5 5L21 5',
minus:'M5 12h14',
plus:'M5 12h14M12 5v14',
alert:'M21.7 18l-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3M12 9v4m0 4h.01',
success:'M22 12a10 10 0 1 1-6-9M9 11l3 3L22 4',
missing:'M2 2l20 20M4 5v16h15m1-5V4H9m6-2v5M4 10h5m6 0h5',
offline:'M8 18a7 7 0 1 1 8-10 5 5 0 1 1 1 10m-5-7v5m0 4v1'
}
defineProps<{name:keyof typeof paths}>()
</script>
<template><svg width="20" height="20" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="paths[name]"/></svg></template>
<style scoped>svg{flex:none}</style>
