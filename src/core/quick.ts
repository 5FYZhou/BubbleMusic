import { evaluate, type Lesson, type RawEvent } from './rhythm'
import { scoreCells, assessDuration } from './duration'
import { scoreEcho } from './echoScore'
import { coach } from './pulse'
import { echoSteps } from './repertoire'
import { buildRecord, type LearnRecord } from '../data/rhythmLog'

export const phaseNames={pre:'学习前测',practice:'节奏练习',post:'学习后测'}
export const skills=['稳定节拍','辨别时值','听音复现']
export const phaseOrder=['pre','practice','post'] as const

// 前后测共享题目，教学用另一组材料。慢练只在教学阶段出现。
export type QuickRound='warmup'|'full'|'support'
export function quickTask(index:number,round:QuickRound='full'){
  const phase=phaseOrder[Math.floor(index/3)]
  const training=phase==='practice'
  if(!training)round='full'
  const guided=round!=='full'
  const skill=index%3
  const echo=echoSteps[training?0:7].phrase
  const pattern=skill===0?Array(8).fill(1) as number[]:skill===2?echo.pattern:
    training?[1,1,2,.5,.5,1,2]:[1,.5,.5,2,1,1,2]
  const cells=scoreCells(pattern)
  const bpm=guided?60:training?72:[80,68,76][skill]
  const lesson:Lesson={
    id:(training?'QT':'Q')+(skill+1),level:skill===0?1:skill===1?2:3,
    title:skills[skill],difficulty:'入门',stars:1,bpm,beats:8,goal:skills[skill],
    notes:cells.map(({b,d})=>({b,d}))
  }
  const visual=skill===1 || guided || (training && skill===0)
  const audible=skill===1 || guided?8:skill===0?4:0
  const pitches=skill===2?echo.pitches:skill===1 && guided?[60,62,64,65,67,65,64]:[]
  return {phase,training,skill,lesson,cells,visual,audible,pitches,round,guided,index}
}

export function finishQuick(task:ReturnType<typeof quickTask>,raw:RawEvent[],id:string,start:number,source?:string){
  const {phase,lesson,skill,cells,round,guided,training,visual,audible,index}=task
  const echo=skill===2 && !guided?scoreEcho(raw,lesson,cells):null
  const result=echo?.result ?? evaluate(raw,lesson,'guided','standard')
  const timing=skill===0?undefined:echo?.review ?? assessDuration(result,lesson,raw,cells)
  const feedback=timing ?? coach(result)
  const attempt=!training || round==='warmup'?1:round==='full'?2:3
  const row=buildRecord(lesson,visual?'guided':'solo',attempt,result,raw.map((e,i)=>({
    t:Math.round(e.t),d:Math.round(e.d),b:0,hit:result.marks[i]?1:0,ti:null
  })))
  const rec:LearnRecord={...row,quickId:id,quickPhase:phase,quickStep:index+1,quickStart:start,
    version:'quick-2',exercise:round,sourceRound:source,audibleBeats:audible,
    durationHits:timing?.correct,durationErrors:timing?.errors,issue:feedback.issue,
    passed:echo?.passed ?? !feedback.issue}
  if(skill===0){
    // 只统计相邻两个目标都有命中的间隔，避免把漏拍当作速度波动。
    const gaps:number[]=[]
    result.errs.forEach((v,i)=>{
      const prev=result.errs[i-1]
      if(v!=null && prev!=null)gaps.push(Math.abs(v-prev))
    })
    rec.intervalError=gaps.length?Math.round(gaps.reduce((a,b)=>a+b,0)/gaps.length):null
  }
  let text=feedback.text
  if(echo && training){
    text=echo.passed?'已经记住这句的节奏了。':feedback.issue==='extra'?'每个音按一次。最后一个音按满两拍，中间不用再按。':
      timing?.labels[6]==='短'?'最后一个音松早了。按下后数完「一、二」再松手。':'前六个音各按一拍，最后一个音保持两拍。'
  }
  const labels=timing?.labels ?? result.grades.map(g=>({early:'早',late:'晚',miss:'漏',perfect:'准'})[g])
  return {rec,text,labels}
}

export function quickReports(rows:LearnRecord[]){
  const runs=new Map<string,Map<number,LearnRecord>>()
  for(const r of rows){
    if(!r.quickId || !r.quickStep || r.exercise!=='full')continue
    const byStep=runs.get(r.quickId) ?? new Map<number,LearnRecord>()
    byStep.set(r.quickStep,r)
    runs.set(r.quickId,byStep)
  }
  return [...runs].flatMap(([id,steps])=>{
    if(!Array.from({length:9},(_,i)=>steps.has(i+1)).every(Boolean))return []
    const last=steps.get(9)!
    return [{id,at:last.at,seconds:Math.round((last.at-last.quickStart!)/1000),
      pairs:skills.map((name,i)=>({name,before:steps.get(i+1)!,after:steps.get(i+7)!}))}]
  }).sort((a,b)=>b.at-a.at)
}
