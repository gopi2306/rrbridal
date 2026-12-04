import { Module } from '@nestjs/common';
import { CatalogxController } from './catalogx.controller';
import { CatalogxService } from './catalogx.service';

@Module({
  controllers: [CatalogxController],
  providers: [CatalogxService],
})
export class CatalogxModule {}
