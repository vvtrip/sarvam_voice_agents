const paths={
 globe:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12H22M12 2Q4 12 12 22Q20 12 12 2',
 guide:'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M9 9a3 3 0 1 1 4 2.8Q12 12 12 14M12 17v.2',
 feedback:'M5 4H19Q22 4 22 7V15Q22 18 19 18H11L5 22V18Q2 18 2 15V7Q2 4 5 4ZM7 9H17M7 13H13',
 page:'M5 3H14L19 8V21H5ZM14 3V8H19M9 12H15M9 16H13',
 play:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM10 8L16 12L10 16Z',
 book:'M12 6Q8 3 2 5V20Q8 18 12 21Q16 18 22 20V5Q16 3 12 6V21',
 gear:'M19.71 8.8L20.13 10.11L22.38 10.44L22.38 13.56L20.13 13.89L19.71 15.2L19.09 16.42L20.45 18.24L18.24 20.45L16.42 19.09L15.2 19.71L13.89 20.13L13.56 22.38L10.44 22.38L10.11 20.13L8.8 19.71L7.58 19.09L5.76 20.45L3.55 18.24L4.91 16.42L4.29 15.2L3.87 13.89L1.62 13.56L1.62 10.44L3.87 10.11L4.29 8.8L4.91 7.58L3.55 5.76L5.76 3.55L7.58 4.91L8.8 4.29L10.11 3.87L10.44 1.62L13.56 1.62L13.89 3.87L15.2 4.29L16.42 4.91L18.24 3.55L20.45 5.76L19.09 7.58ZM15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0Z',
 mic:'M8 6a4 4 0 1 1 8 0v6a4 4 0 0 1-8 0ZM4 11a8 8 0 0 0 16 0M12 19v3',
 arrow:'M12 20V4M5 11L12 4L19 11',up:'M5 19L19 5M6 5H19V18',
 shuffle:'M3 6H6C12 6 12 18 18 18H21M3 18H6Q9 18 10 15M14 9Q15 6 18 6H21M18 3L21 6L18 9M18 15L21 18L18 21',
 volume:'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
 close:'M6 6L18 18M6 18L18 6',plus:'M12 4V20M4 12H20'
}
const icon=name=>`<svg width="${name==='mic'?25:18}" height="${name==='mic'?25:18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))

const illustrations=[
'<circle cx="28" cy="24" r="18" fill="#92a4ff"/><path d="M10 25C-8 40 23 33 37 26S64 6 45 12M15 18Q25 19 32 11M29 38L40 33M5 6V14M1 10H9"/>',
'<path fill="#fa9b78" d="M15 34Q4 33 7 23Q4 16 13 13Q14 5 22 7Q29 1 35 8Q46 7 46 17Q57 24 46 31Q43 38 35 35L39 43H32L26 35Z"/><path d="M13 13Q21 12 19 20M35 8Q29 15 35 19M46 17Q40 16 40 24M26 35Q21 29 29 25M7 23Q14 20 15 26M22 7L24 12"/>',
'<path d="M23 40Q4 29 13 5Q46 8 36 32Q53 22 54 19Q55 41 26 40" fill="#8fc994"/><path d="M18 15Q28 26 25 46M16 23L23 25L28 17M17 29L25 33L32 24M26 40L45 30"/>',
'<ellipse cx="28" cy="28" rx="18" ry="17" fill="#ffba45"/><path d="M21 19H35M21 24H35M23 19C34 19 34 29 22 29L31 37M7 4V14M2 9H12M47 3V11M43 7H51"/>'
]
function drawOrb(){
 const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d')
 const ball=document.createElement('canvas')
 ball.width=ball.height=420
 const b=ball.getContext('2d')
 const image=b.createImageData(420,420)
 for(let j=0;j<420;j++) for(let i=0;i<420;i++){
   const x=i/210-1,y=j/210-1,r=x*x+y*y
   if(r>1)continue
   const z=Math.sqrt(1-r)
   const wave=5*y+2*x+1.7*Math.sin(3*x+1.8*y+2*z)+2.5*z
   const shade=Math.sin(wave)*.36+.42-.29*y-.13*x+.09*Math.sin(3*wave)+.32*(1-z)
   const light=Math.max(0,Math.min(1,shade+0.1*(Math.random()-.5)))
   const k=(j*420+i)*4
   image.data.set([32+186*light,30+198*light,165+90*Math.sqrt(light),255],k)
 }
 b.putImageData(image,0,0)
 let last=0,angle=0
 function frame(t){
   requestAnimationFrame(frame)
   if(t-last<40||document.hidden)return
   last=t
   const active=document.body.classList.contains('speaking')
   angle+=active?.029:.004
   ctx.clearRect(0,0,680,480)
   ctx.save()
   ctx.translate(340,240)
   const gradient=ctx.createRadialGradient(0,0,120,0,0,245)
   gradient.addColorStop(0,'#8386ff42');gradient.addColorStop(1,'#9494ff00')
   ctx.fillStyle=gradient;ctx.fillRect(-250,-240,500,480)
   ctx.strokeStyle='#8584ef99';ctx.lineWidth=1.6
   function orbit(front){
     ctx.beginPath();ctx.ellipse(0,0,285,70,-.32,front?0:Math.PI,front?Math.PI:2*Math.PI);ctx.stroke()
   }
   orbit(false)
   ctx.save()
   ctx.rotate(Math.sin(angle)*.28)
   const radius=173+Math.sin(angle*3)*(active?9:3)
   ctx.drawImage(ball,-radius,-radius,2*radius,2*radius)
   ctx.restore()
   ctx.strokeStyle='#a4abff';orbit(true)
   for(const [x,y,s] of [[-210,-98,22],[203,87,16],[233,-143,8],[-244,39,7]]){
     ctx.fillStyle='#5354df';ctx.beginPath()
     ctx.moveTo(x,y-s);ctx.quadraticCurveTo(x,y,x+s,y);ctx.quadraticCurveTo(x,y,x,y+s)
     ctx.quadraticCurveTo(x,y,x-s,y);ctx.quadraticCurveTo(x,y,x,y-s);ctx.fill()
   }
   ctx.restore()
 }
 requestAnimationFrame(frame)
}
drawOrb()
