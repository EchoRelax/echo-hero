import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'

const require=createRequire(join(process.env.TEMP,'echo-hero-qa','package.json'))
const {chromium}=require('playwright')
const browser=await chromium.launch({headless:true,channel:'msedge'})
try {
 for(const [width,height] of [[1440,900],[390,844],[320,740],[844,390]]) {
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>{
   if(localStorage.getItem('echo-hunt-progress'))return
   localStorage.setItem('echo-hunt-progress',JSON.stringify({
    version:8,progress:{level:5,xp:89,gold:500,baseUnlocked:true,milestonePaid:1,talents:{warrior:1,resilience:0,gatherer:0},upgrades:{damage:19,health:5,speed:0,pickup:0}},
    defeatedBosses:[],slots:[null,null]
   }))
  })
  await page.goto('http://127.0.0.1:5176/')
  await page.locator('.dev-toggle').waitFor()
  await page.keyboard.press('F2')
  await page.locator('[data-xp] input').fill('1')
  await page.locator('[data-xp] button').click()
  await page.locator('.talent-overlay').waitFor()
  await page.keyboard.press('F2')
  assert.equal(await page.locator('.level').textContent(),'6')
  assert.equal(await page.locator('.talent-choice:visible').count(),3)
  assert(await page.locator('.quest-tracker').isHidden())
  assert.equal(await page.locator('.talent-draft').evaluate(el=>el.scrollWidth>el.clientWidth),false)
  const bounds=await page.locator('.status-cluster').boundingBox()
  assert(bounds.x>=0&&bounds.x+bounds.width<=width)
  await page.waitForFunction(()=>[...document.querySelectorAll('.talent-choice')].every(card=>getComputedStyle(card).opacity==='1'))
  await page.screenshot({path:`art/ui/talents-${width}x${height}.png`})
  await page.keyboard.press('Tab')
  assert.equal(await page.locator('[data-talent="warrior"]').evaluate(el=>document.activeElement===el),true)
  await page.keyboard.press('Enter')
  await page.locator('.talent-overlay').waitFor({state:'hidden'})
  const save=await page.evaluate(()=>JSON.parse(localStorage.getItem('echo-hunt-progress')))
  assert.equal(save.version,10)
  assert.equal(save.progress.talents.warrior,2)
  assert.equal(save.progress.talentsEarned,2)
  await page.reload()
  await page.locator('.open-upgrades').click()
  assert.equal(await page.locator('.talent-choice:visible,.talent-toggle').count(),0)
  assert.deepEqual(errors,[])
  console.log(`PASS: ${width}x${height} level 6 draft, save migration, keyboard, layout and reload`)
  await page.close()
 }
}finally{await browser.close()}
