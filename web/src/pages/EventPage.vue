<script setup lang="ts">
import {ref,computed} from 'vue'
import type {PublicRegistration,OrganizerRegistration} from '../../../shared/contract.ts'
import {identity,forgetRegistration} from '../storage'
import {api,failure} from '../api'
import {useEvent} from '../useEvent'
import EventSummary from '../components/EventSummary.vue'
import EventSeats from '../components/EventSeats.vue'
import SignupForm from '../components/SignupForm.vue'
import ShareLink from '../components/ShareLink.vue'
import LoadState from '../components/LoadState.vue'
import ConfirmSheet from '../components/ConfirmSheet.vue'
import LineIcon from '../components/LineIcon.vue'

const props=defineProps<{slug:string}>()
const {event,status,reload,read}=useEvent(props.slug)
const mine=computed(()=>event.value?.registrations.find(person=>person.id===event.value?.viewer.registrationId))
const fullNotice=ref(false)
type Person=PublicRegistration|OrganizerRegistration
const target=ref<Person>()
const busy=ref(false),failed=ref(false)
function open(person:Person){
target.value=person
failed.value=false
}
function refresh(full=false){
target.value=undefined
fullNotice.value=full
void reload()
}
async function confirm(){
if(busy.value||!target.value||!event.value)return
failed.value=false
busy.value=true
const {slug,viewer}=event.value
const credentials=identity(slug)
// 取消自己的报名只带报名凭证，发起人也一样：不拿发起人的权限去删，免得误删别人。
const own=target.value.id===viewer.registrationId
try{
await api.deleteRegistration(slug,target.value.id,!own&&viewer.isOrganizer?{organizerToken:credentials.organizerToken??''}:credentials.registration?{registration:credentials.registration}:{})
if(own && credentials.registration?.id===target.value.id)forgetRegistration(slug,credentials.registration)
refresh()
}catch(error){
const code=failure(error)?.code
if(code==='EVENT_STARTED')refresh()
else{
failed.value=true
if(code==='FORBIDDEN'){
// 重新核实凭证。操作没有成功时保留原名单和弹层。
try{
const latest=await read()
if(latest.started){event.value=latest;target.value=undefined}
}catch{/* 重读失败时仍允许直接重试。 */}
}
}
}finally{busy.value=false}
}
</script>
<template>
<template v-if="event">
<ShareLink v-if="event.viewer.isOrganizer" compact :slug="slug"/>
<EventSummary :event="event"/>
<EventSeats :event="event"/>
<template v-if="event.started">
<div v-if="mine||!event.viewer.isOrganizer" class="card row notice"><LineIcon name="calendar"/>{{mine?'你已报名，活动已开始':'活动已开始，报名结束'}}</div>
</template>
<div v-else-if="mine" class="stack">
<div class="card row notice"><LineIcon name="success"/>你已报名，昵称：{{mine.nickname}}</div>
<button class="outline" @click="open(mine)">取消报名</button>
</div>
<template v-else-if="event.capacity===event.registeredCount">
<div v-if="fullNotice||!event.viewer.isOrganizer" class="card field">
<p v-if="fullNotice" class="error" role="alert">刚刚报满了</p>
<div class="row notice"><LineIcon name="people"/>已报满，不能再报名了</div>
</div>
</template>
<SignupForm v-else :event="event" @refresh="refresh"/>
<ul v-if="event.viewer.isOrganizer&&event.registeredCount" class="card roster">
<li v-for="person in event.registrations" :key="person.id">
<div>{{person.nickname}}{{person.id===event.viewer.registrationId?'（你）':''}}<small>{{person.phone?.replace(/^(\d{3})(\d{4})/,'$1 $2 ')}}</small></div>
<button v-if="!event.started&&person.id!==event.viewer.registrationId" @click="open(person)">移除</button>
</li>
</ul>
<ConfirmSheet v-if="target" :remove="target.id!==event.viewer.registrationId" :nickname="target.nickname" :busy="busy" :failed="failed" @dismiss="target=undefined" @confirm="confirm"/>
</template>
<LoadState v-else :status="status" @retry="reload"/>
</template>
<style scoped>
.notice{font-weight:600}
.roster{list-style:none;padding-block:0}
.roster li{display:flex;align-items:center;justify-content:space-between;min-height:64px;font-weight:500}
.roster li+li{border-top:1px solid #cbd4ca}
.roster small{font-weight:400;font-variant-numeric:tabular-nums}
.roster button{flex:none;width:56px;min-height:64px;margin-right:-12px;padding:0;color:var(--danger);background:none}
</style>
