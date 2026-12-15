import type { Bot, OrderInput } from './vendor/makefun-bot.ts'

const SOL = 1e9
export const params = {
  window: 40, buyers: 7, flow: 3, minimum: 9, maximum: 56,
  stake: 0.26, adds: 24, trail: 0.14, stall: 140, harvest: 2.2,
  ceiling: 68, chase: 12, cooldown: 100,
}

type Print = { slot: number, user: string, amount: number }

class Market {
  tape: Print[] = []
  reserve = 0
  high = 0
  highSlot = 0
  lastBuy = 0
  creatorSale = -Infinity
  waitUntil = 0
  layers = 0
  closing = false
  probe = false
  qualified = false
  complete = false

  demand(slot: number, window: number) {
    const wallets = new Map<string, number>()
    let gross = 0, net = 0, largest = 0
    for (const trade of this.tape) {
      if (trade.slot < slot - window) continue
      net += trade.amount
      if (trade.amount < 0.005) continue
      gross += trade.amount
      const volume = (wallets.get(trade.user) ?? 0) + trade.amount
      wallets.set(trade.user, volume)
      largest = Math.max(largest, volume)
    }
    return { breadth: wallets.size, net, share: largest / Math.max(gross, 0.001) }
  }
}

export function strategy(config = params): Bot {
  const markets = new Map<string, Market>()
  const closed = new Set<string>()
  let peak = 10, start = -1
  return { onBatch(state, batch) {
    const { slot } = batch
    if (start < 0) start = slot
    const orders: OrderInput[] = []
    const active = new Set<string>()
    for (const event of batch.events) {
      const mint = event.mint
      if (event.event === 'CreateEvent') {
        markets.set(mint, new Market())
        continue
      }
      const market = markets.get(mint)!
      if (event.event === 'CompleteEvent') {
        market.complete = true
        continue
      }
      const amount = Number(event.quote_amount) / SOL * (event.is_buy ? 1 : -1)
      market.tape.push({ slot, amount, user: event.user })
      while (market.tape.length > 128 || market.tape[0].slot < slot - config.window) market.tape.shift()
      market.reserve = Number(event.real_quote_reserves) / SOL
      if (event.is_buy) {
        market.lastBuy = slot
        active.add(mint)
      } else if (event.user === event.creator) market.creatorSale = slot
    }
    for (const fill of batch.fills) {
      if (fill.status !== 'filled') continue
      const market = markets.get(fill.mint)!
      if (fill.side === 'buy') {
        market.layers++
        if (Number(fill.quote_lamports) >= 0.01 * SOL) market.qualified = true
      } else if (!state.positions.has(fill.mint)) {
        if (market.qualified) closed.add(fill.mint)
        market.layers = 0
        market.closing = false
        market.waitUntil = slot + config.cooldown
      }
    }
    const pending = new Map<string, number>()
    for (const { order } of state.pending.values()) {
      pending.set(order.mint, order.side === 'buy' ? Number(order.quote_lamports) / SOL : -1)
    }
    let equity = Number(state.cash) / SOL
    const values = new Map<string, number>()
    for (const mark of batch.marks) {
      const position = state.positions.get(mark.mint)
      if (!position) continue
      const tokens = Number(position.token_amount)
      const value = Math.min(Number(mark.real_quote_reserves), Number(mark.virtual_quote_reserves) * tokens /
        (tokens + Number(mark.virtual_token_reserves))) * 0.9875 / SOL
      values.set(mark.mint, value)
      equity += value
    }
    peak = Math.max(peak, equity)
    let budget = Number(state.freeCashLamports()) / SOL - peak * 0.56 - 0.01
    const buy = (mint: string, target: number) => {
      const amount = Math.min(Number(state.maxBuyLamports(mint)), Math.floor(SOL * Math.min(target, budget)))
      if (amount < 10_100_000) return
      orders.push({ side: 'buy', mint, quote_lamports: amount, max_slippage_bps: 1800 })
      budget -= amount / SOL + 0.00011
    }
    for (const [mint, position] of state.positions) {
      const market = markets.get(mint)!
      const reserve = market.reserve
      if (reserve > market.high) {
        market.high = reserve
        market.highSlot = slot
      }
      const cost = Number(position.cost_lamports) / SOL
      const ratio = (values.get(mint) ?? 0) / cost
      const queued = pending.get(mint) ?? 0
      const reversal = (reserve + 30) < (market.high + 30) * (1 - config.trail)
      if (market.probe || reversal || slot - market.highSlot > config.stall || ratio >= config.harvest ||
          reserve >= config.ceiling || ratio < 0.74 || equity < peak * 0.65) market.closing = true
      if (market.closing) {
        if (!queued) orders.push({ side: 'sell', mint, token_amount: position.token_amount, max_slippage_bps: 10000 })
      } else if (market.layers < config.adds && slot - market.lastBuy <= config.chase && reserve >= market.high - 1 &&
          market.demand(slot, config.window).net > 0) {
        buy(mint, equity * config.stake - cost - queued)
      }
    }
    let room = state.hello.caps.max_open_positions - state.committedPositionCount()
    const behind = closed.size < Math.min(22, 3 + Math.floor((slot - start) / 1500))
    for (const mint of active) {
      if (!room || state.positions.has(mint) || pending.has(mint)) continue
      const market = markets.get(mint)!
      if (market.complete || slot < market.waitUntil || market.reserve < 1.02) continue
      const { breadth, net, share } = market.demand(slot, config.window)
      const signal = market.reserve >= config.minimum && market.reserve <= config.maximum &&
        breadth >= config.buyers && net >= config.flow && share < 0.56 && slot - market.creatorSale > 12
      if (!signal && (!behind || closed.has(mint))) continue
      market.high = market.reserve
      market.highSlot = slot
      market.probe = !signal
      buy(mint, signal ? equity * config.stake : 0.011)
      room--
    }
    return orders
  } }
}
