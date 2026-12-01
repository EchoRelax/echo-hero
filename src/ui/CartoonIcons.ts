// Lucide SVGs; source and licenses: ./icons/lucide/README.md
import coinIconSvg from './icons/lucide/coins.svg?raw'
import bagIconSvg from './icons/lucide/backpack.svg?raw'
import emptyRuneIconSvg from './icons/lucide/gem.svg?raw'
import upgradeIconSvg from './icons/lucide/swords.svg?raw'
import settingsIconSvg from './icons/lucide/settings-2.svg?raw'
import pauseIconSvg from './icons/lucide/pause.svg?raw'
import closeIconSvg from './icons/lucide/x.svg?raw'
import rootIconSvg from './icons/lucide/leaf.svg?raw'
import fireIconSvg from './icons/lucide/flame.svg?raw'
import lightningIconSvg from './icons/lucide/zap.svg?raw'
import shieldIconSvg from './icons/lucide/shield.svg?raw'
import timerIconSvg from './icons/lucide/timer.svg?raw'

import heartIconSvg from './icons/lucide/heart.svg?raw'
import regenerationIconSvg from './icons/lucide/heart-pulse.svg?raw'
import attackSpeedIconSvg from './icons/lucide/gauge.svg?raw'
import pickupIconSvg from './icons/lucide/magnet.svg?raw'
import criticalChanceIconSvg from './icons/lucide/crosshair.svg?raw'
import criticalDamageIconSvg from './icons/lucide/sparkles.svg?raw'
import movementIconSvg from './icons/lucide/footprints.svg?raw'
import doubleAttackIconSvg from './icons/lucide/copy.svg?raw'
import tripleAttackIconSvg from './icons/lucide/copy-plus.svg?raw'

const icon = (svg: string) => svg.replace('<svg', '<svg class="ui-icon" aria-hidden="true" focusable="false"')

export const coinIcon = icon(coinIconSvg)
export const bagIcon = icon(bagIconSvg)
export const emptyRuneIcon = icon(emptyRuneIconSvg)
export const upgradeIcon = icon(upgradeIconSvg)
export const settingsIcon = icon(settingsIconSvg)
export const pauseIcon = icon(pauseIconSvg)
export const closeIcon = icon(closeIconSvg)
export const rootIcon = icon(rootIconSvg)
export const fireIcon = icon(fireIconSvg)
export const lightningIcon = icon(lightningIconSvg)
export const shieldIcon = icon(shieldIconSvg)
export const timerIcon = icon(timerIconSvg)

export const iceIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-1-1-4m12 12-1-4 4-1M3 13l4 1-1 4M18 6l-1 4 4 1"/></svg>'
export const echoIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 17c5-1 10-5 14-12 1 6-2 13-9 15-2 .5-4 .2-5-3z"/><path d="M7 10c2.5-.8 5.2-2.8 7-6"/></svg>'
export const dashIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h11M11 6l6 6-6 6M3 7h5M3 17h5"/></svg>'
export const lockIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
export const adIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg>'
export const cartoonRuneIcons = { echo: echoIcon, root: rootIcon, fire: fireIcon, lightning: lightningIcon, ice: iceIcon }

export const heartIcon = icon(heartIconSvg)
export const regenerationIcon = icon(regenerationIconSvg)
export const attackSpeedIcon = icon(attackSpeedIconSvg)
export const pickupIcon = icon(pickupIconSvg)
export const criticalChanceIcon = icon(criticalChanceIconSvg)
export const criticalDamageIcon = icon(criticalDamageIconSvg)
export const movementIcon = icon(movementIconSvg)
export const doubleAttackIcon = icon(doubleAttackIconSvg)
export const tripleAttackIcon = icon(tripleAttackIconSvg)
