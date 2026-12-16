<script setup lang="ts">
import {onBeforeUnmount,ref} from 'vue'
import type {FieldErrors,GetEventResponse} from '../../../shared/contract.ts'
import {api,failure} from '../api'
import {message} from '../forms'
import {identity,saveRegistration} from '../storage'
// refresh 由页面重新读取活动：joined 是报上了；full、started 是没报上；existing 是这个浏览器已经报过名。读不到最新状态时返回 false。
const props=defineProps<{event:GetEventResponse;disabled?:boolean;refresh:(outcome:'joined'|'full'|'started'|'existing')=>Promise<boolean>}>()
const emit=defineEmits<{busy:[value:boolean]}>()
const nickname=ref(''),phone=ref('')
const busy=ref(false),failed=ref(false),composing=ref(false)
// 重读可能切到已报名、报满或已开始，也可能已经离开活动页。卸载后不再提交。
let disposed=false
onBeforeUnmount(()=>{
disposed=true
if(busy.value)emit('busy',false)
})
const fields=ref<FieldErrors>({})
// 单行输入框会悄悄去掉粘贴内容里的换行。记下粘贴后的原文，输入框里的字没再改动时提交原文，
// 让接口判断能不能用，免得去掉换行后直接报上名。
let pasting:string|undefined
let pasted:{raw:string;shown:string}|undefined
function paste(event:ClipboardEvent){
const input=event.target as HTMLInputElement
const start=input.selectionStart??input.value.length,end=input.selectionEnd??start
const appended=pasted?.shown===input.value&&start===input.value.length
const before=appended?pasted!.raw:input.value.slice(0,start)
pasting=before+(event.clipboardData?.getData('text')??'')+input.value.slice(end)
}
function typed(event:Event){
const shown=(event.target as HTMLInputElement).value
const raw=(event as InputEvent).inputType==='insertFromPaste'?pasting:undefined
pasted=raw!==undefined&&raw!==shown?{raw,shown}:undefined
pasting=undefined
delete fields.value.nickname
}
async function submit(){
if(busy.value||composing.value||props.disabled)return
failed.value=false
fields.value={}
busy.value=true
emit('busy',true)
try{
// 另一标签页可能已经报过名。只有重读清掉旧凭证、报名表单仍在时，才继续本次提交。
if(identity(props.event.slug).registration){
if(!await props.refresh('existing')){failed.value=true;return}
if(disposed||props.disabled||identity(props.event.slug).registration)return
}
// 昵称原样提交：首尾空白、看不见的字符都由接口按共享规则处理，前端不先改。
const input={nickname:pasted?.shown===nickname.value?pasted.raw:nickname.value,phone:phone.value.trim()}
const {registration,registrationToken}=await api.register(props.event.slug,input)
saveRegistration(props.event.slug,{id:registration.id,nickname:registration.nickname,token:registrationToken})
await props.refresh('joined')
}catch(error){
const reason=failure(error)
if(reason?.code==='VALIDATION_FAILED'){
fields.value={...reason.fields}
}else if(reason?.code==='EVENT_FULL'||reason?.code==='EVENT_STARTED')failed.value=!await props.refresh(reason.code==='EVENT_FULL'?'full':'started')
else failed.value=true
}finally{busy.value=false;if(!disposed)emit('busy',false)}
}
</script>
<template>
<form class="card form" autocomplete="off" novalidate @submit.prevent="submit" @input="failed=false">
<label class="field">
<span class="label">昵称</span>
<input v-model="nickname" required name="nickname" placeholder="你的昵称" :disabled="busy" :aria-invalid="!!fields.nickname" @compositionstart="composing=true;delete fields.nickname" @compositionend="composing=false" @paste="paste" @input="typed">
<span v-if="fields.nickname" class="error" role="alert">{{message(fields.nickname)}}</span>
</label>
<label class="field">
<span class="label">手机号</span>
<input v-model="phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" placeholder="11 位手机号" required :disabled="busy" :aria-invalid="!!fields.phone" @input="delete fields.phone">
<span v-if="fields.phone" class="error" role="alert">{{message(fields.phone)}}</span>
<small>只有发起人能看到</small>
</label>
<div><p v-if="failed" role="alert" class="error">没报上，再试一次</p><button :disabled="busy||disabled">{{busy?'正在报名…':'我来'}}</button></div>
</form>
</template>
