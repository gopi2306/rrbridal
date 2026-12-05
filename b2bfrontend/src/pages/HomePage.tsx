import { Hero } from '@/components/home/Hero'
import { CategoryPills } from '@/components/home/CategoryPills'
import { NewArrivalsGrid } from '@/components/home/NewArrivalsGrid'
import { SpotlightPiece } from '@/components/home/SpotlightPiece'
import { BestsellersRail } from '@/components/home/BestsellersRail'
import { CampaignOverlay } from '@/components/home/CampaignOverlay'
import { ShopByCategoryTabs } from '@/components/home/ShopByCategoryTabs'
import { PremiumMosaic } from '@/components/home/PremiumMosaic'
import { RetailVoices } from '@/components/home/RetailVoices'
import { TradeAssurance } from '@/components/home/TradeAssurance'
import { WhatsAppStrip } from '@/components/home/WhatsAppStrip'

export function HomePage() {
  return (
    <>
      <Hero />
      <CategoryPills />
      <NewArrivalsGrid />
      <SpotlightPiece />
      <BestsellersRail />
      <CampaignOverlay />
      <ShopByCategoryTabs />
      <PremiumMosaic />
      <RetailVoices />
      <TradeAssurance />
      <WhatsAppStrip />
    </>
  )
}
