<script setup lang="ts">
import {useEvent} from '../useEvent'
import EventSummary from '../components/EventSummary.vue'
import ShareLink from '../components/ShareLink.vue'
import LoadState from '../components/LoadState.vue'
const props=defineProps<{slug:string}>()
const {event,status,reload}=useEvent(props.slug)
</script>
<template>
<template v-if="event">
<div><h1>活动建好了</h1><p><small>把链接发给朋友，他们打开就能报名。</small></p></div>
<EventSummary :event="event" compact/>
<ShareLink :slug="slug"/>
</template>
<LoadState v-else :status="status" @retry="reload"/>
</template>
