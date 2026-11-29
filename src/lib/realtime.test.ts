import { expect, test, vi } from 'vitest'
import { joinGame } from './realtime'

const { channel, removeChannel } = vi.hoisted(() => ({
  channel: vi.fn(),
  removeChannel: vi.fn(),
}))

vi.mock('./supabase', () => ({ supabase: { channel, removeChannel } }))

const makeChannel = () => ({
  on: vi.fn().mockReturnThis(),
  subscribe: vi.fn().mockReturnThis(),
})

test('shares one private channel per game until its last subscriber leaves', () => {
  const firstChannel = makeChannel()
  const secondChannel = makeChannel()
  channel.mockReturnValueOnce(firstChannel).mockReturnValueOnce(secondChannel)

  const console = joinGame('first-game')
  const board = joinGame('first-game')
  const otherBoard = joinGame('second-game')

  expect(channel.mock.calls).toEqual([
    ['game:first-game', { config: { private: true } }],
    ['game:second-game', { config: { private: true } }],
  ])
  expect(firstChannel.subscribe).toHaveBeenCalledOnce()
  expect(secondChannel.subscribe).toHaveBeenCalledOnce()

  console.leave()
  expect(removeChannel).not.toHaveBeenCalled()

  board.leave()
  otherBoard.leave()
  expect(removeChannel.mock.calls).toEqual([[firstChannel], [secondChannel]])
})
