<script setup lang="ts">
import {ref,computed,watch} from 'vue'
import type {GetEventResponse,PublicEvent,PublicRegistration,OrganizerRegistration} from '../../../shared/contract.ts'
import {identity,forgetRegistration,unsaved} from '../storage'
import {api,failure} from '../api'
import {useEvent} from '../useEvent'
import EventSummary from '../components/EventSummary.vue'
import EventSeats from '../components/EventSeats.vue'
import SignupForm from '../components/SignupForm.vue'
import ShareLink from '../components/ShareLink.vue'
import LoadState from '../components/LoadState.vue'
import ConfirmSheet from '../components/ConfirmSheet.vue'
import LineIcon from '../components/LineIcon.vue'
import NoticeCard from '../components/NoticeCard.vue'

const props=defineProps<{slug:string}>()
const {event,status,reload,refresh}=useEvent(props.slug)
const mine=computed(()=>event.value?.registrations.find(person=>person.id===event.value?.viewer.registrationId))
const fullNotice=ref(false)
type Person=PublicRegistration|OrganizerRegistration
const target=ref<Person>()
const busy=ref(false),failed=ref(false)
// 操作已经成功、但没读到最新名单：页面保留原来的内容，读到之前所有操作都不可点。
// unconfirmed：移除别人被拒绝后没能重新读到活动，暂时不知道还是不是发起人。
const stale=ref<'register'|'cancel'|'remove'|'unconfirmed'|'cancelDenied'>()
const deniedRegistration=ref<string>()
// 重新认出本人，或被拒的报名已离开名单时，清掉记录，避免下次取消后旧提醒又出现。
watch(event,latest=>{
const id=deniedRegistration.value
if(id&&latest&&(latest.viewer.registrationId!==null||!latest.registrations.some(person=>person.id===id))){
deniedRegistration.value=undefined
}
})
const reading=ref(false)
// 报名请求还没回来时不让移除，取消或移除还没回来时不让报名：两个操作不同时进行。
const joining=ref(false)
const done={register:'报上了，但名单没刷新出来。',cancel:'已取消报名，但名单没刷新出来。',remove:'已移除，但名单没刷新出来。',unconfirmed:'暂时确认不了你是不是发起人。'}
// 提交中、报名中、等名单重新读取、读取失败还没恢复：这几种时候三个操作都不能点，也不能再开弹层。
const blocked=computed(()=>busy.value||joining.value||reading.value||!!stale.value)
// 发起人凭证不被接受时，页面上已经拿到的手机号不能再留着：换成公开视角能看到的内容。
function publicView({viewer,registrations,...details}:GetEventResponse):PublicEvent{
return {...details,viewer:{isOrganizer:false,registrationId:viewer.registrationId},registrations:registrations.map(({id,nickname,registeredAt})=>({id,nickname,registeredAt}))}
}
function open(person:Person){
if(blocked.value)return
target.value=person
failed.value=false
}
async function succeeded(operation:'register'|'cancel'|'remove'){
if(operation==='register'||target.value?.id===deniedRegistration.value)deniedRegistration.value=undefined
target.value=undefined
fullNotice.value=false
stale.value=await refresh()?undefined:operation
}
// 只重新读取活动，不会再提交一次操作。
async function retry(){
if(reading.value)return
reading.value=true
if(await refresh())stale.value=undefined
reading.value=false
}
async function signedUp(outcome:'joined'|'full'|'started'|'existing'){
if(outcome==='joined'){
await succeeded('register')
return true
}
if(!await refresh())return false
if(outcome==='existing')return true
// 报满之后又有人退出：读到的活动还有空位，就按没报上提示，让用户再点一次。
const full=event.value?.capacity===event.value?.registeredCount
fullNotice.value=outcome==='full'&&full&&!mine.value
return outcome!=='full'||full||!!mine.value
}
async function confirm(){
if(busy.value||joining.value||stale.value||!target.value||!event.value)return
failed.value=false
busy.value=true
const {slug,viewer}=event.value
const {id}=target.value
const credentials=identity(slug)
// 取消自己的报名只带报名凭证，发起人也一样：不拿发起人的权限去删，免得误删别人。
const own=id===viewer.registrationId
try{
// 移除别人只在页面确认是发起人时才发请求。
if(!own&&!viewer.isOrganizer){target.value=undefined;return}
await api.deleteRegistration(slug,id,own?(credentials.registration?{registration:credentials.registration}:{}):{organizerToken:credentials.organizerToken??''})
if(own && credentials.registration?.id===id)forgetRegistration(slug,credentials.registration)
await succeeded(own?'cancel':'remove')
}catch(error){
const code=failure(error)?.code
if(code==='FORBIDDEN'){
target.value=undefined
if(own){
// 先撤下自己的报名标记，凭证是否清理仍由重读结果决定，不影响发起人身份。
deniedRegistration.value=id
const updated={...event.value}
updated.viewer={...viewer,registrationId:null}
event.value=updated
if(!await refresh())stale.value='cancelDenied'
return
}
// 移除别人被拒绝：马上关掉弹层，把手机号、名单和管理入口从页面上拿掉，只留公开视角能看到的内容。
// 之后只重新读取；读到仍是发起人才恢复，要移除得重新点一次，不自动重发。
event.value=publicView(event.value)
if(!await refresh())stale.value='unconfirmed'
return
}
const latest=code==='EVENT_STARTED'&&await refresh()?event.value:undefined
const allowed=latest&&!latest.started&&latest.registrations.some(person=>person.id===id)&&(latest.viewer.registrationId===id||(!own&&latest.viewer.isOrganizer))
if(latest&&!allowed)target.value=undefined
else failed.value=true
}finally{busy.value=false}
}
</script>
<template>
<template v-if="event">
<ShareLink v-if="event.viewer.isOrganizer" compact :slug="slug"/>
<NoticeCard v-if="event.viewer.isOrganizer&&unsaved(slug).organizer" class="forgotten">活动建好了，但这个浏览器没记住你是发起人。刷新或关掉页面后，就看不到手机号，也移除不了人。</NoticeCard>
<EventSummary :event="event"/>
<EventSeats :event="event"/>
<div v-if="deniedRegistration&&!mine&&!event.started" class="stack">
<NoticeCard>{{event.viewer.isOrganizer?'这个浏览器认不出你的报名了，要取消请在名单里移除。':'这个浏览器认不出你的报名了，要取消请找发起人。'}}</NoticeCard>
<button v-if="stale==='cancelDenied'" :disabled="reading" @click="retry">重新加载</button>
</div>
<div v-if="stale==='register'||stale==='cancel'" class="stack">
<NoticeCard>{{done[stale]}}</NoticeCard>
<button :disabled="reading" @click="retry">重新加载</button>
</div>
<template v-else-if="event.started">
<div class="card row notice"><LineIcon name="calendar"/>{{mine?'你已报名，活动已开始':event.viewer.isOrganizer?'活动已开始，名单已锁定':'活动已开始，报名结束'}}</div>
</template>
<div v-else-if="mine" class="stack">
<div class="card row notice"><LineIcon name="success"/>你已报名，昵称：{{mine.nickname}}</div>
<NoticeCard v-if="unsaved(slug).registration">报上了，但这个浏览器没记住你。刷新或关掉页面后，就不能在这里取消报名，要取消请找发起人。</NoticeCard>
<button class="outline" :disabled="blocked" @click="open(mine)">取消报名</button>
</div>
<template v-else-if="event.capacity===event.registeredCount">
<div v-if="fullNotice||!event.viewer.isOrganizer" class="card field">
<p v-if="fullNotice" class="error" role="alert">刚刚报满了</p>
<div class="row notice"><LineIcon name="people"/>已报满，不能再报名了</div>
</div>
</template>
<SignupForm v-else :event="event" :disabled="!!stale||busy||reading" :refresh="signedUp" @busy="joining=$event"/>
<div v-if="(event.viewer.isOrganizer&&event.registeredCount)||stale==='remove'||stale==='unconfirmed'" class="stack">
<template v-if="stale==='remove'||stale==='unconfirmed'">
<NoticeCard>{{done[stale]}}</NoticeCard>
<button :disabled="reading" @click="retry">重新加载</button>
</template>
<ul v-if="event.viewer.isOrganizer&&event.registeredCount" class="card roster">
<li v-for="person in event.registrations" :key="person.id">
<div>{{person.nickname}}{{person.id===event.viewer.registrationId?'（你）':''}}<small>{{person.phone?.replace(/^(\d{3})(\d{4})/,'$1 $2 ')}}</small></div>
<button v-if="!event.started&&person.id!==event.viewer.registrationId" :disabled="blocked" @click="open(person)">移除</button>
</li>
</ul>
</div>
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
.roster button:disabled{color:var(--muted)}
.forgotten{margin-top:-12px}
</style>
