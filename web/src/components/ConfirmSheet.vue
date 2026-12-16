<script setup lang="ts">
import {onMounted,useTemplateRef,onBeforeUnmount} from 'vue'
defineProps<{remove:boolean;nickname:string;busy:boolean;failed:boolean}>()
defineEmits<{dismiss:[];confirm:[]}>()
const sheet=useTemplateRef<HTMLDialogElement>('sheet')
onMounted(()=>sheet.value?.showModal())
onBeforeUnmount(()=>sheet.value?.close())
</script>
<template>
<dialog ref="sheet" aria-labelledby="confirmation" @cancel.prevent="!busy&&$emit('dismiss')" @click.self="!busy&&$emit('dismiss')">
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
