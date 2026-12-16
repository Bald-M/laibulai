<script setup lang="ts">
import {ref,reactive,computed} from 'vue'
import {useRouter} from 'vue-router'
import {LIMITS,type FormatErrors} from '../../../shared/contract.ts'
import {api,failure} from '../api'
import {saveOrganizer} from '../storage'
import {createInput,capacityNumber,truncate,message} from '../forms'
import LineIcon from '../components/LineIcon.vue'
const router=useRouter()
const form=reactive({title:'',startAt:'',location:'',capacity:'8',description:''})
const capacity=computed(()=>capacityNumber(form.capacity))
const count=computed(()=>Math.min(LIMITS.descriptionMax,Array.from(form.description).length))
const fields=ref<FormatErrors>({})
const busy=ref(false),failed=ref(false)
function step(delta:number){
failed.value=false
delete fields.value.capacity
form.capacity=String(Math.min(LIMITS.capacityMax,Math.max(LIMITS.capacityMin,Math.trunc(capacity.value??0)+delta)))
}
function limit(event:Event){
const area=event.target as HTMLTextAreaElement
// 组字过程中不动输入框，组完（compositionend）再处理。
if(!(event as InputEvent).isComposing){
const excess=Array.from(area.value).length-LIMITS.descriptionMax
if(excess>0){
// 放不下的字从刚输入的位置去掉，不吞后面原有的字，光标留在原处。
const caret=area.selectionStart
const typed=Array.from(area.value.slice(0,caret))
const kept=typed.slice(0,Math.max(0,typed.length-excess)).join('')
area.value=truncate(kept+area.value.slice(caret))
area.setSelectionRange(kept.length,kept.length)
}
}
// 组字时也同步，否则别处触发重新渲染会用旧值盖掉正在组的字。
form.description=area.value
}
// 点开始时间输入框的任何位置都打开系统的日期时间选择器；不支持的浏览器照常用键盘输入。
function pick(event:Event){
try{(event.target as HTMLInputElement).showPicker?.()}
catch{/* 浏览器不让这时候打开就算了，输入框本身还能用。 */}
}
async function submit(){
if(busy.value)return
failed.value=false
fields.value={}
busy.value=true
try{
const {slug,organizerToken}=await api.createEvent(createInput(form))
saveOrganizer(slug,organizerToken)
await router.push('/e/'+slug+'/created')
}catch(error){
const reason=failure(error)
if(reason?.code==='VALIDATION_FAILED' && !reason.fields.nickname)fields.value=reason.fields
else failed.value=true
}finally{busy.value=false}
}
</script>
<template>
<form class="form" novalidate autocomplete="off" @submit.prevent="submit" @input="failed=false">
<div><h1>发起一个活动</h1><p><small>建好后把链接发给朋友，名额满了自动停止报名。</small></p></div>
<label v-for="key in (['title','startAt','location'] as const)" :key="key" class="field">
<span class="label">{{ {title:'活动名称',startAt:'开始时间',location:'地点'}[key] }}</span>
<LineIcon v-if="key!=='title'" class="prefix" :name="key==='startAt'?'calendar':'pin'"/>
<input v-model="form[key]" :name="key" required :type="key==='startAt'?'datetime-local':'text'" :class="{empty:key==='startAt'&&!form[key]}" @click="key==='startAt'&&pick($event)" :placeholder="key==='title'?'比如：周六羽毛球局':'比如：示例体育馆 3 号场'" :disabled="busy" :aria-invalid="!!fields[key]" @input="delete fields[key]">
<span v-if="fields[key]" class="error" role="alert">{{message(fields[key])}}</span>
</label>
<div class="field">
<div class="row capacity">
<div><label for="capacity" class="label">名额</label><small>{{LIMITS.capacityMin}} 到 {{LIMITS.capacityMax}} 人，报满后不能再报</small></div>
<div class="stepper">
<button type="button" aria-label="减少名额" :disabled="busy|| (capacity!==null&&capacity<=LIMITS.capacityMin)" @click="step(-1)"><LineIcon name="minus"/></button>
<input id="capacity" v-model="form.capacity" required name="capacity" inputmode="numeric" :disabled="busy" :aria-invalid="!!fields.capacity" @input="delete fields.capacity">
<button type="button" aria-label="增加名额" :disabled="busy||(capacity!==null&&capacity>=LIMITS.capacityMax)" @click="step(1)"><LineIcon name="plus"/></button>
</div>
</div>
<span v-if="fields.capacity" role="alert" class="error">{{message(fields.capacity)}}</span>
</div>
<label class="field"><span class="label">说明（选填）</span>
<textarea :value="form.description" name="description" placeholder="比如：自带球拍，场地费到场平摊。" :disabled="busy" :aria-invalid="!!fields.description" @input="limit" @compositionend="limit"/>
<span v-if="fields.description" class="error" role="alert">{{message(fields.description)}}</span>
<small class="counter" :class="{error:count===LIMITS.descriptionMax}">{{count}}/{{LIMITS.descriptionMax}}</small></label>
<div class="action"><p v-if="failed" role="alert" class="error">没建成，再试一次</p><button :disabled="busy">{{busy?'正在建…':'建好活动，拿链接'}}</button></div>
</form>
</template>
<style scoped>
.prefix{position:absolute;top:43px;left:14px;color:var(--muted);pointer-events:none}
.prefix+input{padding-left:44px}
/* 左边已经有我们的日历图标，系统自带的那个不再显示；没选时间时那串占位用次要文字色。 */
input[type=datetime-local]::-webkit-calendar-picker-indicator{display:none}
input[type=datetime-local]{cursor:pointer}
input.empty{color:var(--muted)}
.capacity{justify-content:space-between}
.capacity small{margin-top:4px}
.stepper{display:flex;width:132px;flex:none;padding:0}
.stepper button,.stepper input{font-size:20px;background:none;box-shadow:none;padding:0;text-align:center;min-height:48px;font-weight:600}
.stepper button{flex:none;width:44px}
.stepper button:disabled{color:#9aa69f}
.stepper input{width:44px}
.counter{text-align:right}
.action{margin-top:16px}
</style>
