<script setup lang="ts">
import LineIcon from './LineIcon.vue'
defineProps<{status:'loading'|'missing'|'failed'}>()
defineEmits<{retry:[]}>()
</script>
<template>
<div v-if="status==='loading'" class="skeleton stack" role="status" aria-label="加载中">
<i v-for="width in [220,180,160,260,120]" :key="width" :style="{width:width+'px'}"/>
<div class="row"><i v-for="n in 6" :key="n"/></div><i/><i/>
</div>
<section v-else class="form" role="alert">
<LineIcon class="muted" :name="status==='missing'?'missing':'offline'"/>
<template v-if="status==='missing'"><h2>没找到这个活动</h2><p class="muted">链接可能不完整，找发起人再要一次。</p></template>
<template v-else><h2>加载失败</h2><p class="muted">检查网络后再试一次。</p><button @click="$emit('retry')">重新加载</button></template>
</section>
</template>
<style scoped>
section{margin-top:40px}
svg{width:40px;height:40px}
button{margin-top:8px}
i{background:var(--disabled);height:20px;border-radius:8px}
.stack>i:first-child{height:40px}
.stack>i:nth-child(5){height:28px;margin-top:12px}
.row{gap:12px}
.row i{width:44px;aspect-ratio:1;height:auto;border-radius:50%}
.stack>i:nth-last-child(2){width:240px;height:16px}
.stack>i:last-child{height:200px;margin-top:12px}
</style>
