import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {translationsForLesson} from '../public/study.mjs'
import {t,useLabels} from '../public/i18n.mjs'

const read=path=>JSON.parse(readFileSync(new URL('../public/'+path,import.meta.url),'utf8'))
const {welcome}=read('voices.json')

test('Every language has a native walkthrough and a consistent set of controls',()=>{
  assert.equal(Object.keys(welcome).length,11)
  const required=Object.keys(read('locales/hi-IN.json')).sort()
  for(const [code,copy] of Object.entries(welcome)){
    for(const value of Object.values(copy))assert.ok(value.trim())
    if(code==='en-IN')continue
    const labels=read('locales/'+code+'.json')
    assert.deepEqual(Object.keys(labels).sort(),required)
    for(const key of ['Shuffle','Save changes','Cancel','Feedback','End & send','Voice settings','My learning']){
      assert.ok(labels[key] && labels[key]!==key,code+' '+key)
    }
    useLabels(labels)
    assert.equal(t('Shuffle'),copy.shuffle)
  }
  useLabels({})
  assert.equal(t('Shuffle'),'Shuffle')
})

test('Only one paid translation per text and language pair within a lesson',async()=>{
  let calls=0
  const request=async text=>{calls++;return 'Translated '+text}
  const translate=translationsForLesson(request)
  const first=translate('Ice floats.','en-IN','hi-IN')
  assert.equal(translate('Ice floats.  ','en-IN','hi-IN'),first)
  assert.equal(await first,'Translated Ice floats.')
  await translate('Ice floats.','en-IN','hi-IN')
  assert.equal(calls,1)
  await translate('Ice floats.','en-IN','mr-IN')
  await translationsForLesson(request)('Ice floats.','en-IN','hi-IN')
  assert.equal(calls,3)
})

test('A failed translation can be retried',async()=>{
  let attempts=0
  const translate=translationsForLesson(async()=>{
    if(++attempts===1)throw Error()
    return 'OK'
  })
  await assert.rejects(translate('text','en-IN','hi-IN'))
  assert.equal(await translate('text','en-IN','hi-IN'),'OK')
})
