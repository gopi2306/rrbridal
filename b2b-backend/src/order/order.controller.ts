import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  RawBodyRequest,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { OrderService } from './order.service';
import { CreateRazorpayOrderDto, VerifyPaymentDto } from './order.types';
import { AdminSessionGuard } from '../access/admin-session.guard';

@ApiTags('orders')
@Controller()
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  // --- Storefront Endpoints ---

  @Post('storefront/orders/razorpay/create')
  @ApiOperation({ summary: 'Create Razorpay order for online payment' })
  async createRazorpayOrder(@Body() dto: CreateRazorpayOrderDto) {
    return this.orderService.createRazorpayOrder(dto);
  }

  @Post('storefront/orders/razorpay/verify')
  @ApiOperation({ summary: 'Verify Razorpay signature and generate Tax Invoice' })
  async verifyPayment(@Body() dto: VerifyPaymentDto) {
    return this.orderService.verifyPayment(dto);
  }

  @Post('storefront/orders/razorpay/webhook')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Razorpay production webhook (payment.captured / order.paid)',
    description:
      'Configure in Razorpay Dashboard → Webhooks. Validates X-Razorpay-Signature with RAZORPAY_WEBHOOK_SECRET.',
  })
  async razorpayWebhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ) {
    const rawBody = req.rawBody?.toString('utf8') ?? '';
    return this.orderService.handleRazorpayWebhook(rawBody, signature, eventId);
  }

  @Post('storefront/orders/:id/cancel')
  @ApiOperation({ summary: 'Cancel uncompleted or abandoned order' })
  async cancelOrder(@Param('id') id: string) {
    return this.orderService.cancelOrder(id);
  }

  @Get('storefront/orders')
  @ApiOperation({ summary: 'Lookup customer orders by phone, email, or order number' })
  async findCustomerOrders(
    @Query('phone') phone?: string,
    @Query('email') email?: string,
    @Query('orderNo') orderNo?: string,
  ) {
    return this.orderService.findCustomerOrders({ phone, email, orderNo });
  }

  @Get('storefront/orders/:id')
  @ApiOperation({ summary: 'Get order details by ID' })
  async getOrder(@Param('id') id: string) {
    return this.orderService.getOrderById(id);
  }

  @Get('storefront/orders/:id/receipt-pdf')
  @ApiOperation({ summary: 'Download Payment Receipt PDF for an order' })
  async downloadReceipt(@Param('id') id: string, @Res() res: Response) {
    const data = await this.orderService.getReceiptPdfStream(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${data.filename}"`);
    return data.stream.pipe(res);
  }

  @Get('storefront/orders/:id/invoice-pdf')
  @ApiOperation({ summary: 'Download Tax Invoice PDF for an order' })
  async downloadInvoice(@Param('id') id: string, @Res() res: Response) {
    const data = await this.orderService.getInvoicePdfStream(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${data.filename}"`);
    return data.stream.pipe(res);
  }

  // --- Admin Endpoints ---

  @Get('admin/orders')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'List paid orders for admin portal' })
  async adminListOrders(@Query('limit') limit?: string) {
    return this.orderService.listOrders(limit ? parseInt(limit, 10) : 100);
  }

  @Get('admin/orders/:id')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Get order details for admin' })
  async adminGetOrder(@Param('id') id: string) {
    return this.orderService.getOrderById(id);
  }

  @Get('admin/orders/:id/invoice-pdf')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Download Tax Invoice PDF from admin portal' })
  async adminDownloadInvoice(@Param('id') id: string, @Res() res: Response) {
    const data = await this.orderService.getInvoicePdfStream(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${data.filename}"`);
    return data.stream.pipe(res);
  }

  @Get('admin/orders/:id/receipt-pdf')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Download Payment Receipt PDF from admin portal' })
  async adminDownloadReceipt(@Param('id') id: string, @Res() res: Response) {
    const data = await this.orderService.getReceiptPdfStream(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${data.filename}"`);
    return data.stream.pipe(res);
  }

  @Post('admin/orders/:id/resend-email')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Resend Tax Invoice PDF email to customer' })
  async adminResendEmail(@Param('id') id: string) {
    return this.orderService.resendInvoiceEmail(id);
  }

  @Post('admin/orders/:id/retry-stock-sync')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Retry failed stock deduction (or restock) for an order' })
  async adminRetryStockSync(@Param('id') id: string) {
    return this.orderService.retryStockSync(id);
  }

  @Patch('admin/orders/:id/status')
  @UseGuards(AdminSessionGuard)
  @ApiOperation({ summary: 'Update fulfillment status of an order' })
  async adminUpdateStatus(
    @Param('id') id: string,
    @Body('status') status: 'paid' | 'confirmed' | 'processing' | 'dispatched' | 'completed' | 'cancelled',
    @Body('statusRemarks') statusRemarks?: string,
    @Body('courierName') courierName?: string,
    @Body('trackingNumber') trackingNumber?: string,
    @Body('trackingUrl') trackingUrl?: string,
    @Body('sendEmail') sendEmail?: boolean,
  ) {
    return this.orderService.updateOrderStatus(id, status, {
      statusRemarks,
      courierName,
      trackingNumber,
      trackingUrl,
      sendEmail,
    });
  }
}
