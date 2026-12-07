import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, readFile, writeFile } from 'fs/promises';
import { extname, join } from 'path';
import { AppDatabaseService } from '../database/app-database.service';
import { DEFAULT_SITE_CONTENT, SITE_CONTENT_ID } from './content.defaults';
import type { UpdateSiteContentDto } from './content.dto';
import type { HomepageCollectionContent, SiteContent, SiteContentDoc, TestimonialContent } from './content.types';

const MEDIA_DIR = join(process.cwd(), 'uploads', 'site');
const MEDIA_NAME = /^[a-f0-9-]{36}\.(png|jpe?g|webp|svg)$/i;
const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

type UploadedImage = {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer?: Buffer;
  path?: string;
};

@Injectable()
export class ContentService {
  constructor(private readonly appDb: AppDatabaseService) {}

  async publicContent(): Promise<SiteContent> {
    const stored = await this.appDb.collection<SiteContentDoc>('site_content').findOne({ _id: SITE_CONTENT_ID });
    return this.merge(stored);
  }

  async save(dto: UpdateSiteContentDto): Promise<SiteContent> {
    const next: SiteContent = {
      branding: {
        name: this.clean(dto.branding.name, 80),
        slogan: this.clean(dto.branding.slogan, 160),
        tagline: this.clean(dto.branding.tagline, 120),
        address: this.clean(dto.branding.address, 400),
        locationNote: this.clean(dto.branding.locationNote, 120),
        copyright: this.clean(dto.branding.copyright, 160),
        logoUrl: dto.branding.logoUrl.trim(),
      },
      hero: {
        eyebrow: this.clean(dto.hero.eyebrow, 80),
        primaryCta: this.clean(dto.hero.primaryCta, 40),
        secondaryCta: this.clean(dto.hero.secondaryCta, 40),
        trustChips: this.cleanList(dto.hero.trustChips, 8),
        slides: dto.hero.slides.map((slide, index) => ({
          id: this.stableId(slide.id, `slide-${index + 1}`),
          src: slide.src.trim(),
          alt: this.clean(slide.alt || slide.headlineAccent, 160),
          headlineLead: this.clean(slide.headlineLead, 80),
          headlineAccent: this.clean(slide.headlineAccent, 80),
          subtitle: this.clean(slide.subtitle, 280),
          href: slide.href.trim(),
        })),
      },
      campaign: {
        eyebrow: this.clean(dto.campaign.eyebrow, 80),
        title: this.clean(dto.campaign.title, 80),
        subtitle: this.clean(dto.campaign.subtitle, 280),
        ctaLabel: this.clean(dto.campaign.ctaLabel, 40),
        ctaHref: dto.campaign.ctaHref.trim(),
        imageUrl: dto.campaign.imageUrl.trim(),
        productSkus: this.cleanSkuList(dto.campaign.productSkus ?? []),
      },
      premium: {
        eyebrow: this.clean(dto.premium.eyebrow, 80),
        titleLead: this.clean(dto.premium.titleLead, 40),
        titleAccent: this.clean(dto.premium.titleAccent, 80),
        subtitle: this.clean(dto.premium.subtitle, 400),
        ctaLabel: this.clean(dto.premium.ctaLabel, 40),
        ctaHref: dto.premium.ctaHref.trim(),
        imageUrl: dto.premium.imageUrl.trim(),
        portalEyebrow: this.clean(dto.premium.portalEyebrow, 80),
        portalTitle: this.clean(dto.premium.portalTitle, 120),
        portalSubtitle: this.clean(dto.premium.portalSubtitle, 500),
        portalCta: this.clean(dto.premium.portalCta, 40),
        marqueeItems: this.cleanList(dto.premium.marqueeItems, 12),
        craftChips: this.cleanList(dto.premium.craftChips, 8),
        footerBlurb: this.clean(dto.premium.footerBlurb, 400),
        footerCta: this.clean(dto.premium.footerCta, 40),
      },
      about: {
        intro: this.clean(dto.about.intro, 800),
        mission: this.clean(dto.about.mission, 800),
        imageUrl: dto.about.imageUrl.trim(),
        highlights: dto.about.highlights.map((item) => ({
          title: this.clean(item.title, 40),
          desc: this.clean(item.desc, 160),
        })),
        values: dto.about.values.map((item) => ({
          title: this.clean(item.title, 40),
          desc: this.clean(item.desc, 160),
        })),
      },
      testimonials: dto.testimonials.map((item, index) => this.normalizeTestimonial(item, index)),
      collections: dto.collections.map((item, index) => this.normalizeCollection(item, index)),
    };

    const now = new Date();
    await this.appDb.collection<SiteContentDoc>('site_content').updateOne(
      { _id: SITE_CONTENT_ID },
      { $set: { ...next, updatedAt: now }, $setOnInsert: { _id: SITE_CONTENT_ID } },
      { upsert: true },
    );
    return next;
  }

