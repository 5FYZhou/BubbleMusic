import { evaluate, type Lesson, type RawEvent } from './rhythm'
import { assessDuration, type scoreCells } from './duration'

// 只平移整句，不拉伸速度。限制在半个最短音以内，避免漏按后整句错位。
export function scoreEcho(raw:RawEvent[],lesson:Lesson,cells:ReturnType<typeof scoreCells>){
  const limit=Math.min(300, .45*Math.min(...lesson.notes.map(n=>n.d))*60000/lesson.bpm)
  const align=(shift:number)=>raw.map(e=>({t:e.t-shift,d:e.d}))
  let result=evaluate(raw,lesson,'guided','relaxed')
  for(let ms=10;ms<=limit && raw.length;ms+=10){
    for(const shift of [ms,-ms]){
      const candidate=evaluate(align(shift),lesson,'guided','relaxed')
      if(candidate.hits>result.hits || (candidate.hits===result.hits && candidate.meanAbs<result.meanAbs)){
        result=candidate
        result.shift=shift
      }
    }
  }
  const review=assessDuration(result,lesson,align(result.shift),cells,true)
  const passed=review.correct/(result.total+result.extras)>=.75
  return {result,review,passed}
}
