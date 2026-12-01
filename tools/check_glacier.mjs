import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(join(process.env.TEMP, 'echo-hero-qa', 'package.json'))
const { chromium } = require('playwright')
const browser = await chromium.launch({ headless: true, channel: 'msedge' })
const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })
const errors = []
page.on('pageerror', error => errors.push(error.message))
page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
await page.route('**/src/main.ts*', async route => {
  const response = await route.fetch()
  const body = (await response.text()).replace('new Game(root)', 'window.__glacierGame = new Game(root)')
  await route.fulfill({ response, body })
})
await page.addInitScript(() => {
  if (sessionStorage.getItem('glacier-fixture')) return
  sessionStorage.setItem('glacier-fixture', '1')
  localStorage.setItem('echo-hunt-settings', JSON.stringify({ language: 'ru', muted: true }))
  localStorage.setItem('echo-hunt-progress', JSON.stringify({
    version: 9,
    progress: { level: 40, xp: 0, gold: 5000, baseUnlocked: true, talentsEarned: 0, upgrades: { damage: 84, health: 70, speed: 22, pickup: 2 } },
    defeatedBosses: ['rootGuardian', 'ashGolem'], slots: ['root', 'fire'],
    echo: { phase: 'boss', shards: 40, mastery: { health: 2 }, killed: ['fern:0'] },
  }))
})

const out = 'art/glacier'
mkdirSync(out, { recursive: true })

