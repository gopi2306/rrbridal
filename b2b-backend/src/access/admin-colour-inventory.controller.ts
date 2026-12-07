import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AdjustColourInventoryDto,
  BundleExportQueryDto,
  ColourInventoryMovementsQueryDto,
  CreateColourDto,
  ColourInventoryQueryDto,
  ImportColourInventoryDto,
  RemoveColourInventoryDto,
  SetColourInventoryDto,
} from './access.dto';
import { AdminColourInventoryService } from './admin-colour-inventory.service';
import { AdminSessionGuard } from './admin-session.guard';

type AdminRequest = Request & { adminSession?: { email?: string } };

@ApiTags('admin')
@Controller('admin/colour-inventory')
@UseGuards(AdminSessionGuard)
export class AdminColourInventoryController {
  constructor(private readonly colourInventory: AdminColourInventoryService) {}

  @Get()
  list(@Query() query: ColourInventoryQueryDto) {
    return this.colourInventory.list(query);
  }

  @Get('export')
  export(@Query() query: BundleExportQueryDto) {
    return this.colourInventory.export(query.databaseKey);
  }

  @Get('movements')
  movements(@Query() query: ColourInventoryMovementsQueryDto) {
    return this.colourInventory.movements(query);
  }

  @Post('colours')
  createColour(@Body() dto: CreateColourDto, @Req() req: AdminRequest) {
    return this.colourInventory.createColour(dto, req.adminSession?.email);
  }

  @Post('import')
  import(@Body() dto: ImportColourInventoryDto, @Req() req: AdminRequest) {
    return this.colourInventory.import(dto, req.adminSession?.email);
  }

  @Patch('adjust')
  adjust(@Body() dto: AdjustColourInventoryDto, @Req() req: AdminRequest) {
    return this.colourInventory.adjust(dto, req.adminSession?.email);
  }

  @Post('unmap')
  removeColour(@Body() dto: RemoveColourInventoryDto, @Req() req: AdminRequest) {
    return this.colourInventory.removeColour(dto, req.adminSession?.email);
  }

  @Get('products/:id')
  getProduct(@Param('id') id: string, @Query() query: BundleExportQueryDto) {
    return this.colourInventory.getProduct(id, query.databaseKey);
  }

  @Put('products/:id')
  setProduct(@Param('id') id: string, @Body() dto: SetColourInventoryDto, @Req() req: AdminRequest) {
    return this.colourInventory.setProduct(id, dto, req.adminSession?.email);
  }
}
