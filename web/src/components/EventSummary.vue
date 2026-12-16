<script setup lang="ts">
import type {GetEventResponse} from '../../../shared/contract.ts'
import {localTime} from '../forms'
import LineIcon from './LineIcon.vue'
defineProps<{event:GetEventResponse;compact?:boolean}>()
</script>
<template>
<section class="field" :class="{card:compact}">
<h3 v-if="compact">{{event.title}}</h3><h1 v-else>{{event.title}}</h1>
<div class="row"><LineIcon class="muted" name="calendar"/><time :datetime="event.startAt">{{localTime(event.startAt)}}</time></div>
<div class="row"><LineIcon class="muted" name="pin"/>{{event.location}}</div>
<div v-if="compact" class="row"><LineIcon class="muted" name="people"/>名额 {{event.capacity}} 人</div>
<small v-else-if="event.description" class="description">{{event.description}}</small>
</section>
</template>
<style scoped>.description{white-space:pre-wrap}</style>
