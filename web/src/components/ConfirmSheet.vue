<script setup lang="ts">
import {onMounted,useTemplateRef,onBeforeUnmount} from 'vue'
const sheet=useTemplateRef<HTMLDialogElement>('sheet')
const props=defineProps<{remove:boolean;nickname:string;busy:boolean;failed:boolean}>()
const emit=defineEmits<{dismiss:[];confirm:[]}>()
let leaving=false
onMounted(()=>sheet.value?.showModal())
onBeforeUnmount(()=>{leaving=true;sheet.value?.close()})
// 连按两次 Esc（或两次返回手势）浏览器会跳过 cancel 直接关掉弹层。
// 提交中重新打开，结果出来时还看得到；其余情况告诉页面弹层已经关了。
function closed(){
if(leaving)return
if(props.busy)sheet.value?.showModal()
else emit('dismiss')
}
</script>
<template>
<dialog ref="sheet" aria-labelledby="confirmation" @close="closed" @cancel.prevent="!busy&&$emit('dismiss')" @click.self="!busy&&$emit('dismiss')">
<div class="panel">
<h2 id="confirmation">{{remove?'移除“'+nickname+'”？':'取消报名？'}}</h2>
<p class="muted">{{remove?'移除后名额空出来，对方可以重新报名。':'取消后名额空出来，可能马上被别人报走。'}}</p>
<p v-if="failed" class="error" role="alert">{{remove?'没移除成，再试一次':'没取消成，再试一次'}}</p>
<button class="danger" :disabled="busy" @click="$emit('confirm')">{{remove?(busy?'正在移除…':'移除'):(busy?'正在取消…':'取消报名')}}</button>
<button class="outline" autofocus :disabled="busy" @click="$emit('dismiss')">{{remove?'先不移除':'先不取消'}}</button>
</div>
</dialog>
</template>
<style scoped>
dialog{color:var(--ink);width:min(430px,100%);max-width:none;max-height:100dvh;border:none;padding:0;border-radius:24px 24px 0 0;margin:auto auto 0}
dialog::backdrop{background:rgb(20 38 31 / 50%)}
.panel{padding:24px 24px calc(24px + env(safe-area-inset-bottom))}
.muted{margin:8px 0 24px}
.danger:not(:disabled){background:var(--danger);color:white}
.outline{margin-top:12px}
:global(body:has(dialog[open])){overflow:hidden}
@media(prefers-reduced-motion:no-preference){dialog[open]{animation:rise .18s ease-out}@keyframes rise{from{transform:translateY(100%)}}}
</style>
