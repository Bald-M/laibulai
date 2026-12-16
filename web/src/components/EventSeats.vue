<script setup lang="ts">
import {computed} from 'vue'
import type {GetEventResponse} from '../../../shared/contract.ts'
const props=defineProps<{event:GetEventResponse}>()
const remaining=computed(()=>props.event.capacity-props.event.registeredCount)
const seats=computed(()=>Array.from({length:Math.min(24,props.event.capacity)},(_,i)=>props.event.registrations[i]))
</script>
<template>
<section>
<div class="stack">
<div class="count"><h2>已报 {{event.registeredCount}} / {{event.capacity}}</h2><span v-if="remaining&&!event.started" class="muted">还剩 {{remaining}} 个</span></div>
<div class="seats" aria-hidden="true"><span v-for="(person,i) in seats" :key="i" :class="{taken:person,mine:person&&person.id===event.viewer.registrationId}">{{person?Array.from(person.nickname)[0]:''}}</span></div>
<small v-if="event.capacity>24">还有 {{event.capacity-24}} 个</small>
<p v-if="event.viewer.isOrganizer&&!event.started&&!event.registeredCount" class="muted">还没有人报名，把链接发给朋友吧。</p>
</div>
<ul v-if="!event.viewer.isOrganizer&&event.registrations.length" class="nicknames" role="list" aria-label="报名名单">
<li v-for="person in event.registrations" :key="person.id" :class="{mine:person.id===event.viewer.registrationId}">{{person.nickname}}{{person.id===event.viewer.registrationId?'（你）':''}}</li>
</ul>
</section>
</template>
<style scoped>
.count{display:flex;align-items:baseline;justify-content:space-between}
.seats{display:grid;grid-template-columns:repeat(6,minmax(0,44px));gap:12px}
/* 空座位的虚线圈画成矢量图：桌面浏览器的手机尺寸下 border 的 1.5px 会被取整成 1px。
   一圈固定 16 段虚线，线宽不随座位大小缩放；颜色同 --border。 */
.seats span{aspect-ratio:1;border-radius:50%;display:grid;place-content:center;font-weight:600;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 44 44'%3E%3Ccircle cx='22' cy='22' r='21.25' fill='none' stroke='%237f8c85' stroke-width='1.5' pathLength='32' stroke-dasharray='1' vector-effect='non-scaling-stroke'/%3E%3C/svg%3E") center/100% 100%}
/* 首字特别宽时沿圆点裁掉，不盖住邻座，也不撑宽页面。 */
.seats .taken{overflow:clip;background:var(--ink);color:white}
.seats .mine{background:var(--yellow);color:var(--ink)}
.nicknames{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding:0;list-style:none}
/* 先按完整标签排版，单个昵称比整行还宽时才在标签内换行。 */
.nicknames li{max-width:100%;padding:4px 8px;border-radius:12px;background:var(--disabled);color:var(--ink);font-size:14px;line-height:20px;font-weight:400;white-space:pre-wrap;overflow-wrap:anywhere}
.nicknames .mine{background:var(--yellow)}
</style>
