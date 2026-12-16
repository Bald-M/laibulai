import { expect, it } from 'vitest'
import { capacityNumber, createInput, truncate, localTime, message } from '../src/forms'
it.each([['',null],['   ',null],['abc',null],['Infinity',null],['0',0],['1',1],['8',8],['99',99],['100',100],['1.5',1.5]] as const)('名额 %s', (value,result)=>expect(capacityNumber(value)).toBe(result))
it('按 Unicode 字符截断',()=>expect(truncate('🎾'.repeat(201))).toBe('🎾'.repeat(200)))
it('本地时间往返，文本去掉首尾空格',()=>{
const input=createInput({title:' 局 ',location:' 馆 ',description:' ',capacity:'8',startAt:'2030-01-05T08:09'})
expect(input).toEqual({title:'局',location:'馆',description:'',capacity:8,startAt:new Date(2030,0,5,8,9).toISOString()})
expect(localTime(input.startAt)).toBe('1月5日 周六 08:09')
})
it('空时间交给接口校验',()=>expect(createInput({title:'',location:'',description:'',capacity:'',startAt:''})).toMatchObject({capacity:null,startAt:''}))
it('昵称里有不能用的字符的提示',()=>expect(message('NICKNAME_INVALID_CHAR')).toBe('昵称里有不能用的字符'))
it('昵称重复的提示不变',()=>expect(message('NICKNAME_TAKEN')).toBe('这个昵称已经有人用了，换一个'))
it('年份超出范围的时间原样交给接口判断，不在前端抛错',()=>expect(createInput({title:'局',location:'馆',description:'',capacity:'8',startAt:'20266-01-01T10:00'}).startAt).toBe('20266-01-01T10:00'))
