import { Hero } from '@/components/home/Hero'
import { CategoryPills } from '@/components/home/CategoryPills'
import { NewArrivalsGrid } from '@/components/home/NewArrivalsGrid'
import { SpotlightPiece } from '@/components/home/SpotlightPiece'
import { TheRail } from '@/components/home/TheRail'
import { BestsellersRail } from '@/components/home/BestsellersRail'
import { CampaignOverlay } from '@/components/home/CampaignOverlay'
import { ShopByCategoryTabs } from '@/components/home/ShopByCategoryTabs'
import { PremiumMosaic } from '@/components/home/PremiumMosaic'
import { RetailVoices } from '@/components/home/RetailVoices'
import { TradeAssurance } from '@/components/home/TradeAssurance'
import { isTheRailEnabled } from '@/lib/featureFlags'

export function HomePage() {
  return (
    <>
      <Hero />
      <CategoryPills />
      <NewArrivalsGrid />
      <SpotlightPiece />
      {isTheRailEnabled ? <TheRail /> : null}
      <BestsellersRail />
      <CampaignOverlay />
      <ShopByCategoryTabs />
      <PremiumMosaic />
      <RetailVoices />
      <TradeAssurance />
    </>
  )
}
