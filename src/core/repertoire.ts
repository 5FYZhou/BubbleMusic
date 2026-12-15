import type { Lesson } from './rhythm'

export const levels = ['入门','进阶','挑战'] as const
// 每句八拍。音高按 MIDI 编号写，负时值表示休止，低音每两拍一个。
function song(id:string,title:string,level:1|2|3,bpm:number,focus:string,color:string,
  bass:number[], ...parts:[number[],number[]][]) {
  const phrases=parts.map(([pattern,pitches],i)=>{
    let beat=0
    const notes=pattern.flatMap(d=>{
      const b=beat
      beat+=Math.abs(d)
      return d>0?[{b,d}]:[]
    })
    if(beat!==8 || pitches.length!==notes.length) throw Error(title+' 谱面不完整')
    const lesson:Lesson={id:'M'+id+'-'+(i+1),level:3,title:title+' · 第'+(i+1)+'句',
      goal:focus,stars:level,difficulty:levels[level-1],bpm,beats:beat,notes}
    return {lesson,pattern,pitches}
  })
  return {id,title,level,bpm,focus,color,bass,phrases}
}
const steady=[1,1,1,1,1,1,1,1]
const longEnd=[1,1,1,1,1,1,2]
export const songs=[
  song('01','小星星',1,72,'保持均匀，拉长尾音','#b76240',[48,48,41,48,41,48,43,48],
    [longEnd,[60,60,67,67,69,69,67]],[longEnd,[65,65,64,64,62,62,60]]),
  song('02','欢乐颂',1,80,'连续四拍与句尾停留','#657e70',[48,43,48,43,41,48,43,48],
    [steady,[64,64,65,67,67,65,64,62]],[longEnd,[60,60,62,64,64,62,62]]),
  song('03','两只老虎',2,80,'从整拍过渡到半拍','#b68132',[48,48,48,48,48,43,48,43],
    [steady,[60,62,64,60,60,62,64,60]],[[.5,.5,.5,.5,1,1,.5,.5,.5,.5,1,1],[67,69,67,65,64,60,67,69,67,65,64,60]]),
  song('04','玛丽有只小羊羔',2,84,'留出空拍，再接下一句','#617e98',[48,48,48,48,43,43,48,48],
    [[1,1,1,1,1,1,1,-1],[64,62,60,62,64,64,64]],[[1,1,2,1,1,2],[62,62,62,64,67,67]]),
  song('05','铃儿响叮当',3,96,'快速换拍与长短交替','#9b5661',[48,48,48,48,41,48,43,48],
    [[1,1,2,1,1,2],[64,64,64,64,64,64]],[[1,1,1,1,2,-1,-1],[64,67,60,62,64]]),
  song('06','伦敦桥',3,92,'半拍接长音，听准停顿','#75658a',[48,48,43,48,48,48,43,48],
    [[1,.5,.5,1,1,1,2,-1],[67,69,67,65,64,65,67]],[[1,1,1,-1,.5,.5,1,2],[62,64,65,64,65,67,60]]),
]
export const echoSteps=songs.flatMap(song=>song.phrases.map((phrase,i)=>({
  song,phrase,title:phrase.lesson.title,part:i+1,
})))
export function echoPath(step:number){return {path:'/learn/L3',query:{step:step+1}}}

