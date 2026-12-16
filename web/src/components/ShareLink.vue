<script setup lang="ts">
import {ref,nextTick,useTemplateRef,onUnmounted} from 'vue'
import LineIcon from './LineIcon.vue'
const props=defineProps<{slug:string;compact?:boolean}>()
const link=location.origin+'/e/'+props.slug
const field=useTemplateRef<HTMLInputElement>('field')
const copied=ref(false),manual=ref(false)
let timeout:number
onUnmounted(()=>clearTimeout(timeout))
function legacy(){
const box=document.createElement('textarea')
box.value=link
box.readOnly=true
box.style.cssText='position:fixed;top:0;left:-9999px'
const focused=document.activeElement
document.body.append(box)
try{
box.select()
return document.execCommand('copy')
}catch{return false}
finally{box.remove();if(focused instanceof HTMLElement)focused.focus({preventScroll:true})}
}
async function copy(){
clearTimeout(timeout)
try{await navigator.clipboard.writeText(link);copied.value=true}
catch{copied.value=legacy()}
manual.value=!copied.value
if(copied.value)timeout=window.setTimeout(()=>{copied.value=false},2000)
else{await nextTick();field.value?.focus();field.value?.select()}
}
</script>
<template>
<div class="share" :class="{banner:compact}">
<strong v-if="compact">你是发起人</strong>
<label v-if="!compact||manual" class="field"><span class="label">{{manual?'长按选中并复制链接':'报名链接'}}</span><input ref="field" readonly :value="link" @click="field?.select()"></label>
<button aria-live="polite" @click="copy"><LineIcon :name="copied?'check':'copy'"/>{{copied?'已复制':'复制链接'}}</button>
<RouterLink v-if="!compact" class="button outline" :to="'/e/'+slug">查看活动页</RouterLink>
</div>
</template>
<style scoped>
.share{display:flex;flex-direction:column;gap:12px}
.field{margin-bottom:4px}
.banner{flex-flow:row wrap;align-items:center;justify-content:space-between;background:var(--ink);color:white;padding:8px 8px 8px 16px;border-radius:12px}
.banner strong{font-weight:600}
.banner button{width:auto;min-height:44px;border-radius:22px;color:var(--ink);padding-inline:16px}
.banner label{order:1;width:100%;min-width:0}
.banner input{color:var(--ink)}
</style>