  async saveUpload(file?: UploadedImage) {
    const buffer =
      file?.buffer && file.buffer.length > 0
        ? file.buffer
        : file?.path
          ? await readFile(file.path)
          : undefined;
    if (!buffer?.length) {
      throw new BadRequestException('Choose an image to upload');
    }
    if ((file?.size ?? buffer.length) > MAX_UPLOAD_BYTES) {
      throw new BadRequestException('Image must be 8 MB or smaller');
    }
    const ext = IMAGE_TYPES[file?.mimetype ?? ''] || IMAGE_TYPES[this.mimeFromName(file?.originalname)];
    if (!ext) {
      throw new BadRequestException('Upload a JPG, PNG, WEBP, or SVG image');
    }
    await mkdir(MEDIA_DIR, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    await writeFile(join(MEDIA_DIR, filename), buffer);
    return { url: `/api/content/media/${filename}` };
  }

  mediaPath(filename: string) {
    if (!MEDIA_NAME.test(filename)) {
      throw new NotFoundException('Image not found');
    }
    return join(MEDIA_DIR, filename);
  }

  private merge(stored: SiteContentDoc | null): SiteContent {
    const fallback = DEFAULT_SITE_CONTENT;
    if (!stored) return fallback;
    return {
      branding: { ...fallback.branding, ...this.defined(stored.branding) },
      hero: {
        ...fallback.hero,
        ...this.defined(stored.hero),
        trustChips: stored.hero?.trustChips?.length ? stored.hero.trustChips : fallback.hero.trustChips,
        slides: stored.hero?.slides?.length ? stored.hero.slides : fallback.hero.slides,
      },
      campaign: {
        ...fallback.campaign,
        ...this.defined(stored.campaign),
        productSkus: Array.isArray(stored.campaign?.productSkus)
          ? this.cleanSkuList(stored.campaign.productSkus)
          : fallback.campaign.productSkus,
      },
      premium: {
        ...fallback.premium,
        ...this.defined(stored.premium),
        marqueeItems: stored.premium?.marqueeItems?.length
          ? stored.premium.marqueeItems
          : fallback.premium.marqueeItems,
        craftChips: stored.premium?.craftChips?.length ? stored.premium.craftChips : fallback.premium.craftChips,
      },
      about: {
        ...fallback.about,
        ...this.defined(stored.about),
        highlights: stored.about?.highlights?.length ? stored.about.highlights : fallback.about.highlights,
        values: stored.about?.values?.length ? stored.about.values : fallback.about.values,
      },
      testimonials: stored.testimonials?.length ? stored.testimonials : fallback.testimonials,
      collections: stored.collections?.length ? stored.collections : fallback.collections,
    };
  }

  private normalizeCollection(
    item: { id?: string; categoryKey: string; title: string; description?: string; imageUrl: string },
    index: number,
  ): HomepageCollectionContent {
    return {
      id: this.stableId(item.id, `collection-${index + 1}`),
      categoryKey: item.categoryKey.trim().toLowerCase(),
      title: this.clean(item.title, 80),
      description: this.clean(item.description || '', 280),
      imageUrl: item.imageUrl.trim(),
    };
  }

  private normalizeTestimonial(item: { id?: string; name: string; role?: string; text: string }, index: number): TestimonialContent {
    return {
      id: this.stableId(item.id, `quote-${index + 1}`),
      name: this.clean(item.name, 80),
      role: this.clean(item.role || '', 80),
      text: this.clean(item.text, 1500),
    };
  }

  private clean(value: string, max: number) {
    return value.replace(/\s+/g, ' ').trim().slice(0, max);
  }

  private cleanList(values: string[], max: number) {
    return values.map((value) => this.clean(value, 40)).filter(Boolean).slice(0, max);
  }

  private cleanSkuList(values: string[]) {
    const seen = new Set<string>();
    const next: string[] = [];
    for (const value of values) {
      const sku = value.replace(/\s+/g, '').trim().slice(0, 64);
      if (!sku) continue;
      const key = sku.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(sku);
      if (next.length >= 4) break;
    }
    return next;
  }

  private stableId(value: string | undefined, fallback: string) {
    const trimmed = value?.trim();
    if (trimmed && /^[A-Za-z0-9_-]{1,64}$/.test(trimmed)) return trimmed;
    return fallback;
  }

  private defined<T extends object>(value?: T | null): Partial<T> {
    if (!value) return {};
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item != null)) as Partial<T>;
  }

  private mimeFromName(name?: string) {
    const ext = extname(name || '').toLowerCase();
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.png') return 'image/png';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.svg') return 'image/svg+xml';
    return '';
  }
}
