<script setup lang="ts">
import {useEvent} from '../useEvent'
import EventSummary from '../components/EventSummary.vue'
import ShareLink from '../components/ShareLink.vue'
import LoadState from '../components/LoadState.vue'
import NoticeCard from '../components/NoticeCard.vue'
import {unsaved} from '../storage'
const props=defineProps<{slug:string}>()
const {event,status,reload}=useEvent(props.slug)
</script>
<template>
<template v-if="event">
<div><h1>活动建好了</h1><p><small>把链接发给朋友，他们打开就能报名。</small></p></div>
<NoticeCard v-if="unsaved(slug).organizer">活动建好了，但这个浏览器没记住你是发起人。刷新或关掉页面后，就看不到手机号，也移除不了人。</NoticeCard>
<EventSummary :event="event" compact/>
<ShareLink :slug="slug"/>
</template>
<LoadState v-else :status="status" @retry="reload"/>
</template>
