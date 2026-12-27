// Only translate interface copy. User input, tutor replies and documents are never walked.
let labels={}
const translations=new Map()
const originals=new WeakMap()

export function t(text){
  if(typeof text!=='string')return text
  return labels[text.trim()] || text
}

export async function loadLabels(code){
  if(code==='en-IN')return {}
  if(!translations.has(code)){
    const response=await fetch('/locales/'+code+'.json?v=1')
    if(!response.ok)throw Error('Missing language')
    translations.set(code,await response.json())
  }
  return translations.get(code)
}
export function useLabels(next){labels=next}

export function localise(root,fresh=false){
  const nodes=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  while(nodes.nextNode()){
    const node=nodes.currentNode
    const original=fresh?node.data:originals.get(node)??node.data
    if(!original.trim())continue
    originals.set(node,original)
    node.data=original.replace(original.trim(),t(original))
  }
  for(const node of root.querySelectorAll('[aria-label],[title],[placeholder]')){
    const attributes=originals.get(node)||{}
    for(const key of ['aria-label','title','placeholder']){
      if(!node.hasAttribute(key))continue
      attributes[key]??=node.getAttribute(key)
      node.setAttribute(key,t(attributes[key]))
    }
    originals.set(node,attributes)
  }
}