try {
  await page.goto('http://127.0.0.1:5176/')
  await page.waitForFunction(() => window.__glacierGame)
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.renderer.setAnimationLoop(null)
    game.player.position.copy(game.campaignRift.root.position)
    game.frame(performance.now())
  })
  assert(await page.locator('.rift-enter').isHidden())
  assert.equal(await page.evaluate(() => window.__glacierGame.campaignRift.root.visible), false)
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.encounter = game.encounters[2]
    const boss = game.encounter.boss
    game.player.position.copy(boss.position)
    boss.health.damage(boss.health.max)
    game.update(0)
  })
  await page.locator('.rune-reward-slots button').nth(1).click()
  await page.locator('.rune-reward-equip').click()
  while (await page.locator('.talent-overlay').isVisible()) await page.locator('[data-talent="warrior"]').click()
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.player.position.copy(game.campaignRift.root.position).add({ x: 2, y: 0, z: 0 })
    game.encounter = game.encounters[0]
    game.follow(1)
    game.frame(performance.now())
  })
  await page.locator('.rift-enter').waitFor()
  await page.screenshot({ path: `${out}/rift.png` })
  await page.evaluate(() => {
    const loading = document.querySelector('.rift-loading')
    new MutationObserver(() => { if (!loading.hidden) window.sawGlacierLoading = true })
      .observe(loading, { attributes: true, attributeFilter: ['hidden'] })
  })
  await page.keyboard.press('e')
  await page.waitForFunction(() => window.__glacierGame.mode === 'travel' && window.__glacierGame.player.position.y > .4)
  await page.evaluate(() => window.__glacierGame.frame(performance.now()))
  await page.screenshot({ path: `${out}/jump.png` })
  await page.waitForFunction(() => window.__glacierGame.inGlacier && window.__glacierGame.mode === 'active')
  assert(await page.evaluate(() => window.sawGlacierLoading))
  const region = await page.evaluate(() => {
    const game = window.__glacierGame
    game.frame(performance.now())
    return {
      position: game.player.position.toArray(), warm: game.home.contains(game.player.position), size: game.home.radius,
      independent: game.campaign.scene !== game.world.scene && game.player.model.root.parent === game.world.scene,
      species: [...new Set(game.glacier.enemies.map(enemy => enemy.config.model))], camps: game.glacier.packs.length,
      shards: game.glacierData.shards, mastery: game.glacierData.mastery.health,
    }
  })
  assert.deepEqual(region.position, [0, 0, 0])
  assert(region.warm && region.size > 5 && region.independent)
  assert.equal(region.camps, 9)
  assert.equal(region.species.length, 3)
  assert.equal(region.shards, 40)
  assert.equal(region.mastery, 2)
  await page.screenshot({ path: `${out}/camp.png` })

  const distance = await page.evaluate(() => {
    const game = window.__glacierGame
    const walk = z => {
      game.player.position.set(0, 0, z)
      game.input.read = direction => direction.set(0, 0, -1)
      game.update(.1)
      return z - game.player.position.z
    }
    game.glacier.world.weather(12, game.player.position)
    const normal = walk(0)
    const slow = walk(-9)
    game.follow(1)
    game.frame(performance.now())
    return slow / normal
  })
  assert(Math.abs(distance - .88) < .01)
  await page.locator('.frost-status').waitFor()
  assert((await page.locator('.frost-status').textContent()).includes('12%'))
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.player.position.set(4, 0, -32)
    game.follow(1)
    game.frame(performance.now())
  })
  await page.screenshot({ path: `${out}/lake.png` })

  await page.evaluate(() => {
    const game = window.__glacierGame
    for (const enemy of game.glacier.packs[0].enemies) game.hit(enemy, 1e7)
    game.player.position.copy(game.encounter.boss.position).add({ x: 2, y: 0, z: 2.7 })
    game.follow(1)
    game.frame(performance.now())
  })
  assert.equal(await page.evaluate(() => window.__glacierGame.glacierData.shards), 48)
  await page.screenshot({ path: `${out}/yeti.png` })
  const attack = await page.evaluate(() => {
    const game = window.__glacierGame
    const boss = game.encounter.boss
    boss.update(game.player.position, .74, 1)
    const warning = boss.warningName
    game.player.position.copy(boss.position).add({ x: 0, y: 0, z: 2.4 })
    const damage = boss.update(game.player.position, 1.25, 2)
    return { warning, damage }
  })
  assert.deepEqual(attack, { warning: 'Glacier Stomp', damage: 155 })
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.encounter.boss.health.damage(1e7)
    game.update(0)
  })
  await page.locator('.rune-reward[data-rune="ice"]').waitFor()
  assert(await page.locator('.rune-reward-sword').isVisible())
  await page.locator('.rune-reward-slots button').first().click()
  await page.locator('.rune-reward-equip').click()
  while (await page.locator('.talent-overlay').isVisible()) await page.locator('[data-talent="warrior"]').click()
  assert(await page.evaluate(() => window.__glacierGame.player.model.root.getObjectByName('Rimecleaver').visible))
  const rune = await page.evaluate(() => {
    const game = window.__glacierGame
    const enemy = game.glacier.enemies.find(enemy => enemy.health.alive)
    const point = enemy.position.clone()
    const before = enemy.health.current
    game.runes.resetChain()
    for (let i = 0; i < 4; i++) game.runes.strike(point, [enemy], game.effects)
    const airborne = game.spells.drops.some(drop => drop.ice.visible && drop.ice.position.y > 6)
    game.effects.update(.3)
    const delayed = enemy.health.current === before
    game.effects.update(.33)
    const hit = enemy.health.current < before
    const chilled = game.effects.isSlowed(enemy)
    game.player.position.copy(point).add({ x: 0, y: 0, z: -2 })
    const hp = enemy.health.current
    game.strike([enemy], false, 0)
    const expected = Math.round(Math.ceil(game.progress.stat('damage') * 1.25) * (1 - enemy.config.armor))
    return { airborne, delayed, hit, chilled, swordBonus: hp - enemy.health.current === expected }
  })
  assert.deepEqual(rune, { airborne: true, delayed: true, hit: true, chilled: true, swordBonus: true })

  await page.reload()
  await page.waitForFunction(() => window.__glacierGame?.inGlacier)
  const reloaded = await page.evaluate(() => {
    const game = window.__glacierGame
    return { bossGone: !game.encounter.boss, slots: game.runes.active, cleared: game.glacierData.cleared, shards: game.glacierData.shards }
  })
  assert.deepEqual(reloaded, { bossGone: true, slots: ['ice', 'lightning'], cleared: ['drift'], shards: 88 })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => {
    const game = window.__glacierGame
    game.player.position.copy(game.glacierExit.root.position).add({ x: -2, y: 0, z: 0 })
    game.follow(1)
  })
  await page.screenshot({ path: `${out}/mobile.png` })
  await page.locator('.rift-enter').click()
  await page.waitForFunction(() => !window.__glacierGame.inGlacier && window.__glacierGame.mode === 'active')
  assert(await page.evaluate(() => window.__glacierGame.player.model.root.getObjectByName('Rimecleaver').visible))
  assert.deepEqual(errors, [])
  console.log('PASS: third boss gate, jump, separate map, warm camp, blizzard speed, nine camps, legacy shards, Yeti attack, delayed ice rune, sword bonus, reload and mobile return')
} finally { await browser.close() }
