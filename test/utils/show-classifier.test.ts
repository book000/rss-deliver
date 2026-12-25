import { describe, expect, it } from 'vitest'
import { classifyShow } from '@/utils/show-classifier'
import { readFixture } from '../helpers/files'

const LONG_FILLER = 'park news and updates for guests. '.repeat(40)

const ACCEPTED: [string, string, string, string][] = [
  ['A1', '新規ショー『ブリング・ザ・リズム！』', '', ''],
  ['A2', 'Introducing a New Parade at Disneyland Paris', '', ''],
  ['A3', 'Nouveau défilé de Noël', '', ''],
  ['A4', 'NOUVEAU DEFILE DE NOEL', '', ''],
  [
    'A5',
    'Pixar Summer Fest',
    '',
    'Guests can see the all-new Pixar parade debut this summer.',
  ],
  ['A6', 'The show reopens with a new parade', '', ''],
  ['A7', '新しい夜のキャッスルプロジェクションがスタート', '', ''],
  [
    'A8',
    '東京ディズニーシー「ハンガーステージ」で新エンターテイメントプログラムを開催',
    '',
    '',
  ],
  [
    'A9',
    '東京ディズニーシー新規ナイトタイムエンターテイメントがスタート',
    '',
    '',
  ],
  [
    'A10',
    'Hong Kong Disneyland presents the first-ever in-park live orchestra performance',
    '',
    '',
  ],
  [
    'A11',
    'Une toute nouvelle parade de jour au Parc Disneyland en 2028',
    '',
    '',
  ],
  [
    'A15',
    'Disney Starlight Nighttime Parade Coming to Magic Kingdom “Later This Summer”',
    '',
    '',
  ],
  [
    'A16',
    'Disneyland Paris to Unveil a New Spectacular Projected onto Sleeping Beauty Castle',
    '',
    '',
  ],
  [
    'A17',
    'All-New Nighttime Parade Coming to Magic Kingdom in Summer 2025',
    '',
    '',
  ],
  [
    'A18',
    'Two New Nighttime Spectaculars Coming to Disneyland Resort in 2023',
    '',
    '',
  ],
  [
    'A19',
    'BREAKING: Brand New Nighttime Spectacular to Replace “Wishes” Beginning May 12',
    '',
    '',
  ],
  [
    'A12',
    'Hong Kong Disneyland Resort to proudly present Much-anticipated Nighttime Spectacular “Momentous” in mid-June',
    '',
    '',
  ],
  [
    'A13',
    'Summer at the resort',
    '',
    `Guests will love the brand-new nighttime spectacular. ${LONG_FILLER}`,
  ],
  [
    'A14',
    'Resort update',
    '',
    `${LONG_FILLER}The new parade opens soon. ${LONG_FILLER}A second new show follows.`,
  ],
  ['A20', '新規ショー『ブリング・ザ・リズム！』'.normalize('NFD'), '', ''],
  ['A21', 'Nouveau défilé de Noël'.normalize('NFD'), '', ''],
  ['A22', '最新情報', '', 'ショーが 7 月に初披露されます。'],
  ['A23', 'Park news', '', 'The fireworks spectacular debuts on July 4.'],
  ['A24', 'Actualités du parc', '', 'Un défilé nouveau arrive cet été.'],
  ['A25', 'Actualités du parc', '', 'Les nouveaux feux d’artifice du parc.'],
  ['A26', 'All-New Show™ Coming to Disneyland', '', ''],
  ['A27', 'New™ Parade℠ Debuts This Summer', '', ''],
  ['A28', 'ＮＥＷ\u3000ＰＡＲＡＤＥ\u3000Ｄｅｂｕｔｓ', '', ''],
  ['A29', '新ｼｮｰがｽﾀｰﾄ', '', ''],
  ['A30', '初めてのショー', '', ''],
]
const REJECTED: [string, string, string, string, string][] = [
  [
    'R1',
    'Holiday Parade Merchandise Guide',
    '',
    '',
    'operations/merchandise word',
  ],
  ['R2', 'Parade Schedule Update', '', '', 'no word for newness'],
  ['R3', 'Fireworks Show Returns This Summer', '', '', 'annual return'],
  ['R4', '今年もハロウィーンのパレードが復活', '', '', 'annual return'],
  [
    'R5',
    'Appointment of Independent Non-Executive Directors',
    '',
    '',
    'no show word',
  ],
  ['R6', '人事異動について', '', '', 'no show word'],
  [
    'R7',
    'Indiana Jones et le Temple du Péril : fermeture pour rénovation',
    '',
    '',
    'no show word',
  ],
  [
    'R8',
    'Park Update',
    '',
    `${LONG_FILLER}${LONG_FILLER}the new parade is great. ${LONG_FILLER}`,
    'a single incidental mention deep in the body',
  ],
  [
    'R9',
    'Shanghai Disney Resort Rings in the New Year with Fireworks',
    '',
    '',
    'the new of `New Year`',
  ],
  [
    'R10',
    'Celebrate',
    '',
    `${LONG_FILLER}new year's fireworks and new year decorations.`,
    'the new of `New Year`',
  ],
  [
    'R11',
    'JAL、東京ディズニーランド®の新規イースターパレードに協賛',
    '',
    '',
    'sponsorship notice of an existing show',
  ],
  [
    'R12',
    '「東京ディズニーリゾート・スペシャルドローンショー“マジック・イン・ジ・エア”」実施のお知らせ',
    '',
    '',
    'cannot be told apart from an annual event, so rejected',
  ],
  [
    'R13',
    'Fireworks Show Returns with New Finale',
    '',
    '',
    'return of a recurring show (minor change)',
  ],
  [
    'R14',
    'Meet the Performer Who Brings His Heritage Center Stage',
    'A family tradition and a way to honor his heritage.',
    '',
    '`stage` alone is not a show word',
  ],
  [
    'R16',
    'Why Halloween on the High Seas is My New Favorite Fall Tradition',
    '',
    '',
    'no show word',
  ],
  [
    'R17',
    'Live in the Moment and Embrace a Spectacular Summer at Hong Kong Disneyland Resort',
    '',
    '',
    'the adjective spectacular is not a show word',
  ],
  [
    'R15',
    'Hong Kong Disneyland Resort Announces New Pricing Structure',
    '',
    '',
    'no show word',
  ],
  [
    'R18',
    'Parade Schedule Update',
    '',
    'The all-new parade debuts this summer.',
    'a title with an operations word is rejected even if the body has evidence of newness',
  ],
  [
    'R20',
    'New Parade Schedule Update',
    '',
    '',
    'operational information (even with an adjacent new word)',
  ],
  [
    'R21',
    'Brand-new parade merchandise now available',
    '',
    '',
    'merchandise (even with an adjacent new word)',
  ],
  [
    'R22',
    '【最新】ショー公演中止のお知らせ',
    '',
    '',
    'cancellation (the 新 of 最新 is not "new")',
  ],
  [
    'R23',
    'New Fireworks Show Returns This Summer',
    '',
    '',
    'annual return (even with an adjacent new word)',
  ],
  [
    'R24',
    '今年も新パレードが復活',
    '',
    '',
    'annual return (even with an adjacent new word)',
  ],
  [
    'R25',
    '更新情報',
    '',
    '最新情報 ショー',
    'the 新 of 最新 and 更新 is not "new"',
  ],
  ['R26', 'ライブ配信の更新について', '', '', 'live streaming is not a show'],
  [
    'R27',
    'Disney announces strong financial performance',
    '',
    '',
    'performance also means business results, so it is not a title show word',
  ],
  [
    'R28',
    'Cast members launch concert for charity',
    '',
    '',
    'concert is not a title show word even with an announcement word',
  ],
  [
    'R29',
    'Disney announces New Year concert times',
    '',
    '',
    'the new of New Year is not "new"',
  ],
  [
    'R30',
    'Nouveautés du parc : drones',
    '',
    '',
    'nouveau in the middle of a word is not "new"',
  ],
  [
    'R31',
    'Park update',
    '',
    'Enjoy new dining options and shows this season.',
    '"new" and the show word span different noun phrases',
  ],
  [
    'R32',
    'Fireworks Show Reopens, Announced for Friday',
    '',
    '',
    'only a reopening, no evidence of newness',
  ],
  ['R33', '最新ショーのお知らせ', '', '', 'the 新 of 最新 is not "new"'],
  ['R34', '刷新されたショーの映像', '', '', 'the 新 of 刷新 is not "new"'],
  ['R35', '新作ライブ配信のお知らせ', '', '', 'live streaming is not a show'],
  [
    'R36',
    'お知らせ',
    '',
    `新規${'あ'.repeat(20)}ショー`,
    '"new" and the show word are too far apart (upper limit of the gap in a sentence)',
  ],
]
it.each(ACCEPTED)('%s is accepted: %s', (_, title, summary, bodyText) => {
  expect(classifyShow({ title, summary, bodyText })).toBe(true)
})

it.each(REJECTED)('%s is rejected: %s', (_, title, summary, bodyText) => {
  expect(classifyShow({ title, summary, bodyText })).toBe(false)
})

it('has no quadratic run time on long hyphen runs', () => {
  const startedAt = performance.now()
  const result = classifyShow({
    title: 'Update',
    summary: '',
    bodyText: `new ${'-'.repeat(40_000)}x nouveau ${'-'.repeat(40_000)}x`,
  })
  expect(result).toBe(false)
  expect(performance.now() - startedAt).toBeLessThan(1000)
})

describe('labelled corpus of real articles', () => {
  const items = JSON.parse(readFixture('classifier-corpus.json')) as {
    title: string
    summary: string
    bodyText: string
    expected: boolean
  }[]

  it('keeps its positives and negatives', () => {
    expect(items.filter((item) => item.expected)).toHaveLength(18)
    expect(items.filter((item) => !item.expected)).toHaveLength(17)
  })

  it('classifies every article as labelled', () => {
    expect(
      items
        .filter((item) => classifyShow(item) !== item.expected)
        .map((item) => item.title)
    ).toEqual([])
  })
})
