import { LIMITS, type CreateEventRequest, type FieldErrorCode, type FieldErrors, type FormatErrors } from '../../shared/contract.ts'

// shared/contract.ts 还没有这个昵称原因，前端先在本地认识它；共享契约补上后改用共享的定义。
export const NICKNAME_INVALID_CHAR='NICKNAME_INVALID_CHAR'
type LocalReason=typeof NICKNAME_INVALID_CHAR
export type SignupFormatErrors=Omit<FormatErrors,'nickname'>&{nickname?:FormatErrors['nickname']|LocalReason}
export type SignupErrors=FieldErrors|SignupFormatErrors

export function capacityNumber(value:string){
const n=Number(value)
return value.trim() && Number.isFinite(n)?n:null
}

export function truncate(value:string){
return Array.from(value).slice(0,LIMITS.descriptionMax).join('')
}

// 空名额用 null 表达，保留给接口返回字段错误。
export type CreateInput=Omit<CreateEventRequest,'capacity'> & {capacity:number|null}
export function createInput(form:Record<'title'|'location'|'description'|'capacity'|'startAt',string>):CreateInput{
return {title:form.title.trim(),location:form.location.trim(),description:form.description.trim(),capacity:capacityNumber(form.capacity),startAt:form.startAt?new Date(form.startAt).toISOString():''}
}
export function localTime(value:string){
const date=new Date(value)
return `${date.getMonth()+1}月${date.getDate()}日 周${'日一二三四五六'[date.getDay()]} ${date.toTimeString().slice(0,5)}`
}

const messages:Record<FieldErrorCode|LocalReason,string>={
TITLE_REQUIRED:'请填写活动名称',TITLE_TOO_LONG:`活动名称最多 ${LIMITS.titleMax} 字`,
START_AT_REQUIRED:'请选择开始时间',START_AT_INVALID:'请选择有效的开始时间',START_AT_NOT_FUTURE:'开始时间要晚于现在',
LOCATION_REQUIRED:'请填写地点',LOCATION_TOO_LONG:`地点最多 ${LIMITS.locationMax} 字`,
CAPACITY_NOT_INTEGER:'请填写整数名额',CAPACITY_OUT_OF_RANGE:`名额应在 ${LIMITS.capacityMin} 到 ${LIMITS.capacityMax} 之间`,
DESCRIPTION_TOO_LONG:`说明最多 ${LIMITS.descriptionMax} 字`,
NICKNAME_REQUIRED:'请填写昵称',NICKNAME_TOO_LONG:`昵称最多 ${LIMITS.nicknameMax} 字`,NICKNAME_TAKEN:'这个昵称已经有人用了，换一个',NICKNAME_INVALID_CHAR:'昵称里有不能用的字符',
PHONE_INVALID:'请填写 11 位手机号'}
export function message(code?:FieldErrorCode|LocalReason){
return code && messages[code]
}
