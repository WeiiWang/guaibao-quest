import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { repo } from '../../db/repo'
import { learningSettingsOf } from '../../learning/playtime'
import { sayText } from '../../learning/speech'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/db'
import { localDateStr } from '../../domain/date'
import { favoriteFoodOf } from '../../domain/favorite'
import { hasReadyCrop } from '../../domain/garden'
import { noFavoriteForTest } from '../feelFlags'
import { balanceOf } from '../../domain/points'
import { flyStars } from '../fly'
import { SHOP_ITEMS } from '../../domain/constants'
import { currentHunger, moodAt } from '../../domain/pet'
import { homeGuideTarget } from '../../domain/homeGuide'
import { stageSceneKey } from '../../learning/stageScene'
import { visibleToday } from '../../domain/tasks'
import { Loading } from '../components/Loading'
import { Art } from '../components/Art'
import { Icon } from '../components/Icon'
import { DownArrowIcon } from '../components/DrawnIcons'
import { sceneUrl, useSceneStatus } from '../sceneArt'
import { usePetText } from '../species'
import { useNextStop } from './useNextStop'
import { RoomView } from '../components/RoomView'
import { TrickCelebrate } from '../components/TrickCelebrate'
import { MoreTray, type MoreItem } from '../components/MoreTray'
import { Wardrobe } from '../components/Wardrobe'
import { MemoryPop } from '../components/MemoryPop'
import { answered, exams } from '../../learning/finals/picnic'
import { Lamp } from './adventure/Picnic'
import { usePlay74 } from '../play/usePlay74'
import { useFestival } from '../play/useFestival'
import { useCelebrationOpen } from '../celebrating'
import { useCelebrateSmall } from '../feedback'
import { freshCards } from '../../domain/album'
import { HAT_IDS, hatEggLine, hatOf, hatOffLine, hatWearLine } from '../../domain/hats'
import { isTrickId, type TrickId } from '../../domain/tricks'
import '../meta.css'
import '../home-o8.css'
import { usePetFace } from '../components/PetSprite'
import { speciesEmoji } from '../../domain/species'
import { useBalance, useCelebrate, useToast } from '../hooks'
import { PersonSwitch } from '../../profiles/PersonSwitch'
import type { Screen } from '../App'
import type { Pet } from '../../domain/types'

interface Props {
  childName: string
  now: number
  go: (s: Screen['name'] | Screen) => void
  initialEdit?: boolean
  /** v7.4：從「我的東西」的帽子分頁來，直接打開衣櫃 */
  initialWardrobe?: boolean
}

/** 左上角頭像：用寵物臉，缺圖就顯示 emoji */
function Avatar({ pet, now }: { pet: Pet; now: number }) {
  const face = usePetFace(pet, moodAt(pet, now))
  return (
    <PersonSwitch pet={pet}>
      {face ? <Art name={face} className="avatar-img" /> : <span className="avatar-emoji">{speciesEmoji(pet.species)}</span>}
    </PersonSwitch>
  )
}

function NameCapsule({ childName, pet, now }: { childName: string; pet: Pet; now: number }) {
  const balance = useBalance()
  return (
    <div className="hello" aria-label={`${childName}，目前點數 ${balance}`}>
      <Avatar pet={pet} now={now} />
      <span className="hello-name">{childName}</span>
      <span className="hello-sep" aria-hidden />
      <span className="points-inline" data-points-chip>
        <Icon name="ui-star" emoji="⭐" size={30} className="chip-icon" />
        <span className="chip-num">{balance}</span>
      </span>
    </div>
  )
}

const NARROW_QUERY = '(max-width: 560px)'
const subscribeNarrow = (cb: () => void) => {
  const m = window.matchMedia(NARROW_QUERY)
  m.addEventListener('change', cb)
  return () => m.removeEventListener('change', cb)
}
const useNarrowPhone = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches)

