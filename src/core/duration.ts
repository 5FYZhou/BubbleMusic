import { windowsOf, type Lesson, type Report, type RawEvent } from './rhythm'

// 4/4 拍。正数为音符拍数，负数为等长休止。
function unit(title:string, goal:string, tip:string, bpm:number, pattern:number[]) {
  const beats = pattern.reduce((n,d)=>n+Math.abs(d),0)
  return {title,goal,tip,bpm,pattern,beats,audible:beats,visual:true}
}
export const durationSteps = [
  unit('认识一拍','从音符开始按住泡泡或空格，走到下一格时松开。','四分音符占一拍。每拍重新按一次，试着把音连起来。',60,[1,1,1,1]),
  unit('延长到两拍','按下后数「一、二」，到第三拍再换一次。','二分音符是空心的。听到第二声节拍器时，手指仍要按住。',60,[2,2]),
  unit('把一拍分成两半','跟着数「一、和、二、和」，每个字按一次。','八分音符占半拍。两个半拍平分一拍，间隔要一样长。',60,[.5,.5,.5,.5,.5,.5,.5,.5]),
  unit('给音乐留白','遇到「休」就松手，心里继续数，下一拍再按。','四分休止符占一拍。手停下来，拍子仍在继续。',66,[1,-1,1,1,1,1,-1,1]),
  unit('长短交替','先看每个音占几拍，再跟着谱面按住和松开。','每小节有四拍。先把两个半拍合起来数，再接长音。',68,[1,1,2,.5,.5,1,2]),
  unit('读一段节奏谱','把长音、半拍和休止连起来，最后一音保持到谱尾。','先看清休止在哪一拍，再听整句。最后试着自己读谱演奏。',72,[1,.5,.5,-1,1,2,.5,.5,1]),
]
export function scoreCells(pattern:number[],from=0,length=8){
  let b=0
  return pattern.map(value=>{
    const cell={b:b-from,d:Math.abs(value),rest:value<0}
    b+=cell.d
    return cell
  }).filter(c=>c.b>=0 && c.b<length)
}

export function assessDuration(r:Report, lesson:Lesson, raw:RawEvent[], cells:ReturnType<typeof scoreCells>, memory=false) {
  const ms=60000/lesson.bpm
  const limit=windowsOf(r.precision).hitMs
  const errors=r.matched.map((j,i)=>j<0?null:Math.round(raw[j].d-lesson.notes[i].d*ms))
  const labels=errors.map((err,i)=>{
    if(err===null) return '漏'
    const tolerance=memory ? lesson.notes[i].d*ms*.45 : Math.min(lesson.notes[i].d*ms*.33,limit*1.15)
    if(Math.abs(err)>tolerance) return err<0?'短':'长'
    return {early:'早',late:'晚',perfect:'准',miss:'漏'}[r.grades[i]]
  })
  const holds=labels.filter(x=>x==='短'||x==='长').length
  const correct=r.hits-holds
  // 按在休止起点附近也算误触，下一音已经匹配的按下除外。
  const rest=raw.find((e,i)=>!r.marks[i] && cells.some(c=>c.rest && e.t>=c.b*ms-limit && e.t<(c.b+c.d)*ms))
  let issue='',text='每个音的长短都对上了，继续保持。', from=0
  const i=labels.findIndex(x=>x==='漏'||x==='短'||x==='长')
  if (rest) {
    issue='rest'; text='休止时多按了一下。数到「休」只数拍，手指抬起来。'
    from=rest.t>=4*ms?4:0
  } else if(i>=0){
    const n=lesson.notes[i]
    from=n.b>=4?4:0
    issue=labels[i]==='漏'?'miss':labels[i]==='短'?'short':'long'
    const name=n.d===.5?'半拍':n.d+' 拍'
    text='第 '+(i+1)+' 个音'+(issue==='miss'?'没有对上。等竖线到音符左边时按下。':
      issue==='short'?'松早了。按满'+name+'，到格子右边再松手。':'按得太久了。这个音只占'+name+'，到格子右边就松开。')
  } else if(r.extras){
    issue='extra';text='多按了 '+r.extras+' 次。每个音符只按一次，长音中途不用再按。'
    from=raw.find((_,j)=>!r.marks[j])!.t>=4*ms?4:0
  } else if(r.early+r.late>=2){
    const k=labels.findIndex(x=>x==='早'||x==='晚')
    issue='timing';from=lesson.notes[k].b>=4?4:0
    text='长短掌握得不错。第 '+(k+1)+' 个音偏'+labels[k]+'，跟着竖线找准起点。'
  }
  return {errors,labels,correct,issue,text,from}
}
