<script setup lang="ts">
import {computed} from 'vue'
import type {GetEventResponse} from '../../../shared/contract.ts'
const props=defineProps<{event:GetEventResponse}>()
const remaining=computed(()=>props.event.capacity-props.event.registeredCount)
const seats=computed(()=>Array.from({length:Math.min(24,props.event.capacity)},(_,i)=>props.event.registrations[i]))
const names=computed(()=>props.event.registrations.map(item=>item.nickname+(item.id===props.event.viewer.registrationId?'（你）':'')).join('、'))
</script>
<template>
<section class="stack">
<div class="count"><h2>已报 {{event.registeredCount}} / {{event.capacity}}</h2><span v-if="remaining&&!event.started" class="muted">还剩 {{remaining}} 个</span></div>
<div class="seats" aria-hidden="true"><span v-for="(person,i) in seats" :key="i" :class="{taken:person,mine:person&&person.id===event.viewer.registrationId}">{{person?Array.from(person.nickname)[0]:''}}</span></div>
<small v-if="event.capacity>24">还有 {{event.capacity-24}} 个</small>
<small v-if="!event.viewer.isOrganizer&&names">{{names}}</small>
<p v-if="event.viewer.isOrganizer&&!event.registeredCount" class="muted">还没有人报名，把链接发给朋友吧。</p>
</section>
</template>
<style scoped>
.count{display:flex;align-items:baseline;justify-content:space-between}
.seats{display:grid;grid-template-columns:repeat(6,minmax(0,44px));gap:12px}
.seats span{aspect-ratio:1;border-radius:50%;display:grid;place-content:center;font-weight:600;border:1.5px dashed var(--border)}
.seats .taken{background:var(--ink);color:white;border:none}
.seats .mine{background:var(--yellow);color:var(--ink)}
</style>