export function Home({ childName, now, go, initialEdit, initialWardrobe }: Props) {
  const narrow = useNarrowPhone()
  const pet = useLiveQuery(() => db.pets.get('pet'), [])
  const inventory = useLiveQuery(() => db.inventory.toArray(), [])
  const shopItems = useLiveQuery(() => db.shopItems.toArray(), [])
  const placements = useLiveQuery(() => db.placements.toArray(), [])
  const settings = useLiveQuery(() => db.settings.get('main'), [])
  const todo = useLiveQuery(async () => {
    const [tpls, insts] = await Promise.all([db.templates.toArray(), db.instances.toArray()])
    return visibleToday(tpls, insts, localDateStr(now)).filter((i) => i.status === 'todo' || i.status === 'rejected').length
  }, [now])
  const pending = useLiveQuery(() => db.instances.where('status').equals('pending').count(), [])
  const bal = useLiveQuery(async () => balanceOf(await db.ledger.toArray()), [])

  // 家長審核通過後回到首頁：新增的星星從「今日任務」飛進左上的點數膠囊
  useEffect(() => {
    if (bal === undefined) return
    const KEY = 'gq-points-seen'
    let seen: number | null = null
    try {
      const raw = localStorage.getItem(KEY)
      seen = raw === null ? null : Number(raw)
    } catch {
      /* 沒有 localStorage 就不播動畫 */
    }
    const save = () => {
      try {
        localStorage.setItem(KEY, String(bal))
      } catch {
        /* ignore */
      }
    }
    if (seen === null || !Number.isFinite(seen) || bal <= seen) {
      save()
      return
    }
    const id = window.setTimeout(() => {
      save()
      const from = document.querySelector('.candy.butter')?.getBoundingClientRect()
      if (!from) return
      void flyStars(Math.ceil((bal - seen) / 10), { x: from.left + from.width / 2, y: from.top + from.height / 2 })
    }, 600)
    return () => window.clearTimeout(id)
  }, [bal])

  // v5：每次進首頁（跨日也算）：今日小禮物 → 圖鑑滿 6 個的獎勵 → 阿悟學會新招。三件事都只是「發放並排進待展示佇列」，
  // 展示由 RoomView（禮物）與下面的新招慶祝負責，依序出現不會同時跳出
  const today = localDateStr(now)
  const progress = settings?.finals
  const showPicnic = today <= exams.zh && progress && !!(
    progress.hasAnswered || progress.solved.length || progress.missed.length ||
    progress.drafts?.zh?.answers.length || progress.drafts?.math?.answers.length
  )
  const complete = progress?.lights?.includes(today)
  const n = answered(progress?.picnics?.[today] ?? [])
  const celebrateGrowth = useCelebrate()
  useEffect(() => {
    void (async () => {
      await repo.grantDailyGift(now)
      await repo.syncCollection(now)
      await repo.syncTricks()
      // v7.3：孵化門檻降到 6 / 長大門檻 66：舊存檔 feedCount 已經夠了但還沒孵 / 長 → 進首頁時補上並播慶祝
      const grown = await repo.syncGrowth(now)
      if (grown) celebrateGrowth({ petName: grown.pet.name, species: grown.pet.species, from: grown.from, to: grown.evolvedTo, feedCount: grown.pet.feedCount })
      await repo.syncAlbum(now) // v6：成長相簿：補建舊里程碑、新增剛發生的（排在最後，獎勵才會依序出現）
    })()
    // now 每 15 秒變一次；只在日期變動時重新檢查
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today])

  // 表演請求：「表演」按鈕與新招慶祝時的示範都走這裡（RoomView 看到 seq 變了就請阿悟演）
  const [perform, setPerform] = useState<{ seq: number; trick: TrickId | 'random' }>({ seq: 0, trick: 'random' })
  const askPerform = (trick: TrickId | 'random') => setPerform((p) => ({ seq: p.seq + 1, trick }))
  // 新招慶祝：佈置模式（從背包直接進來）不打斷。v7：禮物改放在角落的禮物袋（孩子想收再收），不再擋住新招與回憶卡
  const pendingGifts = settings?.pendingGifts ?? []
  const celebrating = settings?.pendingTricks?.[0]
  const showTrick = !!celebrating && isTrickId(celebrating) && !initialEdit && !!pet
  const demoed = useRef<string | null>(null)
  useEffect(() => {
    if (!showTrick || !celebrating || !isTrickId(celebrating) || demoed.current === celebrating) return
    const t = window.setTimeout(() => {
      demoed.current = celebrating
      askPerform(celebrating)
    }, 1400)
    return () => window.clearTimeout(t)
  }, [showTrick, celebrating])

  // v6：回憶卡是獎勵依序出現的最後一個：新招慶祝關掉、孵化慶祝關掉之後才跳
  const toast = useToast()
  const small = useCelebrateSmall()
  const celebrationOpen = useCelebrationOpen()
  const [wardrobeOpen, setWardrobeOpen] = useState(!!initialWardrobe && !initialEdit)
  // v7.4 線 K：朋友來作客、阿悟的小願望（邏輯與畫面在 ui/play/）。回憶卡改看「現在是不是在佈置」（從工坊「去擺放」進來時 initialEdit 一直是 true，離開佈置後小願望的回憶卡才跳得出來）
  // v8.1 線 Q：節慶掛飾與第一次的小演出（演出時朋友、願望先別開口，回憶卡等寵物說完才跳）
  const festival = useFestival({ pet, settings, now, blocked: showTrick || celebrationOpen || wardrobeOpen })
  const play = usePlay74({ pet, settings, placements, now, go, quiet: festival.holding })
  const nextCard = freshCards(settings?.album)[0]
  const showMemory = !!nextCard && !!pet && !play.editing && !showTrick && !celebrationOpen && !wardrobeOpen && !festival.holding

  // v8 線 O：引導一次只指一件事。有食物而且飽足偏低（或新手剛拿到第一份食物）才指食物，否則只指冒險地圖
  const foodRows = shopItems && inventory ? shopItems.filter((i) => i.kind === 'food') : []
  const hasFood = !!inventory && foodRows.some((f) => (inventory.find((v) => v.itemId === f.id)?.qty ?? 0) > 0)
  const guide = homeGuideTarget({ hasFood, hunger: pet ? currentHunger(pet, now) : 100, firstFood: !!settings && !settings.feedHintShown })
  const guideFood = guide === 'food' && !initialEdit
  const nextStop = useNextStop()
  const pt = usePetText()
  const nextKey = nextStop ? stageSceneKey(nextStop.chapterId) : null
  const nextScene = useSceneStatus(nextKey) === 'ok' && nextKey ? nextKey : null

  // 首次進首頁的引導：冒險地圖按鈕亮起、箭頭指著它，語音「我們去冒險吧」（只出現一次；這時食物沒有搶著被指的話才出現）
  const showGuide = !!settings && !settings.homeGuideShown && !initialEdit && guide === 'adventure'
  const guideVoiceOn = learningSettingsOf(settings).voiceOn
  useEffect(() => {
    if (!showGuide) return
    sayText('我們去冒險吧', { enabled: guideVoiceOn })
    const t = window.setTimeout(() => void repo.markHomeGuideShown(), 15_000)
    return () => window.clearTimeout(t)
    // 只在引導開始時說一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showGuide])
  const nav = (s: Screen['name'] | Screen) => {
    if (showGuide) void repo.markHomeGuideShown()
    go(s)
  }

  // 等資料到齊再一起渲染，避免版面晚出現把下方按鈕往下推
  if (!pet || !inventory || !shopItems || !placements || !settings || todo === undefined || pending === undefined || bal === undefined) return <Loading />

  const qtyOf = (id: string) => inventory.find((v) => v.itemId === id)?.qty ?? 0
  const foods = shopItems.filter((i) => i.kind === 'food').map((f) => ({ item: f, qty: qtyOf(f.id) }))
  const order = (id: string) => SHOP_ITEMS.findIndex((i) => i.id === id)
  const ownedDecor = shopItems.filter((i) => i.kind === 'decor' && qtyOf(i.id) > 0).sort((a, b) => order(a.id) - order(b.id))
  // 食物變 10 種：背包有的排前面，其餘照價格順序
  foods.sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0) || order(a.item.id) - order(b.item.id))

  const edit = !!initialEdit
  const canPerform = pet.stage !== 'egg' && (pet.tricks?.length ?? 0) > 0
  const voiceOn = learningSettingsOf(settings).voiceOn
  const ownedHats = HAT_IDS.filter((id) => qtyOf(id) > 0)
  const openWardrobe = () => {
    if (pet.stage === 'egg') {
      const line = hatEggLine(pet.name)
      toast(line, 'info')
      sayText(line, { enabled: voiceOn })
      return
    }
    setWardrobeOpen(true)
  }
  const pickHat = async (hatId: string | null) => {
    const r = await repo.setHat(hatId)
    if (!r.ok) {
      toast(r.error, 'warn')
      return
    }
    setWardrobeOpen(false)
    const line = hatId ? hatWearLine(pet.name, hatOf(hatId)?.name ?? '帽子') : hatOffLine()
    small('place', { at: document.querySelector('[data-testid=pet]'), phrase: line })
  }
  const moreItems: MoreItem[] = [
    ...(canPerform ? [{ id: 'perform', label: '表演', emoji: '🎪', icon: 'ui-perform', tone: 'mint' as const, onClick: () => askPerform('random'), testId: 'perform-btn', aria: `表演：叫${pet.name}表演一招` }] : []),
    // 手機右側欄放不下第 5 顆（會壓到看房間的箭頭）：朋友收進「更多」
    ...(narrow ? [{ id: 'friends', label: '朋友', emoji: '📖', icon: 'ui-friends', tone: 'lavender' as const, onClick: () => go('friends'), testId: 'friends-btn', aria: '朋友圖鑑' }] : []),
    { id: 'album', label: '相簿', emoji: '📷', icon: 'ui-album', tone: 'bubblegum', onClick: () => go('album'), testId: 'album-btn', aria: '成長相簿' },
    { id: 'wardrobe', label: '衣櫃', emoji: '👒', icon: 'ui-wardrobe', tone: 'butter', onClick: openWardrobe, testId: 'wardrobe-btn', aria: `${pet.name}的衣櫃` },
  ]

  return (
    <main className="home theme-cream">
      <header className="home-top">
        <NameCapsule childName={childName} pet={pet} now={now} />
        <button
          className="parent-lock"
          onClick={() => go('parent')}
          aria-label={pending > 0 ? `家長入口，${pending} 項等待確認` : '家長入口'}
          title="家長入口"
        >
          <Icon name="ui-lock" emoji="🔒" size={34} />
          {pending > 0 && <b className="badge lock-badge">{pending}</b>}
        </button>
      </header>

      <div className="side-tools">
        <button className={`mini-candy mint${hasReadyCrop(settings?.garden) ? ' pg-gard-ready-hint' : ''}`} onClick={() => go('playground')} data-testid="playground-btn" aria-label="遊樂場">
          <Icon name="ui-playground" emoji="🎠" size={34} />
          <span>遊樂場</span>
        </button>
        <button className="mini-candy butter" onClick={() => go('workshop')} data-gift-target="material">
          <Icon name="ui-workshop" emoji="🔨" size={34} />
          <span>工坊</span>
        </button>
        <button className="mini-candy bubblegum" onClick={() => go('bag')} data-gift-target="bag">
          <Icon name="ui-bag" emoji="🎒" size={34} />
          <span>背包</span>
        </button>
        {/* v7.3（試玩審查 2-6）：朋友圖鑑從「更多」提到右側欄，和工坊、背包並列 */}
        {!narrow && (
          <button className="mini-candy lavender" onClick={() => go('friends')} data-testid="friends-btn" aria-label="朋友圖鑑">
            <Icon name="ui-friends" emoji="📖" size={34} />
            <span>朋友</span>
          </button>
        )}
        <MoreTray items={moreItems} />
      </div>

      <RoomView
        pet={pet}
        now={now}
        foods={foods}
        ownedDecor={ownedDecor}
        placements={placements}
        feedHintShown={!!settings.feedHintShown}
        initialEdit={edit}
        childName={childName}
        favoriteFoodId={noFavoriteForTest() ? null : favoriteFoodOf(localDateStr(now))}
        goShop={() => go('shop')}
        goWorkshop={() => go('workshop')}
        decorQty={Object.fromEntries(inventory.map((v) => [v.itemId, v.qty]))}
        gifts={pendingGifts}
        perform={perform}
        guideFood={guideFood}
        festival={festival.view}
        {...play.roomProps}
      />
      {play.overlay}
      {showTrick && celebrating && (
        <TrickCelebrate
          trickId={celebrating}
          petName={pet.name}
          voiceOn={guideVoiceOn}
          soundOn={learningSettingsOf(settings).soundOn}
          onReplay={() => askPerform(celebrating as TrickId)}
          onClose={() => {
            demoed.current = null
            void repo.popPendingTrick()
          }}
        />
      )}

      {wardrobeOpen && (
        <Wardrobe
          petName={pet.name}
          owned={ownedHats}
          wearing={pet.hat}
          voiceOn={voiceOn}
          onPick={(id) => void pickHat(id)}
          onClose={() => setWardrobeOpen(false)}
          goShop={() => go({ name: 'shop', tab: 'hat' })}
        />
      )}
      {showMemory && nextCard && (
        <MemoryPop
          key={nextCard.id}
          card={nextCard}
          petName={pet.name}
          voiceOn={voiceOn}
          soundOn={learningSettingsOf(settings).soundOn}
          onClose={() => void repo.seeAlbumCard(nextCard.id)}
          onOpenAlbum={() => {
            void repo.seeAlbumCard(nextCard.id)
            go('album')
          }}
        />
      )}

      <nav className="main-nav o8-nav" data-picnic={showPicnic || undefined} aria-label="主選單">
        <button
          className={`candy mint o8-primary ${showGuide ? 'guide' : ''} ${guide === 'adventure' ? 'o8-nudge' : ''}`}
          onClick={() => nav('map')}
          data-testid="candy-map"
          data-guide-target={guide === 'adventure' && !initialEdit ? 'adventure' : undefined}
        >
          <Icon name="ui-map" emoji="🗺️" className="candy-icon o8-primary-icon" />
          <span className="o8-primary-text">
            <span className="candy-label">冒險地圖</span>
            {nextStop && (
              <span className="o8-next" data-testid="next-stop">
                <i
                  className={`o8-next-pic ${nextScene ? 'has-scene' : ''}`}
                  style={nextScene ? { backgroundImage: `url("${sceneUrl(nextScene)}")` } : undefined}
                  aria-hidden
                >
                  {!nextScene && (nextStop.kind === 'station' ? nextStop.index : '★')}
                </i>
                <span className="o8-next-label">
                  <small>{nextStop.kind === 'station' ? '下一站' : nextStop.kind === 'chest' ? '寶箱等你' : '再玩一輪'}</small>
                  <b>{nextStop.kind === 'station' ? pt(nextStop.stationName ?? '') : nextStop.chapterName}</b>
                </span>
              </span>
            )}
          </span>
          {showGuide && (
            <span className="guide-hand o8-guide-hand" data-testid="home-guide" aria-hidden>
              <DownArrowIcon size={52} />
            </span>
          )}
        </button>
        {showPicnic && <button className="candy o8-picnic" data-testid="home-picnic" data-done={complete}
          onClick={() => nav({ name: 'finals', homeEntry: complete ? 'menu' : 'start' })}>
          <span>今天的野餐</span>
          <b><Lamp />{complete ? '今天完成了' : n ? `${n}/10` : '還沒開始'}</b>
        </button>}
        <button className="candy butter o8-sub" onClick={() => nav('tasks')}>
          <Icon name="ui-tasks" emoji="📝" className="candy-icon" />
          <span className="candy-label">今日任務</span>
          {todo > 0 && <b className="badge">{todo}</b>}
        </button>
        <button className="candy peach o8-sub" onClick={() => nav('shop')}>
          <Icon name="ui-shop" emoji="🛒" className="candy-icon" />
          <span className="candy-label">商店</span>
        </button>
        <button className="candy lavender o8-sub" onClick={() => nav('coloring')}>
          <Icon name="ui-coloring" emoji="🎨" className="candy-icon" />
          <span className="candy-label">著色本</span>
        </button>
      </nav>
    </main>
  )
}
