// Apply before the first paint. Follow the OS until the learner makes a choice.
{
  const root=document.documentElement
  const system=matchMedia('(prefers-color-scheme: dark)')
  const key='ripple-theme'
  let preference
  try{preference=localStorage.getItem(key)}catch{}
  function apply(){
    const dark=preference==='dark'||(preference!=='light'&&system.matches)
    root.dataset.theme=dark?'dark':'light'
    document.querySelector('meta[name="theme-color"]').content=dark?'#111421':'#faf9f5'
    document.querySelectorAll('.theme-switch').forEach(button=>button.setAttribute('aria-pressed',String(dark)))
  }
  apply()
  system.addEventListener('change',apply)
  document.addEventListener('DOMContentLoaded',()=>{
    const toggle=document.getElementById('theme')
    const inside=toggle.cloneNode(true)
    inside.removeAttribute('id')
    document.getElementById('close').before(inside)
    apply()
    for(const button of [toggle,inside]){
      button.onclick=()=>{
        preference=root.dataset.theme==='dark'?'light':'dark'
        apply()
        try{localStorage.setItem(key,preference)}catch{}
      }
    }
  })
}
