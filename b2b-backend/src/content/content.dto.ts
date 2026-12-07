import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

const IMAGE_PATH =
  /^(\/logo\.(png|jpe?g|webp|svg)|\/images\/[A-Za-z0-9._\-\/]+\.(png|jpe?g|webp|svg)|\/api\/content\/media\/[a-f0-9-]{36}\.(png|jpe?g|webp|svg))$/i;
const INTERNAL_HREF = /^\/[A-Za-z0-9._~\-\/?#=&%]*$/;

export class HeroSlideContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'Slide image must be an uploaded file or a site image path' })
  src!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  alt?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  headlineLead!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  headlineAccent!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(280)
  subtitle!: string;

  @IsString()
  @Matches(INTERNAL_HREF, { message: 'Slide link must be an internal path such as /readymade' })
  href!: string;
}

export class HighlightContentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  title!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  desc!: string;
}

export class TestimonialContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  role?: string;

  @IsString()
  @MinLength(12)
  @MaxLength(1500)
  text!: string;
}

const CATEGORY_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class HomepageCollectionContentDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  id?: string;

  @IsString()
  @Matches(CATEGORY_KEY, { message: 'categoryKey must be a live category slug from the catalogue' })
  categoryKey!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'Collection image must be an uploaded file or a site image path' })
  imageUrl!: string;
}

export class BrandingContentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  slogan!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  tagline!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(400)
  address!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  locationNote!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  copyright!: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'Logo must be an uploaded file or /logo.png' })
  logoUrl!: string;
}

export class HeroContentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  eyebrow!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  primaryCta!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  secondaryCta!: string;

  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  trustChips!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => HeroSlideContentDto)
  slides!: HeroSlideContentDto[];
}

export class CampaignContentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  eyebrow!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  title!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(280)
  subtitle!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  ctaLabel!: string;

  @IsString()
  @Matches(INTERNAL_HREF, { message: 'Campaign link must be an internal path such as /readymade' })
  ctaHref!: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'Campaign image must be an uploaded file or a site image path' })
  imageUrl!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  productSkus?: string[];
}

export class PremiumContentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  eyebrow!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  titleLead!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  titleAccent!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(400)
  subtitle!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  ctaLabel!: string;

  @IsString()
  @Matches(INTERNAL_HREF, { message: 'Premium link must be an internal path such as /premium' })
  ctaHref!: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'Premium image must be an uploaded file or a site image path' })
  imageUrl!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  portalEyebrow!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  portalTitle!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  portalSubtitle!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  portalCta!: string;

  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  marqueeItems!: string[];

  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  craftChips!: string[];

  @IsString()
  @MinLength(8)
  @MaxLength(400)
  footerBlurb!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  footerCta!: string;
}

export class AboutContentDto {
  @IsString()
  @MinLength(20)
  @MaxLength(800)
  intro!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(800)
  mission!: string;

  @IsString()
  @Matches(IMAGE_PATH, { message: 'About image must be an uploaded file or a site image path' })
  imageUrl!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => HighlightContentDto)
  highlights!: HighlightContentDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => HighlightContentDto)
  values!: HighlightContentDto[];
}

export class UpdateSiteContentDto {
  @ValidateNested()
  @Type(() => BrandingContentDto)
  branding!: BrandingContentDto;

  @ValidateNested()
  @Type(() => HeroContentDto)
  hero!: HeroContentDto;

  @ValidateNested()
  @Type(() => CampaignContentDto)
  campaign!: CampaignContentDto;

  @ValidateNested()
  @Type(() => PremiumContentDto)
  premium!: PremiumContentDto;

  @ValidateNested()
  @Type(() => AboutContentDto)
  about!: AboutContentDto;

  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => TestimonialContentDto)
  testimonials!: TestimonialContentDto[];

  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => HomepageCollectionContentDto)
  collections!: HomepageCollectionContentDto[];
}
