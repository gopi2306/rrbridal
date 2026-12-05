import { Link } from "react-router-dom";
import { getCampaignBanner } from "@/lib/images";
import { mediaSrc } from "@/lib/media";
import { useSiteContent } from "@/context/SiteContentContext";
import { SafeImage } from "@/components/ui/SafeImage";
import { ProductCard } from "@/components/product/ProductCard";
import { FadeIn, Stagger, StaggerItem } from "@/components/ui/FadeIn";
import { useHomeProducts } from "@/components/home/useHomeProducts";

/** Campaign banner paired with a 2×2 product block. */
export function CampaignOverlay() {
  const { campaign } = useSiteContent();
  const { seasonal } = useHomeProducts();
  const banner = getCampaignBanner();
  const bannerSrc = mediaSrc(campaign.imageUrl || banner.src);

  return (
    <section className="px-margin-mobile py-14 md:px-margin-desktop md:py-20">
      <div className="mx-auto grid max-w-container-max gap-5 lg:grid-cols-[1.05fr_1fr] lg:gap-8">
        <FadeIn className="relative isolate min-h-[420px] overflow-hidden rounded-[2rem] lg:min-h-[640px]">
          <SafeImage
            src={bannerSrc}
            fallback={banner.fallback}
            alt={campaign.title}
            loading="lazy"
            className="absolute inset-0 -z-10 h-full w-full object-cover"
          />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-obsidian/85 via-obsidian/25 to-obsidian/5" />
          <div className="flex h-full min-h-[420px] flex-col justify-end gap-4 p-7 sm:p-10 lg:min-h-[640px]">
            <span className="label-caps w-fit rounded-full bg-white/95 px-3.5 py-2 text-[10px] text-ink">
              {campaign.eyebrow}
            </span>
            <h2 className="max-w-md font-display text-3xl font-semibold leading-tight text-white sm:text-4xl md:text-5xl">
              {campaign.title}
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-white/80 md:text-base">
              {campaign.subtitle}
            </p>
            <Link
              to={campaign.ctaHref}
              className="label-caps mt-2 inline-flex w-fit items-center gap-2 rounded-full bg-brand px-7 py-4 text-[11px] text-white"
            >
              {campaign.ctaLabel}
              <span aria-hidden>→</span>
            </Link>
          </div>
        </FadeIn>

        {seasonal.length > 0 && (
          <Stagger className="grid grid-cols-2 content-start gap-x-3 gap-y-6 sm:gap-x-5 lg:gap-x-6 lg:gap-y-8">
            {seasonal.map((product) => (
              <StaggerItem key={product.id}>
                <ProductCard product={product} />
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </div>
    </section>
  );
}
